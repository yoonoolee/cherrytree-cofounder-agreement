"""`call_model`: the only code that calls the model API, so a provider change touches one module.

Every call streams, uses adaptive thinking at the agent's fixed effort, caches the system prompt
for an hour and the rest automatically for five minutes, carries server-side compaction (and,
where the agent asks for it, clearing of old tool results), and falls back to Anthropic's
recommended model when a safety classifier declines. Usage, cost and each step the API runs
inside the call (server tool calls, compaction, clearing) go to Langfuse.
"""

from datetime import UTC, datetime
from functools import lru_cache
from typing import Any, Protocol

from anthropic import AsyncAnthropic
from anthropic.types.beta import BetaMessage
from langfuse import get_client, observe

from cherrytree_agent.llm.config import PRICES, WEB_SEARCH_PRICE_USD, ModelSettings

BETAS = ["compact-2026-01-12", "server-side-fallback-2026-07-01"]
CONTEXT_MANAGEMENT_BETA = "context-management-2025-06-27"
"""Tool result clearing (`ToolResultClearing`)."""

MILLION = 1_000_000


class StreamHandler(Protocol):
    async def on_message_start(self) -> None:
        """A model call started; text from an earlier call of the same run is not the answer."""
        ...

    async def on_text(self, text: str) -> None: ...


class NoStream:
    """A `StreamHandler` for background runs, where nobody watches the text arrive."""

    async def on_message_start(self) -> None:
        pass

    async def on_text(self, text: str) -> None:
        pass


@lru_cache
def _client() -> AsyncAnthropic:
    # Retries connection errors, 408, 409, 429 and 5xx with backoff before failing the call.
    return AsyncAnthropic(max_retries=3)


def request_params(
    settings: ModelSettings,
    *,
    system: str,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    output_schema: dict[str, Any] | None,
) -> dict[str, Any]:
    output_config: dict[str, Any] = {"effort": settings.effort}
    if output_schema is not None:
        output_config["format"] = {"type": "json_schema", "schema": output_schema}
    edits: list[dict[str, Any]] = [
        {
            "type": "compact_20260112",
            "trigger": {"type": "input_tokens", "value": settings.compaction_trigger_tokens},
        }
    ]
    betas = BETAS
    if clearing := settings.tool_result_clearing:
        edits.insert(
            0,
            {
                "type": "clear_tool_uses_20250919",
                "trigger": {"type": "input_tokens", "value": clearing.trigger_tokens},
                "keep": {"type": "tool_uses", "value": clearing.keep_tool_uses},
                "clear_at_least": {"type": "input_tokens", "value": clearing.clear_at_least_tokens},
            },
        )
        betas = [*BETAS, CONTEXT_MANAGEMENT_BETA]
    params: dict[str, Any] = {
        "model": settings.model,
        "max_tokens": settings.max_tokens,
        "betas": betas,
        "fallbacks": "default",
        "thinking": {"type": "adaptive"},
        "output_config": output_config,
        "system": [
            {
                "type": "text",
                "text": system,
                "cache_control": {"type": "ephemeral", "ttl": settings.system_cache_ttl},
            }
        ],
        "tools": tools,
        "messages": messages,
        "context_management": {"edits": edits},
    }
    if settings.cache_tail:
        params["cache_control"] = {"type": "ephemeral"}
    return params


def usage_and_cost(message: BetaMessage) -> tuple[dict[str, int], dict[str, float]]:
    """Token usage and USD cost of one call, every attempt included: `usage.iterations` lists the
    compaction step and any refusal-fallback hops, which the top-level usage leaves out."""
    usage: dict[str, Any] = message.usage.to_dict()
    iterations: list[dict[str, Any]] = usage.get("iterations") or [usage]

    totals = {"input": 0, "output": 0, "cache_read": 0, "cache_write_5m": 0, "cache_write_1h": 0}
    cost = 0.0
    for iteration in iterations:
        price = PRICES.get(str(iteration.get("model") or message.model), PRICES["claude-opus-5-5"])
        # Cache writes are split by TTL when the API reports the split; otherwise priced as 5m.
        creation: dict[str, int] = iteration.get("cache_creation") or {
            "ephemeral_5m_input_tokens": iteration.get("cache_creation_input_tokens") or 0
        }
        counts = {
            "input": iteration.get("input_tokens") or 0,
            "output": iteration.get("output_tokens") or 0,
            "cache_read": iteration.get("cache_read_input_tokens") or 0,
            "cache_write_5m": creation.get("ephemeral_5m_input_tokens") or 0,
            "cache_write_1h": creation.get("ephemeral_1h_input_tokens") or 0,
        }
        for key, count in counts.items():
            totals[key] += count
            cost += count * getattr(price, key) / MILLION

    server_tools: dict[str, int] = usage.get("server_tool_use") or {}
    searches = server_tools.get("web_search_requests") or 0
    totals["web_search_requests"] = searches
    cost += searches * WEB_SEARCH_PRICE_USD
    return totals, {"total": round(cost, 6)}


def _server_tool_name(block: dict[str, Any]) -> str:
    """A server tool call's name in the trace. Code that web search runs to filter its results is
    named for the web tool it calls, so a skim of the trace shows the search."""
    if block["name"] == "code_execution":
        code = str(block["input"].get("code", ""))
        for tool in ("web_search", "web_fetch"):
            if f"{tool}(" in code:
                return tool
    return block["name"]


def _server_tool_output(block: dict[str, Any]) -> tuple[Any, bool]:
    """A server tool result as traced, and whether it failed."""
    content = block.get("content")
    if isinstance(content, list):
        return [{"title": r.get("title"), "url": r.get("url")} for r in content], False
    if not isinstance(content, dict):
        return content, False
    if "error_code" in content:
        return content, True
    if "return_code" in content:
        traced = {key: content.get(key) for key in ("stdout", "stderr", "return_code")}
        return traced, content["return_code"] != 0
    if content.get("type") == "web_fetch_result":
        return {"url": content.get("url"), "retrieved_at": content.get("retrieved_at")}, False
    return content, False


_CLEARING_STEPS = {"clear_tool_uses_20250919": "clear_tool_results"}
"""Trace step names of the context edits the API reports applying."""


class _ServerSteps:
    """Traces each step the API runs inside a model call as its own step under the call: a server
    tool call (web search, web fetch, the code that filters their results) from its input to its
    result, and compaction with the summary it wrote."""

    def __init__(self) -> None:
        self._open: dict[str, Any] = {}

    def on_block(self, block: dict[str, Any]) -> None:
        """A content block the stream just finished."""
        if block["type"] == "server_tool_use":
            self._open[block["id"]] = get_client().start_observation(
                as_type="tool", name=_server_tool_name(block), input=block["input"]
            )
        elif block["type"].endswith("_tool_result") and block.get("tool_use_id") in self._open:
            step = self._open.pop(block["tool_use_id"])
            output, failed = _server_tool_output(block)
            step.update(output=output, level="WARNING" if failed else None)
            step.end()
        elif block["type"] == "compaction":
            get_client().create_event(name="compact", output=block.get("content"))

    def close(self) -> None:
        """Ends steps whose result never came, e.g. when the stream broke off."""
        for step in self._open.values():
            step.update(level="WARNING", status_message="No result")
            step.end()
        self._open.clear()


@observe(as_type="generation", capture_input=False, capture_output=False)
async def call_model(
    settings: ModelSettings,
    *,
    system: str,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    output_schema: dict[str, Any] | None,
    handler: StreamHandler,
) -> BetaMessage:
    """One streamed model call. Langfuse records its whole conversation (system prompt and every
    message) as the input, and the tools by name."""
    params = request_params(
        settings, system=system, messages=messages, tools=tools, output_schema=output_schema
    )
    first_output: datetime | None = None
    """When the model started writing (thinking included): Langfuse's time to first token."""
    steps = _ServerSteps()
    try:
        async with _client().beta.messages.stream(**params) as stream:
            async for event in stream:
                if first_output is None and event.type == "content_block_delta":
                    first_output = datetime.now(UTC)
                if event.type == "message_start":
                    await handler.on_message_start()
                elif event.type == "content_block_delta" and event.delta.type == "text_delta":
                    await handler.on_text(event.delta.text)
                elif event.type == "content_block_stop":
                    steps.on_block(stream.current_message_snapshot.content[event.index].to_dict())
            message = await stream.get_final_message()
            request_id = stream.request_id
    finally:
        steps.close()

    # Clearing is applied before the model runs and reported only with the final message.
    if message.context_management:
        for edit in message.context_management.applied_edits:
            get_client().create_event(
                name=_CLEARING_STEPS.get(edit.type, edit.type), output=edit.to_dict()
            )

    usage, cost = usage_and_cost(message)
    get_client().update_current_generation(
        model=message.model,
        completion_start_time=first_output,
        model_parameters={"effort": settings.effort, "max_tokens": settings.max_tokens},
        input=[{"role": "system", "content": system}, *messages],
        output=message.to_dict()["content"],
        usage_details=usage,
        cost_details=cost,
        metadata={
            "stop_reason": message.stop_reason,
            "request_id": request_id,
            "tools": [tool["name"] for tool in tools],
        },
    )
    return message

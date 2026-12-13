from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import pytest
from anthropic.types.beta import BetaMessage

from cherrytree_agent.advisor.config import ADVISOR
from cherrytree_agent.drafting.config import DRAFTING
from cherrytree_agent.llm import model
from cherrytree_agent.llm.model import request_params, usage_and_cost
from cherrytree_agent.tools.registry import definitions
from tests.helpers import RecordingHandler, message, text


def test_every_call_uses_the_designed_settings() -> None:
    params = request_params(
        ADVISOR.model,
        system="System prompt",
        messages=[],
        tools=definitions(ADVISOR.tools),
        output_schema=ADVISOR.output_schema,
    )
    assert params["model"] == "claude-opus-5-5"
    assert params["thinking"] == {"type": "adaptive"}
    assert params["output_config"]["effort"] == "medium"
    assert params["output_config"]["format"]["type"] == "json_schema"
    assert params["fallbacks"] == "default"
    assert set(params["betas"]) == {
        "compact-2026-01-12",
        "server-side-fallback-2026-07-01",
        "context-management-2025-06-27",
    }
    assert params["system"][0]["cache_control"] == {"type": "ephemeral", "ttl": "1h"}
    assert params["cache_control"] == {"type": "ephemeral"}
    assert params["context_management"]["edits"] == [
        {
            "type": "clear_tool_uses_20250919",
            "trigger": {"type": "input_tokens", "value": 200_000},
            "keep": {"type": "tool_uses", "value": 10},
            "clear_at_least": {"type": "input_tokens", "value": 50_000},
        },
        {"type": "compact_20260112", "trigger": {"type": "input_tokens", "value": 350_000}},
    ]
    assert "temperature" not in params


def test_only_agents_that_ask_for_it_clear_old_tool_results() -> None:
    params = request_params(
        DRAFTING.model, system="System prompt", messages=[], tools=[], output_schema=None
    )
    assert [edit["type"] for edit in params["context_management"]["edits"]] == ["compact_20260112"]
    assert "context-management-2025-06-27" not in params["betas"]


def test_the_advisor_message_keeps_the_streaming_order() -> None:
    schema = ADVISOR.output_schema
    assert schema is not None
    assert schema["required"] == ["greenHighlights", "followups", "message", "updates"]
    turn_message = schema["$defs"]["AdvisorMessage"]
    assert turn_message["required"] == [
        "type",
        "question",
        "followupId",
        "answer",
        "sources",
    ]
    assert turn_message["additionalProperties"] is False


def test_our_tools_are_strict_and_server_tools_are_declared_by_type() -> None:
    tools = {tool["name"]: tool for tool in definitions(ADVISOR.tools)}
    assert tools["web_search"]["type"] == "web_search_20260318"
    assert tools["web_fetch"]["type"] == "web_fetch_20260209"
    for name in ("read_project", "search_rag"):
        assert tools[name]["strict"] is True
        assert tools[name]["input_schema"]["additionalProperties"] is False


def test_cost_counts_every_attempt_cache_write_ttl_and_search() -> None:
    usage = {
        "input_tokens": 1_000,
        "output_tokens": 100,
        "server_tool_use": {"web_search_requests": 2, "web_fetch_requests": 1},
        "iterations": [
            {
                "type": "compaction",
                "input_tokens": 1_000_000,
                "output_tokens": 1_000,
                "cache_read_input_tokens": 0,
                "cache_creation_input_tokens": 0,
            },
            {
                "type": "message",
                "model": "claude-opus-5-5",
                "input_tokens": 1_000,
                "output_tokens": 100,
                "cache_read_input_tokens": 100_000,
                "cache_creation_input_tokens": 30_000,
                "cache_creation": {
                    "ephemeral_5m_input_tokens": 10_000,
                    "ephemeral_1h_input_tokens": 20_000,
                },
            },
        ],
    }
    result: BetaMessage = message(text("{}"), usage=usage)
    tokens, cost = usage_and_cost(result)
    assert tokens == {
        "input": 1_001_000,
        "output": 1_100,
        "cache_read": 100_000,
        "cache_write_5m": 10_000,
        "cache_write_1h": 20_000,
        "web_search_requests": 2,
    }
    expected = (
        1_001_000 * 4 + 1_100 * 20 + 100_000 * 0.2 + 10_000 * 5 + 20_000 * 8
    ) / 1_000_000 + 2 * 0.01
    assert cost == {"total": round(expected, 6)}


class _FakeStream:
    """Stands in for the SDK's beta message stream: events, then the accumulated message."""

    request_id = "req_1"

    def __init__(self, events: list[Any], final: BetaMessage) -> None:
        self.events = events
        self.final = final
        self.params: dict[str, Any] = {}

    async def __aenter__(self) -> "_FakeStream":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    def __aiter__(self) -> AsyncIterator[Any]:
        async def events() -> AsyncIterator[Any]:
            for event in self.events:
                yield event

        return events()

    async def get_final_message(self) -> BetaMessage:
        return self.final

    @property
    def current_message_snapshot(self) -> BetaMessage:
        return self.final


async def test_call_model_streams_text_to_the_handler(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    final = message(text('{"a": 1}'))

    def delta(index: int, **fields: str) -> SimpleNamespace:
        return SimpleNamespace(
            type="content_block_delta", index=index, delta=SimpleNamespace(**fields)
        )

    events = [
        SimpleNamespace(type="message_start"),
        delta(0, type="text_delta", text='{"a"'),
        delta(1, type="input_json_delta", partial_json='{"query": "x"}'),
        delta(0, type="text_delta", text=": 1}"),
    ]
    stream = _FakeStream(events, final)

    def open_stream(**params: Any) -> _FakeStream:
        stream.params = params
        return stream

    client = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(stream=open_stream)))
    monkeypatch.setattr(model, "_client", lambda: client)
    handler = RecordingHandler()

    result = await model.call_model(
        ADVISOR.model, system="S", messages=[], tools=[], output_schema=None, handler=handler
    )

    assert result is final
    assert handler.starts == 1
    assert handler.text == '{"a": 1}'
    assert stream.params["model"] == "claude-opus-5-5"


class _RecordingLangfuse:
    """Records the steps `call_model` traces, in place of the Langfuse client."""

    def __init__(self) -> None:
        self.steps: list[dict[str, Any]] = []

    def start_observation(self, *, as_type: str, name: str, input: Any) -> SimpleNamespace:
        step: dict[str, Any] = {"as_type": as_type, "name": name, "input": input, "ended": False}
        self.steps.append(step)
        return SimpleNamespace(
            update=lambda **fields: step.update(fields),
            end=lambda: step.update(ended=True),
        )

    def create_event(self, *, name: str, output: Any) -> None:
        self.steps.append({"as_type": "event", "name": name, "output": output})

    def update_current_generation(self, **_: Any) -> None:
        pass


async def test_each_server_tool_call_is_its_own_step(monkeypatch: pytest.MonkeyPatch) -> None:
    search_code = 'r = await web_search({"query": "LegalZoom order status"})'
    final = message(
        {
            "type": "server_tool_use",
            "id": "s1",
            "name": "code_execution",
            "input": {"code": search_code},
        },
        {
            "type": "code_execution_tool_result",
            "tool_use_id": "s1",
            "content": {
                "type": "code_execution_result",
                "stdout": "",
                "stderr": "AttributeError",
                "return_code": 1,
                "content": [],
            },
        },
        {
            "type": "server_tool_use",
            "id": "s2",
            "name": "web_fetch",
            "input": {"url": "https://a.example/"},
        },
        {
            "type": "web_fetch_tool_result",
            "tool_use_id": "s2",
            "content": {
                "type": "web_fetch_result",
                "url": "https://a.example/",
                "retrieved_at": "2026-12-08T20:00:00Z",
                "content": {
                    "type": "document",
                    "source": {"type": "text", "media_type": "text/plain", "data": "Hi"},
                    "title": "A",
                },
            },
        },
        text("{}"),
    )
    events = [SimpleNamespace(type="content_block_stop", index=i) for i in range(5)]
    stream = _FakeStream(events, final)
    client = SimpleNamespace(
        beta=SimpleNamespace(messages=SimpleNamespace(stream=lambda **_: stream))
    )
    monkeypatch.setattr(model, "_client", lambda: client)
    langfuse = _RecordingLangfuse()
    monkeypatch.setattr(model, "get_client", lambda: langfuse)

    await model.call_model(
        ADVISOR.model,
        system="S",
        messages=[],
        tools=[],
        output_schema=None,
        handler=RecordingHandler(),
    )

    search, fetch = langfuse.steps
    assert (search["name"], search["level"], search["ended"]) == ("web_search", "WARNING", True)
    assert search["output"] == {"stdout": "", "stderr": "AttributeError", "return_code": 1}
    assert (fetch["name"], fetch["level"], fetch["ended"]) == ("web_fetch", None, True)
    assert fetch["output"] == {"url": "https://a.example/", "retrieved_at": "2026-12-08T20:00:00Z"}


async def test_compaction_and_clearing_are_their_own_steps(monkeypatch: pytest.MonkeyPatch) -> None:
    cleared = {
        "type": "clear_tool_uses_20250919",
        "cleared_tool_uses": 4,
        "cleared_input_tokens": 61_000,
    }
    final = message(
        {"type": "compaction", "content": "Summary of the interview so far."},
        text("{}"),
        context_management={"applied_edits": [cleared]},
    )
    events = [SimpleNamespace(type="content_block_stop", index=i) for i in range(2)]
    stream = _FakeStream(events, final)
    client = SimpleNamespace(
        beta=SimpleNamespace(messages=SimpleNamespace(stream=lambda **_: stream))
    )
    monkeypatch.setattr(model, "_client", lambda: client)
    langfuse = _RecordingLangfuse()
    monkeypatch.setattr(model, "get_client", lambda: langfuse)

    await model.call_model(
        ADVISOR.model,
        system="S",
        messages=[],
        tools=[],
        output_schema=None,
        handler=RecordingHandler(),
    )

    assert langfuse.steps == [
        {"as_type": "event", "name": "compact", "output": "Summary of the interview so far."},
        {"as_type": "event", "name": "clear_tool_results", "output": cleared},
    ]

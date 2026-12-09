"""The Advisor Agent's configuration: its prompt with the interview's guides, tools and output
schema, the cached prefix every turn reads."""

from anthropic import transform_schema

from cherrytree_agent.advisor.interview import render_guides
from cherrytree_agent.contracts.models import AdvisorOutput
from cherrytree_agent.llm.config import AgentConfig, ModelSettings, ToolResultClearing

ADVISOR = AgentConfig(
    name="advisor",
    prompt_file="advisor.md",
    prompt_appendix=render_guides(),
    model=ModelSettings(
        model="claude-opus-5-5",
        effort="medium",
        # The interview runs for dozens of turns; what a search found lives on in the answers.
        # Cached history is cheap to re-read and costly to rewrite, so clear rarely and a lot,
        # well before compaction.
        tool_result_clearing=ToolResultClearing(
            trigger_tokens=200_000, keep_tool_uses=10, clear_at_least_tokens=50_000
        ),
    ),
    tools=("read_project", "search_rag", "web_search", "web_fetch"),
    output_schema=transform_schema(AdvisorOutput),
)

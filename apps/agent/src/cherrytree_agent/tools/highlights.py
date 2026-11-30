"""Advisor tool: green highlights on settled facts in the reply. Refused in a btw."""

from pydantic import BaseModel, ConfigDict, Field

from cherrytree_agent.advisor.working_state import (
    AdvisorWorkingState,
    ChecklistError,
)
from cherrytree_agent.tools.context import ToolContext, ToolError


def _advisor_state(context: ToolContext) -> AdvisorWorkingState:
    if context.advisor is None:
        raise ToolError("Highlights are only available during the Advisor interview.")
    return context.advisor


class AddGreenHighlightsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quotes: list[str] = Field(
        description="The words that carry each settled fact, quoted exactly, without the words "
        "around them. Add words only if a quote appears more than once."
    )


ADD_GREEN_HIGHLIGHTS_DESCRIPTION = """\
Highlight settled facts in the user's latest reply. A quote that is not in the reply, or appears \
more than once, is not added; the result says which, so you can quote it again."""


async def add_green_highlights(context: ToolContext, request: AddGreenHighlightsInput) -> str:
    state = _advisor_state(context)
    before = len(state.green_highlights)
    rejected: list[str] = []
    for quote in request.quotes:
        try:
            state.add_green_highlight(quote)
        except ChecklistError as error:
            rejected.append(str(error))
    added = len(state.green_highlights) - before
    if added == 0 and rejected:
        raise ToolError("Nothing was added. " + " ".join(rejected))
    return " ".join([f"Added {added}.", *(f"Not added: {reason}" for reason in rejected)])

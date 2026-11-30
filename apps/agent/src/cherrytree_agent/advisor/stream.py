"""Turns what the Advisor writes into UI events as it is generated.

- Red highlights: each `add_followup` update in the output is sent once its quote is complete and
  found once in a reply on the screen, checked as applying it will check it. Output that is not
  applied (an earlier call's text, or output sent back to be rewritten) withdraws them.
- Green highlights: the highlight tool streams its input (eager input streaming); each quote is
  sent once it is complete and found once in the reply.
- The message: its `answer` (a btw: its `text`) streams as deltas. The rest is sent only with the
  saved turn.
"""

import asyncio
from typing import Any

from pydantic_core import from_json

from cherrytree_agent.advisor.working_state import AdvisorWorkingState, ChecklistError
from cherrytree_agent.contracts.models import (
    AdvisorAnswerDeltaEvent,
    AdvisorGreenHighlightEvent,
    AdvisorRedHighlightEvent,
    AdvisorStreamEvent,
    AdvisorWithdrawRedHighlightsEvent,
    Highlight,
)


def _partial(text: str, *, trailing_strings: bool = False) -> Any:
    """The JSON written so far. Without `trailing_strings`, an unfinished string is left out, so
    every string returned is complete."""
    try:
        return from_json(text, allow_partial="trailing-strings" if trailing_strings else True)
    except ValueError:
        return None


class AdvisorStreamParser:
    """A `StreamHandler` that puts events on `events` for one Advisor run."""

    def __init__(
        self, events: asyncio.Queue[AdvisorStreamEvent | None], state: AdvisorWorkingState
    ) -> None:
        self.events = events
        self.state = state
        self.stream_answer = True
        """Off once the output is being rewritten: the saved message replaces what streamed."""
        self._green_sent: list[Highlight] = []
        self._red_sent: list[str] = []
        """Follow-up ids whose red highlight was sent from the current call's output."""
        self._text = ""
        self._answer_sent = ""

    async def on_message_start(self) -> None:
        # Only the final call's output is applied; what an earlier call wrote is not it.
        await self._withdraw_red()
        self._text = ""
        self._answer_sent = ""

    async def on_text(self, text: str) -> None:
        self._text += text
        if self.state.kind == "turn":
            output = _partial(self._text)
            if isinstance(output, dict):
                await self._send_red(output.get("updates"))
        if not self.stream_answer:
            return
        partial = _partial(self._text, trailing_strings=True)
        message = partial.get("message") if isinstance(partial, dict) else None
        if not isinstance(message, dict):
            return
        answer = message.get("text" if message.get("type") == "answer" else "answer")
        if isinstance(answer, str) and answer.startswith(self._answer_sent):
            delta = answer[len(self._answer_sent) :]
            if delta:
                self._answer_sent = answer
                await self.events.put(AdvisorAnswerDeltaEvent(type="answer_delta", text=delta))

    async def on_tool_input(self, tool_use_id: str, name: str, partial_json: str) -> None:
        if self.state.kind == "btw" or name != "add_green_highlights":
            return
        tool_input = _partial(partial_json)
        if isinstance(tool_input, dict):
            await self._send_green(tool_input.get("quotes"))

    async def _send_green(self, quotes: object) -> None:
        if not isinstance(quotes, list):
            return
        reply = self.state.replies[self.state.index]
        for quote in quotes:
            if not isinstance(quote, str) or not quote.strip():
                continue
            start = reply.find(quote)
            if start == -1 or reply.find(quote, start + 1) != -1:
                continue
            highlight = Highlight(text=quote, start=start, end=start + len(quote))
            if highlight not in self._green_sent:
                self._green_sent.append(highlight)
                await self.events.put(
                    AdvisorGreenHighlightEvent(type="green_highlight", highlight=highlight)
                )

    async def _send_red(self, updates: object) -> None:
        if not isinstance(updates, list):
            return
        for update in updates:
            if not isinstance(update, dict) or update.get("op") != "add_followup":
                continue
            followup_id, quote = update.get("id"), update.get("highlight")
            if not (isinstance(followup_id, str) and isinstance(quote, str)):
                continue
            if followup_id in self._red_sent:
                continue
            try:
                highlight = self.state.followup_highlight(quote)
            except ChecklistError:
                continue
            self._red_sent.append(followup_id)
            await self.events.put(
                AdvisorRedHighlightEvent(
                    type="red_highlight", followup_id=followup_id, highlight=highlight
                )
            )

    async def _withdraw_red(self) -> None:
        if self._red_sent:
            await self.events.put(
                AdvisorWithdrawRedHighlightsEvent(
                    type="withdraw_red_highlights", followup_ids=self._red_sent
                )
            )
            self._red_sent = []

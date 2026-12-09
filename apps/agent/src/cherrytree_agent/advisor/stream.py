"""Turns what the Advisor writes into UI events as it is generated, in the order the output is
written: highlights, then the message, then the checklist updates the user doesn't see.

- Highlights: each quote in `greenHighlights`, and each new follow-up's, is sent once it is complete
  and found where applying the output will look for it: a green one once in the reply, a red one
  once in a reply on the screen.
- The message: its `answer` streams as deltas. The whole message is sent once it is written (the
  updates have begun), if the follow-up it asks is one the output added or one open on the screen,
  so the question shows before the updates and the save.
- Output that is not applied (an earlier call's text, or output sent back to be rewritten)
  withdraws the highlights, answer and message sent from it.
"""

import asyncio
from typing import Any

from pydantic import ValidationError
from pydantic_core import from_json

from cherrytree_agent.advisor.working_state import AdvisorWorkingState, ChecklistError
from cherrytree_agent.contracts.models import (
    AdvisorAnswerDeltaEvent,
    AdvisorGreenHighlightEvent,
    AdvisorMessage,
    AdvisorMessageEvent,
    AdvisorRedHighlightEvent,
    AdvisorStreamEvent,
    AdvisorWithdrawEvent,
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
        self.stream_message = True
        """Off once the output is being rewritten: the saved message replaces what streamed."""
        self._green_sent: list[Highlight] = []
        self._red_sent: list[str] = []
        """The highlights sent from the current call's output; red ones by follow-up id."""
        self._message_checked = False
        self._message_sent = False
        self._text = ""
        self._answer_sent = ""

    async def on_message_start(self) -> None:
        # Only the final call's output is applied; what an earlier call wrote is not it.
        await self._withdraw()
        self._text = ""

    async def on_text(self, text: str) -> None:
        self._text += text
        output = _partial(self._text)
        if isinstance(output, dict):
            await self._send_green(output.get("greenHighlights"))
            await self._send_red(output.get("followups"))
            if self.stream_message and "updates" in output:
                await self._send_message(output)
        if self.stream_message:
            await self._send_answer()

    async def _send_answer(self) -> None:
        partial = _partial(self._text, trailing_strings=True)
        message = partial.get("message") if isinstance(partial, dict) else None
        if not isinstance(message, dict):
            return
        answer = message.get("answer")
        if isinstance(answer, str) and answer.startswith(self._answer_sent):
            delta = answer[len(self._answer_sent) :]
            if delta:
                self._answer_sent = answer
                await self.events.put(AdvisorAnswerDeltaEvent(type="answer_delta", text=delta))

    async def _send_green(self, quotes: object) -> None:
        if not isinstance(quotes, list):
            return
        for quote in quotes:
            if not isinstance(quote, str):
                continue
            try:
                highlight = self.state.green_highlight(quote)
            except ChecklistError:
                continue
            if highlight not in self._green_sent:
                self._green_sent.append(highlight)
                await self.events.put(
                    AdvisorGreenHighlightEvent(type="green_highlight", highlight=highlight)
                )

    async def _send_red(self, followups: object) -> None:
        if not isinstance(followups, list):
            return
        for followup in followups:
            if not isinstance(followup, dict):
                continue
            followup_id, quote = followup.get("id"), followup.get("highlight")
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

    async def _send_message(self, output: dict[str, Any]) -> None:
        """The turn's message, once, if it asks something the user can be shown."""
        if self._message_checked:
            return
        self._message_checked = True
        try:
            message = AdvisorMessage.model_validate(output.get("message"))
        except ValidationError:
            return
        followup_text = None
        if message.type == "followup":
            added = [f for f in output.get("followups") or [] if isinstance(f, dict)]
            followup_text = next(
                (f.get("text") for f in added if f.get("id") == message.followup_id), None
            ) or self.state.open_followup_text(message.followup_id)
            if not followup_text:
                return
        elif message.type != "interview_complete" and not (message.question or "").strip():
            return
        self._message_sent = True
        await self.events.put(
            AdvisorMessageEvent(type="message", message=message, followup_text=followup_text)
        )

    async def _withdraw(self) -> None:
        if self._green_sent or self._red_sent or self._answer_sent or self._message_sent:
            await self.events.put(AdvisorWithdrawEvent(type="withdraw"))
        self._green_sent = []
        self._red_sent = []
        self._answer_sent = ""
        self._message_checked = False
        self._message_sent = False

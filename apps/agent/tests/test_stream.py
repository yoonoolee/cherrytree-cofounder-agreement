import asyncio
from typing import Any

from cherrytree_agent.advisor.interview import initial_state
from cherrytree_agent.advisor.stream import AdvisorStreamParser
from cherrytree_agent.advisor.working_state import AdvisorWorkingState
from cherrytree_agent.contracts.models import AdvisorStreamEvent
from tests.helpers import advisor_json, new_followup, status_update

REPLY = "we met at a park in middle school, around 15 years ago"


def parser() -> tuple[AdvisorStreamParser, asyncio.Queue[Any]]:
    events: asyncio.Queue[AdvisorStreamEvent | None] = asyncio.Queue()
    state = AdvisorWorkingState.start(initial_state(), index=1, replies={1: REPLY})
    return AdvisorStreamParser(events, state), events


def drain(events: asyncio.Queue[Any]) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    while not events.empty():
        collected.append(events.get_nowait().model_dump(by_alias=True))
    return collected


async def write_text(handler: AdvisorStreamParser, *texts: str, chunk: int = 5) -> None:
    for text in texts:
        await handler.on_message_start()
        for start in range(0, len(text), chunk):
            await handler.on_text(text[start : start + chunk])


async def test_the_answer_streams_as_deltas() -> None:
    handler, events = parser()
    answer = 'Most founders vest over four years with a one-year "cliff".'
    await write_text(handler, advisor_json("f_vest", answer=answer))
    deltas = [e["text"] for e in drain(events) if e["type"] == "answer_delta"]
    assert len(deltas) > 1
    assert "".join(deltas) == answer


async def test_text_from_an_earlier_call_is_dropped() -> None:
    handler, events = parser()
    await write_text(handler, "not json at all", advisor_json("f_x", answer="Yes, that is common."))
    deltas = [e["text"] for e in drain(events) if e["type"] == "answer_delta"]
    assert "".join(deltas) == "Yes, that is common."


async def test_green_highlights_stream_once_each_when_complete_and_found_once() -> None:
    handler, events = parser()
    quotes = ["middle school", "a", "on a boat", "middle school", "around 15 years ago"]
    await write_text(handler, advisor_json(green=quotes))
    assert [e for e in drain(events) if e["type"] == "green_highlight"] == [
        {"type": "green_highlight", "highlight": {"text": "middle school", "start": 20, "end": 33}},
        {
            "type": "green_highlight",
            "highlight": {"text": "around 15 years ago", "start": 35, "end": 54},
        },
    ]


async def test_red_highlights_stream_from_the_output_and_output_not_applied_withdraws_all() -> None:
    handler, events = parser()
    followups = [
        new_followup("f_park", "at a park"),
        new_followup("f_gap", None),
        new_followup("f_bad", "not in the reply"),
    ]
    output = advisor_json(
        "f_gap",
        followups=followups,
        updates=[status_update("company_2", "skipped")],
        green=["middle school"],
    )
    await write_text(handler, output)
    assert drain(events)[:2] == [
        {"type": "green_highlight", "highlight": {"text": "middle school", "start": 20, "end": 33}},
        {
            "type": "red_highlight",
            "followupId": "f_park",
            "highlight": {"turn": 1, "text": "at a park", "start": 7, "end": 16},
        },
    ]

    # Sent back to be rewritten: the next call starts by withdrawing them.
    await handler.on_message_start()
    assert drain(events) == [{"type": "withdraw"}]


async def test_the_message_is_sent_once_written_with_the_follow_up_it_asks() -> None:
    handler, events = parser()
    output = advisor_json(
        "f_where",
        answer="Many start that way.",
        followups=[new_followup("f_where", "at a park", "Which park was it?")],
        updates=[status_update("company_2", "skipped")],
    )
    # Cut before the updates are written: the message is already out.
    await write_text(handler, output[: output.index('"updates"') + len('"updates": [')])
    [message] = [e for e in drain(events) if e["type"] == "message"]
    assert message["followupText"] == "Which park was it?"
    assert message["message"]["answer"] == "Many start that way."


async def test_a_message_that_asks_nothing_on_screen_is_not_sent_early() -> None:
    handler, events = parser()
    await write_text(handler, advisor_json("f_unknown"), advisor_json(type="next_question"))
    assert [e["type"] for e in drain(events) if e["type"] == "message"] == []


async def test_a_rewritten_output_withdraws_the_answer_and_message_and_sends_no_new_ones() -> None:
    handler, events = parser()
    await write_text(handler, advisor_json(question="Are you incorporated?", answer="Yes."))
    assert [e["type"] for e in drain(events)] == ["answer_delta", "message"]
    handler.stream_message = False
    await write_text(handler, advisor_json(question="Where are you incorporated?", answer="No."))
    assert drain(events) == [{"type": "withdraw"}]

"""One Advisor turn: the user's reply to the question on screen → the Advisor (looking things up
with tools when it needs to) → its output: highlights, follow-ups, a message saying what to ask
next, and checklist updates, saved together or not at all.

The prompt is rebuilt from Firestore every run (system prompt, full transcript, new input with the
current checklist and screen), so the service is stateless and a session resumes wherever it was
left. Every input carries the user's date, so the Advisor can place relative dates and see time pass
between replies. The first input carries the user's name, saved with it. Only the new input carries
the checklist and screen: the transcript saves it without them, so the history holds no stale
copies and stays the same, cacheable prefix from run to run.
"""

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from google.cloud.firestore import AsyncClient, AsyncTransaction, FieldFilter, async_transactional
from langfuse import get_client, observe, propagate_attributes
from pydantic import ValidationError

from cherrytree_agent.advisor.config import ADVISOR
from cherrytree_agent.advisor.stream import AdvisorStreamParser
from cherrytree_agent.advisor.working_state import (
    AdvisorWorkingState,
    MessageError,
    render_checklist,
    render_screen,
)
from cherrytree_agent.auth import Caller
from cherrytree_agent.contracts.models import (
    AdvisorDoneEvent,
    AdvisorErrorEvent,
    AdvisorMessage,
    AdvisorOutput,
    AdvisorState,
    AdvisorStreamEvent,
    AdvisorTurn,
    Project,
    TranscriptEntry,
    UserDoc,
)
from cherrytree_agent.firebase import (
    advisor_state_ref,
    project_ref,
    read,
    to_firestore,
    transcript_ref,
    turn_ref,
    user_ref,
)
from cherrytree_agent.llm.loop import AgentRun, CallModel, RefusalError, run_agent
from cherrytree_agent.tools.context import ToolContext

logger = logging.getLogger(__name__)

TRANSCRIPT_ENTRY_MAX_BYTES = 900_000
"""Below Firestore's 1 MiB document limit, with room for the other fields."""

MESSAGE_RETRIES = 2
"""Times the model may rewrite output that does not fit the interview."""


class StaleTurnError(Exception):
    """Another turn was saved after this one started, the session never started, the
    interview is over, or drafting started, which closes the Advisor."""


def local_date(time_zone: str) -> date:
    """Today in an IANA time zone. ValueError if the zone is unknown."""
    try:
        return datetime.now(ZoneInfo(time_zone)).date()
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValueError(f"Unknown time zone: {time_zone}") from error


@dataclass(frozen=True)
class RunRequest:
    """A run that can start: checked before the stream opens (`open_run`)."""

    caller: Caller
    index: int
    reply: str
    today: date
    """The user's date, in their time zone."""
    state: AdvisorState


@dataclass(frozen=True)
class PreparedRun(RunRequest):
    """A run with its context loaded (`load_context`), inside the run's trace."""

    user_name: str | None
    """The user's name, if their profile has one."""
    screen: str
    """The id of the screen the reply was sent from."""
    replies: dict[int, str]
    """The replies already on that screen, by turn index."""
    history: list[dict[str, Any]]
    """Every earlier turn's messages, replayed exactly as saved."""


async def _check_open(
    db: AsyncClient, project_id: str, index: int, transaction: AsyncTransaction | None = None
) -> AdvisorState:
    """The Advisor state, if a run at `index` can still be saved."""
    project = await read(project_ref(db, project_id), Project, transaction)
    state = await read(advisor_state_ref(db, project_id), AdvisorState, transaction)
    if project is None or project.draft_status is not None:
        raise StaleTurnError
    if state is None or state.turn_count != index:
        raise StaleTurnError
    return state


async def open_run(
    db: AsyncClient, caller: Caller, reply: str, index: int, today: date
) -> RunRequest:
    state = await _check_open(db, caller.project_id, index)
    if state.complete:
        raise StaleTurnError
    return RunRequest(caller=caller, index=index, reply=reply, today=today, state=state)


@observe(name="load_context", capture_input=False, capture_output=False)
async def load_context(db: AsyncClient, request: RunRequest) -> PreparedRun:
    """The user's name, the conversation so far and the replies on the screen, from Firestore."""
    user = await read(user_ref(db, request.caller.uid), UserDoc)
    name = " ".join(part for part in (user.first_name, user.last_name) if part) if user else ""
    screen = request.state.screens[-1].id
    project = project_ref(db, request.caller.project_id)
    history: list[dict[str, Any]] = []
    entries = 0
    async for snapshot in project.collection("transcript").order_by("index").stream():
        history.extend(json.loads(TranscriptEntry.model_validate(snapshot.to_dict()).messages))
        entries += 1
    replies: dict[int, str] = {}
    on_screen = project.collection("turns").where(filter=FieldFilter("screen", "==", screen))
    async for snapshot in on_screen.stream():
        turn = AdvisorTurn.model_validate(snapshot.to_dict())
        replies[turn.index] = turn.reply
    get_client().update_current_span(
        output={
            "transcript_entries": entries,
            "history_messages": len(history),
            "screen": screen,
            "replies_on_screen": len(replies),
        }
    )
    return PreparedRun(
        caller=request.caller,
        index=request.index,
        reply=request.reply,
        today=request.today,
        state=request.state,
        user_name=name or None,
        screen=screen,
        replies=replies,
        history=history,
    )


def user_message(run: PreparedRun, *, current_state: bool) -> dict[str, Any]:
    """The run's input: the reply, led by the user's date and, in the first input, their name. With
    `current_state`, as sent: then the checklist and screen as they stand. Without, as saved in the
    transcript."""
    content = [{"type": "text", "text": run.reply}]
    if current_state:
        checklist = render_checklist(run.state.sections)
        screen = render_screen(run.state.screens[-1])
        state = f"<checklist>\n{checklist}\n</checklist>\n<screen>\n{screen}\n</screen>"
        content.insert(0, {"type": "text", "text": state})
    today = run.today
    lead = f"<date>{today:%A, %B} {today.day}, {today.year}</date>"
    if run.index == 0 and run.user_name:
        lead += f"\n<user>{run.user_name}</user>"
    content.insert(0, {"type": "text", "text": lead})
    return {"role": "user", "content": content}


def _cached_history(run: PreparedRun) -> list[dict[str, Any]]:
    """The saved history with a cache breakpoint on its last block, so the next run reads it from
    the cache although this run's input is sent with the current state."""
    if not run.history:
        return []
    *earlier, last = run.history
    *blocks, final = last["content"]
    cache = {"type": "ephemeral", "ttl": ADVISOR.model.prefix_cache_ttl}
    return [*earlier, {**last, "content": [*blocks, {**final, "cache_control": cache}]}]


def apply_output(state: AdvisorWorkingState, text: str) -> AdvisorOutput:
    """The run's output, checked against the interview and applied to it: the green highlights,
    the follow-ups and checklist updates, then the message. If any of them does not fit, none of it
    applies. Returns it with the message as saved."""
    try:
        output = AdvisorOutput.model_validate_json(text)
    except ValidationError as error:
        raise MessageError(f"The output does not match the format: {error}") from error
    before = state.snapshot()
    try:
        state.add_green_highlights(output.green_highlights)
        state.apply_followups(output.followups)
        state.apply_updates(output.updates)
        return output.model_copy(update={"message": state.apply_message(output.message)})
    except MessageError:
        state.restore(before)
        raise


def _build_input(run: PreparedRun) -> dict[str, Any]:
    """The run's input as sent, traced so the trace shows exactly what the model was given."""
    with get_client().start_as_current_observation(as_type="span", name="build_input") as span:
        message = user_message(run, current_state=True)
        span.update(output=message["content"])
    return message


def _apply_traced(state: AdvisorWorkingState, text: str) -> AdvisorOutput:
    """`apply_output`, traced: what applied, or why none of it did."""
    with get_client().start_as_current_observation(as_type="span", name="apply_output") as span:
        try:
            output = apply_output(state, text)
        except MessageError as error:
            span.update(level="WARNING", status_message=str(error))
            raise
        span.update(
            output={
                "greenHighlights": [highlight.text for highlight in state.green_highlights],
                "followups": [followup.id for followup in output.followups],
                "updates": [f"{update.op} {update.id}" for update in output.updates],
                "message": output.message.type,
            }
        )
    return output


async def _run_until_valid(
    db: AsyncClient,
    run: PreparedRun,
    state: AdvisorWorkingState,
    parser: AdvisorStreamParser,
    call: CallModel,
) -> tuple[AdvisorOutput, list[dict[str, Any]]]:
    """Runs the Advisor; output that does not fit is sent back to be rewritten."""
    context = ToolContext(db=db, project_id=run.caller.project_id, advisor=state)
    history = _cached_history(run)
    messages: list[dict[str, Any]] = []
    new_messages = [_build_input(run)]
    for attempt in range(MESSAGE_RETRIES + 1):
        result: AgentRun = await run_agent(
            ADVISOR,
            history=[*history, *messages],
            new_messages=new_messages,
            context=context,
            handler=parser,
            call=call,
        )
        messages.extend(result.messages)
        try:
            output = _apply_traced(state, result.text)
        except MessageError as error:
            if attempt == MESSAGE_RETRIES:
                raise
            logger.warning(
                "Advisor output rewritten",
                extra={
                    "event": "advisor_output_rejected",
                    "project_id": run.caller.project_id,
                    "turn_index": run.index,
                    "reason": str(error),
                },
            )
            parser.stream_message = False
            new_messages = [
                {
                    "role": "user",
                    "content": f"Nothing in your response was applied: {error} Write the whole "
                    "response again.",
                }
            ]
            continue
        return output, messages
    raise AssertionError("unreachable")


@observe(name="save", capture_input=False, capture_output=False)
async def _save(
    db: AsyncClient,
    run: PreparedRun,
    state: AdvisorWorkingState,
    message: AdvisorMessage,
    transcript: str,
    trace_id: str | None,
) -> None:
    project_id = run.caller.project_id
    state_ref = advisor_state_ref(db, project_id)
    now = datetime.now(UTC)
    turn = AdvisorTurn(
        index=run.index,
        uid=run.caller.uid,
        screen=run.screen,
        trace_id=trace_id,
        created_at=now,
        reply=run.reply,
        green_highlights=state.green_highlights,
        message=message,
    )

    @async_transactional
    async def save(transaction: AsyncTransaction) -> None:
        # Read in the transaction, so starting the draft meanwhile makes this save fail.
        await _check_open(db, project_id, run.index, transaction)
        transaction.create(turn_ref(db, project_id, run.index), to_firestore(turn))
        transaction.create(
            transcript_ref(db, project_id, run.index),
            to_firestore(TranscriptEntry(index=run.index, messages=transcript, created_at=now)),
        )
        transaction.set(
            state_ref,
            to_firestore(
                AdvisorState(
                    sections=state.sections,
                    screens=state.screens,
                    complete=state.complete,
                    turn_count=run.index + 1,
                    updated_at=now,
                )
            ),
        )
        # The dashboard shows when the agreement was last worked on.
        transaction.update(project_ref(db, project_id), {"lastUpdated": now})

    await save(db.transaction())
    get_client().update_current_span(
        output={
            "turn_index": run.index,
            "transcript_bytes": len(transcript.encode()),
            "followups_on_screen": len(state.screen.followups),
            "complete": state.complete,
        }
    )


@observe(name="advisor_run", capture_input=False, capture_output=False)
async def _run_and_save(
    db: AsyncClient,
    request: RunRequest,
    events: asyncio.Queue[AdvisorStreamEvent | None],
    call: CallModel,
) -> AdvisorDoneEvent:
    screen = request.state.screens[-1]
    get_client().update_current_span(
        input={"reply": request.reply},
        metadata={"turn_index": request.index, "screen": screen.id, "section": screen.section},
    )
    run = await load_context(db, request)
    replies = {**run.replies, run.index: run.reply}
    state = AdvisorWorkingState.start(run.state, index=run.index, replies=replies)
    parser = AdvisorStreamParser(events, state)
    output, messages = await _run_until_valid(db, run, state, parser, call)
    saved = [user_message(run, current_state=False), *messages[1:]]
    transcript = json.dumps(saved, ensure_ascii=False)
    if len(transcript.encode()) > TRANSCRIPT_ENTRY_MAX_BYTES:
        raise ValueError(f"Run transcript is {len(transcript.encode())} bytes, over the limit")

    await _save(db, run, state, output.message, transcript, get_client().get_current_trace_id())
    get_client().update_current_span(output=output.model_dump())
    return AdvisorDoneEvent(type="done", index=run.index, message=output.message)


async def _run(
    db: AsyncClient,
    run: RunRequest,
    events: asyncio.Queue[AdvisorStreamEvent | None],
    call: CallModel,
) -> None:
    """Puts the run's events on `events`, ending with a done event or `error`, then `None`."""
    log = {"project_id": run.caller.project_id, "turn_index": run.index}
    try:
        with propagate_attributes(
            session_id=run.caller.project_id,
            user_id=run.caller.uid,
            metadata={"prompt": ADVISOR.prompt_version},
            tags=[ADVISOR.name],
        ):
            await events.put(await _run_and_save(db, run, events, call))
    except StaleTurnError:
        await events.put(AdvisorErrorEvent(type="error", code="stale"))
    except RefusalError as error:
        logger.error(
            "Advisor run refused",
            extra={"event": "agent_refusal", "category": error.category, **log},
        )
        await events.put(AdvisorErrorEvent(type="error", code="refusal"))
    except Exception:
        # The boundary of the run: any failure is logged (and alerted on) and saves nothing.
        logger.exception("Advisor run failed", extra={"event": "agent_turn_failed", **log})
        await events.put(AdvisorErrorEvent(type="error", code="temporary"))
    finally:
        await events.put(None)


async def advisor_run_events(
    db: AsyncClient, run: RunRequest, call: CallModel
) -> AsyncIterator[AdvisorStreamEvent]:
    """The run's events as they happen. If the client goes away, the run is cancelled and
    nothing is saved."""
    events: asyncio.Queue[AdvisorStreamEvent | None] = asyncio.Queue()
    task = asyncio.create_task(_run(db, run, events, call))
    try:
        while (event := await events.get()) is not None:
            yield event
    finally:
        task.cancel()

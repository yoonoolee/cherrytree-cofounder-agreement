"""Going back from the draft to the interview, and returning to the saved draft.

Going back cancels a draft being written. A saved draft is kept, with its threads and edits, until a
new one replaces it (`job.py`)."""

from datetime import UTC, datetime

from google.cloud.firestore import AsyncClient, AsyncTransaction, async_transactional

from cherrytree_agent.contracts.models import AdvisorState, Project, Screen
from cherrytree_agent.drafting.job import ACTIVE
from cherrytree_agent.firebase import (
    advisor_state_ref,
    draft_ref,
    project_ref,
    read,
    to_firestore,
)

REOPENED_QUESTION = "What would you like to change?"


class NothingToReopenError(Exception):
    """The interview has not started, or there is no draft to return to."""


def _reopened(state: AdvisorState) -> AdvisorState:
    """The interview, open again. One that ended early continues on its last screen. A finished one
    has nothing left to ask there, so it gets a new screen."""
    screens = state.screens
    if all(item.status != "todo" for section in state.sections for item in section.checklist):
        screen = Screen(
            id=f"screen_{len(screens) + 1}",
            section=screens[-1].section,
            question=REOPENED_QUESTION,
            followups=[],
        )
        screens = [*screens, screen]
    return state.model_copy(
        update={"screens": screens, "complete": False, "updated_at": datetime.now(UTC)}
    )


async def reopen_interview(db: AsyncClient, project_id: str) -> None:
    """Opens the interview, cancelling any draft job. Does nothing if it is already open."""
    ref = project_ref(db, project_id)
    state_ref = advisor_state_ref(db, project_id)

    @async_transactional
    async def reopen(transaction: AsyncTransaction) -> None:
        project = await read(ref, Project, transaction)
        state = await read(state_ref, AdvisorState, transaction)
        if project is None or state is None:
            raise NothingToReopenError("The interview has not started")
        if project.draft_status is not None:
            transaction.update(ref, {"draftStatus": None, "draftStartedAt": None})
        if state.complete:
            transaction.set(state_ref, to_firestore(_reopened(state)))

    await reopen(db.transaction())


async def reopen_draft(db: AsyncClient, project_id: str) -> None:
    """Returns to the saved draft. Does nothing if it is already open."""
    ref = project_ref(db, project_id)

    @async_transactional
    async def reopen(transaction: AsyncTransaction) -> None:
        project = await read(ref, Project, transaction)
        draft = await draft_ref(db, project_id).get(transaction=transaction)
        if project is None or not draft.exists or project.draft_status in ACTIVE:
            raise NothingToReopenError("There is no saved draft, or a new one is being written")
        if project.draft_status != "ready":
            transaction.update(ref, {"draftStatus": "ready"})

    await reopen(db.transaction())

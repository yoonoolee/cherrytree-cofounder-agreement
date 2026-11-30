"""Starting the Advisor (the project's state starts from `content/interview.json`), and, for
testing, ending it early or starting the project over."""

from datetime import UTC, datetime

from google.cloud.firestore import (
    DELETE_FIELD,
    AsyncClient,
    AsyncTransaction,
    async_transactional,
)

from cherrytree_agent.advisor.interview import initial_state
from cherrytree_agent.contracts.models import AdvisorState
from cherrytree_agent.firebase import advisor_state_ref, project_ref, read, to_firestore

AGENT_DATA = ("turns", "transcript", "draft", "threads", "edits")
"""Everything the agents saved under a project, besides the Advisor's state."""


class InterviewNotOpenError(Exception):
    """The interview has not started, or has already ended."""


async def start_session(db: AsyncClient, project_id: str) -> int:
    """Creates the state on the first call; returns the number of saved turns."""
    ref = advisor_state_ref(db, project_id)

    @async_transactional
    async def start(transaction: AsyncTransaction) -> int:
        state = await read(ref, AdvisorState, transaction)
        if state is None:
            state = initial_state()
            transaction.create(ref, to_firestore(state))
        return state.turn_count

    return await start(db.transaction())


async def end_interview(db: AsyncClient, project_id: str) -> None:
    """Marks the interview finished with the answers given so far; changes nothing else."""
    ref = advisor_state_ref(db, project_id)

    @async_transactional
    async def end(transaction: AsyncTransaction) -> None:
        state = await read(ref, AdvisorState, transaction)
        if state is None or state.complete:
            raise InterviewNotOpenError
        transaction.update(ref, {"complete": True, "updatedAt": datetime.now(UTC)})

    await end(db.transaction())


async def reset_project(db: AsyncClient, project_id: str) -> None:
    """Starts the project over: deletes everything the agents saved, then opens a fresh interview
    on the current `interview.json`. The state is replaced last, so the open screen goes straight
    from the old interview to the new one."""
    project = project_ref(db, project_id)
    for collection in AGENT_DATA:
        await db.recursive_delete(project.collection(collection))
    await project.update({"draftStatus": None, "draftStartedAt": DELETE_FIELD})
    await advisor_state_ref(db, project_id).set(to_firestore(initial_state()))

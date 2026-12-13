"""The Drafting + Review job, run by Cloud Tasks: Drafting writes the agreement in markdown, Plate
turns it into the draft, Review fixes it and raises open items, and the draft and its threads are
saved together. `Project.draftStatus` follows each step: queued → drafting → reviewing → ready,
or failed.

Every attempt starts from the beginning and saves nothing until the end. A job is identified by its
`Project.draftStartedAt`: once the user goes back to the interview, or starts another job, an older
one changes nothing. A retry, or a duplicate delivery, never saves twice, because the first save
ends the job. A new draft replaces the old one, its threads and its edits only when it is saved.
"""

import logging
from datetime import UTC, datetime
from typing import TypeGuard

from google.cloud.firestore import AsyncClient, AsyncTransaction, async_transactional
from langfuse import get_client, observe, propagate_attributes

from cherrytree_agent.contracts.models import (
    Draft,
    DraftBlock,
    DraftStatus,
    DraftThreadAnchor,
    Project,
    Thread,
    ThreadMessage,
)
from cherrytree_agent.draft.context import TEMPLATE_VERSION, DraftContext, load_draft_context
from cherrytree_agent.draft.plate import DraftDocument
from cherrytree_agent.draft.working import NewThread, node_text
from cherrytree_agent.drafting.config import DRAFTING
from cherrytree_agent.firebase import draft_ref, project_ref, read, thread_ref, to_firestore
from cherrytree_agent.llm.loop import CallModel, RefusalError, run_agent
from cherrytree_agent.llm.model import NoStream
from cherrytree_agent.review.config import REVIEW
from cherrytree_agent.review.run import review_first_draft
from cherrytree_agent.tools.context import ToolContext

logger = logging.getLogger(__name__)

DRAFT_JOB_MAX_ATTEMPTS = 3
"""The queue's `--max-attempts` (apps/agent/README.md). The last failed attempt marks the job
`failed`, so the user can start it again."""

ACTIVE: frozenset[DraftStatus] = frozenset({"queued", "drafting", "reviewing"})
RUNNING: frozenset[DraftStatus] = frozenset({"drafting", "reviewing"})

WRITE_TASK = "Write the first draft of these founders' cofounder agreement."


def _is_current(
    project: Project | None, started_at: datetime, allowed: frozenset[DraftStatus]
) -> TypeGuard[Project]:
    return (
        project is not None
        and project.draft_status in allowed
        and project.draft_started_at == started_at
    )


async def transition(
    db: AsyncClient,
    project_id: str,
    started_at: datetime,
    allowed: frozenset[DraftStatus],
    to: DraftStatus,
) -> bool:
    """Sets `draftStatus` to `to` if the job started at `started_at` is still the project's and its
    status is one of `allowed`; returns whether it did."""
    ref = project_ref(db, project_id)

    @async_transactional
    async def update(transaction: AsyncTransaction) -> bool:
        project = await read(ref, Project, transaction)
        if not _is_current(project, started_at, allowed):
            return False
        transaction.update(ref, {"draftStatus": to})
        return True

    return await update(db.transaction())


@observe(name="drafting", capture_input=False, capture_output=False)
async def _write_first_draft(
    db: AsyncClient, project_id: str, context: DraftContext, call: CallModel
) -> str:
    run = await run_agent(
        DRAFTING,
        history=[],
        new_messages=[
            {
                "role": "user",
                "content": [
                    *context.prefix(DRAFTING.model.prefix_cache_ttl),
                    {"type": "text", "text": WRITE_TASK},
                ],
            }
        ],
        context=ToolContext(db=db, project_id=project_id),
        handler=NoStream(),
        call=call,
    )
    markdown = run.text.strip()
    if not markdown:
        raise ValueError("The Drafting Agent returned no draft")
    get_client().update_current_span(output={"markdown_chars": len(markdown)})
    return markdown


@observe(name="save", capture_input=False, capture_output=False)
async def _save(
    db: AsyncClient,
    project_id: str,
    started_at: datetime,
    content: list[DraftBlock],
    threads: list[NewThread],
) -> bool:
    """Saves the draft, its threads and `ready` together, in place of any earlier draft with its
    threads and edits, unless the job is no longer the project's. Returns whether it saved."""
    ref = project_ref(db, project_id)
    current = draft_ref(db, project_id)

    @async_transactional
    async def save(transaction: AsyncTransaction) -> bool:
        project = await read(ref, Project, transaction)
        if not _is_current(project, started_at, ACTIVE):
            return False
        replaced = await read(current, Draft, transaction)
        outdated = [
            snapshot.reference
            for name in ("threads", "edits")
            async for snapshot in ref.collection(name).stream(transaction=transaction)
        ]
        now = datetime.now(UTC)
        # Versions keep counting, so an editor still open on the replaced draft cannot save over
        # this one.
        version = replaced.version + 1 if replaced else 1
        draft = Draft(
            template_version=TEMPLATE_VERSION, version=version, content=content, updated_at=now
        )
        for reference in outdated:
            transaction.delete(reference)
        texts = {block.id: node_text(block) for block in content}
        # Plate nodes exactly as Plate wrote them: no keys the models would add as defaults.
        transaction.set(current, draft.model_dump(by_alias=True, exclude_unset=True))
        for thread in threads:
            message = ThreadMessage(
                author="agent",
                uid=None,
                text=thread.message,
                suggestion=None,
                sources=[],
                created_at=now,
            )
            transaction.create(
                thread_ref(db, project_id, thread.id),
                to_firestore(
                    Thread(
                        status="open",
                        created_by="agent",
                        quote=texts.get(thread.para, ""),
                        messages=[message],
                        created_at=now,
                        updated_at=now,
                    )
                ),
            )
        transaction.update(ref, {"draftStatus": "ready", "lastUpdated": now})
        return True

    return await save(db.transaction())


@observe(name="draft_job", capture_input=False, capture_output=False)
async def _run(
    db: AsyncClient,
    project_id: str,
    started_at: datetime,
    call: CallModel,
    documents: DraftDocument,
) -> None:
    context = await load_draft_context(db, project_id)
    markdown = await _write_first_draft(db, project_id, context, call)
    # A cancelled job stops here instead of paying for its review.
    if not await transition(db, project_id, started_at, RUNNING, "reviewing"):
        logger.info("Draft job was cancelled", extra={"project_id": project_id})
        return
    content = await documents.from_markdown(markdown)

    review = await review_first_draft(db, project_id, context, content, call)
    content = await documents.apply_review(
        content,
        review.fixes,
        [DraftThreadAnchor(thread_id=thread.id, para=thread.para) for thread in review.threads],
    )

    saved = await _save(db, project_id, started_at, content, review.threads)
    get_client().update_current_span(
        output={"blocks": len(content), "fixes": len(review.fixes), "threads": len(review.threads)}
    )
    if not saved:
        logger.info(
            "Draft job was cancelled, or another run finished first",
            extra={"project_id": project_id},
        )


async def run_draft_job(
    db: AsyncClient,
    project_id: str,
    started_at: datetime,
    attempt: int,
    call: CallModel,
    documents: DraftDocument,
) -> bool:
    """One attempt (0-based). Returns False when Cloud Tasks should retry it."""
    log = {"project_id": project_id, "attempt": attempt + 1}
    if not await transition(db, project_id, started_at, ACTIVE, "drafting"):
        logger.info("Draft job has nothing to do", extra=log)
        return True
    try:
        with propagate_attributes(
            session_id=project_id,
            metadata={"prompts": f"{DRAFTING.prompt_version},{REVIEW.prompt_version}"},
            tags=["draft_job"],
        ):
            await _run(db, project_id, started_at, call, documents)
    except RefusalError as error:
        # Not retried: a refusal likely means a bug in the prompt or the inputs.
        logger.error(
            "Draft job refused",
            extra={"event": "agent_refusal", "category": error.category, **log},
        )
        await transition(db, project_id, started_at, ACTIVE, "failed")
        return True
    except Exception:
        final = attempt + 1 >= DRAFT_JOB_MAX_ATTEMPTS
        logger.exception(
            "Draft job failed", extra={"event": "draft_job_failed", "final": final, **log}
        )
        if final:
            await transition(db, project_id, started_at, ACTIVE, "failed")
        return final
    return True

"""The HTTP API against the Firestore emulator, with token verification and the model faked."""

import json
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
from google.cloud.firestore import AsyncClient

from cherrytree_agent import main
from cherrytree_agent.advisor.turn import local_date
from cherrytree_agent.firebase import advisor_state_ref, project_ref, user_ref
from cherrytree_agent.rate_limit import AGENT_RUNS_PER_WINDOW
from cherrytree_agent.settings import get_settings
from tests.helpers import (
    ADMIN,
    PROJECT_ID,
    STRANGER,
    FakeModel,
    advisor_json,
    headers,
    message,
    new_followup,
    status_update,
    text,
    use_model,
)

SESSION = f"/v1/projects/{PROJECT_ID}/advisor/session"
TURNS = f"/v1/projects/{PROJECT_ID}/advisor/turns"
SKIP = f"/v1/projects/{PROJECT_ID}/advisor/skip"
RESET = f"/v1/projects/{PROJECT_ID}/reset"
REPLY = "We met at a park in middle school. We talked about starting something for years."
TIME_ZONE = "America/Los_Angeles"
TODAY = {"type": "text", "text": "<date>Tuesday, December 8, 2026</date>"}


@pytest.fixture
def pinned_today(monkeypatch: pytest.MonkeyPatch) -> None:
    """The user's date is December 8, 2026, whenever the test runs."""
    monkeypatch.setattr(main, "local_date", lambda _time_zone: date(2026, 12, 8))


def events(response: httpx.Response) -> list[dict[str, Any]]:
    return [
        json.loads(line.removeprefix("data: "))
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]


async def send(
    client: httpx.AsyncClient, reply: str, index: int = 0, time_zone: str = TIME_ZONE
) -> httpx.Response:
    return await client.post(
        TURNS,
        headers=headers(),
        json={"reply": reply, "expectedTurnIndex": index, "timeZone": time_zone},
    )


def items(saved_state: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {i["id"]: i for s in saved_state["sections"] for i in s["checklist"]}


async def saved(db: AsyncClient, collection: str) -> list[dict[str, Any]]:
    docs = project_ref(db, PROJECT_ID).collection(collection).order_by("index").stream()
    return [snapshot.to_dict() async for snapshot in docs]


async def state(db: AsyncClient) -> dict[str, Any]:
    snapshot = await advisor_state_ref(db, PROJECT_ID).get()
    return snapshot.to_dict() or {}


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("request_headers", "status"),
    [
        ({}, 401),
        (headers(app_check="consumed"), 401),
        (headers(app_check="forged"), 401),
        ({"X-Firebase-AppCheck": "valid"}, 401),
        ({"X-Firebase-AppCheck": "valid", "Authorization": "Bearer forged"}, 401),
        (headers(uid=STRANGER), 403),
    ],
    ids=[
        "no tokens",
        "replayed App Check",
        "invalid App Check",
        "no ID token",
        "bad ID token",
        "not a member",
    ],
)
async def test_rejects_unverified_callers(
    client: httpx.AsyncClient, request_headers: dict[str, str], status: int
) -> None:
    response = await client.post(SESSION, headers=request_headers)
    assert response.status_code == status


async def test_a_missing_project_looks_like_one_you_cannot_access(
    client: httpx.AsyncClient,
) -> None:
    response = await client.post("/v1/projects/org_missing/advisor/session", headers=headers())
    assert response.status_code == 403


# ---------------------------------------------------------------------------
# Session
# ---------------------------------------------------------------------------


async def test_starting_the_session_copies_the_checklist_once(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    first = await client.post(SESSION, headers=headers())
    assert first.json() == {"turnCount": 0}
    created = await state(db)
    assert all(item["status"] == "todo" for item in items(created).values())
    assert [screen["id"] for screen in created["screens"]] == ["screen_1"]

    await advisor_state_ref(db, PROJECT_ID).update({"turnCount": 3})
    again = await client.post(SESSION, headers=headers())
    assert again.json() == {"turnCount": 3}


@pytest.fixture
def dev_tools(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("DEV_TOOLS", "true")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


async def test_skipping_ends_the_interview_with_the_answers_so_far(
    client: httpx.AsyncClient, db: AsyncClient, dev_tools: None
) -> None:
    await client.post(SESSION, headers=headers())
    before = await state(db)
    response = await client.post(SKIP, headers=headers())
    assert response.status_code == 204
    after = await state(db)
    assert after["complete"] is True
    unchanged = {k: v for k, v in after.items() if k not in ("complete", "updatedAt")}
    assert unchanged == {k: v for k, v in before.items() if k not in ("complete", "updatedAt")}

    again = await client.post(SKIP, headers=headers())
    assert again.status_code == 409


async def test_resetting_starts_the_project_over(
    client: httpx.AsyncClient, db: AsyncClient, dev_tools: None
) -> None:
    await client.post(SESSION, headers=headers())
    fresh = await state(db)
    use_model(FakeModel(message(text(advisor_json(question="Are you incorporated?")))))
    await send(client, REPLY)
    project = project_ref(db, PROJECT_ID)
    await project.collection("draft").document("current").set({"version": 1})
    await project.update({"draftStatus": "ready", "draftStartedAt": datetime.now(UTC)})

    response = await client.post(RESET, headers=headers())

    assert response.status_code == 204
    for collection in ("turns", "transcript", "draft"):
        assert [doc async for doc in project.collection(collection).stream()] == []
    after = (await project.get()).to_dict() or {}
    assert after["draftStatus"] is None
    assert "draftStartedAt" not in after
    reset = await state(db)
    assert (reset["turnCount"], reset["complete"]) == (0, False)
    assert reset["sections"] == fresh["sections"]


@pytest.mark.parametrize("path", [SKIP, RESET])
async def test_dev_tools_do_not_exist_without_dev_tools(
    client: httpx.AsyncClient, path: str
) -> None:
    get_settings.cache_clear()
    await client.post(SESSION, headers=headers())
    response = await client.post(path, headers=headers())
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# Turns
# ---------------------------------------------------------------------------


@pytest.mark.usefixtures("pinned_today")
async def test_a_turn_streams_highlights_and_saves_with_its_checklist_changes(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    await client.post(SESSION, headers=headers())
    model = use_model(
        FakeModel(
            message(
                text(
                    advisor_json(
                        "f_idea",
                        answer="That's a long friendship.",
                        followups=[
                            new_followup(
                                "f_idea",
                                "talked about starting something for years",
                                "Whose idea was it to actually start?",
                            ),
                        ],
                        updates=[status_update("company_2", "skipped", "Covered here.")],
                        green=["middle school"],
                    )
                )
            )
        )
    )

    response = await send(client, REPLY)

    assert response.headers["content-type"].startswith("text/event-stream")
    stream = events(response)
    assert [e["type"] for e in stream if e["type"] != "answer_delta"] == [
        "green_highlight",
        "red_highlight",
        "message",
        "done",
    ]
    green = {"text": "middle school", "start": 20, "end": 33}
    assert stream[0] == {"type": "green_highlight", "highlight": green}
    assert stream[1] == {
        "type": "red_highlight",
        "followupId": "f_idea",
        "highlight": {
            "turn": 0,
            "text": "talked about starting something for years",
            "start": 38,
            "end": 79,
        },
    }
    assert "".join(e["text"] for e in stream if e["type"] == "answer_delta") == (
        "That's a long friendship."
    )
    done_message = {
        "type": "followup",
        "question": None,
        "followupId": "f_idea",
        "answer": "That's a long friendship.",
        "sources": [],
    }
    # The message shows before the checklist updates are written and the turn is saved.
    assert stream[-2] == {
        "type": "message",
        "message": done_message,
        "followupText": "Whose idea was it to actually start?",
    }
    assert stream[-1] == {"type": "done", "index": 0, "message": done_message}
    # One model call: highlights and checklist updates come in the output, not through a tool.
    assert len(model.calls) == 1

    [turn] = await saved(db, "turns")
    assert (turn["uid"], turn["screen"]) == (ADMIN, "screen_1")
    assert turn["reply"] == REPLY
    assert turn["greenHighlights"] == [green]
    assert turn["message"] == done_message

    [entry] = await saved(db, "transcript")
    replay = json.loads(entry["messages"])
    assert [m["role"] for m in replay] == ["user", "assistant"]
    # Saved with the user's date, without the checklist and screen it was sent with.
    assert replay[0]["content"] == [TODAY, {"type": "text", "text": REPLY}]

    saved_state = await state(db)
    assert saved_state["turnCount"] == 1
    project = (await project_ref(db, PROJECT_ID).get()).to_dict() or {}
    assert project["lastUpdated"] == turn["createdAt"]
    assert saved_state["screens"][0]["followups"][0]["status"] == "current"
    assert items(saved_state)["company_2"]["status"] == "skipped"


async def test_moving_on_opens_the_next_screen(client: httpx.AsyncClient, db: AsyncClient) -> None:
    await client.post(SESSION, headers=headers())
    use_model(FakeModel(message(text(advisor_json(question="Are you incorporated?")))))
    first = await send(client, REPLY)
    assert events(first)[-1]["message"]["question"] == "Are you incorporated?"

    use_model(
        FakeModel(message(text(advisor_json("f_x", followups=[new_followup("f_x", "my idea")]))))
    )
    second = await send(client, "It was my idea.", index=1)

    assert events(second)[-1]["message"]["followupId"] == "f_x"
    turns = await saved(db, "turns")
    assert [t["screen"] for t in turns] == ["screen_1", "screen_2"]
    screens = (await state(db))["screens"]
    assert [(s["id"], s["question"]) for s in screens][1] == ("screen_2", "Are you incorporated?")
    assert screens[1]["followups"][0]["highlight"]["turn"] == 1


async def test_a_message_that_does_not_fit_is_rewritten(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    await client.post(SESSION, headers=headers())
    model = use_model(
        FakeModel(
            message(
                text(
                    advisor_json(
                        "no_such_followup",
                        followups=[new_followup("f_x", "middle school")],
                        green=["a park"],
                    )
                )
            ),
            message(text(advisor_json(question="Are you incorporated?"))),
        )
    )
    response = await send(client, REPLY)

    stream = events(response)
    assert [e["type"] for e in stream] == [
        "green_highlight",
        "red_highlight",
        "withdraw",
        "done",
    ]
    assert stream[-1]["message"]["type"] == "next_question"
    assert (await state(db))["screens"][0]["followups"] == []
    [turn] = await saved(db, "turns")
    assert turn["greenHighlights"] == []
    correction = model.calls[1]["messages"][-1]
    assert correction["role"] == "user"
    assert "no_such_followup is not an open follow-up" in correction["content"]
    [entry] = await saved(db, "transcript")
    assert [m["role"] for m in json.loads(entry["messages"])] == [
        "user",
        "assistant",
        "user",
        "assistant",
    ]


@pytest.mark.usefixtures("pinned_today")
async def test_the_next_turn_replays_the_saved_history_exactly(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    await client.post(SESSION, headers=headers())
    use_model(FakeModel(message(text(advisor_json(question="First?", answer="One.")))))
    await send(client, "First reply.")
    [entry] = await saved(db, "transcript")

    model = use_model(FakeModel(message(text(advisor_json(question="Second?", answer="Two.")))))
    response = await send(client, "Second reply.", index=1)

    assert events(response)[-1]["type"] == "done"
    sent = model.calls[0]["messages"]
    history = json.loads(entry["messages"])
    *earlier, last = sent[:-1]
    assert earlier == history[:-1]
    assert last["content"][:-1] == history[-1]["content"][:-1]
    assert last["content"][-1] == {
        **history[-1]["content"][-1],
        "cache_control": {"type": "ephemeral", "ttl": "1h"},
    }
    current = sent[-1]["content"]
    assert current[0] == TODAY
    assert current[1]["text"].startswith("<checklist>") and "<screen>" in current[1]["text"]
    assert current[2]["text"] == "Second reply."


async def test_the_first_input_names_the_user_once(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    await user_ref(db, ADMIN).set(
        {
            "userId": ADMIN,
            "email": "avery@example.com",
            "firstName": "Avery",
            "lastName": "Lee",
            "picture": None,
            "createdAt": datetime(2026, 1, 1, tzinfo=UTC),
            "lastLoginAt": None,
            "deleted": False,
        }
    )
    await client.post(SESSION, headers=headers())
    model = use_model(
        FakeModel(
            message(text(advisor_json(question="Next?", answer="Noted."))),
            message(text(advisor_json(question="And then?"))),
        )
    )

    await send(client, "Jamie and I met in college.")
    await send(client, "We started in 2025.", index=1)

    first, second = (call["messages"][-1]["content"][0]["text"] for call in model.calls)
    assert first.endswith("\n<user>Avery Lee</user>")
    assert "<user>" not in second
    # Saved with the first input, so later runs read it from the cached history.
    first_entry, _ = await saved(db, "transcript")
    assert "<user>Avery Lee</user>" in first_entry["messages"]


async def test_an_unknown_time_zone_is_rejected_before_streaming(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    await client.post(SESSION, headers=headers())
    use_model(FakeModel())
    response = await send(client, "Hello", time_zone="Mars/Olympus_Mons")
    assert response.status_code == 422
    assert await saved(db, "turns") == []


@pytest.mark.parametrize("time_zone", ["Mars/Olympus_Mons", "../../etc/passwd", "/etc/localtime"])
def test_local_date_knows_only_iana_zones(time_zone: str) -> None:
    assert isinstance(local_date("Asia/Seoul"), date)
    with pytest.raises(ValueError, match="Unknown time zone"):
        local_date(time_zone)


async def test_a_stale_send_is_rejected_before_streaming(
    client: httpx.AsyncClient, db: AsyncClient
) -> None:
    await client.post(SESSION, headers=headers())
    use_model(FakeModel())
    response = await send(client, "Hello", index=1)
    assert response.status_code == 409
    assert await saved(db, "turns") == []


async def test_a_reply_must_not_be_empty(client: httpx.AsyncClient) -> None:
    await client.post(SESSION, headers=headers())
    response = await send(client, "")
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("model", "code"),
    [
        (
            FakeModel(
                message(
                    stop_reason="refusal",
                    stop_details={"type": "refusal", "category": "cyber", "explanation": None},
                )
            ),
            "refusal",
        ),
        (FakeModel(*[message(text("not the response format"))] * 3), "temporary"),
        (FakeModel(message(text('{"message": {'), stop_reason="max_tokens")), "temporary"),
    ],
    ids=["refusal", "invalid response", "cut off"],
)
async def test_a_failed_turn_saves_nothing(
    client: httpx.AsyncClient, db: AsyncClient, model: FakeModel, code: str
) -> None:
    await client.post(SESSION, headers=headers())
    before = await state(db)
    use_model(model)

    response = await send(client, "Hello")

    assert events(response)[-1] == {"type": "error", "code": code}
    assert await saved(db, "turns") == []
    assert await saved(db, "transcript") == []
    assert await state(db) == before


async def test_a_turn_saved_meanwhile_wins(client: httpx.AsyncClient, db: AsyncClient) -> None:
    await client.post(SESSION, headers=headers())

    async def another_tab_saves_first() -> None:
        await advisor_state_ref(db, PROJECT_ID).update({"turnCount": 1})

    use_model(FakeModel(another_tab_saves_first, message(text(advisor_json(question="Next?")))))
    response = await send(client, "Hello")

    assert events(response)[-1] == {"type": "error", "code": "stale"}
    assert await saved(db, "turns") == []


async def test_turns_are_rate_limited_per_user(client: httpx.AsyncClient, db: AsyncClient) -> None:
    await client.post(SESSION, headers=headers())
    limits = db.collection("rateLimits").document(ADMIN)
    await limits.set({"windowStart": datetime.now(UTC), "count": AGENT_RUNS_PER_WINDOW})
    use_model(FakeModel())

    response = await send(client, "Hello")

    assert response.status_code == 429
    assert 0 < int(response.headers["Retry-After"]) <= 3600
    assert await saved(db, "turns") == []


async def test_the_rate_limit_window_resets(client: httpx.AsyncClient, db: AsyncClient) -> None:
    await client.post(SESSION, headers=headers())
    limits = db.collection("rateLimits").document(ADMIN)
    an_hour_ago = datetime.now(UTC) - timedelta(hours=1, seconds=1)
    await limits.set({"windowStart": an_hour_ago, "count": AGENT_RUNS_PER_WINDOW})
    use_model(FakeModel(message(text(advisor_json(question="Next?")))))

    response = await send(client, "Hello")

    assert events(response)[-1]["type"] == "done"
    assert ((await limits.get()).to_dict() or {})["count"] == 1

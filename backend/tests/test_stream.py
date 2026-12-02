import json
import uuid
from urllib.parse import parse_qs, urlsplit

import pytest

from app.blueprints.stream import service
from app.common import events
from app.extensions import db
from tests.test_api import mkcard, world

FAST_PING = 0.01


@pytest.fixture(autouse=True)
def fast_ping(monkeypatch):
    monkeypatch.setattr(service, "PING_SECONDS", FAST_PING)


def ticket(w, who):
    r = w.client.post("/api/stream/ticket", headers=w.h[who])
    assert r.status_code == 200, r.get_json()
    return r.get_json()["data"]["url"]


def open_stream(w, who):
    r = w.client.get(ticket(w, who), buffered=False)
    assert r.status_code == 200 and r.mimetype == "text/event-stream"
    assert r.headers["X-Accel-Buffering"] == "no"
    frames = (chunk.decode() for chunk in r.response)
    assert next(frames).startswith("retry:")
    assert next(frames).startswith("event: ready")
    return r, frames


def drain(frames):
    out = []
    for frame in frames:
        if frame.startswith(": ping"):
            return out
        kind, data = frame.strip().split("\n")
        out.append((kind.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return out


def test_ticket_needs_a_token(client):
    assert client.post("/api/stream/ticket").status_code == 401


def test_ticket_is_a_signed_url(world):
    url = ticket(world, "member")
    q = parse_qs(urlsplit(url).query)
    assert urlsplit(url).path == "/api/stream" and q["user"] == [str(world.users["member"].id)]


def test_stream_refuses_a_bad_or_expired_link(world, monkeypatch):
    url = ticket(world, "member")
    assert world.client.get(url.replace("sig=", "sig=0")).status_code == 401
    monkeypatch.setattr("app.blueprints.stream.service.verify_stream_signature", lambda *a, **k: False)
    assert world.client.get(url).status_code == 401


def test_stream_refuses_a_disabled_user(world):
    url = ticket(world, "member")
    world.users["member"].is_active = False
    db.session.commit()
    assert world.client.get(url).status_code == 401


def test_board_change_reaches_people_on_the_board_only(world):
    board_id = world.board["id"]
    member, member_frames = open_stream(world, "member")
    other, other_frames = open_stream(world, "other_member")
    mkcard(world, "live")
    assert ("board", {"type": "board", "board_id": board_id}) in drain(member_frames)
    assert drain(other_frames) == []
    member.close()
    other.close()


def test_new_notification_reaches_its_owner(world):
    member, frames = open_stream(world, "member")
    mkcard(world, "assigned", assignee_id=str(world.users["member"].id))
    got = drain(frames)
    assert ("notification", {"type": "notification", "user_id": str(world.users["member"].id)}) in got
    member.close()


def test_a_rolled_back_change_sends_nothing(world):
    from app.models import Category

    member, frames = open_stream(world, "member")
    db.session.add(Category(board_id=uuid.UUID(world.board["id"]), name="Gone", color="green"))
    db.session.flush()
    db.session.rollback()
    assert drain(frames) == []
    member.close()


def test_open_streams_per_user_are_capped_and_released(world, monkeypatch):
    monkeypatch.setattr(service, "MAX_PER_USER", 1)
    first, _ = open_stream(world, "member")
    second = world.client.get(ticket(world, "member"))
    assert second.status_code == 429
    first.close()
    assert events.hub.count_for(str(world.users["member"].id)) == 0


def test_due_reminders_from_the_scheduler_reach_the_assignee(world):
    from datetime import datetime, timezone

    from app.jobs import due

    member_id = str(world.users["member"].id)
    mkcard(world, "due", assignee_id=member_id, end_date=datetime.now(timezone.utc).date().isoformat())
    member, frames = open_stream(world, "member")
    due.run(datetime.now(timezone.utc))
    assert ("notification", {"type": "notification", "user_id": member_id}) in drain(frames)
    member.close()

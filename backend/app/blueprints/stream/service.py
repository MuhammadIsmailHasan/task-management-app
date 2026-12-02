import json
import queue
import time

from flask import current_app

from app.blueprints.auth import repository as users
from app.blueprints.boards import repository as boards_repo
from app.blueprints.boards import service as boards
from app.common import clock, events
from app.common.auth import Actor
from app.common.errors import Unauthorized
from app.common.ids import to_uuid
from app.common.rate_limiter import RateLimited
from app.common.signing import stream_url, verify_stream_signature
from app.extensions import db

PING_SECONDS = 25
LIFETIME_SECONDS = 1800
ACCESS_CACHE_SECONDS = 30
MAX_PER_USER = 5
RETRY_MS = 5000


def ticket(actor):
    url, exp = stream_url(actor.id, clock.now())
    return {"url": url, "expires_at": exp}


def open_stream(user_id, exp, sig):
    if not verify_stream_signature(user_id, exp, sig, clock.now()):
        raise Unauthorized("Stream link is invalid or expired")
    user = users.get_by_id(to_uuid(user_id))
    if user is None or not user.is_active:
        raise Unauthorized("Stream link is invalid or expired")
    if events.hub.count_for(str(user.id)) >= MAX_PER_USER:
        raise RateLimited(PING_SECONDS)
    actor = Actor(id=str(user.id), role=user.role)
    app = current_app._get_current_object()
    events.start_listener(db.engine)
    inbox = events.hub.subscribe(actor.id)
    return _frames(app, actor, inbox)


def _frame(kind, data):
    return f"event: {kind}\ndata: {json.dumps(data)}\n\n"


def _can_see_board(app, actor, board_id):
    with app.app_context():
        try:
            bid = to_uuid(board_id)
            return bid is not None and boards.can_access(actor, boards_repo.get_by_id(bid))
        finally:
            db.session.remove()


def _visible(app, actor, message, cache):
    if message.get("type") == events.NOTIFICATION:
        return message.get("user_id") == actor.id
    if message.get("type") != events.BOARD:
        return False
    board_id = message.get("board_id")
    hit = cache.get(board_id)
    if hit is None or time.monotonic() - hit[1] > ACCESS_CACHE_SECONDS:
        hit = (_can_see_board(app, actor, board_id), time.monotonic())
        cache[board_id] = hit
    return hit[0]


def _frames(app, actor, inbox):
    cache = {}
    try:
        yield f"retry: {RETRY_MS}\n\n"
        yield _frame("ready", {})
        deadline = time.monotonic() + LIFETIME_SECONDS
        while time.monotonic() < deadline:
            try:
                message = inbox.get(timeout=PING_SECONDS)
            except queue.Empty:
                yield ": ping\n\n"
                continue
            if _visible(app, actor, message, cache):
                yield _frame(message["type"], message)
    finally:
        events.hub.unsubscribe(inbox)

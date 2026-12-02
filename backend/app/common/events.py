import json
import logging
import os
import queue
import threading
import time

from flask_sqlalchemy.session import Session
from sqlalchemy import event, select, text

CHANNEL = "revoboard"
BOARD = "board"
NOTIFICATION = "notification"
QUEUE_SIZE = 100
RETRY_SECONDS = 5
PENDING = "pending_events"

log = logging.getLogger(__name__)


class Hub:
    def __init__(self):
        self._lock = threading.Lock()
        self._subscribers = {}

    def subscribe(self, user_id):
        inbox = queue.Queue(maxsize=QUEUE_SIZE)
        with self._lock:
            self._subscribers[inbox] = user_id
        return inbox

    def unsubscribe(self, inbox):
        with self._lock:
            self._subscribers.pop(inbox, None)

    def count_for(self, user_id):
        with self._lock:
            return sum(1 for owner in self._subscribers.values() if owner == user_id)

    def dispatch(self, message):
        with self._lock:
            inboxes = list(self._subscribers)
        for inbox in inboxes:
            try:
                inbox.put_nowait(message)
            except queue.Full:
                pass


hub = Hub()


def _board_id(connection, obj):
    from app.models import Board, Card

    if isinstance(obj, Board):
        return obj.id
    board_id = getattr(obj, "board_id", None)
    if board_id is not None:
        return board_id
    card_id = getattr(obj, "card_id", None)
    if card_id is None:
        return None
    return connection.scalar(select(Card.board_id).where(Card.id == card_id))


def _messages(session, connection):
    from app.models import Attachment, Board, BoardJoinRequest, BoardMember, Card, Category, Column, Comment, Notification, Subtask

    tracked = (Board, Column, Category, Card, Subtask, Attachment, Comment, BoardMember, BoardJoinRequest)
    out = []
    for obj in (*session.new, *session.dirty, *session.deleted):
        if isinstance(obj, Notification):
            if obj.user_id is not None:
                out.append({"type": NOTIFICATION, "user_id": str(obj.user_id)})
        elif isinstance(obj, tracked):
            board_id = _board_id(connection, obj)
            if board_id is not None:
                out.append({"type": BOARD, "board_id": str(board_id)})
    unique = {json.dumps(m, sort_keys=True): m for m in out}
    return list(unique.values())


def _emit(session, messages):
    if not messages:
        return
    connection = session.connection()
    if connection.dialect.name == "postgresql":
        for m in messages:
            connection.execute(text("SELECT pg_notify(:channel, :payload)"), {"channel": CHANNEL, "payload": json.dumps(m)})
    else:
        session.info.setdefault(PENDING, []).extend(messages)


def _after_flush(session, flush_context):
    _emit(session, _messages(session, session.connection()))


def notify_users(session, user_ids):
    _emit(session, [{"type": NOTIFICATION, "user_id": str(uid)} for uid in {str(u) for u in user_ids if u is not None}])


def _after_commit(session):
    for m in session.info.pop(PENDING, []):
        hub.dispatch(m)


def _after_rollback(session):
    session.info.pop(PENDING, None)


def register():
    if not event.contains(Session, "after_flush", _after_flush):
        event.listen(Session, "after_flush", _after_flush)
        event.listen(Session, "after_commit", _after_commit)
        event.listen(Session, "after_rollback", _after_rollback)


_listener = {"pid": None}
_listener_lock = threading.Lock()


def _listen(url):
    import psycopg

    while True:
        try:
            with psycopg.connect(url, autocommit=True) as conn:
                conn.execute(f"LISTEN {CHANNEL}")
                for note in conn.notifies():
                    hub.dispatch(json.loads(note.payload))
        except (psycopg.Error, ValueError) as exc:
            log.warning("event listener stopped: %s", exc)
            time.sleep(RETRY_SECONDS)


def start_listener(engine):
    if engine.dialect.name != "postgresql":
        return
    with _listener_lock:
        if _listener["pid"] == os.getpid():
            return
        _listener["pid"] = os.getpid()
    url = engine.url.set(drivername="postgresql").render_as_string(hide_password=False)
    threading.Thread(target=_listen, args=(url,), name="event-listener", daemon=True).start()


from flask import Response
from flask_smorest import Blueprint

from app.blueprints.stream import service
from app.blueprints.stream.schema import StreamQuerySchema, StreamTicketSchema
from app.common.auth import current_actor, require_role
from app.common.docs import endpoint
from app.common.envelope import envelope
from app.common.responses import ok

bp = Blueprint("stream", __name__, description="Live updates over Server-Sent Events")
USERS = ("member", "supervisor", "manager", "admin")


@bp.route("/stream/ticket", methods=["POST"])
@endpoint(bp, "Issue a stream URL", "EventSource cannot send the Authorization header, so the client asks for a signed URL first. It is valid 60 seconds.", errors=(401,))
@require_role(*USERS)
@bp.response(200, envelope(StreamTicketSchema))
def ticket():
    return ok(service.ticket(current_actor()))


@bp.route("/stream", methods=["GET"])
@endpoint(
    bp,
    "Open the live update stream",
    "No Token: access is the signed URL from POST /stream/ticket. Sends `board` events (`board_id`) for boards the user can open and `notification` events (`user_id`) for the user's own inbox. Events carry ids only; fetch the data through the normal endpoints. The stream closes after 30 minutes; reconnect with a new ticket.",
    auth="none",
    errors=(401, 429),
)
@bp.arguments(StreamQuerySchema, location="query")
@bp.response(200, description="Event frames", content_type="text/event-stream")
def stream(query):
    frames = service.open_stream(query["user"], query["exp"], query["sig"])
    return Response(frames, mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

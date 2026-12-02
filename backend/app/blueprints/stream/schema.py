from marshmallow import fields

from app.common.fields import BaseSchema


class StreamTicketSchema(BaseSchema):
    url = fields.String(metadata={"description": "Signed stream URL for EventSource; valid 60 seconds"})
    expires_at = fields.Integer(metadata={"description": "Unix time the URL stops working"})


class StreamQuerySchema(BaseSchema):
    user = fields.String(required=True)
    exp = fields.String(required=True)
    sig = fields.String(required=True)

import io
from types import SimpleNamespace

from app.common.object_store import PRESIGN_SECONDS, LocalObjects, S3Objects, get_store


class FakeClient:
    def __init__(self):
        self.uploaded = {}
        self.deleted = []
        self.presigned = None

    def upload_fileobj(self, stream, bucket, key, ExtraArgs):
        self.uploaded[(bucket, key)] = (stream.read(), ExtraArgs)

    def delete_object(self, Bucket, Key):
        self.deleted.append((Bucket, Key))

    def generate_presigned_url(self, op, Params, ExpiresIn):
        self.presigned = (op, Params, ExpiresIn)
        return "https://files.example/signed"


def test_s3_put_uploads_the_stream_with_its_content_type(ctx):
    client = FakeClient()
    S3Objects(client, "bucket").put("a.pdf", SimpleNamespace(stream=io.BytesIO(b"pdf")), "application/pdf")
    assert client.uploaded[("bucket", "a.pdf")] == (b"pdf", {"ContentType": "application/pdf"})


def test_s3_delete_removes_the_object_and_survives_an_error(ctx):
    client = FakeClient()
    S3Objects(client, "bucket").delete("a.pdf")
    assert client.deleted == [("bucket", "a.pdf")]

    def boom(**_):
        raise RuntimeError("down")

    client.delete_object = boom
    S3Objects(client, "bucket").delete("b.pdf")


def test_s3_respond_redirects_to_a_short_lived_download_link(ctx):
    client = FakeClient()
    with ctx.test_request_context():
        response = S3Objects(client, "bucket").respond("a.pdf", "application/pdf", "Brief 1.pdf")
    assert response.status_code == 302 and response.headers["Location"] == "https://files.example/signed"
    op, params, expires = client.presigned
    assert op == "get_object" and expires == PRESIGN_SECONDS
    assert params["Key"] == "a.pdf" and params["ResponseContentType"] == "application/pdf"
    assert params["ResponseContentDisposition"] == "attachment; filename*=UTF-8''Brief%201.pdf"


def test_local_store_is_used_without_a_bucket(ctx):
    assert isinstance(get_store(), LocalObjects)


def test_s3_store_is_used_with_a_bucket(ctx):
    ctx.config["S3_BUCKET"] = "bucket"
    ctx.extensions["object_store"] = S3Objects(FakeClient(), "bucket")
    assert isinstance(get_store(), S3Objects)

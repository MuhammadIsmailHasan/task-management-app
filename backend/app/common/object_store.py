import os
from urllib.parse import quote

from flask import current_app, redirect, send_file

PRESIGN_SECONDS = 60


class LocalObjects:
    def put(self, key, upload, content_type):
        directory = current_app.config["UPLOAD_DIR"]
        os.makedirs(directory, exist_ok=True)
        upload.save(os.path.join(directory, key))

    def delete(self, key):
        try:
            os.remove(os.path.join(current_app.config["UPLOAD_DIR"], key))
        except OSError:
            pass

    def respond(self, key, mime, name):
        path = os.path.join(current_app.config["UPLOAD_DIR"], key)
        return send_file(path, mimetype=mime, as_attachment=True, download_name=name)


class S3Objects:
    def __init__(self, client, bucket):
        self.client = client
        self.bucket = bucket

    def put(self, key, upload, content_type):
        self.client.upload_fileobj(upload.stream, self.bucket, key, ExtraArgs={"ContentType": content_type})

    def delete(self, key):
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except Exception:
            current_app.logger.warning("could not delete %s from S3", key)

    def respond(self, key, mime, name):
        params = {
            "Bucket": self.bucket,
            "Key": key,
            "ResponseContentType": mime,
            "ResponseContentDisposition": f"attachment; filename*=UTF-8''{quote(name)}",
        }
        url = self.client.generate_presigned_url("get_object", Params=params, ExpiresIn=PRESIGN_SECONDS)
        return redirect(url, code=302)


_LOCAL = LocalObjects()


def get_store():
    bucket = current_app.config.get("S3_BUCKET")
    if not bucket:
        return _LOCAL
    store = current_app.extensions.get("object_store")
    if store is None:
        import boto3
        from botocore.config import Config

        client = boto3.client("s3", region_name=current_app.config.get("S3_REGION") or None, config=Config(signature_version="s3v4"))
        store = current_app.extensions["object_store"] = S3Objects(client, bucket)
    return store

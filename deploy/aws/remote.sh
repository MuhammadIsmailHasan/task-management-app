#!/usr/bin/env bash
set -euo pipefail
export PATH="$PATH:/snap/bin"
: "${REGISTRY:?}" "${TAG:?}" "${AWS_REGION:?}" "${COMPOSE_B64:?}"

STATE=/srv/revoboard
DIR=$STATE/aws
APP=$STATE/app
install -d "$DIR"
exec 9>"$DIR/deploy.lock"
flock 9

printf '%s' "$COMPOSE_B64" | base64 -d > "$DIR/compose.yaml"
command -v aws >/dev/null || { echo "aws cli is not installed on this server"; exit 1; }
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY"

PREVIOUS=$(cat "$DIR/current-tag" 2>/dev/null || true)
dc() {
  local tag=$1
  shift
  REGISTRY="$REGISTRY/" TAG="$tag" docker compose -f "$DIR/compose.yaml" --project-directory "$APP" "$@"
}
healthy() {
  for _ in $(seq 1 45); do
    curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:5001/api/health &&
      curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:3000/app/login && return 0
    sleep 2
  done
  return 1
}

echo "== pull $TAG"
dc "$TAG" pull
echo "== up"
dc "$TAG" up -d --no-build

if healthy; then
  echo "$TAG" > "$DIR/current-tag"
  docker image prune -af --filter "until=168h" >/dev/null || true
  echo "Deployed $TAG"
  exit 0
fi

echo "== failed"
dc "$TAG" logs --tail 30 || true
if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$TAG" ]; then
  echo "== rollback to $PREVIOUS"
  dc "$PREVIOUS" up -d --no-build
  if healthy; then echo "Rolled back to $PREVIOUS; the database schema was not changed back"; else echo "Rollback failed as well"; fi
fi
exit 1

#!/usr/bin/env bash
set -euo pipefail

image="${1:?Usage: image-test.sh IMAGE}"
export ZUWENDUNG_URL=http://localhost:8210
export ZUWENDUNG_SECRET_KEY
ZUWENDUNG_SECRET_KEY="$(openssl rand -base64 32)"
export ZUWENDUNG_SETUP_CODE
ZUWENDUNG_SETUP_CODE="$(openssl rand -hex 6 | tr '0-9a-f' '23456789ABCDEFGH' | sed -E 's/(.{4})(.{4})(.{4})/\1-\2-\3/')"
container="$(docker run --detach -e ZUWENDUNG_URL -e ZUWENDUNG_SECRET_KEY -e ZUWENDUNG_SETUP_CODE "$image")"
trap 'docker rm --force "$container" >/dev/null 2>&1 || true' EXIT
for ((attempt=0; attempt<30; attempt++)); do
    if docker exec "$container" /usr/local/bin/zuwendung health; then
        exit 0
    fi
    sleep 1
done
docker logs "$container"
exit 1

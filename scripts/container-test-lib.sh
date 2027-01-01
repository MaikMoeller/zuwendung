# Shared lifecycle for the two image checks.
init_test() {
    umask 077
    scratch="$(mktemp -d)"
    volume="zuwendung-${scratch##*/}"
    container=""
    trap cleanup_test EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    docker volume create "$volume" >/dev/null
    export ZUWENDUNG_URL=http://127.0.0.1:8210
    export ZUWENDUNG_SECRET_KEY ZUWENDUNG_SETUP_CODE
    ZUWENDUNG_SECRET_KEY="$(head -c 32 /dev/urandom | base64)"
    ZUWENDUNG_SETUP_CODE="$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n' |
        tr '0-9a-f' '23456789ABCDEFGH' | sed -E 's/(.{4})(.{4})(.{4})/\1-\2-\3/')"
}

start_app() {
    container="$(docker create --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
        --cap-drop ALL --security-opt no-new-privileges --memory 512m --user 65532:65532 \
        --mount "type=volume,src=$volume,dst=/data" \
        -e ZUWENDUNG_URL -e ZUWENDUNG_SECRET_KEY "$@" "$image")"
    docker start "$container" >/dev/null
    wait_for_health
}

wait_for_health() {
    local deadline=$((SECONDS + 30))
    while ((SECONDS < deadline)); do
        if [[ "$(docker inspect --format '{{.State.Running}}' "$container")" != true ]]; then
            break
        fi
        if timeout 4s docker exec "$container" /usr/local/bin/zuwendung health >/dev/null 2>&1; then
            return
        fi
        sleep 0.2
    done
    echo "Container did not become healthy" >&2
    return 1
}

stop_app() {
    local started=$SECONDS status
    docker kill --signal TERM "$container" >/dev/null || return 1
    if ! status="$(timeout 5s docker wait "$container")"; then
        echo "Container did not exit within five seconds of SIGTERM" >&2
        return 1
    fi
    if [[ "$status" != 0 ]]; then
        echo "Container exited with status $status after SIGTERM" >&2
        return 1
    fi
    printf 'Container exited with status 0 after SIGTERM (%ss)\n' "$((SECONDS - started))"
}

remove_app() {
    docker rm "$container" >/dev/null || return 1
    container=""
}

cleanup_test() {
    local status=$?
    if [[ -n "$container" ]]; then
        if ((status != 0)); then
            docker logs "$container" >&2 || true
        fi
        if [[ "$(docker inspect --format '{{.State.Running}}' "$container")" == true ]]; then
            stop_app || { ((status != 0)) || status=1; }
        fi
        if ! remove_app; then
            ((status != 0)) || status=1
            docker rm --force "$container" >/dev/null || true
        fi
    fi
    docker volume rm "$volume" >/dev/null || { ((status != 0)) || status=1; }
    rm -rf -- "$scratch"
    exit "$status"
}

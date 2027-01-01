#!/usr/bin/env bash
set -euo pipefail

image="${1:?Usage: restore-test.sh IMAGE}"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$script_dir/container-test-lib.sh"
tools_image="$(awk 'NR == 1 && $1 == "FROM" { print $2 }' "$script_dir/../Containerfile")"

archive_tool() {
    docker run --rm --network none --user 0:0 --entrypoint sh \
        --mount "type=bind,src=$scratch,dst=/backup" \
        --mount "type=volume,src=$volume,dst=/data" \
        "$tools_image" "$@"
}

api_test() {
    docker run --rm -i --network "container:$container" --user 0:0 --entrypoint bun \
        --env ZUWENDUNG_URL --env ZUWENDUNG_SETUP_CODE \
        --mount "type=bind,src=$scratch,dst=/test" \
        "$tools_image" --no-env-file run - "$@" < "$script_dir/restore-test.ts"
}

restore() {
    archive_tool -eu -c '
        archive="/backup/$1"
        if ! gzip -t "$archive" || ! entries="$(tar -tzf "$archive")"; then
            echo "Invalid backup archive" >&2
            exit 1
        fi
        if ! printf "%s\n" "$entries" | grep -Fxq "./zuwendung.sqlite"; then
            echo "Backup archive is missing zuwendung.sqlite" >&2
            exit 1
        fi
        tar --extract --gzip --file "$archive" --directory /data \
            --numeric-owner --same-owner --same-permissions
    ' sh "$1"
}

expect_restore_failure() {
    local output
    if output="$(restore "$1" 2>&1)" || [[ "$output" != *"$2"* ]]; then
        printf 'Expected restore of %s to fail with %s. Output:\n%s\n' "$1" "$2" "$output" >&2
        exit 1
    fi
    printf 'Rejected %s: %s\n' "$1" "$2"
}

init_test
start_app -e ZUWENDUNG_SETUP_CODE
api_test seed
stop_app
remove_app
archive_tool -eu -c 'tar --numeric-owner -czf /backup/backup.tar.gz -C /data .'

unset ZUWENDUNG_SETUP_CODE
start_app
api_test later
stop_app
remove_app

docker volume rm "$volume" >/dev/null
docker volume create "$volume" >/dev/null
printf 'corrupt backup\n' > "$scratch/damaged.tar.gz"
archive_tool -eu -c 'tar -czf /backup/no-database.tar.gz --files-from /dev/null'
expect_restore_failure damaged.tar.gz "Invalid backup archive"
expect_restore_failure no-database.tar.gz "Backup archive is missing zuwendung.sqlite"
restore backup.tar.gz

start_app
api_test verify
stop_app

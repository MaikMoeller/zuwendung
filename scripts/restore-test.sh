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

check_database() {
    docker run --rm --network none --user 65532:65532 --entrypoint bun \
        --mount "type=volume,src=$volume,dst=/data" \
        "$tools_image" --no-env-file -e '
        import { Database } from "bun:sqlite";
        const db = new Database("/data/zuwendung.sqlite", { readwrite: true });
        try {
            const rows = db.query("PRAGMA integrity_check").values();
            if (rows.length !== 1 || rows[0][0] !== "ok") {
                throw new Error(JSON.stringify(rows));
            }
        } finally {
            db.close();
        }
    '
}

empty_volume() {
    docker volume rm "$volume" >/dev/null
    docker volume create "$volume" >/dev/null
}

# SQLite opens this database without an error, only the integrity check reports the missing index row.
create_index_damage() {
    docker run --rm --network none --user 0:0 --entrypoint bun \
        --mount "type=volume,src=$volume,dst=/data" \
        "$tools_image" --no-env-file -e '
        import { Database } from "bun:sqlite";
        const path = "/data/zuwendung.sqlite";
        const db = new Database(path, { create: true });
        db.run("CREATE TABLE sample (value TEXT)");
        db.run("CREATE INDEX sample_value ON sample (value)");
        db.run("INSERT INTO sample VALUES (1)");
        const [[root]] = db.query("SELECT rootpage FROM sqlite_master WHERE type = \"index\"").values();
        const [[pageSize]] = db.query("PRAGMA page_size").values();
        db.close();
        const bytes = Buffer.from(await Bun.file(path).arrayBuffer());
        // Bytes 3 and 4 of a b-tree page hold its number of cells.
        bytes.writeUInt16BE(0, (root - 1) * pageSize + 3);
        await Bun.write(path, bytes);
    '
    archive_tool -eu -c 'chown -R 65532:65532 /data'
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
    ' sh "$1" || return
    if ! check_database; then
        echo "SQLite integrity check failed" >&2
        return 1
    fi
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

empty_volume
printf 'corrupt backup\n' > "$scratch/damaged.tar.gz"
archive_tool -eu -c 'tar -czf /backup/no-database.tar.gz --files-from /dev/null'
archive_tool -eu -c '
    mkdir /tmp/damaged-db
    printf "not a SQLite database\n" > /tmp/damaged-db/zuwendung.sqlite
    tar --numeric-owner --owner=65532 --group=65532 -czf /backup/damaged-db.tar.gz -C /tmp/damaged-db .
'
expect_restore_failure damaged.tar.gz "Invalid backup archive"
expect_restore_failure no-database.tar.gz "Backup archive is missing zuwendung.sqlite"
expect_restore_failure damaged-db.tar.gz "SQLITE_NOTADB"
empty_volume
create_index_damage
archive_tool -eu -c 'tar --numeric-owner -czf /backup/damaged-index.tar.gz -C /data .'
empty_volume
expect_restore_failure damaged-index.tar.gz "missing from index"
empty_volume
restore backup.tar.gz

start_app
api_test verify
stop_app

#!/usr/bin/env bash
set -euo pipefail

image="${1:?Usage: image-test.sh IMAGE}"
source "$(dirname "${BASH_SOURCE[0]}")/container-test-lib.sh"

init_test
start_app -e ZUWENDUNG_SETUP_CODE
docker cp "$container:/usr/share/licenses/zuwendung" "$scratch/licenses" >/dev/null
cmp LICENSE "$scratch/licenses/LICENSE"
cmp NOTICE "$scratch/licenses/NOTICE"
grep -q '^better-auth ' "$scratch/licenses/THIRD-PARTY-LICENSES.txt"
echo "Image carries its license texts"
stop_app
docker start "$container" >/dev/null
wait_for_health
stop_app
echo "Hardened image stayed healthy on restart with the same volume"

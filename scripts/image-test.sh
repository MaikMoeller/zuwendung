#!/usr/bin/env bash
set -euo pipefail

image="${1:?Usage: image-test.sh IMAGE}"
source "$(dirname "${BASH_SOURCE[0]}")/container-test-lib.sh"

init_test
start_app -e ZUWENDUNG_SETUP_CODE
docker cp "$container:/usr/share/licenses/zuwendung" "$scratch/licenses" >/dev/null
cmp LICENSE "$scratch/licenses/LICENSE"
cmp NOTICE "$scratch/licenses/NOTICE"
# Prints the section of one package, sections are separated by a line of 80 equal signs
license_section() {
    awk -v name="$1 " '
        length($0) == 80 && /^=+$/ { first = 1; inside = 0; next }
        first && NF { inside = index($0, name) == 1; first = 0 }
        inside
    ' "$scratch/licenses/THIRD-PARTY-LICENSES.txt"
}
while IFS='|' read -r package notice; do
    license_section "$package" | grep -F "$notice" >/dev/null ||
        { echo "License notice of $package lacks: $notice" >&2; exit 1; }
done <<'NOTICES'
better-auth|Permission is hereby granted
vite|Permission is hereby granted
@inlang/paraglide-js|Permission is hereby granted
nodemailer|Mathias Bynens
pako|Jean-loup Gailly
@pdf-lib/standard-fonts|Christopher Brown
drizzle-orm|TERMS AND CONDITIONS FOR USE
NOTICES
echo "Image carries its license texts"
stop_app
docker start "$container" >/dev/null
wait_for_health
stop_app
echo "Hardened image stayed healthy on restart with the same volume"

#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
runtime=node
if [ -x "$root/bin/node" ]; then runtime="$root/bin/node"; fi
exec "$runtime" "$root/upgrade.mjs" "$@"

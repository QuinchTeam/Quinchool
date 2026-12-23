#!/usr/bin/env bash
set -euo pipefail

# A cached Google DNS response can still return 200 during cutover.
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
for attempt in {1..30}; do
  if curl -fsS --max-time 15 -D "$temp/headers" -o "$temp/body" "$1" &&
    grep -qi '^cf-ray:' "$temp/headers"; then
    cat "$temp/body"
    exit 0
  fi
  sleep 5
done
echo "Cloudflare did not serve $1 before the deadline" >&2
exit 1

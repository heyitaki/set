#!/bin/sh
# Runs the multi-finger tap probe (Tap.m) against the Set app installed on a booted simulator.
#   run.sh <simulator udid> [link]
# The link opens a board in a fresh launch, for example 'set://solo/findall?seed=findall:E2EAAAAAAAAA'
# or 'set://solo/full' (never the Daily, the day's one ranked game); without it the probe uses the board
# already on screen. MODES and PER pass through from the environment (Tap.m documents them). Exits
# non-zero when a burst fails or the run stops early.
set -eu
[ $# -ge 1 ] || { echo "usage: run.sh <simulator udid> [link]" >&2; exit 2; }
cd "$(dirname "$0")"
# Read the one value: app.env is a GitHub env file, which sh cannot source once a value holds a space.
BUNDLE_ID=$(sed -n 's/^BUNDLE_ID=//p' ../../../../.github/app.env)
# Per simulator, so two runs do not share a build directory or a log.
out=${TMPDIR:-/tmp}/set-multitouch-$1
status=0
TEST_RUNNER_BUNDLE_ID=$BUNDLE_ID TEST_RUNNER_LINK=${2-} TEST_RUNNER_MODES=${MODES-} TEST_RUNNER_PER=${PER-} \
  xcodebuild test -project Tap.xcodeproj -scheme Tap -destination "id=$1" -derivedDataPath "$out" \
  >"$out.log" 2>&1 || status=$?
grep -o 'TAP .*' "$out.log" || true
[ "$status" -eq 0 ] || { grep -E 'error:|\*\* ' "$out.log" | tail -n 20; echo "full log: $out.log"; }
exit "$status"

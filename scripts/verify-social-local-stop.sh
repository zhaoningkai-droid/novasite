#!/usr/bin/env bash
set -euo pipefail

# Exercise the real stop functions with process operations replaced by stubs.
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/novasite-local.sh"
test_dir="$(mktemp -d)"
trap 'rm -rf "$test_dir"' EXIT
SOCIAL_WORKER_PID_FILE="$test_dir/worker.pid"
printf '12345\n' > "$SOCIAL_WORKER_PID_FILE"
running=1
social_worker_running() { [[ "$running" == 1 ]]; }
kill() { return 0; }
sleep() { return 0; }
say() { :; }
stop_translation_worker() { touch "$test_dir/translation-stopped"; }
stop_video_worker() { touch "$test_dir/video-stopped"; }
listener_pid() { :; }

if (stop) >/dev/null 2>&1; then
  printf 'Expected stop to fail while social worker is still running\n' >&2
  exit 1
fi
[[ -f "$SOCIAL_WORKER_PID_FILE" && ! -e "$test_dir/translation-stopped" && ! -e "$test_dir/video-stopped" ]]
running=0
stop >/dev/null
[[ ! -e "$SOCIAL_WORKER_PID_FILE" && -e "$test_dir/translation-stopped" && -e "$test_dir/video-stopped" ]]
printf 'PASS social shutdown preserves backend while worker is still running\n'

#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
name="novasite-next-e2e-$$"
build=".next-social-isolated-$$"
dir=$(mktemp -d "${TMPDIR:-/tmp}/novasite-social-next.XXXXXXXX")
server=""
worker=""
cleanup() {
  if [[ -n "$worker" ]]; then kill -TERM "$worker" 2>/dev/null || true; wait "$worker" 2>/dev/null || true; fi
  if [[ -n "$server" ]]; then kill -TERM "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; fi
  docker stop "$name" >/dev/null 2>&1 || true
  node -e 'const fs=require("node:fs");const p=process.argv[1];if(/^\.next-social-isolated-\d+$/.test(p))fs.rmSync(p,{recursive:true,force:true})' "$build"
  node -e 'const fs=require("node:fs");const p=process.argv[1];const s=fs.readFileSync("tsconfig.json","utf8");fs.writeFileSync("tsconfig.json",s.split("\n").filter(l=>!l.includes(p+"/types/")&&!l.includes(p+"/dev/types/")).join("\n"))' "$build"
}
trap cleanup EXIT
if lsof -nP -iTCP:4190 -sTCP:LISTEN >/dev/null 2>&1; then echo "Port 4190 is occupied" >&2; exit 1; fi
docker run --rm -d --name "$name" -e POSTGRES_PASSWORD=fixture -e POSTGRES_DB=novasite_social_next_test -p 127.0.0.1::5432 postgres:16-alpine >/dev/null
port=$(docker port "$name" 5432/tcp | awk -F: '{print $NF}')
for i in {1..40}; do
  if docker exec "$name" pg_isready -U postgres -d novasite_social_next_test >/dev/null 2>&1; then break; fi
  sleep 1
done
export DATABASE_URL="postgres://postgres:fixture@127.0.0.1:$port/novasite_social_next_test"
export SOCIAL_NEXT_TEST_DATABASE_URL="$DATABASE_URL" SOCIAL_NEXT_TEST=true SOCIAL_NEXT_TEST_PASSWORD=fixture-password-only
export NODE_ENV=development PAYLOAD_SECRET=isolated-fixture-secret-not-for-production
export MEDIA_ACCESS_CONTROL_ENABLED=true MEDIA_PRIVATE_DIRECTORY="$dir/media" S3_ENABLED=false PLATFORM_DOMAINS_ENABLED=false
export NEXT_PUBLIC_SERVER_URL=http://127.0.0.1:4190 NOVASITE_DISABLE_SCHEMA_PUSH=false NEXT_TELEMETRY_DISABLED=1
export SOCIAL_SAU_ALLOW_PUBLISH=false SOCIAL_DOUYIN_PUBLISH_ENABLED=false SOCIAL_CHANNELS_PUBLISH_ENABLED=false SOCIAL_DOMESTIC_PUBLISH_ENABLED=false SOCIAL_META_ALLOW_PUBLISH=false SOCIAL_YOUTUBE_PUBLISH_ENABLED=false
export SOCIAL_WORKER_STATE_DIRECTORY="$dir/worker" NOVASITE_BUILD_DIR="$build"
mkdir -m 700 "$dir/media"
if [[ "${SOCIAL_NEXT_WORKER_TEST:-false}" == true ]]; then
  # The bridge executable is a local stub. No platform connector is installed here.
  export SOCIAL_NEXT_FAKE_BRIDGE=true SOCIAL_NEXT_FAKE_SCRIPT="$PWD/tests/fixtures/social-next-fake-bridge.py"
  export SOCIAL_NEXT_FAKE_LOG="$dir/fake-publishes.jsonl" SOCIAL_SAU_ROOT="$dir/fake-sau" SOCIAL_SAU_STATE_ROOT="$dir/fake-state"
  mkdir -p "$SOCIAL_SAU_ROOT/.venv/bin" "$SOCIAL_SAU_STATE_ROOT"
  chmod 700 "$SOCIAL_SAU_STATE_ROOT"
  touch "$SOCIAL_SAU_ROOT/conf.py" "$SOCIAL_NEXT_FAKE_LOG"
  cat > "$SOCIAL_SAU_ROOT/.venv/bin/python" <<'SH'
#!/bin/sh
exec python3 "$SOCIAL_NEXT_FAKE_SCRIPT" "$@"
SH
  chmod 700 "$SOCIAL_SAU_ROOT/.venv/bin/python"
  export SOCIAL_SAU_ALLOW_PUBLISH=true SOCIAL_DOUYIN_PUBLISH_ENABLED=true SOCIAL_CHANNELS_PUBLISH_ENABLED=true SOCIAL_DOMESTIC_PUBLISH_ENABLED=true
fi
if [[ "${SOCIAL_NEXT_DOMESTIC_AUTO_TEST:-false}" == true ]]; then
  [[ "${SOCIAL_NEXT_WORKER_TEST:-false}" == true ]] || { echo 'Worker test required' >&2; exit 1; }
  export SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED=true
fi
./node_modules/.bin/tsx tests/fixtures/social-next-seed.mts > "$dir/seed.log" 2>&1 || { tail -45 "$dir/seed.log"; exit 1; }
tail -3 "$dir/seed.log"
export NOVASITE_DISABLE_SCHEMA_PUSH=true
node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 4190 > "$dir/next.log" 2>&1 & server=$!
for i in {1..120}; do
  if curl -sf http://127.0.0.1:4190/health >/dev/null; then break; fi
  if ! kill -0 "$server" 2>/dev/null; then tail -50 "$dir/next.log"; exit 1; fi
  sleep 1
done
if [[ "${SOCIAL_NEXT_PLAN_LINK_TEST:-false}" == true ]]; then
  node tests/fixtures/social-next-plan-link.mjs || { tail -45 "$dir/next.log"; exit 1; }
elif [[ "${SOCIAL_NEXT_WORKER_TEST:-false}" == true ]]; then
  unset SOCIAL_WORKER_TARGET_IDS
  env NODE_ENV=production SOCIAL_WORKER_ENABLED=true SOCIAL_WORKER_MODE=manual \
    node --import ./scripts/verify-v1-node-style-hook.mjs --import tsx scripts/run-social-worker.mts > "$dir/worker.log" 2>&1 & worker=$!
  for i in {1..120}; do
    if [[ -f "$SOCIAL_WORKER_STATE_DIRECTORY/heartbeat.json" ]]; then break; fi
    if ! kill -0 "$worker" 2>/dev/null; then tail -40 "$dir/worker.log"; exit 1; fi
    sleep 0.5
  done
  [[ -f "$SOCIAL_WORKER_STATE_DIRECTORY/heartbeat.json" ]] || { tail -40 "$dir/worker.log"; exit 1; }
  if [[ "${SOCIAL_NEXT_DOMESTIC_AUTO_TEST:-false}" == true ]]; then
    node tests/fixtures/social-next-domestic-auto.mjs || { tail -40 "$dir/worker.log"; tail -35 "$dir/next.log"; exit 1; }
  else
    node tests/fixtures/social-next-worker-browser.mjs || { tail -40 "$dir/worker.log"; tail -35 "$dir/next.log"; exit 1; }
  fi
else
  node tests/fixtures/social-next-browser.mjs || { tail -55 "$dir/next.log"; exit 1; }
  ./node_modules/.bin/tsx tests/fixtures/social-next-executor.mts || { tail -30 "$dir/next.log"; exit 1; }
fi
echo "Isolated test logs: $dir"

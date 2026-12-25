#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME_DIR="$PROJECT_DIR/.codex-runtime"
PID_FILE="$RUNTIME_DIR/next-dev.pid"
LOG_FILE="$RUNTIME_DIR/next-dev.log"
TRANSLATION_PID_FILE="$RUNTIME_DIR/product-translation-worker.pid"
TRANSLATION_LOG_FILE="$RUNTIME_DIR/product-translation-worker.log"
VIDEO_WORKER_PID_FILE="$RUNTIME_DIR/video-worker.pid"
VIDEO_WORKER_LOG_FILE="$RUNTIME_DIR/video-worker.log"
VIDEO_WORKER_STATUS_FILE="$RUNTIME_DIR/video-worker-status.json"
SOCIAL_WORKER_PID_FILE="$RUNTIME_DIR/social-manual-worker.pid"
SOCIAL_WORKER_LOG_FILE="$RUNTIME_DIR/social-manual-worker.log"
DEFAULT_VIDEO_ENGINE_DIR="$(cd "$PROJECT_DIR/../../../../Video production/novasite-video-engine" 2>/dev/null && pwd || true)"
VIDEO_ENGINE_DIR="${VIDEO_ENGINE_ROOT:-$DEFAULT_VIDEO_ENGINE_DIR}"
PORT="${NOVASITE_PORT:-3100}"
BASE_URL="http://localhost:${PORT}"

say() { printf '\nNovaSite · %s\n' "$*"; }
fail() { printf '\nNovaSite 启动失败：%s\n' "$*" >&2; exit 1; }

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "未找到 $1。请先安装后重试。"
}

ensure_docker() {
  if docker info >/dev/null 2>&1; then return; fi
  if [[ "$(uname)" == "Darwin" ]]; then
    say "正在打开 Docker，首次启动可能需要一点时间…"
    open -a Docker >/dev/null 2>&1 || true
  fi
  for _ in $(seq 1 45); do
    docker info >/dev/null 2>&1 && return
    sleep 2
  done
  fail "Docker 尚未就绪。请打开 Docker Desktop，等待其显示“正在运行”后再执行此命令。"
}

ensure_database() {
  docker compose up -d postgres >/dev/null
  for _ in $(seq 1 30); do
    if docker compose exec -T postgres pg_isready -U novasite -d novasite >/dev/null 2>&1; then return; fi
    sleep 1
  done
  fail "PostgreSQL 未能在 30 秒内就绪。请执行 docker compose logs postgres 查看原因。"
}

listener_pid() {
  lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true
}

listener_is_this_project() {
  local pid="$1"
  local cwd
  cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1 || true)"
  [[ "$cwd" == "$PROJECT_DIR" ]]
}

health_is_ok() {
  curl --fail --silent --max-time 5 "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1
}

translation_worker_running() {
  [[ -f "$TRANSLATION_PID_FILE" ]] || return 1
  local worker_pid worker_command
  worker_pid="$(cat "$TRANSLATION_PID_FILE")"
  [[ "$worker_pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$worker_pid" 2>/dev/null || return 1
  worker_command="$(ps -p "$worker_pid" -o command= 2>/dev/null || true)"
  [[ "$worker_command" == *"scripts/run-product-translations.mts"* ]]
}

start_translation_worker() {
  node --env-file=.env --input-type=module -e 'process.exit(process.env.PRODUCT_TRANSLATION_QUEUE_ENABLED === "true" ? 0 : 1)' || return 0
  translation_worker_running && return 0
  mkdir -p "$RUNTIME_DIR"
  nohup env NODE_ENV=production node --env-file=.env \
    --import ./scripts/verify-v1-node-style-hook.mjs --import tsx \
    scripts/run-product-translations.mts >> "$TRANSLATION_LOG_FILE" 2>&1 < /dev/null &
  printf '%s\n' "$!" > "$TRANSLATION_PID_FILE"
  say "后台翻译工作进程已启动；状态可通过 npm run local:status 查看。"
}

stop_translation_worker() {
  if translation_worker_running; then
    kill "$(cat "$TRANSLATION_PID_FILE")"
  fi
  rm -f "$TRANSLATION_PID_FILE"
}

find_existing_video_worker_pids() {
  pgrep -f "scripts/worker_daemon\.py" 2>/dev/null || true
}

video_worker_pid_valid() {
  local pid="$1"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  local cmd
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  [[ "$cmd" == *"worker_daemon.py"* ]]
}

video_worker_running() {
  if [[ -f "$VIDEO_WORKER_PID_FILE" ]]; then
    local pid
    pid="$(cat "$VIDEO_WORKER_PID_FILE" 2>/dev/null || true)"
    if video_worker_pid_valid "$pid"; then
      return 0
    fi
  fi
  local existing
  existing="$(find_existing_video_worker_pids | head -n 1 || true)"
  if [[ -n "$existing" ]] && video_worker_pid_valid "$existing"; then
    mkdir -p "$RUNTIME_DIR"
    printf '%s\n' "$existing" > "$VIDEO_WORKER_PID_FILE"
    return 0
  fi
  return 1
}

start_video_worker() {
  if [[ -z "$VIDEO_ENGINE_DIR" || ! -f "$VIDEO_ENGINE_DIR/scripts/worker_daemon.py" ]]; then
    say "提示：未检测到 novasite-video-engine 目录（可通过 VIDEO_ENGINE_ROOT 指定），跳过启动 AI 云剪 Worker。"
    return 0
  fi
  if [[ ! -x "$VIDEO_ENGINE_DIR/.venv/bin/python" ]]; then
    say "提示：未找到视频引擎 Python 虚拟环境 ($VIDEO_ENGINE_DIR/.venv/bin/python)，跳过启动 AI 云剪 Worker。"
    return 0
  fi

  if video_worker_running; then
    local cur_pid
    cur_pid="$(cat "$VIDEO_WORKER_PID_FILE")"
    say "AI 云剪 Worker 已在运行（PID ${cur_pid}），跳过重复启动。"
    return 0
  fi

  # 清理电脑重启或异常崩溃后遗留的陈旧 PID 文件
  rm -f "$VIDEO_WORKER_PID_FILE"
  mkdir -p "$RUNTIME_DIR"

  (
    cd "$VIDEO_ENGINE_DIR"
    nohup "$VIDEO_ENGINE_DIR/.venv/bin/python" scripts/worker_daemon.py \
      --url "http://127.0.0.1:${PORT}" >> "$VIDEO_WORKER_LOG_FILE" 2>&1 < /dev/null &
    printf '%s\n' "$!" > "$VIDEO_WORKER_PID_FILE"
  )

  local new_pid
  new_pid="$(cat "$VIDEO_WORKER_PID_FILE" 2>/dev/null || true)"
  sleep 1.5
  if video_worker_pid_valid "$new_pid"; then
    say "AI 云剪 Worker 已启动（PID ${new_pid}）；日志：$VIDEO_WORKER_LOG_FILE"
  else
    printf '\nNovaSite 告警：AI 云剪 Worker 启动后异常退出！最近日志：\n' >&2
    tail -n 15 "$VIDEO_WORKER_LOG_FILE" >&2 || true
    printf '\n请排查上述日志后重新执行 npm run local:start 或 bash scripts/novasite-local.sh worker-start。\n' >&2
  fi
}

stop_video_worker() {
  local stopped=0
  if [[ -f "$VIDEO_WORKER_PID_FILE" ]]; then
    local pid
    pid="$(cat "$VIDEO_WORKER_PID_FILE" 2>/dev/null || true)"
    if video_worker_pid_valid "$pid"; then
      kill "$pid" 2>/dev/null || true
      for _ in $(seq 1 8); do
        kill -0 "$pid" 2>/dev/null || break
        sleep 1
      done
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
      stopped=1
    fi
  fi

  local extra_pids
  extra_pids="$(find_existing_video_worker_pids)"
  if [[ -n "$extra_pids" ]]; then
    for epid in $extra_pids; do
      if video_worker_pid_valid "$epid"; then
        kill "$epid" 2>/dev/null || true
        stopped=1
      fi
    done
    sleep 1
  fi

  rm -f "$VIDEO_WORKER_PID_FILE"
  if [[ "$stopped" == "1" ]]; then
    say "AI 云剪 Worker 已停止。"
  fi
}

social_worker_running() {
  [[ -f "$SOCIAL_WORKER_PID_FILE" ]] || return 1
  local pid command
  pid="$(cat "$SOCIAL_WORKER_PID_FILE" 2>/dev/null || true)"
  [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null || return 1
  command="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  [[ "$command" == *"scripts/run-social-worker.mts"* ]]
}

social_worker_ready() {
  social_worker_running &&
    node "$PROJECT_DIR/scripts/social-worker-health.mjs" "$RUNTIME_DIR/social-manual-state" "${1:-0}" >/dev/null 2>&1
}

start_social_worker() {
  if social_worker_running; then
    social_worker_ready || say "社媒执行服务进程仍在运行，暂未收到有效心跳；请查看社媒日志。"
    return 0
  fi
  mkdir -p "$RUNTIME_DIR/social-manual-state"
  chmod 700 "$RUNTIME_DIR/social-manual-state"
  local started_at
  started_at="$(node -p 'Date.now()')"
  nohup env NODE_ENV=production SOCIAL_WORKER_ENABLED=true SOCIAL_WORKER_MODE=manual \
    SOCIAL_WORKER_STATE_DIRECTORY="$RUNTIME_DIR/social-manual-state" \
    node --env-file=.env --import ./scripts/verify-v1-node-style-hook.mjs --import tsx \
    scripts/run-social-worker.mts >> "$SOCIAL_WORKER_LOG_FILE" 2>&1 < /dev/null &
  printf '%s\n' "$!" > "$SOCIAL_WORKER_PID_FILE"
  for _ in $(seq 1 30); do
    social_worker_ready "$started_at" && return 0
    kill -0 "$(cat "$SOCIAL_WORKER_PID_FILE")" 2>/dev/null || break
    sleep 1
  done
  say "社媒执行服务尚未就绪，后台仍可使用；请查看日志：$SOCIAL_WORKER_LOG_FILE"
}

stop_social_worker() {
  if social_worker_running; then
    kill "$(cat "$SOCIAL_WORKER_PID_FILE")" 2>/dev/null || true
    for _ in $(seq 1 10); do
      social_worker_running || break
      sleep 1
    done
    if social_worker_running; then
      say "社媒执行服务正在结束当前任务，请稍后检查状态。"
      return 1
    fi
  fi
  rm -f "$SOCIAL_WORKER_PID_FILE"
}

start() {
  cd "$PROJECT_DIR"
  require_command docker
  require_command node
  require_command npm
  require_command curl
  require_command lsof
  [[ -f .env ]] || fail "缺少 .env。请从 .env.example 创建本地环境配置后再启动。"
  [[ -d node_modules ]] || fail "缺少 node_modules。请先执行 npm install。"
  mkdir -p "$RUNTIME_DIR"
  ensure_docker
  ensure_database

  if health_is_ok; then
    start_translation_worker
    start_video_worker
    start_social_worker
    say "后台已在运行：$BASE_URL/admin"
    [[ "${NOVASITE_NO_OPEN:-}" == "1" ]] || open "$BASE_URL/admin" >/dev/null 2>&1 || true
    return
  fi

  local occupied
  occupied="$(listener_pid)"
  if [[ -n "$occupied" ]]; then
    if listener_is_this_project "$occupied"; then
      fail "本项目旧服务占用了端口 ${PORT}，但健康检查没有通过。请先执行 npm run local:stop，再执行 npm run local:start。"
    fi
    fail "端口 ${PORT} 被其他程序占用（进程 ${occupied}）。NovaSite 没有关闭它，请先释放该端口后再启动。"
  fi

  rm -f "$PID_FILE"
  start_translation_worker
  start_video_worker
  start_social_worker
  say "正在启动后台。请保持此终端窗口打开；出现 Ready 后即可使用后台。"
  (
    for _ in $(seq 1 45); do
      if health_is_ok; then
        [[ "${NOVASITE_NO_OPEN:-}" == "1" ]] || open "$BASE_URL/admin" >/dev/null 2>&1 || true
        exit 0
      fi
      sleep 1
    done
  ) &
  # Local development must stay attached to the terminal. This prevents the OS or
  # an IDE from silently reaping a background Next.js process after the command exits.
  exec npm run dev
}

status() {
  cd "$PROJECT_DIR"
  printf '项目目录：%s\n' "$PROJECT_DIR"
  printf '数据库：'
  if docker compose exec -T postgres pg_isready -U novasite -d novasite >/dev/null 2>&1; then printf '正常\n'; else printf '不可用\n'; fi
  printf '后台：'
  if health_is_ok; then printf '正常（%s/admin）\n' "$BASE_URL"; else printf '未运行或不可用\n'; fi
  printf '后台翻译：'
  if translation_worker_running; then printf '工作进程运行中\n'; else printf '未运行（未启用时属正常）\n'; fi
  printf '社媒手动执行服务：'
  if social_worker_ready; then
    printf '在线（真实发送仍受独立开关控制）\n'
  elif social_worker_running; then
    printf '进程运行中，心跳异常或尚未就绪\n'
  else
    printf '未运行\n'
  fi
  printf 'AI 云剪 Worker：'
  if video_worker_running; then
    local wpid
    wpid="$(cat "$VIDEO_WORKER_PID_FILE" 2>/dev/null || true)"
    printf '在线（PID %s）\n' "$wpid"
  elif [[ -f "$VIDEO_WORKER_PID_FILE" ]]; then
    printf '异常退出（残留 PID %s 已失效，请执行 npm run local:start 恢复或查看 worker-logs）\n' "$(cat "$VIDEO_WORKER_PID_FILE" 2>/dev/null || echo '未知')"
  else
    printf '离线（未启动）\n'
  fi
}

stop() {
  cd "$PROJECT_DIR"
  stop_social_worker || fail "社媒执行服务尚未停止，后台保持运行。请稍后再次停止并核实在途记录。"
  stop_translation_worker
  stop_video_worker
  local pid
  pid="$(listener_pid)"
  if [[ -z "$pid" ]]; then
    say "后台未运行。"
    return
  fi
  listener_is_this_project "$pid" || fail "端口 ${PORT} 属于其他项目（进程 ${pid}），NovaSite 不会关闭它。"
  kill "$pid"
  for _ in $(seq 1 10); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill -0 "$pid" 2>/dev/null && fail "后台未能正常停止，请查看 $LOG_FILE。"
  say "后台已停止；数据库数据未受影响。"
}

logs() {
  [[ -f "$LOG_FILE" ]] || fail "尚无启动日志。请先执行 npm run local:start。"
  tail -n 80 "$LOG_FILE"
}

worker_logs() {
  [[ -f "$VIDEO_WORKER_LOG_FILE" ]] || fail "尚无 AI 云剪 Worker 日志。请先执行 npm run local:start。"
  tail -n 80 "$VIDEO_WORKER_LOG_FILE"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
case "${1:-start}" in
  start) start ;;
  status) status ;;
  stop) stop ;;
  logs) logs ;;
  worker-start) start_video_worker ;;
  worker-stop) stop_video_worker ;;
  worker-logs) worker_logs ;;
  *) printf '用法：npm run local:start | local:status | local:stop | local:logs\n' >&2; exit 2 ;;
esac
fi

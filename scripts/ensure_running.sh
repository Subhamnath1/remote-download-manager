#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$PROJECT_DIR/data/pids"
SUPERVISOR_PID_FILE="$PID_DIR/supervisor.pid"
BOT_PID_FILE="$PID_DIR/bot.pid"

is_alive() {
    [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null
}

if is_alive "$SUPERVISOR_PID_FILE" && is_alive "$BOT_PID_FILE"; then
    exit 0
fi

mkdir -p "$PROJECT_DIR/logs"
if command -v termux-wake-lock >/dev/null 2>&1; then
    timeout 4 termux-wake-lock || true
fi

if command -v setsid >/dev/null 2>&1; then
    setsid nohup "$PROJECT_DIR/scripts/start_all.sh" </dev/null >> "$PROJECT_DIR/logs/supervisor.log" 2>&1 &
else
    nohup "$PROJECT_DIR/scripts/start_all.sh" </dev/null >> "$PROJECT_DIR/logs/supervisor.log" 2>&1 &
fi

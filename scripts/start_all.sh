#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

if [ ! -f "$PROJECT_DIR/.env" ]; then
    echo "ERROR: .env not found. Run ./scripts/setup_termux.sh first." >&2
    exit 1
fi

# Load .env safely without executing unquoted spaces as shell commands
while IFS= read -r line; do
    line="${line%$'\r'}"
    case "$line" in
        ''|\#*) continue ;;
    esac
    if [[ "$line" == *=* ]]; then
        key="${line%%=*}"
        val="${line#*=}"
        key="${key//[[:space:]]/}"
        val="${val#\"}"
        val="${val%\"}"
        val="${val#\'}"
        val="${val%\'}"
        export "$key=$val"
    fi
done < "$PROJECT_DIR/.env"

resolve_path() {
    python - "$PROJECT_DIR" "$1" <<'PY'
import os, sys
from pathlib import Path
base = Path(sys.argv[1])
p = Path(os.path.expanduser(sys.argv[2]))
print(p if p.is_absolute() else (base / p).resolve())
PY
}

DOWNLOAD_DIR="$(resolve_path "${DOWNLOAD_DIR:-./downloads}")"
SESSION_FILE="$(resolve_path "${SESSION_FILE:-./data/aria2.session}")"
STATE_DB_PATH="$(resolve_path "${STATE_DB_PATH:-./data/bot_state.db}")"
LOG_DIR="$(resolve_path "${LOG_DIR:-./logs}")"
ARIA2_RPC_PORT="${ARIA2_RPC_PORT:-6800}"
if [ -z "${ARIA2_RPC_SECRET:-}" ]; then
    ARIA2_RPC_SECRET="$(python -c 'import secrets; print(secrets.token_hex(16))')"
    printf "\nARIA2_RPC_SECRET=%s\n" "$ARIA2_RPC_SECRET" >> "$PROJECT_DIR/.env"
    export ARIA2_RPC_SECRET
fi
MAX_CONCURRENT_DOWNLOADS="${MAX_CONCURRENT_DOWNLOADS:-3}"
RUNTIME_CONF="$PROJECT_DIR/config/aria2.runtime.conf"
PID_DIR="$PROJECT_DIR/data/pids"
SUPERVISOR_PID_FILE="$PID_DIR/supervisor.pid"
BOT_PID_FILE="$PID_DIR/bot.pid"
ARIA2_PID_FILE="$PID_DIR/aria2.pid"

mkdir -p "$DOWNLOAD_DIR" "$(dirname "$SESSION_FILE")" "$(dirname "$STATE_DB_PATH")" "$LOG_DIR" "$PID_DIR"
touch "$SESSION_FILE"

# Idempotent single-instance guard so boot/cron/JobScheduler never spawn duplicates
if [ -f "$SUPERVISOR_PID_FILE" ] && kill -0 "$(cat "$SUPERVISOR_PID_FILE")" 2>/dev/null; then
    echo "Supervisor already running (PID $(cat "$SUPERVISOR_PID_FILE"))."
    exit 0
fi

# Wait up to 30s for Android emulated storage (/sdcard) to mount after a reboot
for _ in $(seq 1 15); do
    if [ -w "$DOWNLOAD_DIR" ]; then
        break
    fi
    sleep 2
done

if [ ! -w "$DOWNLOAD_DIR" ]; then
    echo "ERROR: Download directory is not writable: $DOWNLOAD_DIR" >&2
    exit 1
fi

if command -v termux-wake-lock >/dev/null 2>&1; then
    timeout 4 termux-wake-lock || true
fi

render_aria2_conf() {
    python - "$PROJECT_DIR/config/aria2.conf.template" "$RUNTIME_CONF" <<PY
import sys
from pathlib import Path
tpl = Path(sys.argv[1]).read_text(encoding="utf-8")
replacements = {
    "\${ARIA2_RPC_PORT}": "${ARIA2_RPC_PORT}",
    "\${ARIA2_RPC_SECRET}": "${ARIA2_RPC_SECRET}",
    "\${DOWNLOAD_DIR}": "${DOWNLOAD_DIR}",
    "\${SESSION_FILE}": "${SESSION_FILE}",
    "\${MAX_CONCURRENT_DOWNLOADS}": "${MAX_CONCURRENT_DOWNLOADS}",
    "\${LOG_DIR}": "${LOG_DIR}",
}
for k, v in replacements.items():
    tpl = tpl.replace(k, v)
Path(sys.argv[2]).write_text(tpl, encoding="utf-8")
PY
    chmod 600 "$RUNTIME_CONF"
}

is_pid_running() {
    local pid_file="$1"
    [ -f "$pid_file" ] && kill -0 "$(cat "$pid_file")" 2>/dev/null
}

start_aria2() {
    if is_pid_running "$ARIA2_PID_FILE"; then
        return 0
    fi
    render_aria2_conf
    aria2c --conf-path="$RUNTIME_CONF" --daemon=true
    pgrep -n -f "aria2c --conf-path=$RUNTIME_CONF" > "$ARIA2_PID_FILE" || true

    # Wait up to 10s for RPC socket
    for _ in $(seq 1 20); do
        if python - "$ARIA2_RPC_PORT" <<'PY' >/dev/null 2>&1
import socket, sys
s = socket.socket()
s.settimeout(0.5)
s.connect(("127.0.0.1", int(sys.argv[1])))
s.close()
PY
        then
            echo "aria2c RPC ready on 127.0.0.1:${ARIA2_RPC_PORT}"
            return 0
        fi
        sleep 0.5
    done
    echo "WARNING: aria2c started, waiting for RPC readiness in bot..."
}

STOP_REQUESTED=0
cleanup() {
    STOP_REQUESTED=1
    if is_pid_running "$BOT_PID_FILE"; then
        kill -TERM "$(cat "$BOT_PID_FILE")" 2>/dev/null || true
        wait "$(cat "$BOT_PID_FILE")" 2>/dev/null || true
    fi
    rm -f "$SUPERVISOR_PID_FILE" "$BOT_PID_FILE"
    if command -v termux-wake-unlock >/dev/null 2>&1; then
        termux-wake-unlock || true
    fi
}
trap cleanup INT TERM

echo "$$" > "$SUPERVISOR_PID_FILE"
start_aria2

BACKOFF=5
while [ "$STOP_REQUESTED" -eq 0 ]; do
    start_aria2
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting Telegram bot..."
    START_EPOCH=$(date +%s)
    python "$PROJECT_DIR/main.py" &
    BOT_PID=$!
    echo "$BOT_PID" > "$BOT_PID_FILE"

    set +e
    wait "$BOT_PID"
    EXIT_CODE=$?
    set -e
    rm -f "$BOT_PID_FILE"

    if [ "$STOP_REQUESTED" -eq 1 ] || [ "$EXIT_CODE" -eq 0 ] || [ "$EXIT_CODE" -eq 2 ]; then
        echo "Bot exited with code $EXIT_CODE; supervisor stopping."
        break
    fi

    # Exit code 42 signals an intentional self-update restart with zero delay
    if [ "$EXIT_CODE" -eq 42 ]; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] Restarting immediately after update..."
        BACKOFF=5
        continue
    fi

    # Reset backoff if the bot ran stably for over 60 seconds
    NOW_EPOCH=$(date +%s)
    if [ $((NOW_EPOCH - START_EPOCH)) -ge 60 ]; then
        BACKOFF=5
    fi

    echo "[$(date '+%Y-%m-%d %H:%M:%S')] Bot crashed (exit=$EXIT_CODE). Restarting in ${BACKOFF}s..."
    sleep "$BACKOFF"
    if [ "$BACKOFF" -lt 60 ]; then
        BACKOFF=$((BACKOFF * 2))
    fi
done

cleanup

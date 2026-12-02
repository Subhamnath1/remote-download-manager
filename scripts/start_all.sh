#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

# Ensure Termux binaries are on PATH even when invoked from JobScheduler, Termux:Boot, or crond
export HOME="${HOME:-/data/data/com.termux/files/home}"
if [ -z "${PREFIX:-}" ] && [ -d "/data/data/com.termux/files/usr" ]; then
    export PREFIX="/data/data/com.termux/files/usr"
fi
if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ]; then
    case ":$PATH:" in
        *":$PREFIX/bin:"*) ;;
        *) export PATH="$PREFIX/bin:$PATH" ;;
    esac
fi
export TMPDIR="${TMPDIR:-${PREFIX:-/tmp}/tmp}"

# Never let terminal hangup kill the supervisor or its children
trap '' HUP

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

MODE="${1:-}"
# Auto-detach if invoked directly from an interactive terminal without --foreground/--supervised
if [ "$MODE" != "--supervised" ] && [ "$MODE" != "--foreground" ] && [ -t 0 ]; then
    "$PROJECT_DIR/scripts/ensure_running.sh"
    echo "Started Remote Download Manager detached in background (24/7 mode)."
    echo "Check logs with: tail -n 30 \"$PROJECT_DIR/logs/bot.log\""
    exit 0
fi

PYTHON_BIN="$(command -v python3 || command -v python || true)"
if [ -z "$PYTHON_BIN" ]; then
    echo "ERROR: python3/python not found in PATH." >&2
    exit 1
fi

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
    "$PYTHON_BIN" - "$PROJECT_DIR" "$1" <<'PY'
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
    ARIA2_RPC_SECRET="$("$PYTHON_BIN" -c 'import secrets; print(secrets.token_hex(16))')"
    printf "\nARIA2_RPC_SECRET=%s\n" "$ARIA2_RPC_SECRET" >> "$PROJECT_DIR/.env"
    export ARIA2_RPC_SECRET
fi
MAX_CONCURRENT_DOWNLOADS="${MAX_CONCURRENT_DOWNLOADS:-3}"
RUNTIME_CONF="$PROJECT_DIR/config/aria2.runtime.conf"
PID_DIR="$PROJECT_DIR/data/pids"
SUPERVISOR_PID_FILE="$PID_DIR/supervisor.pid"
BOT_PID_FILE="$PID_DIR/bot.pid"
ARIA2_PID_FILE="$PID_DIR/aria2.pid"

# Create internal directories first (do NOT touch DOWNLOAD_DIR yet in case /sdcard isn't mounted at boot)
mkdir -p "$(dirname "$SESSION_FILE")" "$(dirname "$STATE_DB_PATH")" "$LOG_DIR" "$PID_DIR"
touch "$SESSION_FILE"

pid_matches() {
    local pid_file="$1"
    local pattern="$2"
    [ -f "$pid_file" ] || return 1
    local pid
    pid="$(tr -d '[:space:]' < "$pid_file" 2>/dev/null || true)"
    [ -n "$pid" ] || return 1
    kill -0 "$pid" 2>/dev/null || return 1

    if [ -r "/proc/$pid/cmdline" ]; then
        tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -Fq "$pattern" && return 0
        return 1
    fi
    if command -v ps >/dev/null 2>&1; then
        ps -p "$pid" -o args= 2>/dev/null | grep -Fq "$pattern" && return 0
        return 1
    fi
    return 0
}

is_alive_non_zombie() {
    local pid="$1"
    kill -0 "$pid" 2>/dev/null || return 1
    if [ -r "/proc/$pid/stat" ]; then
        local state
        state="$(sed -n 's/.*) \([A-Za-z]\).*/\1/p' "/proc/$pid/stat" 2>/dev/null || true)"
        [ "$state" = "Z" ] && return 1
    elif command -v ps >/dev/null 2>&1; then
        local pstate
        pstate="$(ps -o stat= -p "$pid" 2>/dev/null | tr -d '[:space:]' || true)"
        case "$pstate" in
            Z*) return 1 ;;
        esac
    fi
    return 0
}

# Idempotent single-instance guard verified by process cmdline
if pid_matches "$SUPERVISOR_PID_FILE" "start_all.sh"; then
    echo "Supervisor already running (PID $(cat "$SUPERVISOR_PID_FILE"))."
    exit 0
fi

STOP_REQUESTED=0
BOT_PID=""
SLEEP_PID=""

cleanup() {
    if [ -n "${SLEEP_PID:-}" ] && kill -0 "$SLEEP_PID" 2>/dev/null; then
        kill -TERM "$SLEEP_PID" 2>/dev/null || true
    fi
    if [ -n "${BOT_PID:-}" ] && kill -0 "$BOT_PID" 2>/dev/null; then
        kill -TERM "$BOT_PID" 2>/dev/null || true
        wait "$BOT_PID" 2>/dev/null || true
    elif pid_matches "$BOT_PID_FILE" "main.py"; then
        kill -TERM "$(cat "$BOT_PID_FILE")" 2>/dev/null || true
    fi
    rm -f "$SUPERVISOR_PID_FILE" "$BOT_PID_FILE"
    # Note: do NOT release termux-wake-unlock here; only stop_all.sh unlocks wake-lock
}

on_signal() {
    STOP_REQUESTED=1
    cleanup
    exit 0
}
trap on_signal INT TERM

# Claim supervisor PID immediately before waiting on storage so concurrent callers don't race
echo "$$" > "$SUPERVISOR_PID_FILE"

# Wait up to 30s for Android emulated storage (/sdcard) to mount after a reboot
for _ in $(seq 1 15); do
    mkdir -p "$DOWNLOAD_DIR" 2>/dev/null || true
    if [ -d "$DOWNLOAD_DIR" ] && [ -w "$DOWNLOAD_DIR" ]; then
        break
    fi
    sleep 2
done

if [ ! -d "$DOWNLOAD_DIR" ] || [ ! -w "$DOWNLOAD_DIR" ]; then
    echo "ERROR: Download directory is not writable: $DOWNLOAD_DIR" >&2
    cleanup
    exit 1
fi

acquire_wakelock() {
    if command -v termux-wake-lock >/dev/null 2>&1; then
        timeout 12 termux-wake-lock >/dev/null 2>&1 || true
    fi
}

acquire_wakelock

render_aria2_conf() {
    "$PYTHON_BIN" - "$PROJECT_DIR/config/aria2.conf.template" "$RUNTIME_CONF" <<PY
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

start_aria2() {
    if pid_matches "$ARIA2_PID_FILE" "aria2c"; then
        return 0
    fi

    # Adopt an already-running aria2c instance if its PID file was lost/stale
    local existing_aria_pid=""
    if command -v pgrep >/dev/null 2>&1; then
        existing_aria_pid="$(pgrep -n -f "aria2c --conf-path=$RUNTIME_CONF" 2>/dev/null || true)"
    fi
    if [ -n "$existing_aria_pid" ] && kill -0 "$existing_aria_pid" 2>/dev/null; then
        echo "$existing_aria_pid" > "$ARIA2_PID_FILE"
        echo "Adopted running aria2c (PID $existing_aria_pid)."
        return 0
    fi

    render_aria2_conf
    aria2c --conf-path="$RUNTIME_CONF" --daemon=true || true
    if command -v pgrep >/dev/null 2>&1; then
        pgrep -n -f "aria2c --conf-path=$RUNTIME_CONF" > "$ARIA2_PID_FILE" || true
    fi

    # Wait up to 10s for RPC socket
    for _ in $(seq 1 20); do
        if "$PYTHON_BIN" - "$ARIA2_RPC_PORT" <<'PY' >/dev/null 2>&1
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

start_aria2

BACKOFF=5
LAST_WAKELOCK_EPOCH=$(date +%s)
while [ "$STOP_REQUESTED" -eq 0 ]; do
    start_aria2
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting Telegram bot..."
    START_EPOCH=$(date +%s)
    "$PYTHON_BIN" "$PROJECT_DIR/main.py" &
    BOT_PID=$!
    echo "$BOT_PID" > "$BOT_PID_FILE"

    set +e
    LAST_HEALTH_EPOCH=$(date +%s)
    while [ "$STOP_REQUESTED" -eq 0 ] && is_alive_non_zombie "$BOT_PID"; do
        sleep 5 &
        SLEEP_PID=$!
        wait "$SLEEP_PID" 2>/dev/null || true
        SLEEP_PID=""

        NOW_EPOCH=$(date +%s)
        if [ $((NOW_EPOCH - LAST_HEALTH_EPOCH)) -ge 30 ]; then
            LAST_HEALTH_EPOCH=$NOW_EPOCH
            if ! pid_matches "$ARIA2_PID_FILE" "aria2c"; then
                echo "[$(date '+%Y-%m-%d %H:%M:%S')] aria2c not running; restarting aria2c..."
                start_aria2 || true
            fi
        fi
        if [ $((NOW_EPOCH - LAST_WAKELOCK_EPOCH)) -ge 300 ]; then
            LAST_WAKELOCK_EPOCH=$NOW_EPOCH
            acquire_wakelock
            if command -v crond >/dev/null 2>&1 && ! pgrep -x crond >/dev/null 2>&1; then
                crond >/dev/null 2>&1 || true
            fi
        fi
    done

    wait "$BOT_PID"
    EXIT_CODE=$?
    set -e
    BOT_PID=""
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
    sleep "$BACKOFF" &
    SLEEP_PID=$!
    wait "$SLEEP_PID" 2>/dev/null || true
    SLEEP_PID=""
    if [ "$BACKOFF" -lt 60 ]; then
        BACKOFF=$((BACKOFF * 2))
    fi
done

trap - INT TERM
cleanup

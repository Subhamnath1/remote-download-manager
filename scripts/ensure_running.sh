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

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$PROJECT_DIR/data/pids"
SUPERVISOR_PID_FILE="$PID_DIR/supervisor.pid"
BOT_PID_FILE="$PID_DIR/bot.pid"
ARIA2_PID_FILE="$PID_DIR/aria2.pid"
LOCK_DIR="$PID_DIR/ensure.lock"

mkdir -p "$PROJECT_DIR/logs" "$PID_DIR"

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

acquire_wakelock() {
    if command -v termux-wake-lock >/dev/null 2>&1; then
        timeout 12 termux-wake-lock >/dev/null 2>&1 || {
            sleep 1
            timeout 12 termux-wake-lock >/dev/null 2>&1 || true
        }
    fi
}

ensure_crond() {
    if command -v crond >/dev/null 2>&1; then
        if ! pgrep -x crond >/dev/null 2>&1; then
            crond >/dev/null 2>&1 || true
        fi
    fi
}

cleanup_lock() {
    rm -rf "$LOCK_DIR" 2>/dev/null || true
}

acquire_lock() {
    local attempt=0
    while ! mkdir "$LOCK_DIR" 2>/dev/null; do
        if [ -f "$LOCK_DIR/pid" ]; then
            local lpid
            lpid="$(tr -d '[:space:]' < "$LOCK_DIR/pid" 2>/dev/null || true)"
            if [ -n "$lpid" ] && ! kill -0 "$lpid" 2>/dev/null; then
                rm -rf "$LOCK_DIR" 2>/dev/null || true
                continue
            fi
        fi
        attempt=$((attempt + 1))
        if [ "$attempt" -ge 20 ]; then
            return 1
        fi
        sleep 0.25
    done
    echo "$$" > "$LOCK_DIR/pid"
    trap cleanup_lock EXIT
    return 0
}

acquire_lock || exit 0
ensure_crond

if pid_matches "$SUPERVISOR_PID_FILE" "start_all.sh" \
    && pid_matches "$BOT_PID_FILE" "main.py" \
    && pid_matches "$ARIA2_PID_FILE" "aria2c"; then
    exit 0
fi

# If supervisor is already alive (e.g., booting or in backoff), just ensure wake-lock is held
if pid_matches "$SUPERVISOR_PID_FILE" "start_all.sh"; then
    acquire_wakelock
    exit 0
fi

# Clean stale/recycled PID files before launching supervisor
rm -f "$SUPERVISOR_PID_FILE" "$BOT_PID_FILE"

acquire_wakelock

if command -v setsid >/dev/null 2>&1; then
    setsid nohup "$PROJECT_DIR/scripts/start_all.sh" --supervised </dev/null >> "$PROJECT_DIR/logs/supervisor.log" 2>&1 &
else
    nohup "$PROJECT_DIR/scripts/start_all.sh" --supervised </dev/null >> "$PROJECT_DIR/logs/supervisor.log" 2>&1 &
fi

# Hold briefly so Termux:API JobScheduler / Termux:Boot keeps TermuxService alive until supervisor locks in
for _ in $(seq 1 20); do
    if pid_matches "$SUPERVISOR_PID_FILE" "start_all.sh"; then
        break
    fi
    sleep 0.25
done

acquire_wakelock

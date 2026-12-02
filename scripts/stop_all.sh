#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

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

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$PROJECT_DIR/data/pids"
SUPERVISOR_PID_FILE="$PID_DIR/supervisor.pid"
BOT_PID_FILE="$PID_DIR/bot.pid"
ARIA2_PID_FILE="$PID_DIR/aria2.pid"
PYTHON_BIN="$(command -v python3 || command -v python || true)"

if [ -f "$PROJECT_DIR/.env" ]; then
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
fi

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

stop_pid_file() {
    local pid_file="$1"
    local name="$2"
    local pattern="$3"
    if [ -f "$pid_file" ]; then
        if pid_matches "$pid_file" "$pattern"; then
            local pid
            pid="$(tr -d '[:space:]' < "$pid_file")"
            echo "Stopping $name (PID $pid)..."
            kill -TERM "$pid" 2>/dev/null || true
            for _ in $(seq 1 20); do
                if ! kill -0 "$pid" 2>/dev/null; then
                    break
                fi
                sleep 0.5
            done
            if kill -0 "$pid" 2>/dev/null; then
                kill -KILL "$pid" 2>/dev/null || true
            fi
        fi
        rm -f "$pid_file"
    fi
}

stop_pid_file "$SUPERVISOR_PID_FILE" "supervisor" "start_all.sh"
stop_pid_file "$BOT_PID_FILE" "bot" "main.py"

# Gracefully save session & shut down aria2c via RPC before falling back to PID kill
if [ -n "${ARIA2_RPC_SECRET:-}" ] && [ -n "$PYTHON_BIN" ]; then
    "$PYTHON_BIN" - "${ARIA2_RPC_URL:-http://127.0.0.1:6800/jsonrpc}" "${ARIA2_RPC_SECRET}" <<'PY' >/dev/null 2>&1 || true
import json, sys, urllib.request
url, secret = sys.argv[1], sys.argv[2]
for method in ("aria2.saveSession", "aria2.shutdown"):
    payload = json.dumps({"jsonrpc": "2.0", "id": "stop", "method": method, "params": [f"token:{secret}"]}).encode()
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=3).read()
PY
fi

stop_pid_file "$ARIA2_PID_FILE" "aria2c" "aria2c"
rm -rf "$PID_DIR/ensure.lock" 2>/dev/null || true

if command -v termux-wake-unlock >/dev/null 2>&1; then
    timeout 12 termux-wake-unlock || true
fi

echo "All services stopped."

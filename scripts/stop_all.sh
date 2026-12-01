#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$PROJECT_DIR/data/pids"
SUPERVISOR_PID_FILE="$PID_DIR/supervisor.pid"
BOT_PID_FILE="$PID_DIR/bot.pid"
ARIA2_PID_FILE="$PID_DIR/aria2.pid"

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
            export "$key=$val"
        fi
    done < "$PROJECT_DIR/.env"
fi

stop_pid_file() {
    local pid_file="$1"
    local name="$2"
    if [ -f "$pid_file" ]; then
        local pid
        pid="$(cat "$pid_file")"
        if kill -0 "$pid" 2>/dev/null; then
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

stop_pid_file "$SUPERVISOR_PID_FILE" "supervisor"
stop_pid_file "$BOT_PID_FILE" "bot"

# Gracefully save session & shut down aria2c via RPC before falling back to PID kill
if [ -n "${ARIA2_RPC_SECRET:-}" ]; then
    python - "${ARIA2_RPC_URL:-http://127.0.0.1:6800/jsonrpc}" "${ARIA2_RPC_SECRET}" <<'PY' >/dev/null 2>&1 || true
import json, sys, urllib.request
url, secret = sys.argv[1], sys.argv[2]
for method in ("aria2.saveSession", "aria2.shutdown"):
    payload = json.dumps({"jsonrpc": "2.0", "id": "stop", "method": method, "params": [f"token:{secret}"]}).encode()
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=3).read()
PY
fi

stop_pid_file "$ARIA2_PID_FILE" "aria2c"

if command -v termux-wake-unlock >/dev/null 2>&1; then
    termux-wake-unlock || true
fi

echo "All services stopped."

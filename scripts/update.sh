#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

USE_GIT=1
RESTART=1
for arg in "$@"; do
    case "$arg" in
        --no-git) USE_GIT=0 ;;
        --no-restart) RESTART=0 ;;
        *)
            echo "Unknown option: $arg" >&2
            echo "Usage: $0 [--no-git] [--no-restart]" >&2
            exit 2
            ;;
    esac
done

echo "=== Remote Download Manager Updater ==="

if [ "$USE_GIT" -eq 1 ] && [ -d "$PROJECT_DIR/.git" ]; then
    echo "[1/4] Pulling latest code via git..."
    git pull --ff-only
else
    echo "[1/4] Skipping git pull (no .git repo or --no-git passed)."
fi

echo "[2/4] Updating script permissions and line endings..."
chmod +x "$PROJECT_DIR/scripts/"*.sh

echo "[3/4] Upgrading Python package & dependencies..."
PYTHON_BIN="$(command -v python3 || command -v python)"
"$PYTHON_BIN" -m pip install --upgrade -e "$PROJECT_DIR"

if [ "$RESTART" -eq 1 ]; then
    echo "[4/4] Restarting aria2c and Telegram bot..."
    "$PROJECT_DIR/scripts/stop_all.sh" || true
    mkdir -p "$PROJECT_DIR/logs"
    "$PROJECT_DIR/scripts/ensure_running.sh"
    sleep 3
    echo "Running processes:"
    pgrep -af "aria2c|main.py|crond" || true
    echo "Update complete! Service restarted in background."
    echo "Check logs with: tail -n 30 ~/remote-download-manager/logs/bot.log"
else
    echo "[4/4] Skipping service restart (--no-restart)."
fi

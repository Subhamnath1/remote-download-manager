#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

echo "[1/4] Updating Termux packages and installing aria2, python, termux-api..."
pkg update -y
pkg install -y aria2 python termux-api

if [ ! -d "$HOME/storage" ]; then
    echo "[2/4] Requesting Android shared storage permission..."
    termux-setup-storage || true
else
    echo "[2/4] Termux shared storage already configured."
fi

echo "[3/4] Installing Python dependencies..."
# Note: Do NOT run `pip install --upgrade pip` on Termux (forbidden by Termux python-pip)
python -m pip install -e .

if [ ! -f "$PROJECT_DIR/.env" ]; then
    cp "$PROJECT_DIR/.env.example" "$PROJECT_DIR/.env"
    RANDOM_SECRET="$(python -c 'import secrets; print(secrets.token_hex(16))')"
    sed -i "s|replace_with_strong_random_secret|$RANDOM_SECRET|g" "$PROJECT_DIR/.env"
    echo "[4/4] Created .env from .env.example with a generated ARIA2_RPC_SECRET."
    echo "      IMPORTANT: Edit .env and set TELEGRAM_BOT_TOKEN and AUTHORIZED_USER_ID."
else
    if ! grep -q '^ARIA2_RPC_SECRET=' "$PROJECT_DIR/.env"; then
        RANDOM_SECRET="$(python -c 'import secrets; print(secrets.token_hex(16))')"
        printf "\nARIA2_RPC_PORT=6800\nARIA2_RPC_URL=http://127.0.0.1:6800/jsonrpc\nARIA2_RPC_SECRET=%s\n" "$RANDOM_SECRET" >> "$PROJECT_DIR/.env"
        echo "[4/4] Appended generated ARIA2_RPC_SECRET to existing .env."
    else
        echo "[4/4] .env already exists; skipping creation."
    fi
fi

chmod +x "$PROJECT_DIR/scripts/"*.sh
echo "Setup complete. Start detached with: ./scripts/ensure_running.sh"
echo "For full 24/7 persistence (boot + cron + JobScheduler), run: ./scripts/install_24x7.sh"

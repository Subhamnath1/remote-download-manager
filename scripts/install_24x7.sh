#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
chmod +x "$PROJECT_DIR/scripts/"*.sh

echo "[1/4] Installing Termux:Boot auto-start script..."
mkdir -p "$HOME/.termux/boot"
cp "$PROJECT_DIR/scripts/termux_boot.sh" "$HOME/.termux/boot/start-remote-dl.sh"
sed -i "s|PROJECT_DIR=\"\$HOME/remote-download-manager\"|PROJECT_DIR=\"$PROJECT_DIR\"|g" "$HOME/.termux/boot/start-remote-dl.sh"
chmod +x "$HOME/.termux/boot/start-remote-dl.sh"

echo "[2/4] Adding idempotent startup hook to ~/.bashrc..."
BASHRC_HOOK="\"$PROJECT_DIR/scripts/ensure_running.sh\" >/dev/null 2>&1"
touch "$HOME/.bashrc"
if ! grep -Fq "$PROJECT_DIR/scripts/ensure_running.sh" "$HOME/.bashrc"; then
    printf "\n# Auto-start Remote Download Manager if not running\n%s\n" "$BASHRC_HOOK" >> "$HOME/.bashrc"
fi

echo "[3/4] Registering Android JobScheduler 15-min recovery watchdog (if Termux:API is ready)..."
if command -v termux-job-scheduler >/dev/null 2>&1; then
    timeout 5 termux-job-scheduler \
        -s "$PROJECT_DIR/scripts/ensure_running.sh" \
        --period-ms 900000 \
        --persisted true \
        --network any \
        --job-id 7701 || echo "  (Skipped JobScheduler: open Termux:API app & grant permissions, then re-run install_24x7.sh)"
fi

echo "[4/4] Starting daemon now..."
"$PROJECT_DIR/scripts/ensure_running.sh"
sleep 3
pgrep -af "aria2c|main.py" || true

echo ""
echo "24/7 persistence configured! Complete these 3 Android settings on the phone:"
echo "  1. Install 'Termux:Boot' from F-Droid and open it once."
echo "  2. Settings -> Apps -> Termux / Termux:API / Termux:Boot -> Battery -> Unrestricted (+ Autostart ON)."
echo "  3. Android 12-14: Developer Options -> Enable 'Disable child process restrictions'."

#!/data/data/com.termux/files/usr/bin/bash
# Installed to ~/.termux/boot/start-remote-dl.sh by scripts/install_24x7.sh

if command -v termux-wake-lock >/dev/null 2>&1; then
    timeout 4 termux-wake-lock || true
fi

# Wait up to 30s after phone boot for storage & Wi-Fi/mobile network
for _ in $(seq 1 15); do
    if [ -d "/sdcard/Download" ] && ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1; then
        break
    fi
    sleep 2
done

# Start SSH server automatically on reboot if installed
if command -v sshd >/dev/null 2>&1; then
    sshd || true
fi

PROJECT_DIR="$HOME/remote-download-manager"
if [ -x "$PROJECT_DIR/scripts/ensure_running.sh" ]; then
    "$PROJECT_DIR/scripts/ensure_running.sh"
fi

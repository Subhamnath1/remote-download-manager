#!/data/data/com.termux/files/usr/bin/bash
# Copy to ~/.termux/boot/start-remote-dl.sh and run: chmod +x ~/.termux/boot/start-remote-dl.sh

termux-wake-lock

# Wait briefly for Wi-Fi and Android shared storage mount after boot
sleep 10

# Update this path to where you cloned/copied remote-download-manager in Termux
PROJECT_DIR="$HOME/remote-download-manager"

if [ -x "$PROJECT_DIR/scripts/start_all.sh" ]; then
    nohup "$PROJECT_DIR/scripts/start_all.sh" >> "$PROJECT_DIR/logs/supervisor.log" 2>&1 &
fi

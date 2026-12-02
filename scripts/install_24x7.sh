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
chmod +x "$PROJECT_DIR/scripts/"*.sh

echo "[1/6] Configuring ~/.termux/termux.properties (allow-external-apps=true)..."
mkdir -p "$HOME/.termux"
PROPS_FILE="$HOME/.termux/termux.properties"
touch "$PROPS_FILE"
if grep -Eq '^[[:space:]]*#?[[:space:]]*allow-external-apps[[:space:]]*=' "$PROPS_FILE"; then
    sed -i -E 's|^[[:space:]]*#?[[:space:]]*allow-external-apps[[:space:]]*=.*|allow-external-apps = true|' "$PROPS_FILE"
else
    printf "\n# Allow Termux:Boot and Termux:API JobScheduler to revive background service\nallow-external-apps = true\n" >> "$PROPS_FILE"
fi
if command -v termux-reload-settings >/dev/null 2>&1; then
    timeout 12 termux-reload-settings >/dev/null 2>&1 || true
fi

echo "[2/6] Installing Termux:Boot auto-start script..."
mkdir -p "$HOME/.termux/boot"
cp "$PROJECT_DIR/scripts/termux_boot.sh" "$HOME/.termux/boot/start-remote-dl.sh"
sed -i "s|PROJECT_DIR=\"\$HOME/remote-download-manager\"|PROJECT_DIR=\"$PROJECT_DIR\"|g" "$HOME/.termux/boot/start-remote-dl.sh"
chmod +x "$HOME/.termux/boot/start-remote-dl.sh"

echo "[3/6] Adding idempotent startup hook to ~/.bashrc..."
BASHRC_HOOK="\"$PROJECT_DIR/scripts/ensure_running.sh\" >/dev/null 2>&1"
touch "$HOME/.bashrc"
if ! grep -Fq "$PROJECT_DIR/scripts/ensure_running.sh" "$HOME/.bashrc"; then
    printf "\n# Auto-start Remote Download Manager if not running\n%s\n" "$BASHRC_HOOK" >> "$HOME/.bashrc"
fi

echo "[4/6] Installing 1-minute cronie (crond) self-healing watchdog..."
if ! command -v crond >/dev/null 2>&1 && command -v pkg >/dev/null 2>&1 && [ -d "/data/data/com.termux" ]; then
    DEBIAN_FRONTEND=noninteractive pkg install -y cronie || true
fi
if command -v crontab >/dev/null 2>&1; then
    CRON_LINE="* * * * * $PROJECT_DIR/scripts/ensure_running.sh >/dev/null 2>&1"
    EXISTING_CRON="$(crontab -l 2>/dev/null || true)"
    if ! printf '%s\n' "$EXISTING_CRON" | grep -Fq "$PROJECT_DIR/scripts/ensure_running.sh"; then
        {
            [ -n "$EXISTING_CRON" ] && printf '%s\n' "$EXISTING_CRON"
            printf '%s\n' "$CRON_LINE"
        } | crontab -
    fi
    if command -v crond >/dev/null 2>&1 && ! pgrep -x crond >/dev/null 2>&1; then
        crond || true
    fi
    echo "  crond 1-minute watchdog active."
else
    echo "  (Skipped crond: crontab not installed)"
fi

echo "[5/6] Registering Android JobScheduler 15-min recovery watchdog (Termux:API)..."
JOB_OK=0
if command -v termux-job-scheduler >/dev/null 2>&1; then
    if timeout 12 termux-job-scheduler \
        -s "$PROJECT_DIR/scripts/ensure_running.sh" \
        --period-ms 900000 \
        --persisted true \
        --network any \
        --job-id 7701; then
        JOB_OK=1
        timeout 12 termux-job-scheduler -p 2>/dev/null || true
    else
        echo "  WARNING: termux-job-scheduler failed/timed out."
        echo "  Open the Termux:API app once, grant permissions, and re-run ./scripts/install_24x7.sh."
    fi
else
    echo "  (Skipped JobScheduler: install termux-api package and Termux:API app from F-Droid)"
fi

echo "[6/6] Applying Android OS anti-kill boost (via root su or local ADB if connected)..."
apply_android_boost() {
    local runner="$1"
    local cmds="
cmd deviceidle whitelist +com.termux +com.termux.api +com.termux.boot 2>/dev/null || true
for pkg in com.termux com.termux.api com.termux.boot; do
    cmd appops set \$pkg RUN_IN_BACKGROUND allow 2>/dev/null || true
    cmd appops set \$pkg RUN_ANY_IN_BACKGROUND allow 2>/dev/null || true
    cmd appops set \$pkg SYSTEM_ALERT_WINDOW allow 2>/dev/null || true
    cmd appops set \$pkg WAKE_LOCK allow 2>/dev/null || true
    cmd appops set \$pkg START_FOREGROUND allow 2>/dev/null || true
    am set-standby-bucket \$pkg active 2>/dev/null || true
done
device_config put activity_manager max_phantom_processes 2147483647 2>/dev/null || true
settings put global settings_enable_monitor_phantom_procs false 2>/dev/null || true
"
    if [ "$runner" = "su" ]; then
        su -c "$cmds"
    elif [ "$runner" = "adb" ]; then
        adb shell "$cmds"
    fi
}

BOOST_APPLIED=0
if command -v su >/dev/null 2>&1 && timeout 3 su -c "id" >/dev/null 2>&1; then
    apply_android_boost su && BOOST_APPLIED=1
    echo "  Applied Doze whitelist, SYSTEM_ALERT_WINDOW, and Phantom Process Killer bypass via root (su)."
elif command -v adb >/dev/null 2>&1 && timeout 3 adb get-state 2>/dev/null | grep -q "^device$"; then
    apply_android_boost adb && BOOST_APPLIED=1
    echo "  Applied Doze whitelist, SYSTEM_ALERT_WINDOW, and Phantom Process Killer bypass via local ADB."
else
    echo "  (No root 'su' or active local 'adb' session detected; see manual permissions below.)"
fi

echo ""
echo "Starting daemon now..."
"$PROJECT_DIR/scripts/ensure_running.sh"
sleep 3
pgrep -af "aria2c|main.py|crond" || true

echo ""
echo "24/7 persistence configured! Why closing Termux can still kill it & how to prevent:"
echo "  1. CRITICAL (Android 10-15): Grant 'Display over other apps' (Appear on top) to:"
echo "     Termux, Termux:API, and Termux:Boot (Settings -> Apps -> Special app access)."
echo "     Without this, Android blocks JobScheduler/Boot from reviving Termux when closed!"
echo "  2. Lock Termux in Recent Apps (tap Termux icon in Recents -> Lock) so swiping"
echo "     or 'Clear All' does not force-kill the Termux process group."
echo "  3. Battery -> Unrestricted (+ Autostart ON) for Termux, Termux:API, Termux:Boot."
if [ "$BOOST_APPLIED" -eq 0 ]; then
    echo "  4. Recommended (no root needed): Enable Wireless Debugging once and run:"
    echo "       pkg install -y android-tools && adb pair localhost:<PORT> <CODE> && adb connect localhost:<PORT>"
    echo "     Then re-run ./scripts/install_24x7.sh to auto-grant SYSTEM_ALERT_WINDOW,"
    echo "     Doze whitelist, and permanently disable Android's Phantom Process Killer."
fi
if [ "$JOB_OK" -eq 0 ]; then
    echo "  5. Fix JobScheduler: Open Termux:API app once and re-run ./scripts/install_24x7.sh."
fi

#!/data/data/com.termux/files/usr/bin/bash
# Installed to ~/.termux/boot/start-remote-dl.sh by scripts/install_24x7.sh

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

if command -v termux-wake-lock >/dev/null 2>&1; then
    timeout 12 termux-wake-lock || {
        sleep 2
        timeout 12 termux-wake-lock || true
    }
fi

# Wait up to 30s after phone boot for storage & Wi-Fi/mobile network
for _ in $(seq 1 15); do
    net_ready=0
    if command -v ip >/dev/null 2>&1 && ip route get 1.1.1.1 >/dev/null 2>&1; then
        net_ready=1
    elif ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1; then
        net_ready=1
    fi
    if [ -d "/sdcard/Download" ] && [ "$net_ready" -eq 1 ]; then
        break
    fi
    sleep 2
done

# Start SSH & cron watchdogs automatically on reboot if installed
if command -v sshd >/dev/null 2>&1; then
    sshd || true
fi
if command -v crond >/dev/null 2>&1 && ! pgrep -x crond >/dev/null 2>&1; then
    crond || true
fi

PROJECT_DIR="$HOME/remote-download-manager"
if [ -x "$PROJECT_DIR/scripts/ensure_running.sh" ]; then
    "$PROJECT_DIR/scripts/ensure_running.sh"
fi

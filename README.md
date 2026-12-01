# Remote Headless Download Manager (Termux + aria2 + Telegram)

A lightweight, persistent remote download manager designed to run headlessly inside **Termux** on a secondary Android device and be controlled over any network through a private **Telegram Bot**.

## Features

- **Multi-threaded `aria2c` RPC engine**: High-speed segmented downloads bound strictly to `127.0.0.1` with `rpc-secret` token authentication.
- **Zero-loss session persistence**: `aria2.session` + `.aria2` piece bitmaps + SQLite state (`bot_state.db`) survive network drops, pauses, crashes, and device reboots.
- **Google Drive & direct-link resolution**: Automatically normalizes Google Drive share links and bypasses large-file virus-scan HTML interstitials.
- **Live Telegram dashboard cards**: Real-time progress bars, download speed, transferred/total size, ETA, and inline controls (`Pause`, `Resume`, `Cancel`, `Update Link`).
- **In-place URL replacement (`Update Link`)**: Swap expired source URLs without losing already-downloaded bytes.
- **Proactive alerts**: Push notifications for download completion, failures, and zero-speed stalls.
- **Single-user firewall**: Strictly blocks every Telegram user ID except `AUTHORIZED_USER_ID`.

## Termux Quick Start

1. **Install dependencies and initialize `.env`:**
   ```bash
   cd ~/remote-download-manager
   chmod +x scripts/*.sh
   ./scripts/setup_termux.sh
   ```

2. **Configure `.env`:**
   - Set `TELEGRAM_BOT_TOKEN` (from `@BotFather`).
   - Set `AUTHORIZED_USER_ID` to your numeric Telegram ID (you can get it from `@userinfobot`).
   - Optionally point `DOWNLOAD_DIR` to Android shared storage, e.g. `~/storage/downloads/RemoteDL`.

3. **Start daemon + supervised bot:**
   ```bash
   ./scripts/start_all.sh
   ```

4. **Stop gracefully:**
   ```bash
   ./scripts/stop_all.sh
   ```

5. **1-Command Update / Upgrade (Directly from Windows PC):**
   Configure `.deploy.env` once (copied from `.deploy.env.example`), ensure `sshd` is running on Termux, and run a single command from your PC whenever you edit code:
   ```powershell
   .\update_phone.ps1
   ```
   Useful flags:
   - `.\update_phone.ps1 --setup` — also installs/updates Termux packages (`aria2`, `termux-api`).
   - `.\update_phone.ps1 --upload-env` — pushes your local `.env` to the phone.

   *(Alternative if using Git on the phone: send `/update` inside Telegram or run `./scripts/update.sh` in Termux.)*

6. **Optional auto-start on reboot (Termux:Boot app):**
   ```bash
   mkdir -p ~/.termux/boot
   cp scripts/termux_boot.sh ~/.termux/boot/start-remote-dl.sh
   chmod +x ~/.termux/boot/start-remote-dl.sh
   ```

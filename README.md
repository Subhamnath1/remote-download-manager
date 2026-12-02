<div align="center">

<img src="docs/assets/hero-banner.png" alt="Remote Download Manager Banner" width="100%" />

# Remote Download Manager

**24/7 Multi-Device Headless Download Engine & Remote Device Controller via Telegram + Cloudflare Workers + `aria2c` + Termux**

[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Durable%20Objects-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![aria2](https://img.shields.io/badge/Engine-aria2c%20RPC-16A34A?style=for-the-badge)](https://aria2.github.io/)
[![Termux](https://img.shields.io/badge/Android-Termux%2024%2F7-0F172A?style=for-the-badge&logo=android&logoColor=3DDC84)](https://termux.dev/)

Control large file downloads, swap expired URLs without losing progress, run live speedtests, sort and clean device storage, inspect Wi-Fi/battery, and capture remote screenshots across **multiple Android phones and PCs**—all from one private Telegram chat, across any network.

[Features](#-features-55-built-in-capabilities) • [Live Demo](#-visual-preview--walkthrough) • [Architecture](#-how-it-works-architecture) • [Step-by-Step Setup](#-step-by-step-setup-guide) • [Command Reference](#-complete-command-reference) • [Troubleshooting](#-troubleshooting-faq)

</div>

---

## Table of Contents

1. [Why This Project?](#-why-this-project)
2. [Visual Preview & Walkthrough](#-visual-preview--walkthrough)
3. [How It Works (Architecture)](#-how-it-works-architecture)
4. [Features (55+ Built-In Capabilities)](#-features-55-built-in-capabilities)
5. [Prerequisites](#-prerequisites)
6. [Step-by-Step Setup Guide](#-step-by-step-setup-guide)
   - [Part A: Create Telegram Bot & Get Your User ID](#part-a-create-telegram-bot--get-your-user-id)
   - [Part B: Deploy the Online Hub to Cloudflare Workers](#part-b-deploy-the-online-hub-to-cloudflare-workers)
   - [Part C: Set Up Your Android Phone (Termux)](#part-c-set-up-your-android-phone-termux)
   - [Part D: Add More Phones or PCs (1-Line Installer)](#part-d-add-more-phones-or-pcs-1-line-installer)
   - [Part E: Make It Run 24/7 (Boot + Anti-Kill Settings)](#part-e-make-it-run-247-boot--anti-kill-settings)
   - [Part F: Optional Permissions (Termux:API & Unrooted Screenshots)](#part-f-optional-permissions-termuxapi--unrooted-screenshots)
   - [Alternative: Standalone Local Mode (No Cloudflare)](#alternative-standalone-local-mode-no-cloudflare)
7. [How to Use](#-how-to-use)
8. [Complete Command Reference](#-complete-command-reference)
9. [Updating Code Later](#-updating-code-later)
10. [Configuration Reference](#-configuration-reference)
11. [Project Structure](#-project-structure)
12. [Security Design](#-security-design)
13. [Troubleshooting FAQ](#-troubleshooting-faq)

---

## 🌟 Why This Project?

If you leave a spare Android phone or home PC connected to Wi-Fi at another location, controlling downloads on it normally breaks because:
- Mobile Wi-Fi IPs change constantly and sit behind carrier NAT (CGNAT).
- Standard downloaders lose progress when a temporary download link expires (`HTTP 403` / `410`).
- Running a Telegram bot directly on a phone wastes battery polling and goes offline whenever Android pauses background sockets.

**Remote Download Manager** solves all three:
1. **Always-Online Cloudflare Workers Hub:** Your Telegram bot runs 24/7 on Cloudflare's edge (`Workers` + `Durable Objects` SQLite + `WebSocket Hibernation`).
2. **Multi-Device Outbound Connector:** Each phone (`phone-1`, `phone-2`) or PC (`pc-home`) connects **outbound** over `wss://` to Cloudflare—so changing Wi-Fi networks, 4G/5G switching, and separate locations work seamlessly with **zero port forwarding**.
3. **Resilient `aria2c` Engine:** Multi-connection segmented downloads (`split=8`), persistent `aria2.session` + `.aria2` bitmaps across reboots, Google Drive large-file interstitial bypass, and zero-loss **Update Link** (`aria2.changeUri`).

---

## 🎬 Visual Preview & Walkthrough

### Animated Workflow Demo
<div align="center">
  <img src="docs/assets/live-demo.gif" alt="Remote Download Manager Live Walkthrough" width="88%" />
  <br />
  <sub>
    Also available as MP4: <a href="docs/assets/live-demo.mp4"><code>docs/assets/live-demo.mp4</code></a>
  </sub>
</div>

### Telegram Live Dashboard & Control Center UI
<div align="center">
  <img src="docs/assets/telegram-ui-preview.png" alt="Telegram Dashboard and Control Center Mockup" width="88%" />
</div>

> [!TIP]
> **Want to add your own live phone screen-recording on GitHub?**
> Open any GitHub Issue/PR comment box on your repo, drag and drop an `.mp4` screen recording into it to get a GitHub CDN `https://github.com/user-attachments/assets/...` video URL, and paste it here—GitHub renders it as an inline playable video player.

---

## 🏗 How It Works (Architecture)

```mermaid
flowchart LR
    User["📱 Primary Phone<br/>(Private Telegram Chat)"]
    TG["Telegram Bot API<br/>(Webhook + Menu Button)"]
    CF["☁️ Cloudflare Worker<br/>(src/index.ts)"]
    DO["🧠 DeviceHub Durable Object<br/>(SQLite + WS Hibernation)"]

    P1["📱 Device 1: phone-1<br/>(Termux Agent + aria2c)"]
    P2["📱 Device 2: phone-2<br/>(Termux Agent + aria2c)"]
    PC["💻 Device 3: pc-home<br/>(Windows/Linux Agent + aria2c)"]
    Disk["💾 /sdcard/Download<br/>(+ aria2.session & .aria2)"]

    User <-->|"Commands, Links & Taps"| TG
    TG <-->|"HTTPS Webhook + secret_token"| CF
    CF <--> DO
    P1 <-->|"Outbound wss:// (Bearer Token)"| DO
    P2 <-->|"Outbound wss:// (Bearer Token)"| DO
    PC <-->|"Outbound wss:// (Bearer Token)"| DO
    P1 -->|"HTTP Upload (/api/device/upload-photo)"| CF
    P1 <--> Disk
```

### Key Architectural Choices
- **Dual-Mode Entrypoint (`main.py`):**
  - When `CLOUDFLARE_HUB_WS_URL` is set in `.env`, the device runs `agent/client.py` (outbound WebSocket Device Agent).
  - When `CLOUDFLARE_HUB_WS_URL` is blank, the device runs `bot/app.py` (standalone local polling bot).
- **Rate-Limit-Free Live Cards:** Background status updates hash the rendered HTML card + keyboard state and enforce `TELEGRAM_EDIT_MIN_INTERVAL_MS` (`3000ms`), skipping redundant `editMessageText` calls so Telegram `429` flood errors are avoided.
- **Direct HTTPS Screenshot Upload:** Screenshots are uploaded via `POST /api/device/upload-photo` directly to Telegram `sendPhoto` (with `sendDocument` fallback for tall screens), bypassing Cloudflare's 1 MB WebSocket frame limit.

---

## 🚀 Features (55+ Built-In Capabilities)

<details open>
<summary><b>1. Multi-Device & Download Engine (16 Features)</b></summary>

- Multi-device hub (`/devices`) with live online/offline indicators, free space, and default target toggle
- Interactive device picker when multiple devices are online and no default is pinned
- Segmented multi-connection `aria2c` downloads (`max-connection-per-server=8`, `split=8`)
- Google Drive share-link normalization + automatic large-file virus-warning HTML bypass
- Batch URL extraction from pasted multi-line text or uploaded `.txt` files
- Custom filename on queue (`/add <url> | <filename>`)
- Live self-editing progress bar cards (%, size, speed, ETA, active connections)
- One-tap **Pause**, **Resume**, **Refresh**, and two-step **Cancel** (keep partial vs. delete partial)
- Zero-loss **Update Link** (`aria2.changeUri` in-place, or stopped-task re-queue preserving `.aria2` bitmap)
- Dynamic per-task speed cap (`/limit <gid> 2M`) and global bandwidth cap (`/speedlimit 5M`)
- Live concurrency adjustment (`/maxdl <1..16>`)
- Queue prioritization (`/top <gid>`) and multi-mirror boost (`/mirror <gid> <url>`)
- Detailed GID inspector (`/info <gid>`), history (`/history`), bulk `/pauseall`, `/resumeall`, `/clean`, `/savesession`
- Proactive push alerts on **completion**, **failure**, and **stalled (0 B/s)** transfers

</details>

<details>
<summary><b>2. Wi-Fi & Network Diagnostics (10 Features)</b></summary>

- `/wifi` — Active SSID, BSSID, RSSI signal dBm, link speed Mbps, frequency, Wi-Fi IP (with `ip`/`/proc/net/wireless` fallback if Termux:API is absent)
- `/wifiscan` — Scans nearby Wi-Fi networks sorted by strength with **1-tap Connect** buttons
- `/wificonnect` / `/wifion` / `/wifioff` — Switch or toggle Wi-Fi (`nmcli` on Linux, `netsh` on Windows, `cmd wifi`/`su` on Android where permitted)
- `/speedtest` — Real latency, jitter, download Mbps, and upload Mbps benchmark via Cloudflare edge
- `/ping [host]` — TCP RTT latency probe (min/avg/max)
- `/ip` — Public IP, Cloudflare edge colo, local LAN/Tailscale IPs, and `sshd` status
- `/dns <domain>` — DNS A/AAAA record resolution
- `/probe <url>` — Pre-flight `HEAD`/`GET` check for final redirect URL, file size, MIME type, and `Accept-Ranges` resume support
- `/netstats` — Cumulative RX/TX interface traffic counters (`/proc/net/dev`)

</details>

<details>
<summary><b>3. Shallow Storage Sorter & Cleanup (11 Features)</b></summary>

- `/storage` — Disk free/used/total overview and managed file count
- `/files [size|date|name]` — Paginated shallow file browser (`depth <= 2`) sorted by **Largest**, **Newest**, or **Name** with 1-tap **Delete** and **Hash** buttons
- `/largest` — Instant top-12 biggest files list for fast space clearing
- `/oldfiles [days]` — Find files older than *N* days for cleanup
- `/orphans` — Detect stale `.aria2` control files and abandoned partials not in the active queue
- `/find <query>` — Shallow case-insensitive filename search
- `/del`, `/rename`, `/mkdir`, `/move` — Sandboxed file management strictly inside `DOWNLOAD_DIR` (blocks `../` traversal)
- `/hash <filename>` — Compute `MD5` and `SHA-256` checksums directly on the device

</details>

<details>
<summary><b>4. Device Health, Power, Screenshots & Termux Controls (11 Features)</b></summary>

- `/sysinfo` — OS, architecture, Python version, RAM used/total, CPU load averages, uptime
- `/battery` — Battery %, charging status, temperature (Termux:API + `/sys/class/power_supply` fallback)
- `/screenshot` — Capture remote screen PNG and send directly to Telegram
- `/clipget` / `/clipset <text>` — Read and write the remote phone's clipboard
- `/wakelock on|off` — Remotely acquire or release `termux-wake-lock`
- `/locate` — Vibrate, show toast, and flash camera torch to find a misplaced phone
- `/procs` — Inspect running `aria2c`, `main.py`, and `sshd` processes
- `/logs [bot|aria2|supervisor]` — Tail recent logs right in Telegram (automatically redacts secrets!)
- `/ssh start|stop|status` — Toggle Termux `sshd` remotely when you need SSH access
- Automatic low-disk (`< 1.5 GB`) and low-battery (`<= 15%` unplugged) push alerts

</details>

<details>
<summary><b>5. Scheduler, Menus & Automation (7 Features)</b></summary>

- `/menu` — Multi-tab interactive inline Control Center
- Native Telegram **Command Menu Button** registered automatically via `setMyCommands` (`/setcommands`)
- `/schedule <23:30|30m|2h> <url>` — Persistent SQLite delayed/off-peak download scheduler
- `/schedules` & `/unschedule <id>` — View and cancel pending scheduled jobs
- `/audit` — Recent command audit trail stored in Durable Object SQLite
- `/update` (standalone mode) & `./scripts/update.sh` / `.\update_phone.ps1` (one-command updaters)

</details>

---

## 📋 Prerequisites

| Component | What You Need |
| :--- | :--- |
| **Telegram Account** | A bot token from `@BotFather` + your numeric Telegram User ID |
| **Cloudflare Account** | Free Cloudflare account ([dash.cloudflare.com](https://dash.cloudflare.com)) — Workers Free plan supports Durable Objects SQLite |
| **PC (for initial Worker deploy)** | [Node.js 20+](https://nodejs.org/) + `npm` + Git |
| **Android Host Phone(s)** | **Termux** + **Termux:API** + **Termux:Boot** installed from **F-Droid** *(do **not** mix Play Store and F-Droid builds)* |

> [!IMPORTANT]
> Always install **Termux**, **Termux:API**, and **Termux:Boot** from **F-Droid** (not Google Play). Mixing sources causes signature mismatches that break `termux-api` and `Termux:Boot`.

---

## 🛠 Step-by-Step Setup Guide

### Part A: Create Telegram Bot & Get Your User ID

1. **Create a Bot Token:**
   - Open Telegram and message **`@BotFather`**.
   - Send `/newbot`, choose a display name and username (ending in `bot`).
   - Copy the **HTTP API Token** (looks like `1234567890:AAH...`).
2. **Get Your Numeric User ID:**
   - Message **`@userinfobot`** on Telegram and tap **Start**.
   - Copy your numeric **`Id`** (e.g., `123456789`).
   - Only this exact User ID will be allowed to operate your bot; all strangers are blocked automatically.

---

### Part B: Deploy the Online Hub to Cloudflare Workers

Run these steps once on your **PC** (Windows, macOS, or Linux):

1. **Clone the repository and enter it:**
   ```powershell
   git clone https://github.com/<YOUR_USERNAME>/remote-download-manager.git
   cd remote-download-manager
   ```

2. **Create `.env` from `.env.example`:**
   ```powershell
   copy .env.example .env   # On Linux/macOS: cp .env.example .env
   ```
   Edit `.env` and fill in at minimum:
   ```env
   TELEGRAM_BOT_TOKEN=<YOUR_BOT_TOKEN_FROM_BOTFATHER>
   AUTHORIZED_USER_ID=<YOUR_NUMERIC_TELEGRAM_ID>
   ARIA2_RPC_SECRET=<ANY_RANDOM_32_CHAR_HEX_STRING>
   ```

3. **Deploy to Cloudflare in 1 command (Windows PowerShell):**
   ```powershell
   cd cloudflare-worker
   .\deploy_hub.ps1
   ```
   **What `deploy_hub.ps1` does automatically:**
   - Installs `npm` packages (`wrangler@4`, `typescript`).
   - Opens your browser once for `wrangler login` (if not already logged in).
   - Deploys `rdm-cloudflare-hub` and creates the `DeviceHub` SQLite Durable Object.
   - Generates strong random `DEVICE_AUTH_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`, and uploads all 4 secrets via `wrangler secret bulk`.
   - Registers your Telegram Webhook (`/admin/set-webhook`) **and** registers the Telegram Command Menu button (`setMyCommands`).
   - Saves `CLOUDFLARE_HUB_WS_URL` and `DEVICE_AUTH_TOKEN` into your root `.env`.

   <details>
   <summary><b>Manual deploy commands (macOS / Linux / if not using PowerShell)</b></summary>

   ```bash
   cd cloudflare-worker
   npm install
   npx wrangler login
   npx wrangler deploy

   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put AUTHORIZED_USER_ID
   npx wrangler secret put DEVICE_AUTH_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET

   curl -X POST "https://<YOUR_WORKER_URL>/admin/set-webhook" \
     -H "Authorization: Bearer <YOUR_DEVICE_AUTH_TOKEN>"
   ```
   </details>

4. **Verify the Worker is live:**
   ```powershell
   curl https://<YOUR_WORKER_URL>/health
   # Expected: {"ok":true,"connected_devices":0,"total_devices":0,"devices":[]}
   ```
   Message your bot in Telegram and send `/start`—the Command Menu button and `/menu` UI will appear immediately.

---

### Part C: Set Up Your Android Phone (Termux)

On your **secondary Android phone**:

1. **Install apps from F-Droid:**
   - [Termux](https://f-droid.org/packages/com.termux/)
   - [Termux:API](https://f-droid.org/packages/com.termux.api/)
   - [Termux:Boot](https://f-droid.org/packages/com.termux.boot/)

2. **Install system packages and grant storage access in Termux:**
   ```bash
   termux-wake-lock
   pkg update -y && pkg upgrade -y
   pkg install -y git python aria2 termux-api openssh
   termux-setup-storage
   ```
   Tap **Allow** when Android prompts for file/storage access.

3. **Clone the repository and install Python dependencies:**
   ```bash
   git clone https://github.com/<YOUR_USERNAME>/remote-download-manager.git ~/remote-download-manager
   cd ~/remote-download-manager
   chmod +x scripts/*.sh
   ./scripts/setup_termux.sh
   ```
   *(If your GitHub repository is private, enter your GitHub username and Personal Access Token when prompted.)*

4. **Configure `.env` on the phone:**
   ```bash
   nano ~/remote-download-manager/.env
   ```
   Set the Cloud Hub connection and `/sdcard/Download` folder (so downloaded files appear directly in Android's **Files / Downloads** app):
   ```env
   CLOUDFLARE_HUB_WS_URL=wss://<YOUR_WORKER_URL>/ws/device
   DEVICE_AUTH_TOKEN=<SAME_DEVICE_AUTH_TOKEN_AS_CLOUDFLARE>
   DEVICE_ID=phone-1
   DEVICE_NAME="Secondary Android"
   ARIA2_RPC_PORT=6800
   ARIA2_RPC_SECRET=<ANY_RANDOM_SECRET>
   DOWNLOAD_DIR=/sdcard/Download
   ```
   Save and exit `nano`: `Ctrl + O` → `Enter` → `Ctrl + X`.

5. **Start the background engine and verify connection:**
   ```bash
   cd ~/remote-download-manager
   ./scripts/ensure_running.sh
   sleep 4
   pgrep -af "aria2c|main.py"
   tail -n 20 logs/bot.log
   ```
   You should see `Connected to Cloudflare Hub as 'phone-1'`. Send `/devices` in Telegram to see your phone online!

---

### Part D: Add More Phones or PCs (1-Line Installer)

To connect a **2nd Android phone** (e.g., on a different Wi-Fi or 5G network), paste this single command in Termux—just replace the 3 `<...>` values (each phone automatically gets a unique `DEVICE_ID` from its model name):

```bash
pkg update -y && DEBIAN_FRONTEND=noninteractive pkg install -y -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" git python aria2 termux-api openssh && termux-setup-storage && rm -rf ~/remote-download-manager && git clone <YOUR_REPO_URL> ~/remote-download-manager && cd ~/remote-download-manager && chmod +x scripts/*.sh && python -m pip install -e . && DID="$(getprop ro.product.model 2>/dev/null | tr ' ' '-' | tr -cd 'a-zA-Z0-9_-' | head -c 16)"; DID="${DID:-phone-new}"; DNAME="$(getprop ro.product.model 2>/dev/null | tr -d '"')"; DNAME="${DNAME:-Android Device}"; SECRET="$(python -c 'import secrets; print(secrets.token_hex(16))')" && printf 'CLOUDFLARE_HUB_WS_URL=wss://%s/ws/device\nDEVICE_AUTH_TOKEN=%s\nDEVICE_ID=%s\nDEVICE_NAME="%s"\nARIA2_RPC_PORT=6800\nARIA2_RPC_SECRET=%s\nDOWNLOAD_DIR=/sdcard/Download\n' "<YOUR_WORKER_DOMAIN>" "<YOUR_DEVICE_AUTH_TOKEN>" "$DID" "$DNAME" "$SECRET" > .env && ./scripts/ensure_running.sh && sleep 4 && pgrep -af "aria2c|main.py"
```

> [!NOTE]
> If two phones are the exact same model, give one of them a unique `DEVICE_ID` in `.env` (e.g., `DEVICE_ID=phone-2`) so they appear separately in `/devices`.

**To connect a Windows or Linux PC as a download node:**
1. Install `aria2c` (`winget install aria2.aria2` on Windows, `sudo apt install aria2` on Linux) and run `pip install -e .`.
2. Start `aria2c --enable-rpc --rpc-secret=<ARIA2_RPC_SECRET> --dir=./downloads -D`.
3. Set `CLOUDFLARE_HUB_WS_URL`, `DEVICE_AUTH_TOKEN`, `DEVICE_ID=pc-home`, and `DEVICE_NAME="Home PC"` in `.env`, then run `python main.py`.

---

### Part E: Make It Run 24/7 (Boot + Anti-Kill Settings)

Modern Android (Android 10–15) kills background processes—especially when you close/swipe Termux from Recents—unless both our watchdog layers and Android permissions are enabled:

1. **Install the 24/7 Boot, Cron & Watchdog Hooks in Termux:**
   ```bash
   cd ~/remote-download-manager && ./scripts/install_24x7.sh
   ```
   This configures:
   - `~/.termux/termux.properties` (`allow-external-apps = true`, required for `Termux:API` and `Termux:Boot` background revival)
   - `~/.termux/boot/start-remote-dl.sh` (auto-starts `termux-wake-lock`, `sshd`, `crond`, `aria2c`, and `main.py` on phone reboot)
   - An idempotent hook in `~/.bashrc`
   - A 1-minute `crond` (`cronie`) self-healing watchdog + `start_all.sh` 30-second `aria2c` & wake-lock supervisor
   - An Android `termux-job-scheduler` 15-minute OS recovery job (`--persisted true`)
   - Automatic Android Doze whitelist + `SYSTEM_ALERT_WINDOW` + Phantom Process Killer bypass whenever `su` (root) or local `adb` (Wireless Debugging) is connected

2. **Required Android OS Settings (One-Time on Each Host Phone):**
   - **Open `Termux:Boot` and `Termux:API` once** so Android registers them.
   - **CRITICAL — Grant "Display over other apps" (`Appear on top`)** for **Termux**, **Termux:API**, and **Termux:Boot**:
     `Settings → Apps → Special app access → Display over other apps`. Without this, Android 10–15 blocks `Termux:API` JobScheduler and `Termux:Boot` from reviving Termux after the app is closed!
   - **Disable Battery Optimization** for **Termux**, **Termux:API**, and **Termux:Boot**:
     `Settings → Apps → [App] → Battery → Unrestricted` *(also enable **Autostart** on Xiaomi/Redmi/Realme/Oppo/Vivo)*.
   - **Disable Phantom Process Killer (Android 12–15):**
     `Settings → About Phone` (tap **Build Number** 7 times) → `System → Developer Options → Disable child process restrictions` → **ON** *(or pair local `adb` Wireless Debugging once and re-run `./scripts/install_24x7.sh`)*.
   - **Lock Termux in Recents** (tap the Termux app icon in Recent Apps → **Lock**) so swiping or "Clear All" doesn't force-kill Termux's UID process group.

---

### Part F: Optional Permissions (`Termux:API` & Unrooted Screenshots)

* **For `/wifi`, `/wifiscan`, `/battery`, `/clipget`, `/locate`:**
  - `Settings → Apps → Termux:API → Permissions → Location → Allow all the time`.
  - Keep Android's **Location (GPS)** toggle ON when scanning Wi-Fi.
* **For `/screenshot` on unrooted Android phones:**
  Android blocks unprivileged apps from taking background screenshots silently. Pair local Wireless Debugging once:
  ```bash
  pkg install -y android-tools
  # Enable Developer Options -> Wireless Debugging -> "Pair device with pairing code"
  adb pair localhost:<PAIRING_PORT> <PAIRING_CODE>
  adb connect localhost:<MAIN_WIRELESS_DEBUG_PORT>
  ```
  Once paired, `/screenshot` captures full-resolution screens silently in the background via `adb exec-out screencap -p`. *(Rooted phones with `su` and Windows/Linux PCs work out of the box.)*

---

### Alternative: Standalone Local Mode (No Cloudflare)

If you only want **1 phone** and don't want to use Cloudflare Workers at all, simply leave `CLOUDFLARE_HUB_WS_URL=` empty in `.env` and set `TELEGRAM_BOT_TOKEN` + `AUTHORIZED_USER_ID`. Running `./scripts/start_all.sh` automatically launches the local Python Telegram polling bot (`bot/app.py`) instead of the WebSocket agent.

---

## 📱 How to Use

1. **Queue Downloads:** Paste any direct link, Magnet link, Google Drive share URL, or upload a `.txt` file containing multiple URLs.
   - If 1 device is online (or a default device is set in `/devices`), it starts immediately.
   - If multiple devices are online without a default, tap which device should download the link.
2. **Control Active Downloads:** Tap **Pause**, **Refresh**, **Update Link**, or **Cancel** directly under any live status card.
3. **Swap an Expired Link Without Losing Bytes (`/updatelink` button):**
   - Tap **🔗 Update Link** on a paused, active, stalled, or failed card.
   - Send the replacement URL in chat.
   - The agent swaps the URI via `aria2.changeUri` (or re-queues with identical filename & `continue=true`), resuming seamlessly from the existing `.aria2` partial data.
4. **Navigate via the Menu Button:** Tap the **Menu** button next to Telegram's text box or send `/menu` for one-tap access to Wi-Fi, Speedtest, Storage Sorter, Screenshots, and Logs.

---

## 📖 Complete Command Reference

<details>
<summary><b>Click to expand all 44 registered Telegram commands</b></summary>

| Category | Command | Syntax / Description |
| :--- | :--- | :--- |
| **Navigation** | `/menu`, `/start` | Open interactive 6-tab Control Center |
| | `/devices` | View online/offline devices & pin default target |
| | `/help` | Full command summary |
| | `/setcommands` | Re-register Telegram Command Menu button |
| | `/cancel_prompt` | Abort pending Update Link or Wi-Fi password prompt |
| **Downloads** | `/status` | Engine version, speeds, queue counts & storage across devices |
| | `/list` | Spawn live status cards for all active/paused tasks |
| | `/add` | `/add <url> \| <filename>` — queue with custom filename |
| | `/pauseall` | Pause all active/waiting downloads |
| | `/resumeall` | Resume all paused downloads |
| | `/clean` | Purge completed/stopped entries from aria2 memory |
| | `/history` | List recent completed/failed tasks |
| | `/limit` | `/limit <gid> <rate>` — cap task speed (e.g. `2M`, `0` unlimited) |
| | `/speedlimit` | `/speedlimit <down> [up]` — global bandwidth limit |
| | `/maxdl` | `/maxdl <1..16>` — max concurrent downloads |
| | `/top` | `/top <gid>` — move waiting task to front of queue |
| | `/mirror` | `/mirror <gid> <url>` — add mirror URI to boost download |
| | `/info` | `/info <gid>` — inspect raw aria2 metadata |
| | `/savesession` | Force-flush `aria2.session` to disk |
| **Wi-Fi & Net** | `/wifi` | Current SSID, signal dBm, link speed & Wi-Fi IP |
| | `/wifiscan` | Scan nearby SSIDs with 1-tap Connect buttons |
| | `/wificonnect` | `/wificonnect <ssid> [password]` |
| | `/wifion` / `/wifioff` | Toggle Wi-Fi adapter (where OS allows) |
| | `/speedtest` | Measure ping, jitter, download & upload Mbps |
| | `/ping` | `/ping [host]` — TCP latency check |
| | `/ip` | Public IP, LAN/Tailscale IPs & `sshd` status |
| | `/dns` | `/dns <domain>` — resolve A/AAAA records |
| | `/probe` | `/probe <url>` — check size, MIME & resume support before downloading |
| | `/netstats` | Interface RX/TX byte counters |
| **Storage** | `/storage` | Disk usage & download folder summary |
| | `/files` | `/files [size\|date\|name]` — paginated sorter with 1-tap Delete & Hash |
| | `/largest` | Top 12 largest files with 1-tap Delete |
| | `/oldfiles` | `/oldfiles [days]` — find old files for cleanup |
| | `/orphans` | Find stale `.aria2` partial leftovers |
| | `/find` | `/find <query>` — shallow filename search |
| | `/del` | `/del <rel_path>` — delete file (with confirmation) |
| | `/rename` | `/rename <old> \| <new_name>` |
| | `/mkdir` | `/mkdir <folder>` |
| | `/move` | `/move <file> \| <folder>` |
| | `/hash` | `/hash <file>` — compute MD5 & SHA-256 |
| **Device** | `/sysinfo` | OS, arch, Python version, RAM, load & uptime |
| | `/battery` | Battery %, charging state & temperature |
| | `/screenshot` | Capture remote screen PNG and send to chat |
| | `/clipget` / `/clipset` | Read or set remote phone clipboard |
| | `/wakelock` | `/wakelock on\|off` |
| | `/locate` | Vibrate, toast & flash torch on remote phone |
| | `/procs` | Running `aria2c`, `main.py` & `sshd` PIDs |
| | `/logs` | `/logs [bot\|aria2\|supervisor] [lines]` (auto-redacts secrets) |
| | `/ssh` | `/ssh start\|stop\|status` |
| **Schedule** | `/schedule` | `/schedule <23:30\|30m\|2h> <url>` |
| | `/schedules` | List & cancel scheduled jobs |
| | `/unschedule` | `/unschedule <job_id>` |
| | `/audit` | View recent command audit log |

</details>

---

## 🔄 Updating Code Later

### 1. Update Your Phone(s) After Editing Code
- **On each phone via Git:**
  ```bash
  cd ~/remote-download-manager && ./scripts/update.sh
  ```
- **From Windows PC over same-Wi-Fi SSH (1 command, single SSH session):**
  Configure `.deploy.env` from `.deploy.env.example`, start `sshd` in Termux, and run:
  ```powershell
  .\update_phone.ps1
  ```
  *(Pass `--upload-env` to also push `.env`, or `--host <IP>` if the phone's Wi-Fi IP changed.)*

### 2. Update the Cloudflare Worker Hub
```powershell
cd cloudflare-worker
npm run typecheck && npm test
npx wrangler deploy
```

---

## ⚙ Configuration Reference

### Device `.env` Keys (`.env.example`)
| Variable | Required In | Description |
| :--- | :--- | :--- |
| `CLOUDFLARE_HUB_WS_URL` | Cloud Agent Mode | `wss://<YOUR_WORKER>.workers.dev/ws/device` (leave blank for standalone local mode) |
| `DEVICE_AUTH_TOKEN` | Cloud Agent Mode | Shared secret matching Cloudflare Worker secret |
| `DEVICE_ID` | Cloud Agent Mode | Unique device slug (`^[a-zA-Z0-9_-]{1,20}$`), e.g., `phone-1` |
| `DEVICE_NAME` | Cloud Agent Mode | Friendly display name (quote if it has spaces, e.g., `"Secondary Android"`) |
| `TELEGRAM_BOT_TOKEN` | Local Mode | Bot token from `@BotFather` |
| `AUTHORIZED_USER_ID` | Local Mode | Your numeric Telegram User ID (`>= 1`) |
| `ARIA2_RPC_SECRET` | Both | Local RPC secret token (auto-generated by `setup_termux.sh`) |
| `ARIA2_RPC_PORT` | Both | Local `aria2c` RPC port (default `6800`) |
| `DOWNLOAD_DIR` | Both | Download path (use `/sdcard/Download` on Android) |
| `POLL_INTERVAL_ACTIVE` | Both | Active poll/heartbeat interval in seconds (default `3.0`) |
| `POLL_INTERVAL_IDLE` | Both | Idle poll/heartbeat interval in seconds (default `15.0`) |
| `STALL_TIMEOUT_SECONDS` | Both | Zero-speed alert threshold in seconds (default `120`) |

### Cloudflare Worker Secrets
Set via `.\deploy_hub.ps1` or `wrangler secret put`:
`TELEGRAM_BOT_TOKEN`, `AUTHORIZED_USER_ID`, `DEVICE_AUTH_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`.

---

## 📁 Project Structure

```text
remote-download-manager/
├── main.py                      # Dual-mode entrypoint (Cloud Agent vs Local Bot)
├── pyproject.toml               # Python dependencies & pytest config
├── update_phone.ps1             # 1-command Windows PC -> Termux SSH updater
├── .env.example / .deploy.env.example
├── agent/
│   └── client.py                # Outbound WebSocket DeviceAgent + tool dispatcher
├── core/
│   ├── rpc_client.py            # Async aria2 JSON-RPC 2.0 client
│   ├── download_service.py      # Download lifecycle, changeUri URL swap & limits
│   ├── link_resolver.py         # URL validator & Google Drive interstitial bypass
│   ├── device_tools.py          # Wi-Fi, speedtest, storage sorter, battery, screenshot
│   ├── scheduler.py             # SQLite delayed download scheduler
│   ├── models.py                # Normalized domain models
│   └── exceptions.py            # Typed domain exceptions
├── config/
│   ├── settings.py              # Non-mutating .env loader & rotating logger
│   └── aria2.conf.template      # Tuned aria2c daemon template
├── bot/                         # Standalone local Telegram bot mode
├── state/                       # Local SQLite card tracking (local mode)
├── monitors/                    # Local background poller (local mode)
├── cloudflare-worker/           # Node/TypeScript Cloudflare Worker + Durable Object
│   ├── wrangler.jsonc
│   ├── deploy_hub.ps1
│   ├── src/
│   │   ├── index.ts             # Webhook, WebSocket & photo-upload router
│   │   ├── hub.ts               # DeviceHub Durable Object (SQLite + WS Hibernation)
│   │   ├── commands_catalog.ts  # BOT_COMMANDS menu + /menu Control Center
│   │   ├── feature_handlers.ts  # Formatters for Wi-Fi, speedtest, storage, sysinfo
│   │   ├── renderer.ts          # HTML progress cards & keyboards
│   │   ├── router_utils.ts      # <=64-byte callback_data codec & URL extractor
│   │   ├── telegram.ts          # Bot API client (sendMessage, sendPhoto, setMyCommands)
│   │   └── types.ts             # Shared WebSocket RPC protocol types
│   └── tests/hub_utils.test.ts
├── scripts/
│   ├── setup_termux.sh          # Termux package & .env setup
│   ├── start_all.sh             # Wake-lock, aria2c & watchdog supervisor
│   ├── stop_all.sh              # Graceful shutdown & RPC session save
│   ├── update.sh                # 1-command Termux updater
│   ├── ensure_running.sh        # Detached single-instance recovery script
│   ├── termux_boot.sh           # Termux:Boot startup script
│   ├── install_24x7.sh          # Installs Termux:Boot, ~/.bashrc & JobScheduler
│   └── pc_deploy.py             # Single-SSH-session SFTP sync & remote restart
├── docs/assets/                 # README banner, UI preview, GIF & MP4 walkthrough
└── tests/                       # Python pytest suite
```

---

## 🛡 Security Design

- **Single-User Authorization:** Both the Cloudflare Worker and standalone bot strictly drop updates unless `from.id === AUTHORIZED_USER_ID`.
- **Signed Telegram Webhooks:** Requests to `/telegram/webhook` are verified using constant-time comparison against `X-Telegram-Bot-Api-Secret-Token`.
- **Authenticated Device Sockets:** `/ws/device` and `/api/device/upload-photo` require `Authorization: Bearer <DEVICE_AUTH_TOKEN>` using constant-time comparison.
- **Local-Only `aria2c` RPC:** `aria2c` binds exclusively to `127.0.0.1:6800` with `rpc-secret` authentication (`chmod 600` runtime config).
- **Sandboxed File Tools & Redacted Logs:** All `/files`, `/del`, `/rename`, `/move`, and `/hash` paths resolve inside `DOWNLOAD_DIR` (preventing `../` escapes), and `/logs` automatically redacts tokens before sending to Telegram.
- **Git Secret Hygiene:** `.gitignore` excludes `.env`, `.deploy.env`, `data/`, `logs/`, `downloads/`, `config/aria2.runtime.conf`, `.dev.vars`, `node_modules/`, and `.venv/`.

---

## ❓ Troubleshooting FAQ

<details>
<summary><b>1. <code>./scripts/start_all.sh: Permission denied (Exit 126)</code></b></summary>

Git on Windows sometimes strips `+x` or checks out CRLF line endings. Run:
```bash
cd ~/remote-download-manager && sed -i 's/\r$//' scripts/*.sh && chmod +x scripts/*.sh
```
</details>

<details>
<summary><b>2. <code>Exit 127</code> or <code>Android: command not found</code> when starting</b></summary>

An unquoted space in `.env` (like `DEVICE_NAME=Secondary Android`) breaks naive `source .env`. Pull the latest `scripts/start_all.sh` (which parses `.env` safely without `source`) or wrap values with spaces in double quotes: `DEVICE_NAME="Secondary Android"`.
</details>

<details>
<summary><b>3. <code>ERROR: Installing pip is forbidden</code> in Termux</b></summary>

Termux manages `pip` through `pkg` and blocks `pip install --upgrade pip`. Use `python -m pip install -e .` directly (already fixed in `scripts/setup_termux.sh`).
</details>

<details>
<summary><b>4. <code>Timed out running termux-wifi-connectioninfo</code></b></summary>

`pkg install termux-api` requires the matching **Termux:API** companion APK from **F-Droid**, with **Location** permission enabled, system GPS ON, and **Unrestricted** battery for both Termux and Termux:API. (Even without it, `/wifi` falls back automatically to `ip` + `/proc/net/wireless`.)
</details>

<details>
<summary><b>5. Phone disconnects when Termux is closed or after inactivity</b></summary>

1. Run `./scripts/install_24x7.sh` (configures `allow-external-apps = true`, `Termux:Boot`, 1-min `crond` watchdog, and `termux-job-scheduler`).
2. Grant **Display over other apps** (`Appear on top`) to **Termux**, **Termux:API**, and **Termux:Boot** (`Settings → Apps → Special app access`) — without this, Android 10–15 blocks JobScheduler/Boot from reviving Termux when closed!
3. Set **Battery → Unrestricted** (+ **Autostart ON** on MIUI/Realme/Oppo/Vivo), **Lock Termux in Recents**, and enable **Developer Options → Disable child process restrictions** (or pair local `adb` Wireless Debugging once and re-run `./scripts/install_24x7.sh`).
</details>

<details>
<summary><b>6. <code>/screenshot</code> says Permission Denied on Android</b></summary>

Unrooted Android denies silent `screencap`. Either run on a rooted phone (`su`) or pair local Wireless Debugging once via `pkg install android-tools && adb pair localhost:<port> <code> && adb connect localhost:<port>`.
</details>

---

## 🧪 Running Tests Locally

```powershell
# Python unit tests (core, agent, device tools, scheduler, config)
.\.venv\Scripts\pytest -v

# Cloudflare Worker TypeScript checks & unit tests
cd cloudflare-worker
npm run typecheck
npm test
```

---

## 🤖 Need Additional Assistance? Ask an AI with Full Repo Context

Stuck on a setup step, customizing a feature, or debugging on a new device? Open your preferred AI assistant below—**ChatGPT, Claude, and Perplexity** open with the full repository URL, architecture, and key file paths already pre-filled in the prompt:

<div align="center">

[![Ask ChatGPT](https://img.shields.io/badge/Ask_ChatGPT-Pre--Filled_Context-10A37F?style=for-the-badge&logo=openai&logoColor=white)](https://chatgpt.com/?q=I%20need%20help%20with%20the%20Remote%20Download%20Manager%20project%3A%20https%3A%2F%2Fgithub.com%2FSubhamnath1%2Fremote-download-manager%0A%0AArchitecture%20summary%3A%0A-%20Cloud%20Hub%20%28Node%2FTypeScript%20on%20Cloudflare%20Workers%20%2B%20SQLite%20Durable%20Object%20DeviceHub%29%3A%20cloudflare-worker%2Fsrc%2Findex.ts%2C%20cloudflare-worker%2Fsrc%2Fhub.ts%2C%20cloudflare-worker%2Fsrc%2Fcommands_catalog.ts%2C%20cloudflare-worker%2Fwrangler.jsonc%2C%20cloudflare-worker%2Fdeploy_hub.ps1%0A-%20Device%20Agent%20%26%20Core%20Engine%20%28Python%203.10%2B%20%2B%20aria2c%20JSON-RPC%29%3A%20main.py%2C%20agent%2Fclient.py%2C%20core%2Frpc_client.py%2C%20core%2Fdownload_service.py%2C%20core%2Flink_resolver.py%2C%20core%2Fdevice_tools.py%2C%20core%2Fscheduler.py%2C%20config%2Fsettings.py%0A-%20Local%20Bot%20Fallback%3A%20bot%2Fapp.py%2C%20bot%2Fhandlers%2F%0A-%20Termux%2024%2F7%20Scripts%3A%20scripts%2Fsetup_termux.sh%2C%20scripts%2Fstart_all.sh%2C%20scripts%2Finstall_24x7.sh%2C%20scripts%2Fupdate.sh%2C%20update_phone.ps1%0A%0ARead%20the%20repo%20README%20and%20relevant%20files%20above%20first%2C%20confirm%20you%20understand%20the%20setup%2C%20and%20ask%20me%20what%20issue%2C%20setup%20step%2C%20or%20new%20feature%20I%20want%20help%20with.)
[![Ask Claude](https://img.shields.io/badge/Ask_Claude-Pre--Filled_Context-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://claude.ai/new?q=I%20need%20help%20with%20the%20Remote%20Download%20Manager%20project%3A%20https%3A%2F%2Fgithub.com%2FSubhamnath1%2Fremote-download-manager%0A%0AArchitecture%20summary%3A%0A-%20Cloud%20Hub%20%28Node%2FTypeScript%20on%20Cloudflare%20Workers%20%2B%20SQLite%20Durable%20Object%20DeviceHub%29%3A%20cloudflare-worker%2Fsrc%2Findex.ts%2C%20cloudflare-worker%2Fsrc%2Fhub.ts%2C%20cloudflare-worker%2Fsrc%2Fcommands_catalog.ts%2C%20cloudflare-worker%2Fwrangler.jsonc%2C%20cloudflare-worker%2Fdeploy_hub.ps1%0A-%20Device%20Agent%20%26%20Core%20Engine%20%28Python%203.10%2B%20%2B%20aria2c%20JSON-RPC%29%3A%20main.py%2C%20agent%2Fclient.py%2C%20core%2Frpc_client.py%2C%20core%2Fdownload_service.py%2C%20core%2Flink_resolver.py%2C%20core%2Fdevice_tools.py%2C%20core%2Fscheduler.py%2C%20config%2Fsettings.py%0A-%20Local%20Bot%20Fallback%3A%20bot%2Fapp.py%2C%20bot%2Fhandlers%2F%0A-%20Termux%2024%2F7%20Scripts%3A%20scripts%2Fsetup_termux.sh%2C%20scripts%2Fstart_all.sh%2C%20scripts%2Finstall_24x7.sh%2C%20scripts%2Fupdate.sh%2C%20update_phone.ps1%0A%0ARead%20the%20repo%20README%20and%20relevant%20files%20above%20first%2C%20confirm%20you%20understand%20the%20setup%2C%20and%20ask%20me%20what%20issue%2C%20setup%20step%2C%20or%20new%20feature%20I%20want%20help%20with.)
[![Ask Perplexity](https://img.shields.io/badge/Ask_Perplexity-Pre--Filled_Context-20808D?style=for-the-badge&logo=perplexity&logoColor=white)](https://www.perplexity.ai/search?q=I%20need%20help%20with%20the%20Remote%20Download%20Manager%20project%3A%20https%3A%2F%2Fgithub.com%2FSubhamnath1%2Fremote-download-manager%0A%0AArchitecture%20summary%3A%0A-%20Cloud%20Hub%20%28Node%2FTypeScript%20on%20Cloudflare%20Workers%20%2B%20SQLite%20Durable%20Object%20DeviceHub%29%3A%20cloudflare-worker%2Fsrc%2Findex.ts%2C%20cloudflare-worker%2Fsrc%2Fhub.ts%2C%20cloudflare-worker%2Fsrc%2Fcommands_catalog.ts%2C%20cloudflare-worker%2Fwrangler.jsonc%2C%20cloudflare-worker%2Fdeploy_hub.ps1%0A-%20Device%20Agent%20%26%20Core%20Engine%20%28Python%203.10%2B%20%2B%20aria2c%20JSON-RPC%29%3A%20main.py%2C%20agent%2Fclient.py%2C%20core%2Frpc_client.py%2C%20core%2Fdownload_service.py%2C%20core%2Flink_resolver.py%2C%20core%2Fdevice_tools.py%2C%20core%2Fscheduler.py%2C%20config%2Fsettings.py%0A-%20Local%20Bot%20Fallback%3A%20bot%2Fapp.py%2C%20bot%2Fhandlers%2F%0A-%20Termux%2024%2F7%20Scripts%3A%20scripts%2Fsetup_termux.sh%2C%20scripts%2Fstart_all.sh%2C%20scripts%2Finstall_24x7.sh%2C%20scripts%2Fupdate.sh%2C%20update_phone.ps1%0A%0ARead%20the%20repo%20README%20and%20relevant%20files%20above%20first%2C%20confirm%20you%20understand%20the%20setup%2C%20and%20ask%20me%20what%20issue%2C%20setup%20step%2C%20or%20new%20feature%20I%20want%20help%20with.)

[![Open Gemini](https://img.shields.io/badge/Open_Gemini-Paste_Prompt_Below-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)](https://gemini.google.com/app)
[![Open DeepSeek](https://img.shields.io/badge/Open_DeepSeek-Paste_Prompt_Below-4D6BFE?style=for-the-badge)](https://chat.deepseek.com/)
[![Open MiniMax](https://img.shields.io/badge/Open_MiniMax-Paste_Prompt_Below-7C3AED?style=for-the-badge)](https://chat.minimax.io/)

</div>

*(Note: Google Gemini, DeepSeek, and MiniMax web apps do not support `?q=` URL pre-fill natively. Click the **Copy** icon on the context box below and paste it straight into the chat.)*

```text
I need help with the Remote Download Manager project: https://github.com/Subhamnath1/remote-download-manager

Key raw files for context:
- README: https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/README.md
- Cloud Hub (Cloudflare Workers + SQLite Durable Object):
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/cloudflare-worker/src/index.ts
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/cloudflare-worker/src/hub.ts
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/cloudflare-worker/src/commands_catalog.ts
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/cloudflare-worker/wrangler.jsonc
- Device Agent & Core Engine (Python 3.10+ + aria2c JSON-RPC):
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/main.py
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/agent/client.py
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/core/download_service.py
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/core/device_tools.py
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/config/settings.py
- Termux 24/7 Lifecycle Scripts:
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/scripts/start_all.sh
  - https://raw.githubusercontent.com/Subhamnath1/remote-download-manager/main/scripts/install_24x7.sh

Read the repository context above first, confirm you understand the multi-device Cloudflare Workers + Termux aria2c setup, and ask me what issue, setup step, or feature I need help with.
```


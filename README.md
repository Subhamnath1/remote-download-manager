# Remote Headless Download Manager (Cloudflare Workers Hub + Multi-Device Agents)

A distributed remote download manager where the **Telegram Bot runs 24/7 online on Cloudflare Workers (Node/TypeScript + Durable Objects)** and connects to **multiple download devices** (Android Termux phones, home PCs, servers) running `aria2c` + a lightweight outbound WebSocket agent.

> Standalone local bot mode (`bot/`) is also preserved when `CLOUDFLARE_HUB_WS_URL` is omitted from `.env`.

---

## Architecture

1. **Cloudflare Worker (`cloudflare-worker/`, Node/TypeScript + Durable Objects SQLite)**
   - Hosts the Telegram Webhook (`POST /telegram/webhook`) 24/7 online.
   - Manages persistent WebSocket connections (`GET /ws/device`) from multiple download devices (`phone-1`, `phone-2`, `pc-home`, etc.) via WebSocket Hibernation.
   - Routes links, inline controls (`Pause`, `Resume`, `Cancel`, `Update Link`), `/devices` picker, and live progress bar cards across devices.
2. **Device Agent (`agent/`, `core/`, `scripts/`)**
   - Runs locally on each Android phone (Termux) or PC alongside `aria2c`.
   - Connects **outbound** over `wss://` to Cloudflare—no port forwarding or static mobile IP required.
   - Handles `aria2` RPC, session persistence (`aria2.session`), Google Drive direct-link resolution, and in-place URL replacement (`changeUri`).

---

## Part 1: Deploy the Online Bot Hub to Cloudflare Workers

```powershell
cd cloudflare-worker
npm install
npx wrangler login
npx wrangler deploy
```

Set the required Cloudflare Worker secrets:
```powershell
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put AUTHORIZED_USER_ID
npx wrangler secret put DEVICE_AUTH_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

Register your Telegram webhook (replace `<WORKER_URL>` and `<DEVICE_AUTH_TOKEN>`):
```powershell
curl -X POST https://<WORKER_URL>/admin/set-webhook -H "Authorization: Bearer <DEVICE_AUTH_TOKEN>"
```

---

## Part 2: Connect One or More Devices (Termux / PC)

On each host device:
1. Run `./scripts/setup_termux.sh` (or `pip install -e .` on PC).
2. In `.env`, configure:
   ```env
   CLOUDFLARE_HUB_WS_URL=wss://<WORKER_URL>/ws/device
   DEVICE_AUTH_TOKEN=<SAME_DEVICE_AUTH_TOKEN_AS_CLOUDFLARE>
   DEVICE_ID=phone-1
   DEVICE_NAME=Redmi Note
   DOWNLOAD_DIR=~/storage/downloads/RemoteDL
   ```
3. Start `aria2c` + the agent:
   ```bash
   nohup ./scripts/start_all.sh </dev/null >> logs/supervisor.log 2>&1 &
   ```
4. In Telegram, send `/devices` to view all online devices, set a default target, or tap a device per download.

/** DeviceHub Durable Object: manages multi-device WebSockets, SQLite state, and 55+ Telegram features. */

import { DurableObject } from "cloudflare:workers";

import { BOT_COMMANDS, renderControlCenter } from "./commands_catalog.js";
import {
  formatSpeedtest,
  formatStorageBrowser,
  formatSysInfo,
  formatWifiInfo,
  formatWifiScan,
  type FileItemDTO,
} from "./feature_handlers.js";
import { renderLiveViewHtml } from "./live_ui.js";
import {
  buildCancelConfirmKeyboard,
  escapeHtml,
  formatBytes,
  renderDevicePicker,
  renderDevicesList,
  renderTaskCard,
  type InlineButton,
} from "./renderer.js";
import {
  extractUrls,
  isValidDeviceId,
  normalizeGoogleDriveInput,
  parseCallbackData,
} from "./router_utils.js";
import {
  attachDeviceSocketMeta,
  getActiveDeviceSockets,
  markSocketSuperseded,
  readSocketAttachment,
  safeWebSocketClose,
  safeWebSocketSend,
} from "./socket_utils.js";
import {
  TelegramClient,
  type TelegramCallbackQuery,
  type TelegramMessage,
  type TelegramUpdate,
} from "./telegram.js";
import type {
  AgentInboundMessage,
  DeviceMetricsDTO,
  DownloadTaskDTO,
  Env,
  HubOutboundCommand,
  StoredDevice,
  StoredTaskCard,
} from "./types.js";

interface PendingRpc {
  deviceId: string;
  connId: string | null;
  action: string;
  resolve: (msg: Extract<AgentInboundMessage, { type: "rpc_result" }>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class DeviceHub extends DurableObject<Env> {
  private readonly pendingRpcs = new Map<string, PendingRpc>();
  private readonly telegram: TelegramClient;
  private schemaReady = false;
  private sqlWriteDisabled = false;
  private memDevices = new Map<string, StoredDevice>();
  private memSnapshots = new Map<string, DownloadTaskDTO[]>();
  private memMeta = new Map<string, string>();
  private telegramBackoffUntil = 0;
  private lastBroadcastTs = 0;
  private recentEventBurst = new Map<string, { count: number; resetAt: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);
  }

  private safeSqlExec(query: string, ...bindings: unknown[]): ReturnType<SqlStorage["exec"]> | null {
    try {
      return this.ctx.storage.sql.exec(query, ...bindings);
    } catch (err) {
      const msg = String(err).toLowerCase();
      if (msg.includes("rows written") || msg.includes("free tier") || msg.includes("quota")) {
        this.sqlWriteDisabled = true;
      }
      return null;
    }
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;
    this.safeSqlExec(`
      CREATE TABLE IF NOT EXISTS devices (
        device_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        platform TEXT NOT NULL,
        last_seen INTEGER NOT NULL,
        online INTEGER NOT NULL DEFAULT 0,
        aria2_version TEXT NOT NULL DEFAULT '',
        free_bytes INTEGER NOT NULL DEFAULT 0,
        total_bytes INTEGER NOT NULL DEFAULT 0,
        download_speed INTEGER NOT NULL DEFAULT 0,
        num_active INTEGER NOT NULL DEFAULT 0,
        num_waiting INTEGER NOT NULL DEFAULT 0,
        gdown_available INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS tasks (
        task_key TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        gid TEXT NOT NULL,
        chat_id INTEGER NOT NULL,
        message_id INTEGER NOT NULL,
        filename TEXT NOT NULL,
        status TEXT NOT NULL,
        total_length INTEGER NOT NULL DEFAULT 0,
        completed_length INTEGER NOT NULL DEFAULT 0,
        download_speed INTEGER NOT NULL DEFAULT 0,
        connections INTEGER NOT NULL DEFAULT 0,
        dir_path TEXT NOT NULL DEFAULT '',
        file_path TEXT NOT NULL DEFAULT '',
        error_message TEXT,
        last_rendered_hash TEXT NOT NULL DEFAULT '',
        last_edit_ts INTEGER NOT NULL DEFAULT 0,
        terminal_notified INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS preferences (
        user_id INTEGER PRIMARY KEY,
        default_device_id TEXT,
        pending_action TEXT,
        pending_target TEXT
      );
      CREATE TABLE IF NOT EXISTS pending_links (
        id TEXT PRIMARY KEY,
        urls_json TEXT NOT NULL,
        chat_id INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS file_refs (
        token TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        rel_path TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS wifi_cache (
        cache_key TEXT PRIMARY KEY,
        ssid TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        action TEXT NOT NULL,
        detail TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS device_snapshots (
        device_id TEXT PRIMARY KEY,
        tasks_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    try {
      this.ctx.storage.sql.exec(
        "ALTER TABLE devices ADD COLUMN gdown_available INTEGER NOT NULL DEFAULT 0",
      );
    } catch {
      // Column already exists
    }
    this.schemaReady = true;
  }

  private setMeta(key: string, value: string): void {
    this.memMeta.set(key, value);
    if (this.sqlWriteDisabled) return;
    this.safeSqlExec(
      "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
      key,
      value,
    );
  }

  private getMeta(key: string): string | null {
    const mem = this.memMeta.get(key);
    if (mem !== undefined) return mem;
    try {
      const row = this.ctx.storage.sql
        .exec("SELECT value FROM meta WHERE key = ?", key)
        .toArray()[0];
      if (row) {
        const val = String(row.value);
        this.memMeta.set(key, val);
        return val;
      }
    } catch {}
    return null;
  }

  private recordOrigin(origin: string): void {
    if (!origin || origin === "null") return;
    const normalized = origin.replace(/^ws(s?):\/\//i, "http$1://");
    if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
      if (this.getMeta("public_origin") !== normalized) {
        this.setMeta("public_origin", normalized);
      }
    }
  }

  private async getLiveToken(): Promise<string> {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(this.env.DEVICE_AUTH_TOKEN || "fallback-key"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, enc.encode("rdm-live-view-v1"));
    return Array.from(new Uint8Array(sig))
      .slice(0, 16)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  private async verifyLiveToken(candidate: string): Promise<boolean> {
    if (!candidate) return false;
    const expected = await this.getLiveToken();
    if (candidate.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) {
      diff |= candidate.charCodeAt(i) ^ expected.charCodeAt(i);
    }
    return diff === 0;
  }

  private async buildLiveUrl(deviceId?: string, gid?: string): Promise<string | undefined> {
    const origin = this.getMeta("public_origin");
    if (!origin) return undefined;
    const token = await this.getLiveToken();
    const params = new URLSearchParams({ t: token });
    if (deviceId) params.set("d", deviceId);
    if (gid) params.set("g", gid);
    return `${origin}/live?${params.toString()}`;
  }

  private getLiveStatePayload(): {
    devices: StoredDevice[];
    snapshots: Record<string, DownloadTaskDTO[]>;
  } {
    const devices = this.listDevices();
    const snapshots: Record<string, DownloadTaskDTO[]> = {};
    for (const [devId, tasks] of this.memSnapshots.entries()) {
      snapshots[devId] = tasks;
    }
    if (Object.keys(snapshots).length === 0) {
      try {
        const rows = this.ctx.storage.sql
          .exec("SELECT device_id, tasks_json FROM device_snapshots")
          .toArray();
        for (const r of rows) {
          try {
            const parsed = JSON.parse(String(r.tasks_json)) as DownloadTaskDTO[];
            snapshots[String(r.device_id)] = parsed;
            this.memSnapshots.set(String(r.device_id), parsed);
          } catch {
            snapshots[String(r.device_id)] = [];
          }
        }
      } catch {}
    }
    return { devices, snapshots };
  }

  private saveDeviceSnapshot(deviceId: string, tasks: DownloadTaskDTO[]): void {
    // Keep live task snapshots in DO RAM so 2s heartbeats cost 0 SQLite row writes
    this.memSnapshots.set(deviceId, tasks);
  }

  private getOpenDeviceSockets(deviceId: string, excludeWs?: WebSocket): WebSocket[] {
    return getActiveDeviceSockets(this.ctx.getWebSockets(deviceId), excludeWs);
  }

  private broadcastLiveState(force = false): void {
    const viewers = getActiveDeviceSockets(this.ctx.getWebSockets("live-viewer"));
    if (viewers.length === 0) return;
    const now = Date.now();
    if (!force && now - this.lastBroadcastTs < 650) return;
    this.lastBroadcastTs = now;
    const payload = JSON.stringify(this.getLiveStatePayload());
    for (const ws of viewers) {
      safeWebSocketSend(ws, payload);
    }
  }

  private notifyDevicesLiveMode(enabled: boolean, ttlSeconds = 45): void {
    const msg = JSON.stringify({
      type: "set_live_mode",
      enabled,
      ttl_seconds: ttlSeconds,
    } satisfies HubOutboundCommand);
    for (const dev of this.listDevices()) {
      if (dev.online !== 1) continue;
      for (const sock of this.getOpenDeviceSockets(dev.device_id)) {
        safeWebSocketSend(sock, msg);
      }
    }
  }

  private logAudit(action: string, detail: string): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO audit_log (ts, action, detail) VALUES (?, ?, ?)",
      Date.now(),
      action,
      detail.slice(0, 200),
    );
  }

  private registerFileToken(deviceId: string, relPath: string): string {
    const token = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO file_refs (token, device_id, rel_path, created_at) VALUES (?, ?, ?, ?)",
      token,
      deviceId,
      relPath,
      Date.now(),
    );
    return token;
  }

  private resolveFileToken(token: string): { device_id: string; rel_path: string } | null {
    const row = this.ctx.storage.sql
      .exec("SELECT device_id, rel_path FROM file_refs WHERE token = ?", token)
      .toArray()[0];
    if (!row) return null;
    return { device_id: String(row.device_id), rel_path: String(row.rel_path) };
  }

  async fetch(request: Request): Promise<Response> {
    try {
      return await this.handleFetchInner(request);
    } catch (err) {
      const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
      return Response.json({ ok: false, error: msg.slice(0, 1500) }, { status: 500 });
    }
  }

  private async handleFetchInner(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);
    this.recordOrigin(url.origin);

    if (url.pathname === "/ws/device") {
      return this.handleDeviceUpgrade(request, url);
    }
    if (url.pathname === "/live" && request.method === "GET") {
      const token = (url.searchParams.get("t") ?? "").trim();
      if (!(await this.verifyLiveToken(token))) {
        return new Response("Unauthorized live view token", { status: 401 });
      }
      const html = renderLiveViewHtml({
        token,
        initialDevice: url.searchParams.get("d") ?? "",
        initialGid: url.searchParams.get("g") ?? "",
      });
      return new Response(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/ws/live") {
      return this.handleLiveUpgrade(request, url);
    }
    if (url.pathname === "/api/live/state" && request.method === "GET") {
      const token = (url.searchParams.get("t") ?? "").trim();
      if (!(await this.verifyLiveToken(token))) {
        return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
      this.notifyDevicesLiveMode(true, 45);
      return Response.json(this.getLiveStatePayload(), {
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/api/live/action" && request.method === "POST") {
      const token = (url.searchParams.get("t") ?? "").trim();
      if (!(await this.verifyLiveToken(token))) {
        return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
      return this.handleLiveAction(request);
    }
    if (url.pathname === "/internal/telegram" && request.method === "POST") {
      const update = (await request.json()) as TelegramUpdate;
      await this.handleTelegramUpdate(update);
      return Response.json({ ok: true });
    }
    if (url.pathname === "/internal/health") {
      const devices = this.listDevices();
      return Response.json({
        ok: true,
        connected_devices: devices.filter((d) => d.online === 1).length,
        total_devices: devices.length,
        devices,
      });
    }
    return new Response("Not Found", { status: 404 });
  }

  private async handleLiveUpgrade(request: Request, url: URL): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }
    const token = (url.searchParams.get("t") ?? "").trim();
    if (!(await this.verifyLiveToken(token))) {
      return new Response("Unauthorized", { status: 401 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, ["live-viewer"]);
    safeWebSocketSend(server, JSON.stringify(this.getLiveStatePayload()));
    this.notifyDevicesLiveMode(true, 45);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleLiveAction(request: Request): Promise<Response> {
    try {
      const body = (await request.json()) as {
        action?: string;
        device_id?: string;
        gid?: string;
        gids?: string[];
        op?: string;
        items?: Array<{
          url: string;
          filename?: string;
          engine?: string;
          dir?: string;
        }>;
        url?: string;
        filename?: string;
        engine?: string;
        dir?: string;
        delete_partial?: boolean;
        command?: string;
        cwd?: string;
        timeout?: number;
        tool?: string;
        args?: Record<string, unknown>;
      };
      const deviceId = String(body.device_id ?? "").trim();
      const action = String(body.action ?? "").trim();
      if (action === "hub_audit") {
        const rows = this.ctx.storage.sql
          .exec("SELECT id, ts, action, detail FROM audit_log ORDER BY id DESC LIMIT 50")
          .toArray();
        return Response.json({ ok: true, data: { ok: true, logs: rows } });
      }
      if (!deviceId) {
        return Response.json({ ok: false, error: "device_id required" }, { status: 400 });
      }

      if (action === "self_update") {
        const data = await this.runTool(deviceId, "self_update", {}, 90000);
        return Response.json({ ok: Boolean(data.ok), data, error: data.error });
      }
      if (action === "shell_exec") {
        const command = String(body.command ?? "").trim();
        if (!command) {
          return Response.json({ ok: false, error: "command required" }, { status: 400 });
        }
        const tSec = Math.max(5, Math.min(300, Number(body.timeout ?? 45)));
        const data = await this.runTool(
          deviceId,
          "shell_exec",
          {
            command,
            ...(body.cwd ? { cwd: body.cwd } : {}),
            timeout: tSec,
          },
          Math.min(310000, (tSec + 10) * 1000),
        );
        return Response.json({ ok: Boolean(data.ok), data, error: data.error });
      }
      if (action === "exec_tool") {
        const tool = String(body.tool ?? "").trim();
        if (!tool) {
          return Response.json({ ok: false, error: "tool required" }, { status: 400 });
        }
        const timeoutMs =
          tool === "self_update" || tool === "gdown_install"
            ? 120000
            : tool === "speedtest" || tool === "file_hash"
              ? 45000
              : 30000;
        const data = await this.runTool(deviceId, tool, body.args ?? {}, timeoutMs);
        return Response.json({ ok: Boolean(data.ok), data, error: data.error });
      }
      if (action === "queue_download" && body.url) {
        const res = await this.sendRpc(deviceId, "queue_download", {
          url: body.url,
          ...(body.filename ? { filename: body.filename } : {}),
          ...(body.engine ? { engine: body.engine } : {}),
          ...(body.dir ? { dir: body.dir } : {}),
        });
        if (res.ok && res.task) {
          await this.spawnTaskCard(Number(this.env.AUTHORIZED_USER_ID), deviceId, res.task);
        }
        return Response.json({ ok: res.ok, task: res.task, error: res.error });
      }
      if (action === "batch_queue_download" && Array.isArray(body.items) && body.items.length > 0) {
        const items = body.items.slice(0, 500);
        const res = await this.sendRpc(deviceId, "batch_queue_download", { items }, 60000);
        const queued = res.queued ?? (res.tasks?.length ?? 0);
        const failed = res.failed ?? 0;
        const chatId = Number(this.env.AUTHORIZED_USER_ID);
        if (items.length <= 3 && res.tasks && res.tasks.length > 0) {
          for (const t of res.tasks) {
            await this.spawnTaskCard(chatId, deviceId, t);
          }
        } else if (queued > 0 && chatId) {
          const liveUrl = await this.buildLiveUrl(deviceId);
          await this.telegram.sendMessage(
            chatId,
            `📦 <b>Batch Queued</b> on 📱 <code>${escapeHtml(deviceId)}</code>\n` +
              `✅ Queued: <b>${queued}</b>${failed ? ` · ❌ Failed: <b>${failed}</b>` : ""}`,
            liveUrl
              ? {
                  inline_keyboard: [
                    [{ text: "🌐 Open Live View", url: liveUrl }],
                  ],
                }
              : undefined,
          );
        }
        return Response.json({
          ok: res.ok,
          queued,
          failed,
          tasks: res.tasks,
          errors: res.errors,
          error: res.error,
        });
      }
      if (action === "batch_task_action" && body.op && Array.isArray(body.gids) && body.gids.length > 0) {
        const res = await this.sendRpc(
          deviceId,
          "batch_task_action",
          {
            op: String(body.op),
            gids: body.gids.map(String),
            delete_partial: Boolean(body.delete_partial),
          },
          30000,
        );
        return Response.json({
          ok: res.ok,
          succeeded: res.succeeded ?? 0,
          failed: res.failed ?? 0,
          error: res.error,
        });
      }
      if (action === "purge_stopped") {
        const res = await this.sendRpc(deviceId, "purge_stopped");
        return Response.json({ ok: res.ok, error: res.error });
      }
      if (action === "pause" || action === "resume" || action === "retry") {
        const res = await this.sendRpc(deviceId, action, { gid: String(body.gid ?? "") });
        return Response.json({ ok: res.ok, task: res.task, error: res.error });
      }
      if (action === "cancel") {
        const gid = String(body.gid ?? "");
        const deletePartial = Boolean(body.delete_partial);
        const res = await this.sendRpc(deviceId, "cancel", {
          gid,
          delete_partial: deletePartial,
        });
        if (res.ok) {
          const taskKey = `${deviceId}:${gid}`;
          const card = this.ctx.storage.sql
            .exec("SELECT * FROM tasks WHERE task_key = ?", taskKey)
            .toArray()[0] as unknown as StoredTaskCard | undefined;
          if (card) {
            const label = deletePartial
              ? "🗑 <b>Cancelled &amp; Deleted Partial Data</b>"
              : "🛑 <b>Cancelled (Partial Kept)</b>";
            await this.telegram.editMessageText(
              card.chat_id,
              card.message_id,
              `${label}\n📱 <code>${escapeHtml(deviceId)}</code> | 🆔 <code>${escapeHtml(gid)}</code>`,
            );
            this.ctx.storage.sql.exec(
              "UPDATE tasks SET status = 'removed', terminal_notified = 1 WHERE task_key = ?",
              taskKey,
            );
          }
        }
        return Response.json({ ok: res.ok, error: res.error });
      }
      if (action === "update_url" && body.url) {
        const gid = String(body.gid ?? "");
        const res = await this.sendRpc(deviceId, "update_url", {
          gid,
          url: body.url,
        });
        if (res.ok && res.task) {
          const oldKey = `${deviceId}:${gid}`;
          const newKey = `${deviceId}:${res.task.gid}`;
          if (!res.replaced_in_place && oldKey !== newKey) {
            this.ctx.storage.sql.exec(
              "UPDATE tasks SET task_key = ?, gid = ?, status = ?, terminal_notified = 0 WHERE task_key = ?",
              newKey,
              res.task.gid,
              res.task.status,
              oldKey,
            );
          }
        }
        return Response.json({ ok: res.ok, task: res.task, error: res.error });
      }
      if (action === "pause_all" || action === "resume_all") {
        const res = await this.sendRpc(deviceId, action);
        return Response.json({ ok: res.ok, error: res.error });
      }
      return Response.json({ ok: false, error: `Unsupported action: ${action}` }, { status: 400 });
    } catch (err) {
      return Response.json({ ok: false, error: String(err) }, { status: 500 });
    }
  }

  private handleDeviceUpgrade(request: Request, url: URL): Response {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }
    const deviceId = (url.searchParams.get("device_id") ?? "").trim();
    if (!isValidDeviceId(deviceId)) {
      return new Response("Invalid device_id (must match ^[a-zA-Z0-9_-]{1,20}$)", { status: 400 });
    }

    for (const oldSocket of this.ctx.getWebSockets(deviceId)) {
      markSocketSuperseded(oldSocket);
      safeWebSocketClose(oldSocket, 1000, "Replaced by new device connection");
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [deviceId]);
    attachDeviceSocketMeta(server, crypto.randomUUID(), Date.now());
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    this.ensureSchema();
    const tags = this.ctx.getTags(ws);
    if (tags.includes("live-viewer")) {
      const rawViewer = typeof message === "string" ? message : new TextDecoder().decode(message);
      try {
        const vp = JSON.parse(rawViewer) as { type?: string; device_id?: string };
        if ((vp.type === "pty_input" || vp.type === "pty_resize") && vp.device_id) {
          const devSockets = this.getOpenDeviceSockets(vp.device_id);
          if (devSockets[0]) {
            safeWebSocketSend(devSockets[0], rawViewer);
          }
          return;
        }
      } catch {
        // Not JSON or ping — fall through to live state sync
      }
      this.notifyDevicesLiveMode(true, 45);
      safeWebSocketSend(ws, JSON.stringify(this.getLiveStatePayload()));
      return;
    }

    const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
    let parsed: AgentInboundMessage;
    try {
      parsed = JSON.parse(raw) as AgentInboundMessage;
    } catch {
      return;
    }

    if (parsed.type === "rpc_result") {
      const pending = this.pendingRpcs.get(parsed.request_id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRpcs.delete(parsed.request_id);
        pending.resolve(parsed);
      }
      return;
    }

    const att = readSocketAttachment(ws);
    if (att?.superseded) {
      return;
    }

    if (parsed.type === "hello" || parsed.type === "heartbeat") {
      this.upsertDevice(parsed.device, true, parsed.type === "hello");
      this.saveDeviceSnapshot(parsed.device.device_id, parsed.tasks);
      await this.reconcileDeviceTasks(parsed.device.device_id, parsed.tasks);
      this.broadcastLiveState();
      if (parsed.type === "hello" && parsed.just_updated) {
        const chatId = Number(this.env.AUTHORIZED_USER_ID);
        const fromC = parsed.just_updated.from_commit ?? "?";
        const toC = parsed.just_updated.to_commit ?? parsed.device.git_commit ?? "?";
        await this.telegram.sendMessage(
          chatId,
          `✅ 📱 <code>${escapeHtml(parsed.device.device_id)}</code> updated &amp; restarted (<code>${escapeHtml(fromC)}</code> → <code>${escapeHtml(toC)}</code>)!`,
        );
      }
      safeWebSocketSend(
        ws,
        JSON.stringify({ type: "ack", ts: Date.now() } satisfies HubOutboundCommand),
      );
      if (parsed.type === "hello" && getActiveDeviceSockets(this.ctx.getWebSockets("live-viewer")).length > 0) {
        safeWebSocketSend(
          ws,
          JSON.stringify({
            type: "set_live_mode",
            enabled: true,
            ttl_seconds: 45,
          } satisfies HubOutboundCommand),
        );
      }
      return;
    }

    if (parsed.type === "pty_output" || parsed.type === "pty_exit") {
      for (const viewer of getActiveDeviceSockets(this.ctx.getWebSockets("live-viewer"))) {
        safeWebSocketSend(viewer, raw);
      }
      return;
    }

    if (parsed.type === "task_event") {
      await this.handleTaskEvent(parsed);
      this.broadcastLiveState();
      return;
    }

    if (parsed.type === "device_alert") {
      const chatId = Number(this.env.AUTHORIZED_USER_ID);
      await this.telegram.sendMessage(
        chatId,
        `📱 <code>${escapeHtml(parsed.device_id)}</code>: ${escapeHtml(parsed.message)}`,
      );
      if (parsed.task) {
        await this.spawnTaskCard(chatId, parsed.device_id, parsed.task);
      }
      return;
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.ensureSchema();
    const att = readSocketAttachment(ws);
    for (const tag of this.ctx.getTags(ws)) {
      if (tag === "live-viewer") continue;
      const remaining = this.getOpenDeviceSockets(tag, ws);
      if (remaining.length === 0) {
        const memD = this.memDevices.get(tag);
        if (memD) memD.online = 0;
        if (!this.sqlWriteDisabled) {
          this.safeSqlExec("UPDATE devices SET online = 0 WHERE device_id = ?", tag);
        }
      }
      for (const [reqId, pending] of this.pendingRpcs.entries()) {
        if (pending.deviceId !== tag) continue;
        const sameSocket = Boolean(att?.connId && pending.connId === att.connId);
        if (sameSocket || remaining.length === 0) {
          clearTimeout(pending.timer);
          this.pendingRpcs.delete(reqId);
          pending.reject(
            new Error(`Device '${tag}' disconnected while running '${pending.action}'. Please try again.`),
          );
        }
      }
    }
    this.broadcastLiveState();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    markSocketSuperseded(ws);
    await this.webSocketClose(ws);
  }

  private upsertDevice(dev: DeviceMetricsDTO, online: boolean, persistSql = false): void {
    const stored: StoredDevice = {
      device_id: dev.device_id,
      name: dev.name,
      platform: dev.platform,
      last_seen: Date.now(),
      online: online ? 1 : 0,
      aria2_version: dev.aria2_version,
      free_bytes: dev.free_bytes,
      total_bytes: dev.total_bytes,
      download_speed: dev.download_speed,
      num_active: dev.num_active,
      num_waiting: dev.num_waiting,
      gdown_available: dev.gdown_available ? 1 : 0,
    };
    this.memDevices.set(dev.device_id, stored);
    if (!persistSql || this.sqlWriteDisabled) return;
    this.safeSqlExec(
      `INSERT INTO devices (
         device_id, name, platform, last_seen, online, aria2_version,
         free_bytes, total_bytes, download_speed, num_active, num_waiting, gdown_available
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET
         name = excluded.name,
         platform = excluded.platform,
         last_seen = excluded.last_seen,
         online = excluded.online,
         aria2_version = excluded.aria2_version,
         free_bytes = excluded.free_bytes,
         total_bytes = excluded.total_bytes,
         download_speed = excluded.download_speed,
         num_active = excluded.num_active,
         num_waiting = excluded.num_waiting,
         gdown_available = excluded.gdown_available`,
      stored.device_id,
      stored.name,
      stored.platform,
      stored.last_seen,
      stored.online,
      stored.aria2_version,
      stored.free_bytes,
      stored.total_bytes,
      stored.download_speed,
      stored.num_active,
      stored.num_waiting,
      stored.gdown_available ?? 0,
    );
  }

  private listDevices(): StoredDevice[] {
    if (this.memDevices.size === 0) {
      try {
        const rows = this.ctx.storage.sql
          .exec("SELECT * FROM devices ORDER BY online DESC, name ASC, device_id ASC")
          .toArray();
        for (const r of rows) {
          const id = String(r.device_id);
          this.memDevices.set(id, {
            device_id: id,
            name: String(r.name),
            platform: String(r.platform),
            last_seen: Number(r.last_seen),
            online: Number(r.online),
            aria2_version: String(r.aria2_version),
            free_bytes: Number(r.free_bytes),
            total_bytes: Number(r.total_bytes),
            download_speed: Number(r.download_speed),
            num_active: Number(r.num_active),
            num_waiting: Number(r.num_waiting),
            gdown_available: Number(r.gdown_available ?? 0),
          });
        }
      } catch {}
    }
    const out: StoredDevice[] = [];
    for (const d of this.memDevices.values()) {
      const isOpen = this.getOpenDeviceSockets(d.device_id).length > 0;
      out.push({ ...d, online: isOpen ? 1 : 0 });
    }
    out.sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name) || a.device_id.localeCompare(b.device_id));
    return out;
  }

  private resolveTargetDevice(userId: number, explicitId?: string): StoredDevice | null {
    const online = this.listDevices().filter((d) => d.online === 1);
    if (online.length === 0) return null;
    if (explicitId) {
      return online.find((d) => d.device_id === explicitId) ?? null;
    }
    const defId = this.getPreferredDeviceId(userId);
    if (defId) {
      const match = online.find((d) => d.device_id === defId);
      if (match) return match;
    }
    return online[0];
  }

  private getPreferredDeviceId(userId: number): string | null {
    const row = this.ctx.storage.sql
      .exec("SELECT default_device_id FROM preferences WHERE user_id = ?", userId)
      .toArray()[0];
    return row && row.default_device_id ? String(row.default_device_id) : null;
  }

  private setPreferredDeviceId(userId: number, deviceId: string | null): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO preferences (user_id, default_device_id) VALUES (?, ?)
       ON CONFLICT(user_id) DO UPDATE SET default_device_id = excluded.default_device_id`,
      userId,
      deviceId,
    );
  }

  private setPendingAction(userId: number, action: string | null, target: string | null): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO preferences (user_id, pending_action, pending_target) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         pending_action = excluded.pending_action,
         pending_target = excluded.pending_target`,
      userId,
      action,
      target,
    );
  }

  private getPendingAction(userId: number): { action: string; target: string } | null {
    const row = this.ctx.storage.sql
      .exec("SELECT pending_action, pending_target FROM preferences WHERE user_id = ?", userId)
      .toArray()[0];
    if (!row || !row.pending_action || !row.pending_target) return null;
    return { action: String(row.pending_action), target: String(row.pending_target) };
  }

  private async sendRpc(
    deviceId: string,
    action: Extract<HubOutboundCommand, { type: "rpc" }>["action"],
    payload?: Extract<HubOutboundCommand, { type: "rpc" }>["payload"],
    timeoutMs = 25000,
  ): Promise<Extract<AgentInboundMessage, { type: "rpc_result" }>> {
    const sockets = this.getOpenDeviceSockets(deviceId);
    if (sockets.length === 0) {
      this.ctx.storage.sql.exec("UPDATE devices SET online = 0 WHERE device_id = ?", deviceId);
      this.broadcastLiveState();
      throw new Error(`Device '${deviceId}' is offline.`);
    }

    const requestId = crypto.randomUUID().slice(0, 12);
    const cmd: HubOutboundCommand = { type: "rpc", request_id: requestId, action, payload };
    const serialized = JSON.stringify(cmd);

    let sentSocket: WebSocket | null = null;
    for (const sock of sockets) {
      if (safeWebSocketSend(sock, serialized)) {
        sentSocket = sock;
        break;
      }
      markSocketSuperseded(sock);
      safeWebSocketClose(sock, 1000, "Stale socket failed send");
    }

    if (!sentSocket) {
      this.ctx.storage.sql.exec("UPDATE devices SET online = 0 WHERE device_id = ?", deviceId);
      this.broadcastLiveState();
      throw new Error(`Device '${deviceId}' is reconnecting (connection closed). Try again in a few seconds.`);
    }

    const connId = readSocketAttachment(sentSocket)?.connId ?? null;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpcs.delete(requestId);
        reject(new Error(`Timed out waiting for device '${deviceId}'.`));
      }, timeoutMs);

      this.pendingRpcs.set(requestId, {
        deviceId,
        connId,
        action,
        resolve,
        reject,
        timer,
      });
    });
  }

  private async runTool(
    deviceId: string,
    tool: string,
    args: Record<string, unknown> = {},
    timeoutMs = 30000,
  ): Promise<Record<string, unknown>> {
    try {
      const res = await this.sendRpc(deviceId, "exec_tool", { tool, args }, timeoutMs);
      if (!res.ok) {
        return { ok: false, error: res.error || "Tool execution failed" };
      }
      return res.data ?? { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async reconcileDeviceTasks(deviceId: string, tasks: DownloadTaskDTO[]): Promise<void> {
    const minInterval = Number(this.env.TELEGRAM_EDIT_MIN_INTERVAL_MS ?? "3000");
    const now = Date.now();
    if (now < this.telegramBackoffUntil) return;
    const byGid = new Map(tasks.map((t) => [t.gid, t]));

    let openCards: StoredTaskCard[] = [];
    try {
      openCards = this.ctx.storage.sql
        .exec("SELECT * FROM tasks WHERE device_id = ? AND terminal_notified = 0", deviceId)
        .toArray() as unknown as StoredTaskCard[];
    } catch {
      return;
    }

    // Prioritize terminal transitions first, and cap edits per heartbeat to avoid Telegram 429 storms
    const sortedCards = [...openCards].sort((a, b) => {
      const ta = byGid.get(a.gid);
      const tb = byGid.get(b.gid);
      const termA = ta && (ta.status === "complete" || ta.status === "error" || ta.status === "removed") ? 0 : 1;
      const termB = tb && (tb.status === "complete" || tb.status === "error" || tb.status === "removed") ? 0 : 1;
      if (termA !== termB) return termA - termB;
      return (a.last_edit_ts || 0) - (b.last_edit_ts || 0);
    });

    let editsThisCycle = 0;
    const MAX_EDITS_PER_CYCLE = 4;

    for (const card of sortedCards) {
      if (now < this.telegramBackoffUntil || editsThisCycle >= MAX_EDITS_PER_CYCLE) break;
      const task = byGid.get(card.gid);
      if (!task) continue;

      const isTerminal = task.status === "complete" || task.status === "error" || task.status === "removed";
      const statusChanged = task.status !== card.status;
      const due = now - card.last_edit_ts >= minInterval;
      if (!statusChanged && !due && !isTerminal) continue;

      const liveUrl = await this.buildLiveUrl(deviceId, task.gid);
      const rendered = renderTaskCard(deviceId, task, liveUrl);
      let nextHash = card.last_rendered_hash;
      let nextEditTs = card.last_edit_ts;

      if (rendered.hash !== card.last_rendered_hash) {
        editsThisCycle++;
        const res = await this.telegram.editMessageText(
          card.chat_id,
          card.message_id,
          rendered.text,
          rendered.keyboard,
        );
        if (res.ok) {
          nextHash = rendered.hash;
          nextEditTs = now;
        } else if (res.retryAfter) {
          this.telegramBackoffUntil = now + (res.retryAfter + 1) * 1000;
          break;
        }
      }

      if (!this.sqlWriteDisabled && (rendered.hash !== card.last_rendered_hash || statusChanged || isTerminal)) {
        this.safeSqlExec(
          `UPDATE tasks SET filename = ?, status = ?, total_length = ?, completed_length = ?,
             download_speed = ?, connections = ?, dir_path = ?, file_path = ?, error_message = ?,
             last_rendered_hash = ?, last_edit_ts = ?, updated_at = ?
           WHERE task_key = ?`,
          task.filename,
          task.status,
          task.total_length,
          task.completed_length,
          task.download_speed,
          task.connections,
          task.dir_path,
          task.file_path,
          task.error_message ?? null,
          nextHash,
          nextEditTs,
          now,
          card.task_key,
        );
      }
    }
  }

  private async handleTaskEvent(evt: Extract<AgentInboundMessage, { type: "task_event" }>): Promise<void> {
    const now = Date.now();
    const taskKey = `${evt.device_id}:${evt.task.gid}`;
    let card: StoredTaskCard | undefined;
    try {
      card = this.ctx.storage.sql
        .exec("SELECT * FROM tasks WHERE task_key = ?", taskKey)
        .toArray()[0] as unknown as StoredTaskCard | undefined;
    } catch {}

    const chatId = card ? card.chat_id : Number(this.env.AUTHORIZED_USER_ID);
    if (card && now >= this.telegramBackoffUntil) {
      const liveUrl = await this.buildLiveUrl(evt.device_id, evt.task.gid);
      const rendered = renderTaskCard(evt.device_id, evt.task, liveUrl);
      const editRes = await this.telegram.editMessageText(
        card.chat_id,
        card.message_id,
        rendered.text,
        rendered.keyboard,
      );
      if (!editRes.ok && editRes.retryAfter) {
        this.telegramBackoffUntil = now + (editRes.retryAfter + 1) * 1000;
      }
      if ((evt.event === "completed" || evt.event === "failed") && !this.sqlWriteDisabled) {
        this.safeSqlExec(
          "UPDATE tasks SET status = ?, terminal_notified = 1, last_rendered_hash = ? WHERE task_key = ?",
          evt.task.status,
          rendered.hash,
          taskKey,
        );
      }
    }

    if (now < this.telegramBackoffUntil) return;

    // Suppress per-task notification spam during 100+ bulk download bursts (>5 events in 15s)
    const burstKey = `${evt.device_id}:${evt.event}`;
    const burst = this.recentEventBurst.get(burstKey);
    if (!burst || now >= burst.resetAt) {
      this.recentEventBurst.set(burstKey, { count: 1, resetAt: now + 15000 });
    } else {
      burst.count += 1;
      if (burst.count === 6) {
        await this.telegram.sendMessage(
          chatId,
          `📦 <b>Bulk ${escapeHtml(evt.event)} burst</b> on 📱 <code>${escapeHtml(evt.device_id)}</code> — suppressing individual alerts for 15s (watch progress in Live View).`,
        );
        return;
      }
      if (burst.count > 5) return;
    }

    if (evt.event === "completed") {
      await this.telegram.sendMessage(
        chatId,
        `✅ <b>Download Completed</b> on 📱 <code>${escapeHtml(evt.device_id)}</code>\n` +
          `📄 <code>${escapeHtml(evt.task.filename)}</code>\n` +
          `📦 <b>Size:</b> ${formatBytes(evt.task.total_length)}\n` +
          `📁 <code>${escapeHtml(evt.task.file_path || evt.task.dir_path)}</code>`,
      );
    } else if (evt.event === "failed") {
      await this.telegram.sendMessage(
        chatId,
        `❌ <b>Download Failed</b> on 📱 <code>${escapeHtml(evt.device_id)}</code>\n` +
          `📄 <code>${escapeHtml(evt.task.filename)}</code>\n` +
          `⚠️ <code>${escapeHtml(evt.task.error_message || "Unknown error")}</code>`,
      );
    } else if (evt.event === "stalled") {
      await this.telegram.sendMessage(
        chatId,
        `⚠️ <b>Download Stalled (${evt.stalled_seconds ?? 120}s)</b> on 📱 <code>${escapeHtml(evt.device_id)}</code>\n` +
          `📄 <code>${escapeHtml(evt.task.filename)}</code>\n` +
          `💡 Tap <b>Update Link</b> on the card if the link expired.`,
      );
    }
  }

  private async handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
    const authorizedId = Number(this.env.AUTHORIZED_USER_ID);
    if (update.callback_query) {
      if (update.callback_query.from.id !== authorizedId) {
        await this.telegram.answerCallbackQuery(update.callback_query.id, "Unauthorized.", true);
        return;
      }
      try {
        await this.handleCallback(update.callback_query);
      } catch (err) {
        await this.telegram.answerCallbackQuery(
          update.callback_query.id,
          err instanceof Error ? err.message : String(err),
          true,
        );
      }
      return;
    }
    const msg = update.message;
    if (!msg || !msg.from || msg.from.id !== authorizedId) return;
    try {
      await this.handleMessage(msg, authorizedId);
    } catch (err) {
      await this.telegram.sendMessage(
        msg.chat.id,
        `❌ <b>Command error:</b> <code>${escapeHtml(err instanceof Error ? err.message : String(err))}</code>`,
      );
    }
  }

  private async handleMessage(msg: TelegramMessage, userId: number): Promise<void> {
    const text = (msg.text ?? "").trim();

    if (text.startsWith("/")) {
      const parts = text.split(/\s+/);
      const cmd = parts[0].split("@")[0].toLowerCase();
      const rest = text.slice(parts[0].length).trim();
      this.logAudit(cmd, rest);
      await this.handleCommand(cmd, rest, msg, userId);
      return;
    }

    let urls: string[] = [];
    if (text) {
      urls = extractUrls(text);
    } else if (msg.document?.file_name?.toLowerCase().endsWith(".txt")) {
      const content = await this.telegram.downloadTextFile(msg.document.file_id);
      if (content) urls = extractUrls(content);
    }

    const pending = this.getPendingAction(userId);
    if (pending?.action === "update_link") {
      await this.handlePendingLinkUpdate(msg, userId, pending.target, urls);
      return;
    }
    if (pending?.action === "wifi_password") {
      await this.handlePendingWifiPassword(msg, userId, pending.target, text);
      return;
    }
    if (pending?.action === "shell_cmd") {
      this.setPendingAction(userId, null, null);
      if (!text) {
        await this.telegram.sendMessage(msg.chat.id, "⚠️ Empty command. Send /sh &lt;cmd&gt; to run a command.");
        return;
      }
      await this.executeShellCommand(msg.chat.id, pending.target, text);
      return;
    }

    if (urls.length === 0) {
      await this.telegram.sendMessage(
        msg.chat.id,
        "🔗 Send a download URL (or `.txt` link list), or open /menu.",
      );
      return;
    }

    await this.dispatchUrls(msg.chat.id, userId, urls);
  }

  private async handleCommand(
    cmd: string,
    argText: string,
    msg: TelegramMessage,
    userId: number,
  ): Promise<void> {
    const devices = this.listDevices();
    const online = devices.filter((d) => d.online === 1);
    const defaultId = this.getPreferredDeviceId(userId);
    const targetDev = this.resolveTargetDevice(userId);

    if (cmd === "/start" || cmd === "/menu") {
      const liveUrl = await this.buildLiveUrl(targetDev?.device_id);
      const view = renderControlCenter("main", targetDev?.device_id ?? null, online.length, liveUrl);
      await this.telegram.sendMessage(msg.chat.id, view.text, view.keyboard);
      return;
    }

    if (cmd === "/help") {
      await this.telegram.sendMessage(
        msg.chat.id,
        "🌐 <b>Cloudflare Multi-Device Download &amp; Device Hub</b>\n\n" +
          "<b>Downloads:</b> /menu, /devices, /status, /list, /add <code>url | name</code>, /gdownload <code>gdrive_link | name</code>, /pauseall, /resumeall, /clean, /history, /limit <code>gid 2M</code>, /speedlimit <code>5M</code>, /maxdl <code>3</code>, /top <code>gid</code>, /mirror <code>gid url</code>, /info <code>gid</code>, /savesession\n\n" +
          "<b>Wi-Fi &amp; Network:</b> /wifi, /wifiscan, /wificonnect <code>ssid [pw]</code>, /wifion, /wifioff, /speedtest, /ping <code>[host]</code>, /ip, /dns <code>domain</code>, /probe <code>url</code>, /netstats\n\n" +
          "<b>Storage Sorter:</b> /storage, /files <code>[size|date|name]</code>, /largest, /oldfiles <code>[days]</code>, /orphans, /find <code>query</code>, /del <code>file</code>, /rename <code>old | new</code>, /mkdir <code>dir</code>, /move <code>file | dir</code>, /hash <code>file</code>\n\n" +
          "<b>Device &amp; Power:</b> /sysinfo, /battery, /screenshot, /sh <code>[@dev] [-t 120] cmd</code>, /sh_all <code>cmd</code>, /sh_bg <code>cmd</code>, /sh_jobs, /sh_kill <code>id</code>, /sh_reset, /getfile <code>path</code>, /clipget, /clipset <code>text</code>, /wakelock <code>on|off</code>, /locate, /procs, /logs <code>[bot|aria2|supervisor]</code>, /ssh <code>start|stop|status</code>, /update <code>[device_id|all]</code>\n\n" +
          "<b>Scheduler &amp; Admin:</b> /schedule <code>23:30 url</code>, /schedules, /unschedule <code>id</code>, /audit, /setcommands, /cancel_prompt",
      );
      return;
    }

    if (cmd === "/setcommands") {
      await this.telegram.setMyCommands(BOT_COMMANDS);
      await this.telegram.sendMessage(msg.chat.id, `✅ Registered ${BOT_COMMANDS.length} commands in the Telegram Menu button.`);
      return;
    }

    if (cmd === "/devices") {
      const liveUrl = await this.buildLiveUrl();
      const rendered = renderDevicesList(devices, defaultId, liveUrl);
      await this.telegram.sendMessage(msg.chat.id, rendered.text, rendered.keyboard);
      return;
    }

    if (cmd === "/audit") {
      const rows = this.ctx.storage.sql
        .exec("SELECT ts, action, detail FROM audit_log ORDER BY id DESC LIMIT 15")
        .toArray();
      if (rows.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "🛡 Audit log is empty.");
        return;
      }
      const lines = ["🛡 <b>Recent Commands</b>"];
      for (const r of rows) {
        const t = new Date(Number(r.ts)).toISOString().slice(11, 19);
        lines.push(`• <code>${t}</code> <b>${escapeHtml(String(r.action))}</b> ${escapeHtml(String(r.detail))}`);
      }
      await this.telegram.sendMessage(msg.chat.id, lines.join("\n"));
      return;
    }

    if (cmd === "/cancel_prompt") {
      this.setPendingAction(userId, null, null);
      await this.telegram.sendMessage(msg.chat.id, "❎ Cleared pending prompt.");
      return;
    }

    if (!targetDev) {
      await this.telegram.sendMessage(msg.chat.id, "🔴 <b>No devices online.</b> Start the agent on your phone/PC first.");
      return;
    }
    const devId = targetDev.device_id;

    // --- Download commands ---
    if (cmd === "/status") {
      const lines = ["🖥 <b>Multi-Device Engine Status</b>"];
      for (const dev of online) {
        lines.push(
          `\n📱 <b>${escapeHtml(dev.name)}</b> (<code>${escapeHtml(dev.device_id)}</code>)` +
            `\n• aria2c: <code>v${escapeHtml(dev.aria2_version)}</code>` +
            `\n• Speed: ${formatBytes(dev.download_speed)}/s | Active: ${dev.num_active}, Waiting: ${dev.num_waiting}` +
            `\n• Storage Free: ${formatBytes(dev.free_bytes)} / ${formatBytes(dev.total_bytes)}`,
        );
      }
      await this.telegram.sendMessage(msg.chat.id, lines.join("\n"));
      return;
    }

    if (cmd === "/list") {
      let spawned = 0;
      const errors: string[] = [];
      for (const dev of online) {
        try {
          const res = await this.sendRpc(dev.device_id, "list_tasks");
          for (const task of res.tasks ?? []) {
            if (task.status === "complete" || task.status === "removed") continue;
            await this.spawnTaskCard(msg.chat.id, dev.device_id, task);
            spawned += 1;
          }
        } catch (err) {
          errors.push(`${dev.device_id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (spawned === 0) {
        const suffix = errors.length > 0 ? `\n\n⚠️ <code>${escapeHtml(errors.join(" | "))}</code>` : "";
        await this.telegram.sendMessage(msg.chat.id, `📭 No active or paused downloads across online devices.${suffix}`);
      }
      return;
    }

    if (cmd === "/add") {
      const [rawUrl, customName] = argText.split("|").map((s) => s.trim());
      const urls = extractUrls(rawUrl || "");
      if (urls.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/add https://... | custom_name.zip</code>");
        return;
      }
      try {
        const res = await this.sendRpc(devId, "queue_download", {
          url: urls[0],
          ...(customName ? { filename: customName } : {}),
        });
        if (!res.ok || !res.task) {
          await this.telegram.sendMessage(msg.chat.id, `❌ Failed: <code>${escapeHtml(res.error || "Unknown")}</code>`);
        } else {
          await this.spawnTaskCard(msg.chat.id, devId, res.task);
        }
      } catch (err) {
        await this.telegram.sendMessage(
          msg.chat.id,
          `❌ Error talking to <code>${escapeHtml(devId)}</code>: <code>${escapeHtml(err instanceof Error ? err.message : String(err))}</code>`,
        );
      }
      return;
    }

    if (cmd === "/gdownload" || cmd === "/gd") {
      const [rawDrive, customName] = argText.split("|").map((s) => s.trim());
      const driveUrl = normalizeGoogleDriveInput(rawDrive || "");
      if (!driveUrl) {
        await this.telegram.sendMessage(
          msg.chat.id,
          "📥 <b>Google Drive Download (Public File)</b>\n\n" +
            "Usage: <code>/gdownload &lt;google_drive_link_or_id&gt; [| custom_name]</code>\n\n" +
            "Supported links:\n" +
            "• <code>https://drive.google.com/file/d/&lt;id&gt;/view?usp=sharing</code>\n" +
            "• <code>https://drive.google.com/open?id=&lt;id&gt;</code>\n" +
            "• <code>https://docs.google.com/document/d/&lt;id&gt;/edit</code>\n" +
            "• Or just paste the bare Drive File ID",
        );
        return;
      }
      try {
        const res = await this.sendRpc(devId, "queue_download", {
          url: driveUrl,
          engine: "gdown",
          ...(customName ? { filename: customName } : {}),
        });
        if (!res.ok || !res.task) {
          await this.telegram.sendMessage(msg.chat.id, `❌ Google Drive download failed: <code>${escapeHtml(res.error || "Unknown")}</code>`);
        } else {
          await this.spawnTaskCard(msg.chat.id, devId, res.task);
        }
      } catch (err) {
        await this.telegram.sendMessage(
          msg.chat.id,
          `❌ Error talking to <code>${escapeHtml(devId)}</code>: <code>${escapeHtml(err instanceof Error ? err.message : String(err))}</code>`,
        );
      }
      return;
    }

    if (cmd === "/pauseall" || cmd === "/resumeall" || cmd === "/clean") {
      const action = cmd === "/pauseall" ? "pause_all" : cmd === "/resumeall" ? "resume_all" : "purge_stopped";
      const settled = await Promise.allSettled(online.map((d) => this.sendRpc(d.device_id, action)));
      const okCount = settled.filter((r) => r.status === "fulfilled" && r.value.ok).length;
      await this.telegram.sendMessage(
        msg.chat.id,
        `✅ Sent <code>${action}</code> to ${okCount}/${online.length} device(s).`,
      );
      return;
    }

    if (cmd === "/history") {
      try {
        const res = await this.sendRpc(devId, "list_tasks");
        const done = (res.tasks ?? []).filter((t) => t.status === "complete" || t.status === "error").slice(0, 12);
        if (done.length === 0) {
          await this.telegram.sendMessage(msg.chat.id, "📜 No completed/failed history in aria2 memory.");
          return;
        }
        const lines = [`📜 <b>Recent History</b> (📱 <code>${escapeHtml(devId)}</code>)`];
        for (const t of done) {
          const icon = t.status === "complete" ? "✅" : "❌";
          lines.push(`${icon} <code>${escapeHtml(t.filename)}</code> (${formatBytes(t.total_length)})`);
        }
        await this.telegram.sendMessage(msg.chat.id, lines.join("\n"));
      } catch (err) {
        await this.telegram.sendMessage(
          msg.chat.id,
          `❌ Error talking to <code>${escapeHtml(devId)}</code>: <code>${escapeHtml(err instanceof Error ? err.message : String(err))}</code>`,
        );
      }
      return;
    }

    if (cmd === "/savesession") {
      const d = await this.runTool(devId, "aria2_save");
      await this.telegram.sendMessage(msg.chat.id, d.ok ? "💾 aria2 session saved." : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/limit") {
      const [gid, rate] = argText.split(/\s+/);
      if (!gid || !rate) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/limit &lt;gid&gt; 2M</code> (use <code>0</code> for unlimited)");
        return;
      }
      const d = await this.runTool(devId, "aria2_task_limit", { gid, limit: rate });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `🎚 Task <code>${escapeHtml(gid)}</code> limit set to <code>${escapeHtml(rate)}</code>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/speedlimit") {
      const [down, up] = argText.split(/\s+/);
      if (!down) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/speedlimit 5M [1M]</code> (use <code>0</code> for unlimited)");
        return;
      }
      const d = await this.runTool(devId, "aria2_global_limits", { download_limit: down, ...(up ? { upload_limit: up } : {}) });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `🚦 Global limit updated (down: <code>${escapeHtml(down)}</code>).` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/maxdl") {
      const n = Number(argText.trim());
      if (!Number.isInteger(n) || n < 1 || n > 16) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/maxdl &lt;1..16&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "aria2_global_limits", { max_concurrent: n });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `🔢 Max concurrent downloads set to <b>${n}</b>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/top") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/top &lt;gid&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "aria2_top", { gid: argText.trim() });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `⬆ Moved <code>${escapeHtml(argText.trim())}</code> to queue position ${d.position}.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/mirror") {
      const [gid, ...rest] = argText.split(/\s+/);
      const urls = extractUrls(rest.join(" "));
      if (!gid || urls.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/mirror &lt;gid&gt; https://mirror.example.com/file</code>");
        return;
      }
      const d = await this.runTool(devId, "aria2_mirror", { gid, url: urls[0] });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `🪞 Added mirror URI to <code>${escapeHtml(gid)}</code>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/info") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/info &lt;gid&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "aria2_info", { gid: argText.trim() });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `<pre>${escapeHtml(JSON.stringify(d.raw, null, 2).slice(0, 3500))}</pre>` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    // --- Wi-Fi & Network commands ---
    if (cmd === "/wifi") {
      const d = await this.runTool(devId, "wifi_info");
      await this.telegram.sendMessage(msg.chat.id, formatWifiInfo(d));
      return;
    }

    if (cmd === "/wifiscan") {
      const d = await this.runTool(devId, "wifi_scan");
      const view = formatWifiScan(devId, d, (idx, ssid) => {
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO wifi_cache (cache_key, ssid) VALUES (?, ?)",
          `${devId}:${idx}`,
          ssid,
        );
      });
      await this.telegram.sendMessage(msg.chat.id, view.text, view.keyboard);
      return;
    }

    if (cmd === "/wificonnect") {
      const parts = argText.split(/\s+/);
      const ssid = parts[0] ?? "";
      const password = parts.length > 1 ? argText.slice(ssid.length).trim() : undefined;
      if (!ssid) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/wificonnect &lt;SSID&gt; [password]</code>");
        return;
      }
      const d = await this.runTool(devId, "wifi_connect", { ssid, password });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `🔌 ${escapeHtml(String(d.message || "Connected"))}` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/wifion" || cmd === "/wifioff") {
      const enabled = cmd === "/wifion";
      const d = await this.runTool(devId, "wifi_toggle", { enabled });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `📶 ${escapeHtml(String(d.message))}` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/speedtest") {
      const status = await this.telegram.sendMessage(msg.chat.id, `⚡ Running speedtest on 📱 <code>${escapeHtml(devId)}</code>...`);
      const d = await this.runTool(devId, "speedtest", {}, 45000);
      const text = formatSpeedtest(devId, d);
      if (status) await this.telegram.editMessageText(msg.chat.id, status.message_id, text);
      else await this.telegram.sendMessage(msg.chat.id, text);
      return;
    }

    if (cmd === "/ping") {
      const host = argText.trim() || "1.1.1.1";
      const d = await this.runTool(devId, "ping", { host });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `🏓 <b>Ping ${escapeHtml(String(d.host))}:</b> avg <code>${d.avg_ms} ms</code> (min ${d.min_ms}, max ${d.max_ms})` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/ip") {
      const d = await this.runTool(devId, "ip_info");
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Failed to query IP info"))}`);
        return;
      }
      const localIps = Array.isArray(d.local_ips) ? d.local_ips.join(", ") : "--";
      await this.telegram.sendMessage(
        msg.chat.id,
        `🌐 <b>Network Identity</b> (📱 <code>${escapeHtml(devId)}</code>)\n` +
          `• <b>Public IP:</b> <code>${escapeHtml(String(d.public_ip || "?"))}</code> (${escapeHtml(String(d.colo || ""))})\n` +
          `• <b>Local / LAN IPs:</b> <code>${escapeHtml(localIps || "none")}</code>\n` +
          `• <b>SSH (sshd):</b> ${d.sshd_running ? "🟢 Running (port 8022)" : "🔴 Stopped"}`,
      );
      return;
    }

    if (cmd === "/dns") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/dns example.com</code>");
        return;
      }
      const d = await this.runTool(devId, "dns_lookup", { domain: argText.trim() });
      const addrs = Array.isArray(d.addresses) ? d.addresses.join("\n") : "";
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `🧭 <b>DNS for ${escapeHtml(String(d.domain))}:</b>\n<pre>${escapeHtml(addrs)}</pre>` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/probe") {
      const urls = extractUrls(argText);
      if (urls.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/probe https://example.com/file.zip</code>");
        return;
      }
      const d = await this.runTool(devId, "probe_url", { url: urls[0] });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok
          ? `🔎 <b>Link Probe</b>\n• <b>HTTP:</b> ${d.status_code}\n• <b>Size:</b> ${formatBytes(Number(d.content_length || 0))}\n• <b>Type:</b> <code>${escapeHtml(String(d.content_type))}</code>\n• <b>Resume Support:</b> <code>${escapeHtml(String(d.accept_ranges))}</code>\n• <b>Final URL:</b> <code>${escapeHtml(String(d.final_url).slice(0, 200))}</code>`
          : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/netstats") {
      const d = await this.runTool(devId, "net_stats");
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error))}`);
        return;
      }
      const ifaces = (d.interfaces as Array<Record<string, unknown>>) ?? [];
      const lines = [`📊 <b>Network Traffic</b> (📱 <code>${escapeHtml(devId)}</code>)`];
      for (const inf of ifaces) {
        lines.push(`• <code>${escapeHtml(String(inf.iface))}</code>: ⬇ ${formatBytes(Number(inf.rx_bytes))} | ⬆ ${formatBytes(Number(inf.tx_bytes))}`);
      }
      await this.telegram.sendMessage(msg.chat.id, lines.join("\n"));
      return;
    }

    // --- Storage Sorter commands ---
    if (cmd === "/storage") {
      const d = await this.runTool(devId, "storage_summary");
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Storage unavailable"))}`);
        return;
      }
      await this.telegram.sendMessage(
        msg.chat.id,
        `💾 <b>Storage Summary</b> (📱 <code>${escapeHtml(devId)}</code>)\n` +
          `• <b>Free:</b> ${formatBytes(Number(d.free_bytes || 0))} / ${formatBytes(Number(d.total_bytes || 0))}\n` +
          `• <b>Download Folder:</b> <code>${escapeHtml(String(d.root || ""))}</code>\n` +
          `• <b>Files Managed:</b> ${d.managed_files} (${formatBytes(Number(d.managed_bytes || 0))})`,
        {
          inline_keyboard: [
            [
              { text: "🗂 Browse & Sort", callback_data: `fl|${devId}|size|0` },
              { text: "🔥 Largest Files", callback_data: `x|${devId}|files_largest` },
            ],
          ],
        },
      );
      return;
    }

    if (cmd === "/files") {
      const sortBy = ["size", "date", "name"].includes(argText.toLowerCase()) ? argText.toLowerCase() : "size";
      const d = await this.runTool(devId, "files_list", { sort_by: sortBy, page: 0, page_size: 8 });
      const view = formatStorageBrowser(devId, d, (p) => this.registerFileToken(devId, p));
      await this.telegram.sendMessage(msg.chat.id, view.text, view.keyboard);
      return;
    }

    if (cmd === "/largest") {
      const d = await this.runTool(devId, "files_largest", { limit: 12 });
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Failed to list files"))}`);
        return;
      }
      const items = (d.items as FileItemDTO[]) ?? [];
      await this.sendCleanupList(msg.chat.id, devId, "🔥 <b>Largest Files (Tap to Delete)</b>", items);
      return;
    }

    if (cmd === "/oldfiles") {
      const days = Number(argText.trim()) || 7;
      const d = await this.runTool(devId, "files_old", { days });
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Failed to list files"))}`);
        return;
      }
      const items = (d.items as FileItemDTO[]) ?? [];
      await this.sendCleanupList(msg.chat.id, devId, `⏳ <b>Files Older Than ${days} Days</b>`, items);
      return;
    }

    if (cmd === "/orphans") {
      const d = await this.runTool(devId, "files_orphans");
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Failed to scan orphans"))}`);
        return;
      }
      const items = (d.items as FileItemDTO[]) ?? [];
      await this.sendCleanupList(msg.chat.id, devId, "🩹 <b>Orphan Partial / .aria2 Files</b>", items);
      return;
    }

    if (cmd === "/find") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/find &lt;query&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "files_search", { query: argText });
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Search failed"))}`);
        return;
      }
      const items = (d.items as FileItemDTO[]) ?? [];
      await this.sendCleanupList(msg.chat.id, devId, `🔎 <b>Search: ${escapeHtml(argText)}</b>`, items);
      return;
    }

    if (cmd === "/del") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/del &lt;relative_filename&gt;</code>");
        return;
      }
      const token = this.registerFileToken(devId, argText.trim());
      await this.telegram.sendMessage(
        msg.chat.id,
        `⚠️ Confirm permanent deletion on 📱 <code>${escapeHtml(devId)}</code>:\n<code>${escapeHtml(argText.trim())}</code>`,
        {
          inline_keyboard: [
            [
              { text: "🗑 Yes, Delete", callback_data: `fdc|${devId}|${token}` },
              { text: "✖ Cancel", callback_data: "m|stor" },
            ],
          ],
        },
      );
      return;
    }

    if (cmd === "/rename") {
      const [oldP, newName] = argText.split("|").map((s) => s.trim());
      if (!oldP || !newName) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/rename old.zip | new.zip</code>");
        return;
      }
      const d = await this.runTool(devId, "file_rename", { path: oldP, new_name: newName });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `✅ Renamed to <code>${escapeHtml(String(d.new))}</code>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/mkdir") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/mkdir Movies</code>");
        return;
      }
      const d = await this.runTool(devId, "file_mkdir", { path: argText.trim() });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `📁 Created <code>${escapeHtml(String(d.created))}</code>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/move") {
      const [src, dest] = argText.split("|").map((s) => s.trim());
      if (!src || !dest) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/move movie.mkv | Movies</code>");
        return;
      }
      const d = await this.runTool(devId, "file_move", { src, dest });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `📦 Moved to <code>${escapeHtml(String(d.moved_to))}</code>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/hash") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/hash &lt;filename&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "file_hash", { path: argText.trim() }, 45000);
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok
          ? `🔐 <b>Checksums for</b> <code>${escapeHtml(String(d.file))}</code>\n• <b>MD5:</b> <code>${d.md5}</code>\n• <b>SHA-256:</b> <code>${d.sha256}</code>`
          : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    // --- Device, Power & Termux commands ---
    if (cmd === "/sysinfo") {
      const d = await this.runTool(devId, "sysinfo");
      await this.telegram.sendMessage(msg.chat.id, formatSysInfo(devId, d));
      return;
    }

    if (cmd === "/battery") {
      const d = await this.runTool(devId, "battery");
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok
          ? `🔋 <b>Battery</b> (📱 <code>${escapeHtml(devId)}</code>): <b>${d.percentage}%</b> (${escapeHtml(String(d.status || "?"))})` +
              (d.temperature !== undefined ? ` | Temp: ${d.temperature}°C` : "")
          : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/clipget") {
      const d = await this.runTool(devId, "clip_get");
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `📋 <b>Clipboard:</b>\n<pre>${escapeHtml(String(d.text || "(empty)"))}</pre>` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/clipset") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/clipset text to copy</code>");
        return;
      }
      const d = await this.runTool(devId, "clip_set", { text: argText });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? "📝 Clipboard updated." : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/wakelock") {
      const enabled = argText.toLowerCase() !== "off";
      const d = await this.runTool(devId, "wakelock", { enabled });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `🔒 ${escapeHtml(String(d.message))}` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/locate") {
      const d = await this.runTool(devId, "locate");
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `📍 Triggered on <code>${escapeHtml(devId)}</code>: ${escapeHtml(String(d.actions))}` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/screenshot") {
      const status = await this.telegram.sendMessage(
        msg.chat.id,
        `📸 Capturing screen on 📱 <code>${escapeHtml(devId)}</code>...`,
      );
      const d = await this.runTool(devId, "screenshot", { chat_id: msg.chat.id }, 35000);
      if (d.ok) {
        if (status) {
          await this.telegram.editMessageText(
            msg.chat.id,
            status.message_id,
            `✅ Screenshot captured from 📱 <code>${escapeHtml(devId)}</code> (${formatBytes(Number(d.size || 0))}, ${escapeHtml(String(d.backend || "ok"))}).`,
          );
        }
      } else {
        const errText = `❌ <b>Screenshot Failed</b> (📱 <code>${escapeHtml(devId)}</code>)\n<code>${escapeHtml(String(d.error || "Unknown error"))}</code>`;
        if (status) await this.telegram.editMessageText(msg.chat.id, status.message_id, errText);
        else await this.telegram.sendMessage(msg.chat.id, errText);
      }
      return;
    }

    if (cmd === "/procs") {
      const d = await this.runTool(devId, "procs");
      const procs = Array.isArray(d.processes) ? d.processes.join("\n") : "";
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `⚙ <b>Processes</b> (📱 <code>${escapeHtml(devId)}</code>)\n<pre>${escapeHtml(procs || "none")}</pre>` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/logs") {
      const [kindRaw, linesRaw] = argText.split(/\s+/);
      const kind = ["bot", "aria2", "supervisor"].includes((kindRaw || "").toLowerCase()) ? kindRaw.toLowerCase() : "bot";
      const lines = Number(linesRaw) || 30;
      const d = await this.runTool(devId, "logs_tail", { kind, lines });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `🧾 <b>${kind}.log</b> (📱 <code>${escapeHtml(devId)}</code>)\n<pre>${escapeHtml(String(d.content || "(empty)"))}</pre>` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/sh" || cmd === "/cmd" || cmd === "/termux") {
      let rest = argText.trim();
      if (!rest) {
        this.setPendingAction(userId, "shell_cmd", devId);
        await this.telegram.sendMessage(
          msg.chat.id,
          `💻 Send the Termux shell command to run on 📱 <code>${escapeHtml(devId)}</code>\n` +
            `• Supports <code>@device_id</code> and <code>-t 120</code> timeout\n` +
            `• Long tasks: <code>/sh_bg &lt;cmd&gt;</code> | Jobs: <code>/sh_jobs</code> | Pull file: <code>/getfile &lt;path&gt;</code>\n` +
            `Send /cancel_prompt to abort.`,
        );
        return;
      }
      let targetDevId = devId;
      if (rest.startsWith("@")) {
        const sp = rest.split(/\s+/, 2);
        const maybeDev = sp[0].slice(1).trim();
        if (maybeDev && online.some((d) => d.device_id === maybeDev)) {
          targetDevId = maybeDev;
          rest = rest.slice(sp[0].length).trim();
        }
      }
      let timeoutSec = 45;
      const tMatch = rest.match(/^(?:-t|--timeout)\s+(\d+)\s+([\s\S]+)$/);
      if (tMatch) {
        timeoutSec = Math.max(5, Math.min(300, Number(tMatch[1]) || 45));
        rest = tMatch[2].trim();
      }
      if (!rest) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/sh [@device] [-t 120] &lt;command&gt;</code>");
        return;
      }
      await this.executeShellCommand(msg.chat.id, targetDevId, rest, timeoutSec);
      return;
    }

    if (cmd === "/sh_all") {
      const command = argText.trim();
      if (!command) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/sh_all &lt;command&gt;</code>");
        return;
      }
      await Promise.allSettled(online.map((d) => this.executeShellCommand(msg.chat.id, d.device_id, command, 45)));
      return;
    }

    if (cmd === "/sh_bg") {
      const command = argText.trim();
      if (!command) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/sh_bg &lt;long command&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "shell_bg", { command });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok
          ? `⚡ Started background job <code>${escapeHtml(String(d.job_id))}</code> on 📱 <code>${escapeHtml(devId)}</code> (PID <code>${d.pid}</code>).\nCheck output: <code>/sh_jobs ${escapeHtml(String(d.job_id))}</code>`
          : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (cmd === "/sh_jobs") {
      const jobId = argText.trim();
      if (jobId) {
        const d = await this.runTool(devId, "shell_job", { job_id: jobId });
        if (!d.ok || !d.job) {
          await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Not found"))}`);
          return;
        }
        const job = d.job as Record<string, unknown>;
        const stateBadge = job.running ? "🟢 Running" : `⏹ Exited (${job.returncode})`;
        const out = String(job.output || "(no output yet)");
        await this.telegram.sendMessage(
          msg.chat.id,
          `🧵 <b>Job <code>${escapeHtml(String(job.job_id))}</code></b> · ${stateBadge}\n<pre>${escapeHtml(out.slice(-3400))}</pre>`,
        );
        return;
      }
      const d = await this.runTool(devId, "shell_jobs");
      const jobs = (d.jobs as Array<Record<string, unknown>>) ?? [];
      if (jobs.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "🧵 No background shell jobs.");
        return;
      }
      const lines = [`🧵 <b>Shell Jobs</b> (📱 <code>${escapeHtml(devId)}</code>)`];
      for (const j of jobs) {
        const st = j.running ? "🟢" : j.returncode === 0 ? "✅" : "❌";
        lines.push(`${st} <code>${escapeHtml(String(j.job_id))}</code> — <code>${escapeHtml(String(j.command).slice(0, 50))}</code> (/sh_jobs ${escapeHtml(String(j.job_id))})`);
      }
      await this.telegram.sendMessage(msg.chat.id, lines.join("\n"));
      return;
    }

    if (cmd === "/sh_kill") {
      const jobId = argText.trim();
      if (!jobId) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/sh_kill &lt;job_id&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "shell_kill", { job_id: jobId });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `🛑 ${escapeHtml(String(d.message))}` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/sh_reset") {
      const d = await this.runTool(devId, "shell_reset");
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `📁 Reset shell directory to <code>${escapeHtml(String(d.cwd))}</code>.` : `❌ ${escapeHtml(String(d.error))}`);
      return;
    }

    if (cmd === "/getfile") {
      const filePath = argText.trim();
      if (!filePath) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/getfile &lt;path&gt;</code> (e.g. <code>/getfile logs/bot.log</code>)");
        return;
      }
      const status = await this.telegram.sendMessage(msg.chat.id, `📤 Fetching <code>${escapeHtml(filePath)}</code> from 📱 <code>${escapeHtml(devId)}</code>...`);
      const d = await this.runTool(devId, "get_file", { path: filePath, chat_id: msg.chat.id }, 50000);
      if (d.ok) {
        if (status) await this.telegram.editMessageText(msg.chat.id, status.message_id, `✅ Sent <code>${escapeHtml(String(d.filename))}</code> (${formatBytes(Number(d.size || 0))}).`);
      } else {
        const errTxt = `❌ ${escapeHtml(String(d.error || "Failed"))}`;
        if (status) await this.telegram.editMessageText(msg.chat.id, status.message_id, errTxt);
        else await this.telegram.sendMessage(msg.chat.id, errTxt);
      }
      return;
    }

    if (cmd === "/ssh") {
      const action = argText.trim().toLowerCase() || "status";
      const d = await this.runTool(devId, "ssh_ctrl", { action });
      await this.telegram.sendMessage(
        msg.chat.id,
        d.ok ? `🔑 <b>SSH:</b> ${escapeHtml(String(d.message || (d.running ? "Running" : "Stopped")))}` : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    // --- Scheduler commands ---
    if (cmd === "/schedule") {
      const [when, ...rest] = argText.split(/\s+/);
      const urls = extractUrls(rest.join(" "));
      if (!when || urls.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/schedule 23:30 https://...</code> or <code>/schedule 30m https://...</code>");
        return;
      }
      const d = await this.runTool(devId, "schedule_add", { when, url: urls[0] });
      if (d.ok && d.job) {
        const job = d.job as Record<string, unknown>;
        const dt = new Date(Number(job.run_at) * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
        await this.telegram.sendMessage(msg.chat.id, `⏰ Scheduled job <code>${job.job_id}</code> on 📱 <code>${escapeHtml(devId)}</code> for <code>${dt}</code>.`);
      } else {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error))}`);
      }
      return;
    }

    if (cmd === "/schedules") {
      const d = await this.runTool(devId, "schedule_list");
      if (!d.ok) {
        await this.telegram.sendMessage(msg.chat.id, `❌ ${escapeHtml(String(d.error || "Failed to load schedules"))}`);
        return;
      }
      const jobs = (d.jobs as Array<Record<string, unknown>>) ?? [];
      if (jobs.length === 0) {
        await this.telegram.sendMessage(msg.chat.id, "🗓 No scheduled downloads.");
        return;
      }
      const lines = [`🗓 <b>Scheduled Downloads</b> (📱 <code>${escapeHtml(devId)}</code>)`];
      const rows: InlineButton[][] = [];
      for (const j of jobs) {
        const dt = new Date(Number(j.run_at) * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
        lines.push(`• <code>${j.job_id}</code> @ <code>${dt}</code> — ${escapeHtml(String(j.url).slice(0, 50))}`);
        rows.push([{ text: `✖ Cancel ${j.job_id}`, callback_data: `sc|${devId}|${j.job_id}` }]);
      }
      await this.telegram.sendMessage(msg.chat.id, lines.join("\n"), { inline_keyboard: rows });
      return;
    }

    if (cmd === "/unschedule") {
      if (!argText) {
        await this.telegram.sendMessage(msg.chat.id, "Usage: <code>/unschedule &lt;job_id&gt;</code>");
        return;
      }
      const d = await this.runTool(devId, "schedule_delete", { job_id: argText.trim() });
      await this.telegram.sendMessage(msg.chat.id, d.ok ? `❎ Cancelled job <code>${escapeHtml(argText.trim())}</code>.` : "Job not found.");
      return;
    }

    if (cmd === "/update") {
      const targetArg = argText.trim();
      const targets =
        targetArg.toLowerCase() === "all"
          ? online
          : targetArg
            ? online.filter((d) => d.device_id === targetArg)
            : [targetDev];

      if (targets.length === 0) {
        await this.telegram.sendMessage(
          msg.chat.id,
          `🔴 Device <code>${escapeHtml(targetArg)}</code> is offline or unknown.`,
        );
        return;
      }

      const status = await this.telegram.sendMessage(
        msg.chat.id,
        `🔄 Pushing git update to ${targets.length} device(s)...`,
      );
      const results = await Promise.all(
        targets.map(async (dev) => {
          try {
            const d = await this.runTool(dev.device_id, "self_update", {}, 90000);
            if (!d.ok) {
              return `❌ <code>${escapeHtml(dev.device_id)}</code>: ${escapeHtml(String(d.error || "Failed"))}`;
            }
            if (d.updated) {
              return `🔄 <code>${escapeHtml(dev.device_id)}</code>: Updated (<code>${escapeHtml(String(d.from_commit || "?"))}</code> → <code>${escapeHtml(String(d.to_commit || "?"))}</code>), restarting...`;
            }
            return `✅ <code>${escapeHtml(dev.device_id)}</code>: Already up to date (<code>${escapeHtml(String(d.commit || "?"))}</code>)`;
          } catch (err) {
            return `❌ <code>${escapeHtml(dev.device_id)}</code>: ${escapeHtml(String(err))}`;
          }
        }),
      );
      const summary = `🔄 <b>Remote Update Result</b>\n${results.join("\n")}`;
      if (status) await this.telegram.editMessageText(msg.chat.id, status.message_id, summary);
      else await this.telegram.sendMessage(msg.chat.id, summary);
      return;
    }

    await this.telegram.sendMessage(msg.chat.id, "❓ Unknown command. Try /menu or /help.");
  }

  private async sendCleanupList(
    chatId: number,
    deviceId: string,
    title: string,
    items: FileItemDTO[],
  ): Promise<void> {
    if (items.length === 0) {
      await this.telegram.sendMessage(chatId, `${title}\n\n<i>No matching files found.</i>`);
      return;
    }
    const lines = [title];
    const rows: InlineButton[][] = [];
    items.slice(0, 12).forEach((item, idx) => {
      const sizeStr = formatBytes(item.size);
      lines.push(`${idx + 1}. <code>${escapeHtml(item.rel_path)}</code> (${sizeStr})`);
      const token = this.registerFileToken(deviceId, item.rel_path);
      rows.push([{ text: `🗑 Delete ${item.name.slice(0, 20)} (${sizeStr})`, callback_data: `fd|${deviceId}|${token}` }]);
    });
    rows.push([{ text: "⬅ Storage Menu", callback_data: "m|stor" }]);
    await this.telegram.sendMessage(chatId, lines.join("\n"), { inline_keyboard: rows });
  }

  private async dispatchUrls(chatId: number, userId: number, urls: string[]): Promise<void> {
    const online = this.listDevices().filter((d) => d.online === 1);
    if (online.length === 0) {
      await this.telegram.sendMessage(
        chatId,
        "🔴 <b>No devices online.</b> Start the device agent on your phone/PC first.",
      );
      return;
    }

    const defaultId = this.getPreferredDeviceId(userId);
    const defaultOnline = defaultId ? online.find((d) => d.device_id === defaultId) : undefined;
    const target = online.length === 1 ? online[0] : defaultOnline;

    if (!target) {
      const pendingId = crypto.randomUUID().slice(0, 8);
      this.ctx.storage.sql.exec(
        "INSERT INTO pending_links (id, urls_json, chat_id, created_at) VALUES (?, ?, ?, ?)",
        pendingId,
        JSON.stringify(urls),
        chatId,
        Date.now(),
      );
      const picker = renderDevicePicker(pendingId, urls.length, online);
      await this.telegram.sendMessage(chatId, picker.text, picker.keyboard);
      return;
    }

    await this.queueUrlsOnDevice(chatId, target.device_id, urls);
  }

  private async queueUrlsOnDevice(chatId: number, deviceId: string, urls: string[]): Promise<void> {
    if (urls.length > 3) {
      try {
        const items = urls.slice(0, 500).map((url) => ({ url }));
        const res = await this.sendRpc(deviceId, "batch_queue_download", { items }, 60000);
        const queued = res.queued ?? (res.tasks?.length ?? 0);
        const failed = res.failed ?? 0;
        const liveUrl = await this.buildLiveUrl(deviceId);
        await this.telegram.sendMessage(
          chatId,
          `📦 <b>Batch Queued</b> on 📱 <code>${escapeHtml(deviceId)}</code>\n` +
            `✅ Queued: <b>${queued}</b>${failed ? ` · ❌ Failed: <b>${failed}</b>` : ""}\n` +
            `<i>Individual task cards are skipped for batches &gt; 3 to prevent Telegram flood limits.</i>`,
          liveUrl
            ? {
                inline_keyboard: [[{ text: "🌐 Open Live View", url: liveUrl }]],
              }
            : undefined,
        );
      } catch (err) {
        await this.telegram.sendMessage(
          chatId,
          `❌ Batch queue failed on <code>${escapeHtml(deviceId)}</code>: <code>${escapeHtml(String(err))}</code>`,
        );
      }
      return;
    }

    for (const url of urls) {
      try {
        const res = await this.sendRpc(deviceId, "queue_download", { url });
        if (!res.ok || !res.task) {
          await this.telegram.sendMessage(
            chatId,
            `❌ Failed on <code>${escapeHtml(deviceId)}</code>: <code>${escapeHtml(res.error || "Unknown error")}</code>`,
          );
          continue;
        }
        await this.spawnTaskCard(chatId, deviceId, res.task);
      } catch (err) {
        await this.telegram.sendMessage(
          chatId,
          `❌ Error talking to <code>${escapeHtml(deviceId)}</code>: <code>${escapeHtml(String(err))}</code>`,
        );
      }
    }
  }

  private async spawnTaskCard(chatId: number, deviceId: string, task: DownloadTaskDTO): Promise<void> {
    if (!chatId || Date.now() < this.telegramBackoffUntil) return;
    const liveUrl = await this.buildLiveUrl(deviceId, task.gid);
    const rendered = renderTaskCard(deviceId, task, liveUrl);
    const sent = await this.telegram.sendMessage(chatId, rendered.text, rendered.keyboard);
    if (!sent) return;

    const now = Date.now();
    if (!this.sqlWriteDisabled) {
      this.safeSqlExec(
        `INSERT OR REPLACE INTO tasks (
           task_key, device_id, gid, chat_id, message_id, filename, status,
           total_length, completed_length, download_speed, connections,
           dir_path, file_path, error_message, last_rendered_hash, last_edit_ts,
           terminal_notified, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        `${deviceId}:${task.gid}`,
        deviceId,
        task.gid,
        chatId,
        sent.message_id,
        task.filename,
        task.status,
        task.total_length,
        task.completed_length,
        task.download_speed,
        task.connections,
        task.dir_path,
        task.file_path,
        task.error_message ?? null,
        rendered.hash,
        now,
        now,
      );
    }
  }

  private async handlePendingLinkUpdate(
    msg: TelegramMessage,
    userId: number,
    target: string,
    urls: string[],
  ): Promise<void> {
    if (urls.length === 0) {
      await this.telegram.sendMessage(
        msg.chat.id,
        "⚠️ Send a valid replacement URL, or /cancel_prompt to abort.",
      );
      return;
    }
    const [deviceId, gid] = target.split(":", 2);
    try {
      const res = await this.sendRpc(deviceId, "update_url", { gid, url: urls[0] });
      if (!res.ok || !res.task) {
        await this.telegram.sendMessage(
          msg.chat.id,
          `❌ Link update failed: <code>${escapeHtml(res.error || "Unknown error")}</code>`,
        );
        return;
      }
      this.setPendingAction(userId, null, null);
      const oldKey = `${deviceId}:${gid}`;
      const newKey = `${deviceId}:${res.task.gid}`;
      if (!res.replaced_in_place && oldKey !== newKey) {
        this.ctx.storage.sql.exec(
          "UPDATE tasks SET task_key = ?, gid = ?, status = ?, terminal_notified = 0 WHERE task_key = ?",
          newKey,
          res.task.gid,
          res.task.status,
          oldKey,
        );
      }
      const card = this.ctx.storage.sql
        .exec("SELECT * FROM tasks WHERE task_key = ?", newKey)
        .toArray()[0] as unknown as StoredTaskCard | undefined;
      if (card) {
        const liveUrl = await this.buildLiveUrl(deviceId, res.task.gid);
        const rendered = renderTaskCard(deviceId, res.task, liveUrl);
        await this.telegram.editMessageText(card.chat_id, card.message_id, rendered.text, rendered.keyboard);
      }
      await this.telegram.sendMessage(
        msg.chat.id,
        `✅ Updated source link for <code>${escapeHtml(res.task.filename)}</code> on 📱 <code>${escapeHtml(deviceId)}</code>.`,
      );
    } catch (err) {
      await this.telegram.sendMessage(msg.chat.id, `❌ Error: <code>${escapeHtml(String(err))}</code>`);
    }
  }

  private async handlePendingWifiPassword(
    msg: TelegramMessage,
    userId: number,
    target: string,
    rawPassword: string,
  ): Promise<void> {
    const idx = target.indexOf(":");
    const deviceId = target.slice(0, idx);
    const ssid = target.slice(idx + 1);
    const password = rawPassword === "-" ? undefined : rawPassword;
    this.setPendingAction(userId, null, null);
    const d = await this.runTool(deviceId, "wifi_connect", { ssid, password });
    await this.telegram.sendMessage(
      msg.chat.id,
      d.ok
        ? `🔌 Connected 📱 <code>${escapeHtml(deviceId)}</code> to <b>${escapeHtml(ssid)}</b>!`
        : `❌ Failed to connect to <b>${escapeHtml(ssid)}</b>:\n<code>${escapeHtml(String(d.error || d.message))}</code>`,
    );
  }

  private async handleCallback(query: TelegramCallbackQuery): Promise<void> {
    const parsed = query.data ? parseCallbackData(query.data) : null;
    const message = query.message;
    if (!parsed || !message) {
      await this.telegram.answerCallbackQuery(query.id, "Invalid action.");
      return;
    }

    if (parsed.kind === "menu") {
      const devices = this.listDevices();
      if (parsed.tab === "devices") {
        const liveUrl = await this.buildLiveUrl();
        const rendered = renderDevicesList(devices, this.getPreferredDeviceId(query.from.id), liveUrl);
        await this.telegram.editMessageText(message.chat.id, message.message_id, rendered.text, rendered.keyboard);
        await this.telegram.answerCallbackQuery(query.id);
        return;
      }
      const online = devices.filter((d) => d.online === 1);
      const target = this.resolveTargetDevice(query.from.id);
      const liveUrl = await this.buildLiveUrl(target?.device_id);
      const view = renderControlCenter(parsed.tab, target?.device_id ?? null, online.length, liveUrl);
      await this.telegram.editMessageText(message.chat.id, message.message_id, view.text, view.keyboard);
      await this.telegram.answerCallbackQuery(query.id);
      return;
    }

    if (parsed.kind === "files_page") {
      try {
        const d = await this.runTool(parsed.deviceId, "files_list", {
          sort_by: parsed.sortBy,
          page: parsed.page,
          page_size: 8,
        });
        const view = formatStorageBrowser(parsed.deviceId, d, (p) => this.registerFileToken(parsed.deviceId, p));
        await this.telegram.editMessageText(message.chat.id, message.message_id, view.text, view.keyboard);
        await this.telegram.answerCallbackQuery(query.id);
      } catch (err) {
        await this.telegram.answerCallbackQuery(query.id, String(err), true);
      }
      return;
    }

    if (parsed.kind === "file_del_ask") {
      const ref = this.resolveFileToken(parsed.fileToken);
      if (!ref) {
        await this.telegram.answerCallbackQuery(query.id, "File reference expired. Refresh list.", true);
        return;
      }
      await this.telegram.editMessageText(
        message.chat.id,
        message.message_id,
        `⚠️ <b>Delete permanently?</b>\n📱 <code>${escapeHtml(ref.device_id)}</code>\n📄 <code>${escapeHtml(ref.rel_path)}</code>`,
        {
          inline_keyboard: [
            [
              { text: "🗑 Confirm Delete", callback_data: `fdc|${ref.device_id}|${parsed.fileToken}` },
              { text: "⬅ Cancel", callback_data: `fl|${ref.device_id}|size|0` },
            ],
          ],
        },
      );
      await this.telegram.answerCallbackQuery(query.id);
      return;
    }

    if (parsed.kind === "file_del_yes") {
      const ref = this.resolveFileToken(parsed.fileToken);
      if (!ref) {
        await this.telegram.answerCallbackQuery(query.id, "File reference expired.", true);
        return;
      }
      const d = await this.runTool(ref.device_id, "file_delete", { path: ref.rel_path });
      await this.telegram.answerCallbackQuery(query.id, d.ok ? "Deleted!" : String(d.error), !d.ok);
      await this.telegram.editMessageText(
        message.chat.id,
        message.message_id,
        d.ok
          ? `🗑 <b>Deleted:</b> <code>${escapeHtml(ref.rel_path)}</code>\n💾 Freed: <b>${formatBytes(Number(d.freed_bytes || 0))}</b>`
          : `❌ Delete failed: <code>${escapeHtml(String(d.error))}</code>`,
        { inline_keyboard: [[{ text: "🗂 Back to Files", callback_data: `fl|${ref.device_id}|size|0` }]] },
      );
      return;
    }

    if (parsed.kind === "file_hash") {
      const ref = this.resolveFileToken(parsed.fileToken);
      if (!ref) {
        await this.telegram.answerCallbackQuery(query.id, "File reference expired.", true);
        return;
      }
      await this.telegram.answerCallbackQuery(query.id, "Computing checksums...");
      const d = await this.runTool(ref.device_id, "file_hash", { path: ref.rel_path }, 45000);
      await this.telegram.sendMessage(
        message.chat.id,
        d.ok
          ? `🔐 <code>${escapeHtml(ref.rel_path)}</code>\n• <b>MD5:</b> <code>${d.md5}</code>\n• <b>SHA-256:</b> <code>${d.sha256}</code>`
          : `❌ ${escapeHtml(String(d.error))}`,
      );
      return;
    }

    if (parsed.kind === "wifi_pick") {
      const row = this.ctx.storage.sql
        .exec("SELECT ssid FROM wifi_cache WHERE cache_key = ?", `${parsed.deviceId}:${parsed.scanIdx}`)
        .toArray()[0];
      if (!row) {
        await this.telegram.answerCallbackQuery(query.id, "Scan expired, please rescan.", true);
        return;
      }
      const ssid = String(row.ssid);
      this.setPendingAction(query.from.id, "wifi_password", `${parsed.deviceId}:${ssid}`);
      await this.telegram.sendMessage(
        message.chat.id,
        `🔑 Enter Wi-Fi password for <b>${escapeHtml(ssid)}</b> (or send <code>-</code> for open network, or /cancel_prompt to abort):`,
      );
      await this.telegram.answerCallbackQuery(query.id, "Enter password in chat");
      return;
    }

    if (parsed.kind === "sched_del") {
      const d = await this.runTool(parsed.deviceId, "schedule_delete", { job_id: parsed.jobId });
      await this.telegram.answerCallbackQuery(query.id, d.ok ? "Cancelled job" : "Not found");
      if (d.ok) {
        await this.telegram.editMessageText(message.chat.id, message.message_id, `❎ Cancelled scheduled job <code>${escapeHtml(parsed.jobId)}</code>.`);
      }
      return;
    }

    if (parsed.kind === "tool") {
      await this.handleToolCallback(query, message, parsed.deviceId, parsed.tool);
      return;
    }

    if (parsed.kind === "set_default") {
      const newDefault = parsed.deviceId || null;
      this.setPreferredDeviceId(query.from.id, newDefault);
      const liveUrl = await this.buildLiveUrl();
      const rendered = renderDevicesList(this.listDevices(), newDefault, liveUrl);
      await this.telegram.editMessageText(message.chat.id, message.message_id, rendered.text, rendered.keyboard);
      await this.telegram.answerCallbackQuery(query.id, newDefault ? `Default set to ${newDefault}` : "Default cleared");
      return;
    }

    if (parsed.kind === "device_status") {
      try {
        const res = await this.sendRpc(parsed.deviceId, "get_status");
        if (res.device) this.upsertDevice(res.device, true);
        await this.telegram.answerCallbackQuery(
          query.id,
          `${parsed.deviceId}: ${res.device?.num_active ?? 0} active, ${formatBytes(res.device?.free_bytes ?? 0)} free`,
          true,
        );
      } catch (err) {
        await this.telegram.answerCallbackQuery(query.id, String(err), true);
      }
      return;
    }

    if (parsed.kind === "cancel_pick") {
      this.ctx.storage.sql.exec("DELETE FROM pending_links WHERE id = ?", parsed.pendingId);
      await this.telegram.editMessageText(message.chat.id, message.message_id, "❎ Cancelled.");
      await this.telegram.answerCallbackQuery(query.id, "Cancelled");
      return;
    }

    if (parsed.kind === "pick") {
      const row = this.ctx.storage.sql
        .exec("SELECT urls_json, chat_id FROM pending_links WHERE id = ?", parsed.pendingId)
        .toArray()[0];
      if (!row) {
        await this.telegram.answerCallbackQuery(query.id, "Selection expired.", true);
        return;
      }
      this.ctx.storage.sql.exec("DELETE FROM pending_links WHERE id = ?", parsed.pendingId);
      const urls = JSON.parse(String(row.urls_json)) as string[];
      await this.telegram.editMessageText(
        message.chat.id,
        message.message_id,
        `📲 Dispatching ${urls.length} link(s) to 📱 <code>${escapeHtml(parsed.deviceId)}</code>...`,
      );
      await this.telegram.answerCallbackQuery(query.id, `Queued on ${parsed.deviceId}`);
      await this.queueUrlsOnDevice(Number(row.chat_id), parsed.deviceId, urls);
      return;
    }

    // Task action callback
    const { action, deviceId, gid } = parsed;
    if (action === "ca") {
      await this.telegram.editReplyMarkup(message.chat.id, message.message_id, buildCancelConfirmKeyboard(deviceId, gid));
      await this.telegram.answerCallbackQuery(query.id);
      return;
    }

    if (action === "u") {
      this.setPendingAction(query.from.id, "update_link", `${deviceId}:${gid}`);
      await this.telegram.sendMessage(
        message.chat.id,
        `🔗 Send the replacement URL for 📱 <code>${escapeHtml(deviceId)}</code> (GID <code>${escapeHtml(gid)}</code>).\nSend /cancel_prompt to abort.`,
      );
      await this.telegram.answerCallbackQuery(query.id, "Waiting for new URL...");
      return;
    }

    try {
      if (action === "ck" || action === "cd") {
        const deletePartial = action === "cd";
        await this.sendRpc(deviceId, "cancel", { gid, delete_partial: deletePartial });
        const label = deletePartial
          ? "🗑 <b>Cancelled &amp; Deleted Partial Data</b>"
          : "🛑 <b>Cancelled (Partial Kept)</b>";
        await this.telegram.editMessageText(
          message.chat.id,
          message.message_id,
          `${label}\n📱 <code>${escapeHtml(deviceId)}</code> | 🆔 <code>${escapeHtml(gid)}</code>`,
        );
        this.ctx.storage.sql.exec(
          "UPDATE tasks SET status = 'removed', terminal_notified = 1 WHERE task_key = ?",
          `${deviceId}:${gid}`,
        );
        await this.telegram.answerCallbackQuery(query.id, "Cancelled");
        return;
      }

      const rpcAction = action === "p" ? "pause" : action === "r" ? "resume" : "get_status";
      const res = await this.sendRpc(deviceId, rpcAction, { gid });
      if (res.task) {
        const liveUrl = await this.buildLiveUrl(deviceId, res.task.gid);
        const rendered = renderTaskCard(deviceId, res.task, liveUrl);
        await this.telegram.editMessageText(message.chat.id, message.message_id, rendered.text, rendered.keyboard);
        this.ctx.storage.sql.exec(
          "UPDATE tasks SET status = ?, last_rendered_hash = ?, last_edit_ts = ? WHERE task_key = ?",
          res.task.status,
          rendered.hash,
          Date.now(),
          `${deviceId}:${gid}`,
        );
      }
      await this.telegram.answerCallbackQuery(
        query.id,
        action === "p" ? "Paused" : action === "r" ? "Resumed" : action === "cb" ? "Kept download" : "Refreshed",
      );
    } catch (err) {
      await this.telegram.answerCallbackQuery(query.id, String(err), true);
    }
  }

  private async handleToolCallback(
    query: TelegramCallbackQuery,
    message: TelegramMessage,
    deviceId: string,
    tool: string,
  ): Promise<void> {
    if (deviceId === "none") {
      await this.telegram.answerCallbackQuery(query.id, "No online device.", true);
      return;
    }

    await this.telegram.answerCallbackQuery(query.id, `Running ${tool}...`);
    const fakeMsg: TelegramMessage = { ...message, from: query.from };
    const toolToCmd: Record<string, [string, string]> = {
      list_cards: ["/list", ""],
      history: ["/history", ""],
      pause_all: ["/pauseall", ""],
      resume_all: ["/resumeall", ""],
      purge_stopped: ["/clean", ""],
      aria2_save: ["/savesession", ""],
      wifi_info: ["/wifi", ""],
      wifi_scan: ["/wifiscan", ""],
      wifi_on: ["/wifion", ""],
      wifi_off: ["/wifioff", ""],
      speedtest: ["/speedtest", ""],
      ip_info: ["/ip", ""],
      ping: ["/ping", "1.1.1.1"],
      net_stats: ["/netstats", ""],
      storage_summary: ["/storage", ""],
      files_largest: ["/largest", ""],
      files_orphans: ["/orphans", ""],
      files_old: ["/oldfiles", "7"],
      sysinfo: ["/sysinfo", ""],
      battery: ["/battery", ""],
      clip_get: ["/clipget", ""],
      locate: ["/locate", ""],
      screenshot: ["/screenshot", ""],
      wakelock_on: ["/wakelock", "on"],
      wakelock_off: ["/wakelock", "off"],
      ssh_start: ["/ssh", "start"],
      ssh_stop: ["/ssh", "stop"],
      procs: ["/procs", ""],
      logs_bot: ["/logs", "bot 30"],
      logs_aria2: ["/logs", "aria2 30"],
      schedule_list: ["/schedules", ""],
      shell_prompt: ["/sh", ""],
      self_update: ["/update", deviceId],
      self_update_all: ["/update", "all"],
    };

    const mapped = toolToCmd[tool];
    if (!mapped) {
      await this.telegram.sendMessage(message.chat.id, `❓ Unknown action: ${escapeHtml(tool)}`);
      return;
    }
    if (deviceId !== "all") {
      this.setPreferredDeviceId(query.from.id, deviceId);
    }
    try {
      await this.handleCommand(mapped[0], mapped[1], fakeMsg, query.from.id);
    } catch (err) {
      await this.telegram.sendMessage(
        message.chat.id,
        `❌ Error running <code>${escapeHtml(tool)}</code>: <code>${escapeHtml(err instanceof Error ? err.message : String(err))}</code>`,
      );
    }
  }

  private async executeShellCommand(
    chatId: number,
    deviceId: string,
    command: string,
    timeoutSec = 45,
  ): Promise<void> {
    const status = await this.telegram.sendMessage(
      chatId,
      `💻 Running on 📱 <code>${escapeHtml(deviceId)}</code>: <code>${escapeHtml(command.slice(0, 120))}</code>...`,
    );
    const rpcTimeout = Math.min(310000, (timeoutSec + 10) * 1000);
    const d = await this.runTool(deviceId, "shell_exec", { command, timeout: timeoutSec }, rpcTimeout);
    const rc = d.returncode ?? (d.ok ? 0 : -1);
    const icon = d.ok ? "✅" : "❌";
    const cwd = escapeHtml(String(d.cwd || ""));
    const dur = Number(d.duration_ms || 0);
    const out = String(d.stdout || "").trim();
    const err = String(d.stderr || "").trim();
    const errMsg = !d.ok && !out && !err ? String(d.error || "Failed") : "";
    const parts = [out, err ? `[stderr]\n${err}` : "", errMsg].filter(Boolean);
    const combined = parts.join("\n") || "(no output)";
    const header = `${icon} <b>Exit ${escapeHtml(String(rc))}</b> (${dur} ms) · 📱 <code>${escapeHtml(deviceId)}</code>\n📁 <code>${cwd || "~"}</code>`;

    if (combined.length > 3300) {
      if (status) {
        await this.telegram.editMessageText(chatId, status.message_id, `${header}\n📄 Output attached below.`);
      } else {
        await this.telegram.sendMessage(chatId, `${header}\n📄 Output attached below.`);
      }
      await this.telegram.sendDocumentText(chatId, "shell_output.txt", combined, `$ ${command.slice(0, 180)}`);
      return;
    }

    const body = `${header}\n<pre>${escapeHtml(combined)}</pre>`;
    if (status) {
      await this.telegram.editMessageText(chatId, status.message_id, body);
    } else {
      await this.telegram.sendMessage(chatId, body);
    }
  }
}

/** Cloudflare Worker entrypoint routing Telegram webhooks and Device WebSockets. */

import { BOT_COMMANDS } from "./commands_catalog.js";
import { DeviceHub } from "./hub.js";
import { TelegramClient } from "./telegram.js";
import type { Env } from "./types.js";

export { DeviceHub };

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function extractBearerOrQueryToken(request: Request, url: URL): string {
  const auth = request.headers.get("Authorization") ?? "";
  if (auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  return (url.searchParams.get("token") ?? "").trim();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      const hubId = env.DEVICE_HUB.idFromName("global-hub");
      const hub = env.DEVICE_HUB.get(hubId);

      if (url.pathname === "/health" && request.method === "GET") {
        return await hub.fetch(new Request(new URL("/internal/health", url.origin)));
      }

    if (
      url.pathname === "/live" ||
      url.pathname === "/ws/live" ||
      url.pathname === "/api/live/state" ||
      url.pathname === "/api/live/action"
    ) {
      return hub.fetch(request);
    }

    if (url.pathname === "/ws/device") {
      const token = extractBearerOrQueryToken(request, url);
      if (!env.DEVICE_AUTH_TOKEN || !constantTimeEqual(token, env.DEVICE_AUTH_TOKEN)) {
        return new Response("Unauthorized device token", { status: 401 });
      }
      return hub.fetch(request);
    }

    if (url.pathname === "/api/device/upload-photo" && request.method === "POST") {
      const token = extractBearerOrQueryToken(request, url);
      if (!env.DEVICE_AUTH_TOKEN || !constantTimeEqual(token, env.DEVICE_AUTH_TOKEN)) {
        return new Response("Unauthorized device token", { status: 401 });
      }
      const form = await request.formData();
      const photo = form.get("photo");
      if (!(photo instanceof Blob)) {
        return Response.json({ ok: false, error: "Missing photo file field" }, { status: 400 });
      }
      const rawChat = String(form.get("chat_id") ?? "").trim();
      const chatId = rawChat ? Number(rawChat) : Number(env.AUTHORIZED_USER_ID);
      const caption = String(form.get("caption") ?? "");
      const client = new TelegramClient(env.TELEGRAM_BOT_TOKEN);
      const sent = await client.sendPhoto(chatId, photo, "screenshot.png", caption || undefined);
      return Response.json(sent, { status: sent.ok ? 200 : 502 });
    }

    if (url.pathname === "/api/device/upload-file" && request.method === "POST") {
      const token = extractBearerOrQueryToken(request, url);
      if (!env.DEVICE_AUTH_TOKEN || !constantTimeEqual(token, env.DEVICE_AUTH_TOKEN)) {
        return new Response("Unauthorized device token", { status: 401 });
      }
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof Blob)) {
        return Response.json({ ok: false, error: "Missing file field" }, { status: 400 });
      }
      const rawChat = String(form.get("chat_id") ?? "").trim();
      const chatId = rawChat ? Number(rawChat) : Number(env.AUTHORIZED_USER_ID);
      const caption = String(form.get("caption") ?? "");
      const client = new TelegramClient(env.TELEGRAM_BOT_TOKEN);
      const sent = await client.sendDocumentBlob(chatId, file, (file as File).name || "file.bin", caption || undefined);
      return Response.json(sent, { status: sent.ok ? 200 : 502 });
    }

    if (url.pathname === "/telegram/webhook" && request.method === "POST") {
      if (env.TELEGRAM_WEBHOOK_SECRET) {
        const headerSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
        if (!constantTimeEqual(headerSecret, env.TELEGRAM_WEBHOOK_SECRET)) {
          return new Response("Forbidden", { status: 403 });
        }
      }
      const body = await request.text();
      await hub.fetch(
        new Request(new URL("/internal/telegram", url.origin), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );
      return Response.json({ ok: true });
    }

    if (url.pathname === "/admin/set-webhook" && request.method === "POST") {
      const token = extractBearerOrQueryToken(request, url);
      if (!env.DEVICE_AUTH_TOKEN || !constantTimeEqual(token, env.DEVICE_AUTH_TOKEN)) {
        return new Response("Unauthorized", { status: 401 });
      }
      const client = new TelegramClient(env.TELEGRAM_BOT_TOKEN);
      const webhookUrl = `${url.origin}/telegram/webhook`;
      const res = await client.setWebhook(webhookUrl, env.TELEGRAM_WEBHOOK_SECRET);
      const menuRes = await client.setMyCommands(BOT_COMMANDS);
      return Response.json({ webhookUrl, telegram: res, menu: menuRes });
    }

      return new Response("Remote Download Manager Hub (Cloudflare Workers)", { status: 200 });
    } catch (err) {
      const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
      return Response.json({ ok: false, worker_error: msg.slice(0, 1500) }, { status: 500 });
    }
  },
};

/** WebSocket lifecycle, attachment, and safe-send helpers for DeviceHub. */

export interface DeviceSocketAttachment {
  connId: string;
  connectedAt: number;
  superseded?: boolean;
}

const WS_READY_STATE_OPEN = 1;

export function readSocketAttachment(ws: WebSocket): DeviceSocketAttachment | null {
  try {
    const raw = ws.deserializeAttachment?.() as Partial<DeviceSocketAttachment> | null | undefined;
    if (!raw || typeof raw !== "object") return null;
    return {
      connId: typeof raw.connId === "string" ? raw.connId : "",
      connectedAt: typeof raw.connectedAt === "number" ? raw.connectedAt : 0,
      superseded: Boolean(raw.superseded),
    };
  } catch {
    return null;
  }
}

export function attachDeviceSocketMeta(
  ws: WebSocket,
  connId: string,
  connectedAt = Date.now(),
): void {
  try {
    ws.serializeAttachment?.({
      connId,
      connectedAt,
      superseded: false,
    } satisfies DeviceSocketAttachment);
  } catch {
    // Ignore if runtime/mock does not support attachments
  }
}

export function markSocketSuperseded(ws: WebSocket): void {
  const existing = readSocketAttachment(ws);
  try {
    ws.serializeAttachment?.({
      connId: existing?.connId ?? "",
      connectedAt: existing?.connectedAt ?? 0,
      superseded: true,
    } satisfies DeviceSocketAttachment);
  } catch {
    // Ignore if socket is already closed or attachment unsupported
  }
}

export function isSocketOpen(ws: WebSocket): boolean {
  if (typeof ws.readyState === "number") {
    return ws.readyState === WS_READY_STATE_OPEN;
  }
  return true;
}

export function isSocketSuperseded(ws: WebSocket): boolean {
  return Boolean(readSocketAttachment(ws)?.superseded);
}

/**
 * Filter out closed, closing, or superseded sockets and order newest-first.
 *
 * Cloudflare Durable Objects keep sockets in `ctx.getWebSockets(tag)` until the
 * close handshake finishes (which can linger on half-open Wi-Fi/mobile switches).
 * Ordering newest-first and filtering by `readyState === OPEN` prevents
 * `TypeError: Can't call WebSocket send() after close()`.
 */
export function getActiveDeviceSockets(
  sockets: readonly WebSocket[],
  excludeWs?: WebSocket,
): WebSocket[] {
  const indexed: Array<{ ws: WebSocket; idx: number; connectedAt: number }> = [];
  for (let i = 0; i < sockets.length; i += 1) {
    const ws = sockets[i];
    if (excludeWs && ws === excludeWs) continue;
    if (!isSocketOpen(ws)) continue;
    const att = readSocketAttachment(ws);
    if (att?.superseded) continue;
    indexed.push({ ws, idx: i, connectedAt: att?.connectedAt ?? 0 });
  }
  indexed.sort((a, b) => {
    if (b.connectedAt !== a.connectedAt) return b.connectedAt - a.connectedAt;
    return b.idx - a.idx;
  });
  return indexed.map((entry) => entry.ws);
}

export function safeWebSocketSend(ws: WebSocket, data: string): boolean {
  if (!isSocketOpen(ws)) return false;
  try {
    ws.send(data);
    return true;
  } catch {
    return false;
  }
}

export function safeWebSocketClose(
  ws: WebSocket,
  code = 1000,
  reason = "Closing stale socket",
): void {
  try {
    ws.close(code, reason);
  } catch {
    // Ignore if already closed
  }
}

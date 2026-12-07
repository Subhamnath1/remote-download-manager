/** Pure routing, callback-data encoding, and URL extraction utilities. */

const URL_REGEX = /(?:https?:\/\/|ftp:\/\/|magnet:\?)[^\s<>"']+/gi;
const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{1,20}$/;

export type TaskCallbackAction = "p" | "r" | "f" | "u" | "ca" | "ck" | "cd" | "cb";

export type ParsedCallback =
  | { kind: "task"; action: TaskCallbackAction; deviceId: string; gid: string }
  | { kind: "pick"; pendingId: string; deviceId: string }
  | { kind: "cancel_pick"; pendingId: string }
  | { kind: "set_default"; deviceId: string }
  | { kind: "device_status"; deviceId: string }
  | { kind: "menu"; tab: string }
  | { kind: "tool"; deviceId: string; tool: string }
  | { kind: "files_page"; deviceId: string; sortBy: string; page: number }
  | { kind: "file_del_ask"; deviceId: string; fileToken: string }
  | { kind: "file_del_yes"; deviceId: string; fileToken: string }
  | { kind: "file_hash"; deviceId: string; fileToken: string }
  | { kind: "wifi_pick"; deviceId: string; scanIdx: number }
  | { kind: "sched_del"; deviceId: string; jobId: string };

export function isValidDeviceId(deviceId: string): boolean {
  return DEVICE_ID_REGEX.test(deviceId);
}

export function extractUrls(text: string): string[] {
  if (!text) return [];
  const matches = text.trim().match(URL_REGEX) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;)]+$/, "");
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

const GDRIVE_ID_REGEX = /^[A-Za-z0-9_-]{15,}$/;
const GDRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com", "drive.usercontent.google.com"]);

/** Normalize a Google Drive share URL or bare file ID into a downloadable Drive URL. */
export function normalizeGoogleDriveInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (GDRIVE_ID_REGEX.test(trimmed)) {
    return `https://drive.google.com/file/d/${trimmed}/view`;
  }
  const urls = extractUrls(trimmed);
  for (const url of urls) {
    try {
      const parsed = new URL(url);
      if (GDRIVE_HOSTS.has(parsed.hostname.toLowerCase())) {
        return url;
      }
    } catch {
      // Ignore malformed URL candidates
    }
  }
  return null;
}

export function encodeTaskCallback(
  action: TaskCallbackAction,
  deviceId: string,
  gid: string,
): string {
  return `t|${action}|${deviceId}|${gid}`;
}

export function parseCallbackData(data: string): ParsedCallback | null {
  const parts = data.split("|");
  if (parts[0] === "t" && parts.length === 4) {
    const action = parts[1] as TaskCallbackAction;
    if (!["p", "r", "f", "u", "ca", "ck", "cd", "cb"].includes(action)) return null;
    return { kind: "task", action, deviceId: parts[2], gid: parts[3] };
  }
  if (parts[0] === "pk" && parts.length === 3) {
    return { kind: "pick", pendingId: parts[1], deviceId: parts[2] };
  }
  if (parts[0] === "pkx" && parts.length === 2) {
    return { kind: "cancel_pick", pendingId: parts[1] };
  }
  if (parts[0] === "df" && parts.length === 2) {
    return { kind: "set_default", deviceId: parts[1] };
  }
  if (parts[0] === "ds" && parts.length === 2) {
    return { kind: "device_status", deviceId: parts[1] };
  }
  if (parts[0] === "m" && parts.length === 2) {
    return { kind: "menu", tab: parts[1] };
  }
  if (parts[0] === "x" && parts.length === 3) {
    return { kind: "tool", deviceId: parts[1], tool: parts[2] };
  }
  if (parts[0] === "fl" && parts.length === 4) {
    return { kind: "files_page", deviceId: parts[1], sortBy: parts[2], page: Number(parts[3]) || 0 };
  }
  if (parts[0] === "fd" && parts.length === 3) {
    return { kind: "file_del_ask", deviceId: parts[1], fileToken: parts[2] };
  }
  if (parts[0] === "fdc" && parts.length === 3) {
    return { kind: "file_del_yes", deviceId: parts[1], fileToken: parts[2] };
  }
  if (parts[0] === "fh" && parts.length === 3) {
    return { kind: "file_hash", deviceId: parts[1], fileToken: parts[2] };
  }
  if (parts[0] === "wc" && parts.length === 3) {
    return { kind: "wifi_pick", deviceId: parts[1], scanIdx: Number(parts[2]) || 0 };
  }
  if (parts[0] === "sc" && parts.length === 3) {
    return { kind: "sched_del", deviceId: parts[1], jobId: parts[2] };
  }
  return null;
}

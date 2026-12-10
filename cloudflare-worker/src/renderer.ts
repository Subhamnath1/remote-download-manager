/** HTML card and inline keyboard renderers for multi-device Telegram UI. */

import { encodeTaskCallback } from "./router_utils.js";
import type { DownloadTaskDTO, StoredDevice, TaskStatus } from "./types.js";

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface InlineMarkup {
  inline_keyboard: InlineButton[][];
}

const STATUS_BADGES: Record<TaskStatus, string> = {
  active: "⬇ Downloading",
  waiting: "⏳ Queued",
  paused: "⏸ Paused",
  complete: "✅ Completed",
  error: "❌ Failed",
  removed: "🗑 Cancelled",
};

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function formatBytes(numBytes: number): string {
  if (!numBytes || numBytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = numBytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return idx === 0 ? `${Math.round(value)} ${units[idx]}` : `${value.toFixed(2)} ${units[idx]}`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || seconds < 0) return "--";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h > 0) return `${h}h ${String(remM).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  return `${remM}m ${String(s).padStart(2, "0")}s`;
}

export function formatProgressBar(percent: number, width = 16): string {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled = Math.round((clamped / 100) * width);
  return `[${"█".repeat(filled)}${"░".repeat(width - filled)}] ${clamped.toFixed(1)}%`;
}

export function computePercent(task: DownloadTaskDTO): number {
  if (task.total_length <= 0) {
    return task.status === "complete" ? 100 : 0;
  }
  return Math.min(100, Math.max(0, (task.completed_length / task.total_length) * 100));
}

export function computeEta(task: DownloadTaskDTO): number | null {
  if (task.status !== "active" || task.download_speed <= 0 || task.total_length <= 0) {
    return null;
  }
  const remaining = Math.max(0, task.total_length - task.completed_length);
  return Math.floor(remaining / task.download_speed);
}

export function buildTaskKeyboard(
  deviceId: string,
  task: DownloadTaskDTO,
  liveUrl?: string,
): InlineMarkup | undefined {
  const liveRow: InlineButton[] | null = liveUrl
    ? [{ text: "📊 Live View", url: liveUrl }]
    : null;

  if (task.status === "active" || task.status === "waiting") {
    const rows: InlineButton[][] = [
      [
        { text: "⏸ Pause", callback_data: encodeTaskCallback("p", deviceId, task.gid) },
        { text: "🔄 Refresh", callback_data: encodeTaskCallback("f", deviceId, task.gid) },
      ],
      [
        { text: "🔗 Update Link", callback_data: encodeTaskCallback("u", deviceId, task.gid) },
        { text: "✖ Cancel", callback_data: encodeTaskCallback("ca", deviceId, task.gid) },
      ],
    ];
    if (liveRow) rows.push(liveRow);
    return { inline_keyboard: rows };
  }
  if (task.status === "paused") {
    const rows: InlineButton[][] = [
      [
        { text: "▶ Resume", callback_data: encodeTaskCallback("r", deviceId, task.gid) },
        { text: "🔄 Refresh", callback_data: encodeTaskCallback("f", deviceId, task.gid) },
      ],
      [
        { text: "🔗 Update Link", callback_data: encodeTaskCallback("u", deviceId, task.gid) },
        { text: "✖ Cancel", callback_data: encodeTaskCallback("ca", deviceId, task.gid) },
      ],
    ];
    if (liveRow) rows.push(liveRow);
    return { inline_keyboard: rows };
  }
  if (task.status === "error") {
    const rows: InlineButton[][] = [
      [
        { text: "🔄 Retry", callback_data: encodeTaskCallback("r", deviceId, task.gid) },
        { text: "🔗 Update Link", callback_data: encodeTaskCallback("u", deviceId, task.gid) },
        { text: "🗑 Remove", callback_data: encodeTaskCallback("ck", deviceId, task.gid) },
      ],
    ];
    if (liveRow) rows.push(liveRow);
    return { inline_keyboard: rows };
  }
  if (liveRow) {
    return { inline_keyboard: [liveRow] };
  }
  return undefined;
}

export function buildCancelConfirmKeyboard(deviceId: string, gid: string): InlineMarkup {
  return {
    inline_keyboard: [
      [
        { text: "🛑 Stop (Keep Partial)", callback_data: encodeTaskCallback("ck", deviceId, gid) },
        { text: "🗑 Stop & Delete File", callback_data: encodeTaskCallback("cd", deviceId, gid) },
      ],
      [{ text: "⬅ Back", callback_data: encodeTaskCallback("cb", deviceId, gid) }],
    ],
  };
}

export function renderTaskCard(
  deviceId: string,
  task: DownloadTaskDTO,
  liveUrl?: string,
): { text: string; hash: string; keyboard?: InlineMarkup } {
  const badge = STATUS_BADGES[task.status] ?? task.status;
  const pct = computePercent(task);
  const bar = formatProgressBar(pct);
  const doneStr = formatBytes(task.completed_length);
  const totalStr = task.total_length > 0 ? formatBytes(task.total_length) : "Unknown";
  const speedStr = `${formatBytes(task.download_speed)}/s`;
  const etaStr = formatEta(computeEta(task));
  const safeName = escapeHtml(task.filename || `download-${task.gid.slice(0, 8)}`);

  const lines = [
    `<b>${badge}</b>  |  📱 <code>${escapeHtml(deviceId)}</code>`,
    `📄 <code>${safeName}</code>`,
    `<code>${bar}</code>`,
    `📦 <b>Size:</b> ${doneStr} / ${totalStr}`,
  ];

  if (task.status === "active") {
    lines.push(
      `⚡ <b>Speed:</b> ${speedStr}  |  ⏱ <b>ETA:</b> ${etaStr}  |  🔌 ${task.connections} conn`,
    );
  } else if (task.status === "paused" || task.status === "waiting") {
    lines.push(`🆔 <code>${escapeHtml(task.gid)}</code>`);
  } else if (task.status === "error") {
    const err = escapeHtml(task.error_message || `Error code ${task.error_code || "unknown"}`);
    lines.push(`⚠️ <b>Reason:</b> <code>${err}</code>`);
    lines.push(`🆔 <code>${escapeHtml(task.gid)}</code>`);
  } else if (task.status === "complete") {
    lines.push(`📁 <code>${escapeHtml(task.file_path || task.dir_path)}</code>`);
  }

  const text = lines.join("\n");
  const hash = simpleHash(`${text}|${task.status}|${liveUrl ?? ""}`);
  return { text, hash, keyboard: buildTaskKeyboard(deviceId, task, liveUrl) };
}

export function renderDevicesList(
  devices: StoredDevice[],
  defaultDeviceId: string | null,
  liveUrl?: string,
): { text: string; keyboard: InlineMarkup } {
  if (devices.length === 0) {
    return {
      text: "📱 <b>No Devices Connected Yet</b>\nStart the device agent on your phone or PC to register it.",
      keyboard: { inline_keyboard: [] },
    };
  }

  const lines = ["📱 <b>Connected Devices</b>"];
  const rows: InlineButton[][] = [];

  for (const dev of devices) {
    const statusIcon = dev.online ? "🟢" : "🔴";
    const isDefault = defaultDeviceId === dev.device_id ? " ⭐ <i>(default)</i>" : "";
    lines.push(
      `\n${statusIcon} <b>${escapeHtml(dev.name)}</b> (<code>${escapeHtml(dev.device_id)}</code>)${isDefault}` +
        `\n   • Platform: ${escapeHtml(dev.platform)} | aria2 v${escapeHtml(dev.aria2_version || "?")}` +
        `\n   • Speed: ${formatBytes(dev.download_speed)}/s | Active: ${dev.num_active} | Free: ${formatBytes(dev.free_bytes)}`,
    );
    if (dev.online) {
      rows.push([
        { text: `⭐ Default: ${dev.device_id}`, callback_data: `df|${dev.device_id}` },
        { text: `📊 Status`, callback_data: `ds|${dev.device_id}` },
        { text: `🔄 Update`, callback_data: `x|${dev.device_id}|self_update` },
      ]);
    }
  }

  if (onlineCount(devices) > 1) {
    rows.push([{ text: "🔄 Update All Online Devices", callback_data: "x|all|self_update_all" }]);
  }
  if (liveUrl) {
    rows.push([{ text: "📊 Open Live View", url: liveUrl }]);
  }
  if (defaultDeviceId) {
    rows.push([{ text: "🔄 Clear Default (Ask Each Time)", callback_data: "df|" }]);
  }

  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

function onlineCount(devices: StoredDevice[]): number {
  return devices.filter((d) => d.online === 1).length;
}

export function renderDevicePicker(
  pendingId: string,
  urlCount: number,
  devices: StoredDevice[],
): { text: string; keyboard: InlineMarkup } {
  const label = urlCount === 1 ? "this link" : `${urlCount} links`;
  const rows: InlineButton[][] = devices.map((dev) => [
    {
      text: `📱 ${dev.name} (${dev.device_id}) — ${formatBytes(dev.free_bytes)} free`,
      callback_data: `pk|${pendingId}|${dev.device_id}`,
    },
  ]);
  rows.push([{ text: "✖ Cancel", callback_data: `pkx|${pendingId}` }]);

  return {
    text: `🎯 <b>Select target device for ${label}:</b>`,
    keyboard: { inline_keyboard: rows },
  };
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

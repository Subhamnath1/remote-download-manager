/** Formatters and feature handlers for Wi-Fi, speedtest, storage sorter, and device tools. */

import { escapeHtml, formatBytes, type InlineButton, type InlineMarkup } from "./renderer.js";

export interface FileItemDTO {
  rel_path: string;
  name: string;
  size: number;
  mtime: number;
  is_dir: boolean;
}

export function formatWifiInfo(data: Record<string, unknown>): string {
  if (!data.ok) {
    return `📶 <b>Wi-Fi Status Error</b>\n<code>${escapeHtml(String(data.error || "Unavailable"))}</code>`;
  }
  const lines = ["📶 <b>Wi-Fi Connection</b>"];
  const ssid = data.ssid ?? data.SSID ?? "unknown";
  lines.push(`• <b>SSID:</b> <code>${escapeHtml(String(ssid))}</code>`);
  if (data.rssi !== undefined) lines.push(`• <b>Signal:</b> ${data.rssi} dBm`);
  if (data.signal !== undefined) lines.push(`• <b>Signal:</b> ${escapeHtml(String(data.signal))}`);
  if (data.link_speed_mbps !== undefined) lines.push(`• <b>Link Speed:</b> ${data.link_speed_mbps} Mbps`);
  if (data.frequency_mhz !== undefined) lines.push(`• <b>Frequency:</b> ${data.frequency_mhz} MHz`);
  if (data.ip !== undefined) lines.push(`• <b>Wi-Fi IP:</b> <code>${escapeHtml(String(data.ip))}</code>`);
  if (data.bssid !== undefined) lines.push(`• <b>BSSID:</b> <code>${escapeHtml(String(data.bssid))}</code>`);
  return lines.join("\n");
}

export function formatWifiScan(
  deviceId: string,
  data: Record<string, unknown>,
  saveScan: (idx: number, ssid: string) => void,
): { text: string; keyboard: InlineMarkup } {
  if (!data.ok) {
    return {
      text: `📡 <b>Wi-Fi Scan Failed</b>\n<code>${escapeHtml(String(data.error || "Unknown error"))}</code>`,
      keyboard: { inline_keyboard: [[{ text: "⬅ Wi-Fi Menu", callback_data: "m|wifi" }]] },
    };
  }
  const networks = (data.networks as Array<Record<string, unknown>>) ?? [];
  if (networks.length === 0) {
    return {
      text: "📡 No Wi-Fi networks found nearby.",
      keyboard: { inline_keyboard: [[{ text: "🔄 Scan Again", callback_data: `x|${deviceId}|wifi_scan` }]] },
    };
  }

  const lines = [`📡 <b>Nearby Wi-Fi Networks</b> (📱 <code>${escapeHtml(deviceId)}</code>)`];
  const rows: InlineButton[][] = [];

  networks.slice(0, 10).forEach((net, idx) => {
    const ssid = String(net.ssid || "<hidden>");
    const sig = net.rssi !== undefined ? `${net.rssi} dBm` : String(net.signal ?? "");
    const sec = String(net.security || "").includes("WPA") ? "🔒" : "🔓";
    lines.push(`${idx + 1}. ${sec} <b>${escapeHtml(ssid)}</b> (${escapeHtml(sig)})`);
    if (ssid !== "<hidden>") {
      saveScan(idx, ssid);
      rows.push([{ text: `🔌 Connect: ${ssid.slice(0, 26)}`, callback_data: `wc|${deviceId}|${idx}` }]);
    }
  });
  rows.push([
    { text: "🔄 Rescan", callback_data: `x|${deviceId}|wifi_scan` },
    { text: "⬅ Back", callback_data: "m|wifi" },
  ]);

  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

export function formatSpeedtest(deviceId: string, data: Record<string, unknown>): string {
  if (!data.ok) {
    return `⚡ <b>Speedtest Failed</b>\n<code>${escapeHtml(String(data.error || "Unknown error"))}</code>`;
  }
  return (
    `⚡ <b>Network Speedtest</b> (📱 <code>${escapeHtml(deviceId)}</code>)\n` +
    `• <b>Download:</b> <code>${data.download_mbps} Mbps</code>\n` +
    `• <b>Upload:</b> <code>${data.upload_mbps} Mbps</code>\n` +
    `• <b>Ping:</b> <code>${data.ping_ms} ms</code>  |  <b>Jitter:</b> <code>${data.jitter_ms} ms</code>\n` +
    `• <b>Cloudflare Edge:</b> <code>${escapeHtml(String(data.colo || "auto"))}</code>`
  );
}

export function formatStorageBrowser(
  deviceId: string,
  data: Record<string, unknown>,
  registerFileToken: (relPath: string) => string,
): { text: string; keyboard: InlineMarkup } {
  if (!data.ok) {
    return {
      text: `🗂 <b>Storage Error</b>\n<code>${escapeHtml(String(data.error || "Unknown error"))}</code>`,
      keyboard: { inline_keyboard: [[{ text: "⬅ Storage Menu", callback_data: "m|stor" }]] },
    };
  }
  const sortBy = String(data.sort_by || "size");
  const page = Number(data.page || 0);
  const totalPages = Number(data.total_pages || 1);
  const totalItems = Number(data.total_items || 0);
  const items = (data.items as FileItemDTO[]) ?? [];

  const lines = [
    `🗂 <b>Files on</b> 📱 <code>${escapeHtml(deviceId)}</code> — Sort: <b>${sortBy.toUpperCase()}</b> (Page ${page + 1}/${totalPages}, ${totalItems} total)`,
  ];
  const rows: InlineButton[][] = [
    [
      { text: sortBy === "size" ? "• Size •" : "Size", callback_data: `fl|${deviceId}|size|0` },
      { text: sortBy === "date" ? "• Date •" : "Date", callback_data: `fl|${deviceId}|date|0` },
      { text: sortBy === "name" ? "• Name •" : "Name", callback_data: `fl|${deviceId}|name|0` },
    ],
  ];

  if (items.length === 0) {
    lines.push("\n<i>Download folder is empty.</i>");
  } else {
    items.forEach((item, idx) => {
      const icon = item.is_dir ? "📁" : "📄";
      const sizeStr = item.is_dir ? "DIR" : formatBytes(item.size);
      lines.push(`\n${idx + 1}. ${icon} <code>${escapeHtml(item.rel_path)}</code> (${sizeStr})`);
      const token = registerFileToken(item.rel_path);
      const shortLabel = item.name.slice(0, 18);
      if (item.is_dir) {
        rows.push([{ text: `🗑 Del Folder: ${shortLabel}`, callback_data: `fd|${deviceId}|${token}` }]);
      } else {
        rows.push([
          { text: `🗑 ${shortLabel} (${sizeStr})`, callback_data: `fd|${deviceId}|${token}` },
          { text: "🔐 Hash", callback_data: `fh|${deviceId}|${token}` },
        ]);
      }
    });
  }

  const navRow: InlineButton[] = [];
  if (page > 0) {
    navRow.push({ text: "◀ Prev", callback_data: `fl|${deviceId}|${sortBy}|${page - 1}` });
  }
  if (page + 1 < totalPages) {
    navRow.push({ text: "Next ▶", callback_data: `fl|${deviceId}|${sortBy}|${page + 1}` });
  }
  if (navRow.length > 0) rows.push(navRow);
  rows.push([{ text: "⬅ Storage Menu", callback_data: "m|stor" }]);

  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

export function formatSysInfo(deviceId: string, data: Record<string, unknown>): string {
  if (!data.ok) {
    return `🧠 <b>System Health Error</b> (📱 <code>${escapeHtml(deviceId)}</code>)\n<code>${escapeHtml(String(data.error || "Unavailable"))}</code>`;
  }
  const totalMem = Number(data.mem_total || 0);
  const availMem = Number(data.mem_available || 0);
  const usedMem = Math.max(0, totalMem - availMem);
  const uptime = Number(data.uptime_seconds || 0);
  const hrs = Math.floor(uptime / 3600);
  const mins = Math.floor((uptime % 3600) / 60);
  const load = Array.isArray(data.load_avg) ? data.load_avg.join(", ") : "--";

  return (
    `🧠 <b>System Health</b> (📱 <code>${escapeHtml(deviceId)}</code>)\n` +
    `• <b>OS:</b> <code>${escapeHtml(String(data.os || "?"))}</code> (${escapeHtml(String(data.machine || "?"))})\n` +
    `• <b>Python:</b> <code>${escapeHtml(String(data.python || "?"))}</code>\n` +
    `• <b>RAM Used:</b> ${formatBytes(usedMem)} / ${formatBytes(totalMem)}\n` +
    `• <b>Load Avg:</b> <code>${escapeHtml(load)}</code>\n` +
    `• <b>Uptime:</b> ${hrs}h ${mins}m`
  );
}

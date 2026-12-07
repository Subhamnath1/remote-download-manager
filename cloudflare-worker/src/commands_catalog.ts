/** Telegram bot command menu registration and interactive Control Center keyboards. */

import type { InlineButton, InlineMarkup } from "./renderer.js";
import type { TelegramBotCommand } from "./telegram.js";

/** Native Telegram menu commands registered via setMyCommands. */
export const BOT_COMMANDS: TelegramBotCommand[] = [
  { command: "menu", description: "🎛 Open interactive Control Center" },
  { command: "devices", description: "📱 List connected devices & set default" },
  { command: "status", description: "🖥 Engine speed, queue & free space" },
  { command: "list", description: "📋 Active & paused download cards" },
  { command: "add", description: "➕ Queue URL with optional | filename" },
  { command: "gdownload", description: "📥 Download public Google Drive file (<link> [| name])" },
  { command: "pauseall", description: "⏸ Pause all downloads" },
  { command: "resumeall", description: "▶ Resume all paused downloads" },
  { command: "clean", description: "🧹 Purge stopped history" },
  { command: "history", description: "📜 Recent completed & failed downloads" },
  { command: "limit", description: "🎚 Per-task speed limit (<gid> <rate>)" },
  { command: "speedlimit", description: "🚦 Global speed limit (<down> [up])" },
  { command: "maxdl", description: "🔢 Max concurrent downloads (<n>)" },
  { command: "top", description: "⬆ Move queued task to front (<gid>)" },
  { command: "mirror", description: "🪞 Add mirror URI (<gid> <url>)" },
  { command: "info", description: "🔍 Inspect task details (<gid>)" },
  { command: "wifi", description: "📶 Current Wi-Fi signal & SSID" },
  { command: "wifiscan", description: "📡 Scan nearby Wi-Fi + 1-tap connect" },
  { command: "wificonnect", description: "🔌 Connect Wi-Fi (<ssid> [password])" },
  { command: "speedtest", description: "⚡ Run live download/upload speedtest" },
  { command: "ping", description: "🏓 Ping latency check ([host])" },
  { command: "ip", description: "🌐 Public IP, LAN IPs & SSH status" },
  { command: "probe", description: "🔎 Check link size & resume support (<url>)" },
  { command: "dns", description: "🧭 Resolve domain DNS records" },
  { command: "netstats", description: "📊 Network RX/TX traffic counters" },
  { command: "storage", description: "💾 Disk usage & download folder stats" },
  { command: "files", description: "🗂 Browse & sort files (size/date/name)" },
  { command: "largest", description: "🧹 Find & delete largest files" },
  { command: "oldfiles", description: "⏳ Find files older than N days" },
  { command: "orphans", description: "🩹 Clean stale .aria2 partial leftovers" },
  { command: "find", description: "🔎 Search files by name (<query>)" },
  { command: "hash", description: "🔐 Compute MD5/SHA256 (<filename>)" },
  { command: "sysinfo", description: "🧠 CPU load, RAM & uptime" },
  { command: "battery", description: "🔋 Battery %, temp & charging state" },
  { command: "clipget", description: "📋 Read remote phone clipboard" },
  { command: "clipset", description: "📝 Write text to remote clipboard" },
  { command: "wakelock", description: "🔒 Toggle Termux wake-lock (on/off)" },
  { command: "locate", description: "📍 Vibrate & flash remote phone" },
  { command: "screenshot", description: "📸 Capture live screen of remote device" },
  { command: "procs", description: "⚙ Running aria2c/agent/sshd PIDs" },
  { command: "logs", description: "🧾 Tail bot/aria2/supervisor logs" },
  { command: "sh", description: "💻 Run Termux shell command ([ @dev ] [ -t 120 ] <cmd>)" },
  { command: "sh_bg", description: "⚡ Run long Termux command in background (<cmd>)" },
  { command: "sh_jobs", description: "🧵 List & inspect background shell jobs" },
  { command: "getfile", description: "📤 Download a file from Termux (<path>)" },
  { command: "ssh", description: "🔑 Control Termux sshd (start/stop/status)" },
  { command: "schedule", description: "⏰ Schedule download (<time> <url>)" },
  { command: "schedules", description: "🗓 View or cancel scheduled jobs" },
  { command: "update", description: "🔄 Pull git updates & restart device(s)" },
  { command: "audit", description: "🛡 Recent bot command audit trail" },
  { command: "help", description: "❓ Full command & syntax reference" },
];

export function renderControlCenter(
  tab: string,
  deviceId: string | null,
  onlineCount: number,
  liveUrl?: string,
): { text: string; keyboard: InlineMarkup } {
  const target = deviceId ?? "none";
  const header =
    `🎛 <b>Control Center</b>  |  📱 <code>${target}</code> (${onlineCount} online)\n`;

  if (tab === "dl") {
    return {
      text: `${header}\n<b>📥 Downloads &amp; Engine Controls</b>`,
      keyboard: {
        inline_keyboard: [
          [
            { text: "📋 Live Cards", callback_data: `x|${target}|list_cards` },
            { text: "📜 History", callback_data: `x|${target}|history` },
          ],
          [
            { text: "⏸ Pause All", callback_data: `x|${target}|pause_all` },
            { text: "▶ Resume All", callback_data: `x|${target}|resume_all` },
          ],
          [
            { text: "💾 Save Session", callback_data: `x|${target}|aria2_save` },
            { text: "🧹 Purge Stopped", callback_data: `x|${target}|purge_stopped` },
          ],
          [{ text: "⬅ Main Menu", callback_data: "m|main" }],
        ],
      },
    };
  }

  if (tab === "wifi") {
    return {
      text: `${header}\n<b>📶 Wi-Fi &amp; Network Diagnostics</b>`,
      keyboard: {
        inline_keyboard: [
          [
            { text: "📶 Wi-Fi Status", callback_data: `x|${target}|wifi_info` },
            { text: "📡 Scan Wi-Fi", callback_data: `x|${target}|wifi_scan` },
          ],
          [
            { text: "⚡ Speedtest", callback_data: `x|${target}|speedtest` },
            { text: "🌐 IP & SSH Info", callback_data: `x|${target}|ip_info` },
          ],
          [
            { text: "🏓 Ping 1.1.1.1", callback_data: `x|${target}|ping` },
            { text: "📊 Traffic Stats", callback_data: `x|${target}|net_stats` },
          ],
          [
            { text: "🟢 Wi-Fi ON", callback_data: `x|${target}|wifi_on` },
            { text: "🔴 Wi-Fi OFF", callback_data: `x|${target}|wifi_off` },
          ],
          [{ text: "⬅ Main Menu", callback_data: "m|main" }],
        ],
      },
    };
  }

  if (tab === "stor") {
    return {
      text: `${header}\n<b>💾 Storage Sorter &amp; Cleanup</b>`,
      keyboard: {
        inline_keyboard: [
          [
            { text: "💾 Disk Summary", callback_data: `x|${target}|storage_summary` },
            { text: "🔥 Largest Files", callback_data: `x|${target}|files_largest` },
          ],
          [
            { text: "📊 Sort by Size", callback_data: `fl|${target}|size|0` },
            { text: "🕒 Sort by Date", callback_data: `fl|${target}|date|0` },
          ],
          [
            { text: "🔤 Sort by Name", callback_data: `fl|${target}|name|0` },
            { text: "🩹 Clean Orphans", callback_data: `x|${target}|files_orphans` },
          ],
          [
            { text: "⏳ Old Files (7d+)", callback_data: `x|${target}|files_old` },
          ],
          [{ text: "⬅ Main Menu", callback_data: "m|main" }],
        ],
      },
    };
  }

  if (tab === "dev") {
    return {
      text: `${header}\n<b>📱 Device Health, Power &amp; Termux</b>`,
      keyboard: {
        inline_keyboard: [
          [
            { text: "🧠 Sysinfo", callback_data: `x|${target}|sysinfo` },
            { text: "🔋 Battery", callback_data: `x|${target}|battery` },
          ],
          [
            { text: "📋 Read Clipboard", callback_data: `x|${target}|clip_get` },
            { text: "📍 Locate Phone", callback_data: `x|${target}|locate` },
          ],
          [
            { text: "📸 Screenshot", callback_data: `x|${target}|screenshot` },
            { text: "💻 Termux Shell", callback_data: `x|${target}|shell_prompt` },
            { text: "⚙ Processes", callback_data: `x|${target}|procs` },
          ],
          [
            { text: "🔒 WakeLock ON", callback_data: `x|${target}|wakelock_on` },
            { text: "🔓 WakeLock OFF", callback_data: `x|${target}|wakelock_off` },
          ],
          [
            { text: "🔑 Start SSH", callback_data: `x|${target}|ssh_start` },
            { text: "🛑 Stop SSH", callback_data: `x|${target}|ssh_stop` },
          ],
          [
            { text: "🧾 Bot Logs", callback_data: `x|${target}|logs_bot` },
            { text: "🧾 Aria2 Logs", callback_data: `x|${target}|logs_aria2` },
          ],
          [
            { text: "🔄 Update This Device", callback_data: `x|${target}|self_update` },
            { text: "🔄 Update All Devices", callback_data: "x|all|self_update_all" },
          ],
          [{ text: "⬅ Main Menu", callback_data: "m|main" }],
        ],
      },
    };
  }

  if (tab === "tools") {
    return {
      text:
        `${header}\n<b>⏰ Scheduler &amp; Power Commands</b>\n` +
        "• <code>/schedule 23:30 https://...</code>\n" +
        "• <code>/probe https://...</code> — inspect file size\n" +
        "• <code>/limit &lt;gid&gt; 2M</code> — throttle task\n" +
        "• <code>/speedlimit 5M</code> — global throttle\n" +
        "• <code>/find query</code> — shallow file search\n" +
        "• <code>/hash file.zip</code> — MD5 + SHA256",
      keyboard: {
        inline_keyboard: [
          [
            { text: "🗓 Scheduled Jobs", callback_data: `x|${target}|schedule_list` },
            { text: "🧾 Aria2 Logs", callback_data: `x|${target}|logs_aria2` },
          ],
          [
            { text: "📱 Devices", callback_data: "m|devices" },
            { text: "⬅ Main Menu", callback_data: "m|main" },
          ],
        ],
      },
    };
  }

  const mainRows: InlineButton[][] = [
    [
      { text: "📥 Downloads", callback_data: "m|dl" },
      { text: "📶 Wi-Fi & Net", callback_data: "m|wifi" },
    ],
    [
      { text: "💾 Storage Sorter", callback_data: "m|stor" },
      { text: "📱 Device & Power", callback_data: "m|dev" },
    ],
    [
      { text: "⏰ Scheduler & Tools", callback_data: "m|tools" },
      { text: "📱 Switch Device", callback_data: "m|devices" },
    ],
  ];
  if (liveUrl) {
    mainRows.unshift([{ text: "📊 Live View Dashboard", url: liveUrl }]);
  }

  return {
    text: `${header}\nChoose a category below or use the <b>Menu</b> button next to the message box.`,
    keyboard: {
      inline_keyboard: mainRows,
    },
  };
}

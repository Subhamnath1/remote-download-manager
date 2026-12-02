/** Self-contained, mobile-first Remote Control Center & Live View Web UI. */

export function renderLiveViewHtml(opts: {
  token: string;
  initialDevice?: string;
  initialGid?: string;
}): string {
  const boot = JSON.stringify({
    token: opts.token,
    device: opts.initialDevice ?? "",
    gid: opts.initialGid ?? "",
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>RDM Control Center</title>
<style>
  :root {
    --bg: #070b12;
    --bg2: #0d131f;
    --card: rgba(16, 23, 36, 0.92);
    --card-border: rgba(148, 163, 184, 0.14);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --accent: #38bdf8;
    --accent2: #818cf8;
    --green: #34d399;
    --amber: #fbbf24;
    --red: #f87171;
    --btn: rgba(255, 255, 255, 0.06);
    --btn-hover: rgba(255, 255, 255, 0.12);
    --radius: 16px;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    background:
      radial-gradient(90% 55% at 15% -10%, rgba(56, 189, 248, 0.15), transparent 60%),
      radial-gradient(80% 50% at 90% 0%, rgba(129, 140, 248, 0.12), transparent 55%),
      var(--bg);
    color: var(--text);
    padding: 0 0 calc(28px + env(safe-area-inset-bottom));
    min-height: 100vh;
  }
  .topbar {
    position: sticky; top: 0; z-index: 30;
    background: rgba(7, 11, 18, 0.86);
    backdrop-filter: blur(14px);
    border-bottom: 1px solid var(--card-border);
    padding: 11px 14px;
  }
  .topbar-inner { max-width: 920px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .brand { display: flex; align-items: center; gap: 9px; font-weight: 800; font-size: 1.02rem; letter-spacing: -0.02em; }
  .brand-badge {
    width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center;
    background: linear-gradient(135deg, #0ea5e9, #6366f1); font-size: 0.95rem;
    box-shadow: 0 4px 14px rgba(14, 165, 233, 0.35);
  }
  .top-right { display: flex; align-items: center; gap: 8px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 0.75rem; font-weight: 700; padding: 5px 10px; border-radius: 999px;
    background: rgba(52, 211, 153, 0.12); color: var(--green); border: 1px solid rgba(52, 211, 153, 0.28);
  }
  .pill.offline { background: rgba(251, 191, 36, 0.12); color: var(--amber); border-color: rgba(251, 191, 36, 0.28); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }

  .wrap { max-width: 920px; margin: 0 auto; padding: 14px; }

  .chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 10px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chip {
    display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border-radius: 999px;
    background: var(--card); border: 1px solid var(--card-border); color: var(--muted);
    font-size: 0.8rem; font-weight: 600; cursor: pointer; white-space: nowrap; transition: all 0.15s;
  }
  .chip.active { color: #fff; border-color: var(--accent); background: rgba(56, 189, 248, 0.15); box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.25); }

  .nav {
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;
    background: var(--bg2); border: 1px solid var(--card-border); border-radius: 14px; padding: 5px;
    margin-bottom: 14px;
  }
  .nav-btn {
    border: 0; background: transparent; color: var(--muted); border-radius: 10px;
    padding: 9px 6px; font-size: 0.8rem; font-weight: 700; cursor: pointer;
    display: flex; align-items: center; justify-content: center; gap: 5px; transition: all 0.15s;
  }
  .nav-btn.active { background: linear-gradient(135deg, rgba(14,165,233,0.22), rgba(99,102,241,0.22)); color: #fff; border: 1px solid rgba(56, 189, 248, 0.35); }
  .view { display: none; }
  .view.active { display: block; animation: fadeIn 0.16s ease-out; }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }

  .card {
    background: var(--card); border: 1px solid var(--card-border); border-radius: var(--radius);
    padding: 15px; margin-bottom: 12px; backdrop-filter: blur(12px);
  }
  .card-title { font-size: 0.92rem; font-weight: 750; margin: 0 0 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .hero-grid { display: grid; grid-template-columns: 1fr auto; gap: 12px; align-items: center; }
  .speed-val { font-size: 1.75rem; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .speed-sub { font-size: 0.8rem; color: var(--muted); margin-top: 3px; font-variant-numeric: tabular-nums; }
  .spark { width: 150px; height: 46px; display: block; }

  .input-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .input, input[type="text"], input[type="url"], input[type="password"], select {
    flex: 1; min-width: 140px; background: rgba(7, 11, 18, 0.82); border: 1px solid var(--card-border);
    color: var(--text); border-radius: 10px; padding: 9px 12px; font-size: 0.86rem; outline: none;
  }
  .input:focus, input:focus, select:focus { border-color: var(--accent); }
  .btn {
    border: 1px solid var(--card-border); background: var(--btn); color: var(--text);
    border-radius: 10px; padding: 8px 12px; font-size: 0.8rem; font-weight: 650;
    cursor: pointer; transition: background 0.15s, transform 0.08s; white-space: nowrap;
  }
  .btn:active { transform: scale(0.97); }
  .btn:hover { background: var(--btn-hover); }
  .btn.primary { background: linear-gradient(135deg, #0ea5e9, #6366f1); border: 0; color: #fff; }
  .btn.danger { color: var(--red); border-color: rgba(248, 113, 113, 0.28); }
  .btn.warn { color: var(--amber); border-color: rgba(251, 191, 36, 0.28); }
  .btn.ok { color: var(--green); border-color: rgba(52, 211, 153, 0.28); }
  .btn.sm { padding: 6px 9px; font-size: 0.76rem; border-radius: 8px; }

  .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
  .tabs { display: flex; gap: 5px; flex-wrap: wrap; }
  .tab {
    padding: 6px 10px; border-radius: 8px; font-size: 0.78rem; font-weight: 650;
    color: var(--muted); background: transparent; border: 1px solid transparent; cursor: pointer;
  }
  .tab.active { color: var(--text); background: var(--btn); border-color: var(--card-border); }

  .cards { display: flex; flex-direction: column; gap: 10px; }
  .task {
    background: var(--card); border: 1px solid var(--card-border); border-radius: 15px;
    padding: 13px 14px; transition: border-color 0.2s;
  }
  .task.highlight { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.35); }
  .task-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .task-name { font-weight: 650; font-size: 0.92rem; word-break: break-word; line-height: 1.35; }
  .badge {
    font-size: 0.7rem; font-weight: 750; padding: 3px 8px; border-radius: 999px; white-space: nowrap;
    text-transform: uppercase; letter-spacing: 0.04em;
  }
  .b-active { background: rgba(56, 189, 248, 0.16); color: var(--accent); }
  .b-waiting { background: rgba(129, 140, 248, 0.16); color: var(--accent2); }
  .b-paused { background: rgba(251, 191, 36, 0.16); color: var(--amber); }
  .b-complete { background: rgba(52, 211, 153, 0.16); color: var(--green); }
  .b-error, .b-removed { background: rgba(248, 113, 113, 0.16); color: var(--red); }

  .bar-track { position: relative; height: 9px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden; margin: 10px 0 8px; }
  .bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--accent), var(--accent2)); transition: width 0.7s cubic-bezier(0.22, 1, 0.36, 1); }
  .bar-fill.complete { background: linear-gradient(90deg, #10b981, #34d399); }
  .bar-fill.paused { background: linear-gradient(90deg, #d97706, #fbbf24); }
  .bar-fill.error { background: #ef4444; }
  .bar-fill.active::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent);
    animation: shimmer 1.6s infinite;
  }
  @keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
  .meta { display: flex; flex-wrap: wrap; gap: 7px 14px; font-size: 0.78rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .meta b { color: var(--text); font-weight: 600; }
  .task-btns { display: flex; gap: 7px; flex-wrap: wrap; margin-top: 10px; }

  /* Terminal */
  .term-box {
    background: #04070d; border: 1px solid rgba(56, 189, 248, 0.22); border-radius: 13px;
    padding: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.8rem; line-height: 1.45; min-height: 240px; max-height: 430px; overflow: auto;
    white-space: pre-wrap; word-break: break-word; color: #dbeafe;
  }
  .term-entry { margin-bottom: 12px; border-bottom: 1px dashed rgba(148, 163, 184, 0.16); padding-bottom: 10px; }
  .term-prompt { color: #34d399; font-weight: 700; }
  .term-err { color: #fca5a5; }
  .term-meta { color: #64748b; font-size: 0.73rem; margin-top: 4px; }
  .preset-row { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }

  /* Grid & Lists */
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .kv-row { display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px solid rgba(148,163,184,0.09); font-size: 0.82rem; }
  .kv-row:last-child { border-bottom: 0; }
  .kv-k { color: var(--muted); }
  .kv-v { font-weight: 600; text-align: right; word-break: break-word; }

  .file-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    padding: 10px 0; border-bottom: 1px solid rgba(148,163,184,0.1);
  }
  .file-row:last-child { border-bottom: 0; }
  .file-name { font-size: 0.85rem; font-weight: 600; word-break: break-all; }
  .file-sub { font-size: 0.75rem; color: var(--muted); margin-top: 2px; }

  .out-pre {
    background: #04070d; border: 1px solid var(--card-border); border-radius: 10px; padding: 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.76rem;
    max-height: 250px; overflow: auto; white-space: pre-wrap; word-break: break-word; margin-top: 10px;
  }

  .empty { text-align: center; padding: 34px 16px; color: var(--muted); background: var(--card); border: 1px dashed var(--card-border); border-radius: 15px; font-size: 0.88rem; }
  .toast {
    position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom)); transform: translateX(-50%);
    background: #1e293b; color: #fff; border: 1px solid rgba(255,255,255,0.18);
    padding: 9px 15px; border-radius: 10px; font-size: 0.82rem; font-weight: 650;
    opacity: 0; pointer-events: none; transition: opacity 0.2s; z-index: 80; max-width: 92vw;
  }
  .toast.show { opacity: 1; }
  .modal-bg {
    position: fixed; inset: 0; background: rgba(0,0,0,0.68); backdrop-filter: blur(5px);
    display: none; align-items: center; justify-content: center; padding: 16px; z-index: 70;
  }
  .modal-bg.open { display: flex; }
  .modal { width: 100%; max-width: 430px; background: #121a2a; border: 1px solid var(--card-border); border-radius: 15px; padding: 16px; }
  .modal h3 { margin: 0 0 8px; font-size: 1rem; }
  .modal-row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
</style>
</head>
<body>
<div class="topbar">
  <div class="topbar-inner">
    <div class="brand"><span class="brand-badge">⚡</span><span>RDM Control Center</span></div>
    <div class="top-right">
      <button class="btn sm" onclick="fetchState()">↻ Sync</button>
      <div id="connPill" class="pill offline"><span class="dot"></span><span id="connText">Connecting…</span></div>
    </div>
  </div>
</div>

<div class="wrap">
  <div id="deviceChips" class="chips"></div>

  <div class="nav" id="mainNav">
    <button class="nav-btn active" data-view="downloads">📥 Downloads</button>
    <button class="nav-btn" data-view="terminal">💻 Termux</button>
    <button class="nav-btn" data-view="files">🗂 Files</button>
    <button class="nav-btn" data-view="device">📱 Device</button>
  </div>

  <!-- VIEW 1: DOWNLOADS -->
  <section id="view-downloads" class="view active">
    <div class="card">
      <div class="hero-grid">
        <div>
          <div id="globalSpeed" class="speed-val">0 B/s</div>
          <div id="globalSub" class="speed-sub">0 active · 0 queued · -- free</div>
        </div>
        <svg id="spark" class="spark" viewBox="0 0 150 46" preserveAspectRatio="none"></svg>
      </div>
      <form id="addForm" class="input-row" style="margin-top:12px;">
        <input id="addUrl" type="url" placeholder="Paste download URL (HTTP/HTTPS/Magnet/Drive)…" required>
        <input id="addName" type="text" placeholder="Optional filename" style="max-width:175px;">
        <button class="btn primary" type="submit">+ Queue</button>
      </form>
    </div>

    <div class="toolbar">
      <div id="filterTabs" class="tabs">
        <button class="tab active" data-filter="open">Active &amp; Paused</button>
        <button class="tab" data-filter="all">All</button>
        <button class="tab" data-filter="done">Completed</button>
        <button class="tab" data-filter="error">Failed</button>
      </div>
      <div class="input-row" style="flex:0 0 auto;">
        <button class="btn sm" onclick="batchAction('pause_all')">⏸ Pause All</button>
        <button class="btn sm" onclick="batchAction('resume_all')">▶ Resume All</button>
        <button class="btn sm" onclick="runDeviceTool('aria2_save')">💾 Save</button>
      </div>
    </div>

    <div id="cards" class="cards"></div>
  </section>

  <!-- VIEW 2: TERMUX SHELL -->
  <section id="view-terminal" class="view">
    <div class="card">
      <div class="card-title">
        <span>💻 Remote Termux Shell (<code id="termDevLabel">--</code>)</span>
        <div class="input-row" style="flex:0 0 auto;">
          <button class="btn sm" onclick="copyLastTerm()">📋 Copy</button>
          <button class="btn sm" onclick="clearTerm()">🧹 Clear</button>
        </div>
      </div>
      <div class="preset-row">
        <button class="btn sm" onclick="runPreset('pgrep -af \"aria2c|main.py|crond\"')">Processes</button>
        <button class="btn sm" onclick="runPreset('df -h')">Disk (df -h)</button>
        <button class="btn sm" onclick="runPreset('free -h')">RAM (free -h)</button>
        <button class="btn sm" onclick="runPreset('git status -sb && git log -n 3 --oneline')">Git Status</button>
        <button class="btn sm" onclick="runPreset('tail -n 25 ~/remote-download-manager/logs/bot.log')">Bot Log</button>
        <button class="btn sm" onclick="runPreset('ls -la')">ls -la</button>
      </div>
      <div id="termOutput" class="term-box"><div style="color:var(--muted);">Ready. Run any Termux / bash command on your phone remotely.</div></div>
      <form id="termForm" class="input-row" style="margin-top:10px;">
        <input id="termInput" type="text" placeholder="Enter command (e.g. pkg list-installed, ls -la, python --version)…" autocomplete="off" style="font-family:ui-monospace,monospace;">
        <button id="termRunBtn" class="btn primary" type="submit">▶ Run</button>
      </form>
    </div>
  </section>

  <!-- VIEW 3: FILES & STORAGE -->
  <section id="view-files" class="view">
    <div class="card">
      <div class="card-title">
        <span>🗂 Storage Explorer</span>
        <div class="input-row" style="flex:0 0 auto;">
          <button class="btn sm" onclick="createFolderPrompt()">📁 + Folder</button>
          <button class="btn sm warn" onclick="loadOrphans()">🩹 Orphans</button>
          <button class="btn sm primary" onclick="loadFiles(0)">↻ Refresh</button>
        </div>
      </div>
      <div id="storageStats" class="file-sub" style="margin-bottom:10px;">Tap Refresh to scan download folder.</div>
      <div class="input-row" style="margin-bottom:10px;">
        <input id="fileSearch" type="text" placeholder="Search filename…" onkeydown="if(event.key==='Enter'){event.preventDefault();searchFiles();}">
        <button class="btn sm" onclick="searchFiles()">🔎 Search</button>
        <select id="fileSort" style="max-width:130px;" onchange="loadFiles(0)">
          <option value="size">Sort: Size</option>
          <option value="date">Sort: Date</option>
          <option value="name">Sort: Name</option>
        </select>
      </div>
      <div id="filesList"><div class="empty">Open this tab or tap Refresh to browse files.</div></div>
      <div id="filesPager" class="toolbar" style="margin-top:10px;margin-bottom:0;"></div>
    </div>
  </section>

  <!-- VIEW 4: DEVICE & NETWORK -->
  <section id="view-device" class="view">
    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>🧠 System &amp; Battery</span>
          <button class="btn sm primary" onclick="loadDeviceHealth()">↻ Refresh</button>
        </div>
        <div id="healthBody" class="file-sub">Tap Refresh to load CPU, RAM, and Battery telemetry.</div>
        <div class="input-row" style="margin-top:12px;">
          <button class="btn sm ok" onclick="runDeviceTool('wakelock',{enabled:true})">🔒 WakeLock ON</button>
          <button class="btn sm" onclick="runDeviceTool('wakelock',{enabled:false})">🔓 WakeLock OFF</button>
          <button class="btn sm" onclick="runDeviceTool('locate')">📍 Locate</button>
          <button class="btn sm primary" onclick="updateSelectedDevice()">🔄 Update Code</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>📶 Wi-Fi &amp; Network</span>
          <button class="btn sm primary" onclick="runSpeedtest()">⚡ Speedtest</button>
        </div>
        <div class="input-row">
          <button class="btn sm" onclick="loadWifiInfo()">📶 Wi-Fi Info</button>
          <button class="btn sm" onclick="scanWifi()">📡 Scan Wi-Fi</button>
          <button class="btn sm" onclick="loadIpInfo()">🌐 IP &amp; SSH</button>
          <button class="btn sm" onclick="runPing()">🏓 Ping</button>
        </div>
        <div id="netOutput" class="out-pre" style="display:none;"></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>🧾 Live Logs &amp; SSH</span>
          <div class="input-row" style="flex:0 0 auto;">
            <button class="btn sm" onclick="runDeviceTool('ssh_ctrl',{action:'start'})">🔑 Start SSH</button>
            <button class="btn sm danger" onclick="runDeviceTool('ssh_ctrl',{action:'stop'})">🛑 Stop SSH</button>
          </div>
        </div>
        <div class="input-row">
          <button class="btn sm" onclick="loadLogs('bot')">bot.log</button>
          <button class="btn sm" onclick="loadLogs('aria2')">aria2.log</button>
          <button class="btn sm" onclick="loadLogs('supervisor')">supervisor.log</button>
          <button class="btn sm" onclick="loadProcs()">⚙ Procs</button>
        </div>
        <pre id="logsOutput" class="out-pre" style="display:none;"></pre>
      </div>

      <div class="card">
        <div class="card-title">
          <span>⏰ Scheduler &amp; Clipboard</span>
          <button class="btn sm" onclick="loadSchedules()">↻ Refresh</button>
        </div>
        <form id="schedForm" class="input-row" style="margin-bottom:8px;">
          <input id="schedWhen" type="text" placeholder="When (30m / 23:30)" style="max-width:140px;" required>
          <input id="schedUrl" type="url" placeholder="https://..." required>
          <button class="btn sm primary" type="submit">+ Schedule</button>
        </form>
        <div id="schedList" class="file-sub">No scheduled jobs loaded.</div>
        <div class="input-row" style="margin-top:10px;">
          <input id="clipInput" type="text" placeholder="Text for device clipboard…">
          <button class="btn sm" onclick="readClip()">📋 Read</button>
          <button class="btn sm" onclick="writeClip()">📝 Write</button>
        </div>
      </div>
    </div>
  </section>
</div>

<div id="toast" class="toast"></div>

<div id="modalBg" class="modal-bg">
  <div class="modal">
    <h3 id="modalTitle">Update Source Link</h3>
    <div id="modalSub" style="font-size:0.8rem;color:var(--muted);word-break:break-all;margin-bottom:8px;"></div>
    <input id="modalInput" type="text" placeholder="https://...">
    <div class="modal-row">
      <button class="btn" onclick="closeModal()">Cancel</button>
      <button id="modalSubmitBtn" class="btn primary" onclick="submitModal()">Save</button>
    </div>
  </div>
</div>

<script>
const BOOT = ${boot};
let state = { devices: [], snapshots: {} };
let selectedDevice = BOOT.device || "";
let activeFilter = "open";
let activeView = "downloads";
let speedHistory = new Array(28).fill(0);
let ws = null;
let modalCfg = null;
let termHistory = [];
let termHistIdx = -1;
let lastTermText = "";
let filesLoadedOnce = false;

function esc(s) {
  return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function fmtBytes(n) {
  if (!n || n <= 0) return "0 B";
  const u = ["B","KB","MB","GB","TB"];
  let v = Number(n), i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return i === 0 ? Math.round(v) + " " + u[i] : v.toFixed(2) + " " + u[i];
}
function fmtEta(sec) {
  if (sec == null || sec < 0) return "--";
  if (sec < 60) return sec + "s";
  const m = Math.floor(sec / 60), s = sec % 60, h = Math.floor(m / 60), rm = m % 60;
  return h > 0 ? h + "h " + String(rm).padStart(2,"0") + "m" : rm + "m " + String(s).padStart(2,"0") + "s";
}
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastT);
  window.__toastT = setTimeout(() => el.classList.remove("show"), 2700);
}

function targetDevice() {
  if (selectedDevice) return selectedDevice;
  const online = (state.devices || []).find(d => d.online);
  return online ? online.device_id : "";
}

async function apiAction(body) {
  const resp = await fetch("/api/live/action?t=" + encodeURIComponent(BOOT.token), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!data.ok && !data.data) throw new Error(data.error || "Action failed");
  return data;
}

async function execTool(tool, args = {}) {
  const dev = targetDevice();
  if (!dev) throw new Error("No online device");
  const res = await apiAction({ action: "exec_tool", device_id: dev, tool, args });
  return res.data || res;
}

document.getElementById("mainNav").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-btn");
  if (!btn) return;
  activeView = btn.dataset.view;
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b === btn));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + activeView));
  if (activeView === "files" && !filesLoadedOnce) {
    filesLoadedOnce = true;
    loadFiles(0);
  }
  if (activeView === "device") {
    loadDeviceHealth();
    loadSchedules();
  }
});

function drawSpark() {
  const svg = document.getElementById("spark");
  const max = Math.max(1024, ...speedHistory);
  const w = 150, h = 46, step = w / (speedHistory.length - 1);
  const pts = speedHistory.map((v, i) => {
    const x = (i * step).toFixed(1);
    const y = (h - 4 - ((v / max) * (h - 8))).toFixed(1);
    return x + "," + y;
  }).join(" ");
  const area = "0," + h + " " + pts + " " + w + "," + h;
  svg.innerHTML =
    '<defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/></linearGradient></defs>' +
    '<polygon points="' + area + '" fill="url(#sg)"/>' +
    '<polyline points="' + pts + '" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
}

function render() {
  const devices = state.devices || [];
  if (selectedDevice && !devices.some(d => d.device_id === selectedDevice)) selectedDevice = "";

  const chipsEl = document.getElementById("deviceChips");
  const allChip = '<button class="chip ' + (selectedDevice === "" ? "active" : "") + '" onclick="pickDevice(\\'\\')">🌐 All (' + devices.filter(d => d.online).length + '/' + devices.length + ' online)</button>';
  chipsEl.innerHTML = allChip + devices.map(d => {
    const dot = d.online ? "🟢" : "🔴";
    const active = selectedDevice === d.device_id ? "active" : "";
    return '<button class="chip ' + active + '" onclick="pickDevice(\\'' + esc(d.device_id) + '\\')">' + dot + ' ' + esc(d.name) + ' · ' + fmtBytes(d.free_bytes) + '</button>';
  }).join("");

  document.getElementById("termDevLabel").textContent = targetDevice() || "offline";

  const scopedDevs = selectedDevice ? devices.filter(d => d.device_id === selectedDevice) : devices.filter(d => d.online);
  const totalSpeed = scopedDevs.reduce((a, d) => a + Number(d.download_speed || 0), 0);
  const totalActive = scopedDevs.reduce((a, d) => a + Number(d.num_active || 0), 0);
  const totalWait = scopedDevs.reduce((a, d) => a + Number(d.num_waiting || 0), 0);
  const totalFree = scopedDevs.reduce((a, d) => a + Number(d.free_bytes || 0), 0);

  document.getElementById("globalSpeed").textContent = fmtBytes(totalSpeed) + "/s";
  document.getElementById("globalSub").textContent = totalActive + " active · " + totalWait + " queued · " + fmtBytes(totalFree) + " free";
  speedHistory.push(totalSpeed);
  if (speedHistory.length > 28) speedHistory.shift();
  drawSpark();

  const tasks = [];
  for (const d of devices) {
    if (selectedDevice && d.device_id !== selectedDevice) continue;
    const snap = (state.snapshots && state.snapshots[d.device_id]) || [];
    for (const t of snap) tasks.push({ device: d, task: t });
  }

  const filtered = tasks.filter(({ task }) => {
    if (activeFilter === "open") return task.status === "active" || task.status === "waiting" || task.status === "paused";
    if (activeFilter === "done") return task.status === "complete";
    if (activeFilter === "error") return task.status === "error" || task.status === "removed";
    return true;
  });

  const order = { active: 0, waiting: 1, paused: 2, error: 3, complete: 4, removed: 5 };
  filtered.sort((a, b) => (order[a.task.status] ?? 9) - (order[b.task.status] ?? 9));

  const cardsEl = document.getElementById("cards");
  if (filtered.length === 0) {
    cardsEl.innerHTML = '<div class="empty">No downloads in this view. Paste a URL above to start downloading.</div>';
    return;
  }

  cardsEl.innerHTML = filtered.map(({ device, task }) => {
    const pct = task.total_length > 0
      ? Math.min(100, Math.max(0, (task.completed_length / task.total_length) * 100))
      : (task.status === "complete" ? 100 : 0);
    const eta = (task.status === "active" && task.download_speed > 0 && task.total_length > 0)
      ? fmtEta(Math.floor(Math.max(0, task.total_length - task.completed_length) / task.download_speed))
      : "--";
    const hi = (BOOT.gid && BOOT.gid === task.gid) ? "highlight" : "";
    const devLabel = esc(device.device_id);
    const gid = esc(task.gid);

    let btns = "";
    if (task.status === "active" || task.status === "waiting") {
      btns =
        '<button class="btn sm" onclick="taskOp(\\'pause\\',\\'' + devLabel + '\\',\\'' + gid + '\\')">⏸ Pause</button>' +
        '<button class="btn sm" onclick="openUpdateLink(\\'' + devLabel + '\\',\\'' + gid + '\\',\\'' + esc(task.filename) + '\\')">🔗 Link</button>' +
        '<button class="btn sm warn" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',false)">🛑 Stop</button>' +
        '<button class="btn sm danger" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',true)">🗑 Delete</button>';
    } else if (task.status === "paused") {
      btns =
        '<button class="btn sm primary" onclick="taskOp(\\'resume\\',\\'' + devLabel + '\\',\\'' + gid + '\\')">▶ Resume</button>' +
        '<button class="btn sm" onclick="openUpdateLink(\\'' + devLabel + '\\',\\'' + gid + '\\',\\'' + esc(task.filename) + '\\')">🔗 Link</button>' +
        '<button class="btn sm warn" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',false)">🛑 Stop</button>' +
        '<button class="btn sm danger" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',true)">🗑 Delete</button>';
    } else if (task.status === "error") {
      btns =
        '<button class="btn sm primary" onclick="openUpdateLink(\\'' + devLabel + '\\',\\'' + gid + '\\',\\'' + esc(task.filename) + '\\')">🔗 Fix Link</button>' +
        '<button class="btn sm danger" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',false)">🗑 Clear</button>';
    }

    const errHtml = task.status === "error" && task.error_message
      ? '<div style="margin-top:6px;font-size:0.78rem;color:var(--red);">⚠ ' + esc(task.error_message) + '</div>'
      : "";

    return '<div class="task ' + hi + '">' +
      '<div class="task-head">' +
        '<div class="task-name">' + esc(task.filename || ("download-" + task.gid.slice(0, 8))) + '</div>' +
        '<span class="badge b-' + esc(task.status) + '">' + esc(task.status) + '</span>' +
      '</div>' +
      '<div class="bar-track"><div class="bar-fill ' + esc(task.status) + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
      '<div class="meta">' +
        '<span><b>' + pct.toFixed(1) + '%</b></span>' +
        '<span>' + fmtBytes(task.completed_length) + ' / ' + (task.total_length > 0 ? fmtBytes(task.total_length) : "?") + '</span>' +
        (task.status === "active" ? '<span>⚡ <b>' + fmtBytes(task.download_speed) + '/s</b></span><span>⏱ ' + eta + '</span><span>🔌 ' + task.connections + '</span>' : '') +
        '<span>📱 ' + devLabel + '</span>' +
      '</div>' +
      errHtml +
      (btns ? '<div class="task-btns">' + btns + '</div>' : '') +
    '</div>';
  }).join("");
}

function pickDevice(id) {
  selectedDevice = id;
  render();
  if (activeView === "files") loadFiles(0);
  if (activeView === "device") { loadDeviceHealth(); loadSchedules(); }
}

document.getElementById("filterTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  render();
});

async function taskOp(action, deviceId, gid, deletePartial) {
  try {
    await apiAction({ action, device_id: deviceId, gid, delete_partial: !!deletePartial });
    toast(action + " sent");
    fetchState();
  } catch (err) { toast("Error: " + err.message); }
}

async function batchAction(action) {
  const dev = targetDevice();
  if (!dev) return toast("No online device");
  try {
    await apiAction({ action, device_id: dev });
    toast(action + " sent to " + dev);
    fetchState();
  } catch (err) { toast("Error: " + err.message); }
}

async function runDeviceTool(tool, args = {}) {
  try {
    const d = await execTool(tool, args);
    toast(d.ok ? (d.message || tool + " OK") : ("Error: " + (d.error || "Failed")));
    return d;
  } catch (err) { toast("Error: " + err.message); return null; }
}

async function updateSelectedDevice() {
  const dev = targetDevice();
  if (!dev) return toast("No online device");
  try {
    toast("Updating " + dev + "…");
    const res = await apiAction({ action: "self_update", device_id: dev });
    const d = res.data || {};
    toast(d.updated ? ("Updated " + dev + " — restarting!") : (d.message || "Already up to date"));
  } catch (err) { toast("Update failed: " + err.message); }
}

document.getElementById("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const urlEl = document.getElementById("addUrl");
  const nameEl = document.getElementById("addName");
  const url = urlEl.value.trim();
  const filename = nameEl.value.trim();
  const dev = targetDevice();
  if (!url) return;
  if (!dev) return toast("No online device");
  try {
    await apiAction({ action: "queue_download", device_id: dev, url, ...(filename ? { filename } : {}) });
    urlEl.value = "";
    nameEl.value = "";
    toast("Queued on " + dev);
    fetchState();
  } catch (err) { toast("Queue failed: " + err.message); }
});

/* --- Termux Shell --- */
function appendTerm(cmd, res) {
  const box = document.getElementById("termOutput");
  const entry = document.createElement("div");
  entry.className = "term-entry";
  const cwd = res.cwd || "~";
  const rc = res.returncode ?? (res.ok ? 0 : -1);
  const out = (res.stdout || "").trim();
  const err = (res.stderr || "").trim();
  const errMsg = !res.ok && !out && !err ? (res.error || "Failed") : "";
  lastTermText = [out, err, errMsg].filter(Boolean).join("\\n");
  entry.innerHTML =
    '<div><span class="term-prompt">' + esc(cwd) + '$</span> ' + esc(cmd) + '</div>' +
    (out ? '<div style="margin-top:4px;">' + esc(out) + '</div>' : '') +
    (err ? '<div class="term-err" style="margin-top:4px;">' + esc(err) + '</div>' : '') +
    (errMsg ? '<div class="term-err" style="margin-top:4px;">' + esc(errMsg) + '</div>' : '') +
    '<div class="term-meta">exit ' + esc(rc) + ' · ' + esc(res.duration_ms ?? 0) + ' ms</div>';
  box.appendChild(entry);
  box.scrollTop = box.scrollHeight;
}
async function runTermCmd(cmd) {
  const dev = targetDevice();
  if (!dev) return toast("No online device");
  const btn = document.getElementById("termRunBtn");
  btn.disabled = true;
  btn.textContent = "⏳…";
  try {
    const res = await apiAction({ action: "shell_exec", device_id: dev, command: cmd, timeout: 45 });
    appendTerm(cmd, res.data || res);
  } catch (err) {
    appendTerm(cmd, { ok: false, returncode: -1, error: err.message });
  } finally {
    btn.disabled = false;
    btn.textContent = "▶ Run";
  }
}
function runPreset(cmd) {
  document.getElementById("termInput").value = cmd;
  runTermCmd(cmd);
}
function clearTerm() {
  document.getElementById("termOutput").innerHTML = "";
  lastTermText = "";
}
async function copyLastTerm() {
  if (!lastTermText) return toast("Nothing to copy");
  try { await navigator.clipboard.writeText(lastTermText); toast("Copied output"); } catch { toast("Copy failed"); }
}
document.getElementById("termForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const inp = document.getElementById("termInput");
  const cmd = inp.value.trim();
  if (!cmd) return;
  termHistory.unshift(cmd);
  if (termHistory.length > 40) termHistory.pop();
  termHistIdx = -1;
  inp.value = "";
  runTermCmd(cmd);
});
document.getElementById("termInput").addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp") {
    e.preventDefault();
    if (termHistIdx + 1 < termHistory.length) { termHistIdx++; e.target.value = termHistory[termHistIdx]; }
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (termHistIdx > 0) { termHistIdx--; e.target.value = termHistory[termHistIdx]; }
    else { termHistIdx = -1; e.target.value = ""; }
  }
});

/* --- Storage Explorer --- */
async function loadFiles(page = 0) {
  try {
    const sortBy = document.getElementById("fileSort").value;
    const [sum, list] = await Promise.all([
      execTool("storage_summary"),
      execTool("files_list", { sort_by: sortBy, page, page_size: 10 }),
    ]);
    if (sum && sum.ok) {
      document.getElementById("storageStats").textContent =
        fmtBytes(sum.free_bytes) + " free / " + fmtBytes(sum.total_bytes) + " · " + sum.managed_files + " files (" + fmtBytes(sum.managed_bytes) + ") in " + sum.root;
    }
    renderFileItems(list.items || [], list.page || 0, list.total_pages || 1);
  } catch (err) {
    document.getElementById("filesList").innerHTML = '<div class="empty">Error: ' + esc(err.message) + '</div>';
  }
}
async function searchFiles() {
  const q = document.getElementById("fileSearch").value.trim();
  if (!q) return loadFiles(0);
  try {
    const res = await execTool("files_search", { query: q });
    renderFileItems(res.items || [], 0, 1);
  } catch (err) { toast(err.message); }
}
async function loadOrphans() {
  try {
    const res = await execTool("files_orphans");
    renderFileItems(res.items || [], 0, 1);
    toast("Found " + ((res.items || []).length) + " orphan file(s)");
  } catch (err) { toast(err.message); }
}
function renderFileItems(items, page, totalPages) {
  const box = document.getElementById("filesList");
  const pager = document.getElementById("filesPager");
  if (!items || items.length === 0) {
    box.innerHTML = '<div class="empty">No files found.</div>';
    pager.innerHTML = "";
    return;
  }
  box.innerHTML = items.map(it => {
    const icon = it.is_dir ? "📁" : "📄";
    const sizeStr = it.is_dir ? "Folder" : fmtBytes(it.size);
    const p = esc(it.rel_path);
    return '<div class="file-row">' +
      '<div style="min-width:0;flex:1;"><div class="file-name">' + icon + ' ' + p + '</div><div class="file-sub">' + sizeStr + '</div></div>' +
      '<div class="input-row" style="flex:0 0 auto;">' +
        (!it.is_dir ? '<button class="btn sm" onclick="hashFile(\\'' + p + '\\')">🔐 Hash</button>' : '') +
        '<button class="btn sm" onclick="renameFilePrompt(\\'' + p + '\\')">✏️</button>' +
        '<button class="btn sm danger" onclick="deleteFileConfirm(\\'' + p + '\\')">🗑</button>' +
      '</div>' +
    '</div>';
  }).join("");

  let pHtml = '<span class="file-sub">Page ' + (page + 1) + ' / ' + totalPages + '</span><div class="input-row" style="flex:0 0 auto;">';
  if (page > 0) pHtml += '<button class="btn sm" onclick="loadFiles(' + (page - 1) + ')">◀ Prev</button>';
  if (page + 1 < totalPages) pHtml += '<button class="btn sm" onclick="loadFiles(' + (page + 1) + ')">Next ▶</button>';
  pHtml += '</div>';
  pager.innerHTML = pHtml;
}
async function hashFile(relPath) {
  toast("Hashing " + relPath + "…");
  try {
    const d = await execTool("file_hash", { path: relPath });
    if (!d.ok) return toast(d.error || "Hash failed");
    openInfoModal("🔐 Checksums: " + relPath, "MD5: " + d.md5 + "\\nSHA-256: " + d.sha256);
  } catch (err) { toast(err.message); }
}
async function deleteFileConfirm(relPath) {
  if (!confirm("Permanently delete " + relPath + "?")) return;
  const d = await runDeviceTool("file_delete", { path: relPath });
  if (d && d.ok) loadFiles(0);
}
function renameFilePrompt(relPath) {
  openPromptModal("✏️ Rename File", relPath, relPath.split("/").pop(), async (val) => {
    const d = await runDeviceTool("file_rename", { path: relPath, new_name: val });
    if (d && d.ok) loadFiles(0);
  });
}
function createFolderPrompt() {
  openPromptModal("📁 New Folder", "Inside download directory", "Movies", async (val) => {
    const d = await runDeviceTool("file_mkdir", { path: val });
    if (d && d.ok) loadFiles(0);
  });
}

/* --- Device & Network --- */
async function loadDeviceHealth() {
  try {
    const [sys, bat] = await Promise.all([execTool("sysinfo"), execTool("battery")]);
    const used = Math.max(0, Number(sys.mem_total || 0) - Number(sys.mem_available || 0));
    const hrs = Math.floor(Number(sys.uptime_seconds || 0) / 3600);
    const mins = Math.floor((Number(sys.uptime_seconds || 0) % 3600) / 60);
    const batStr = bat.ok ? (bat.percentage + "% (" + (bat.status || "?") + ")" + (bat.temperature !== undefined ? " · " + bat.temperature + "°C" : "")) : (bat.error || "Unavailable");
    document.getElementById("healthBody").innerHTML =
      '<div class="kv-row"><span class="kv-k">OS</span><span class="kv-v">' + esc(sys.os) + ' (' + esc(sys.machine) + ')</span></div>' +
      '<div class="kv-row"><span class="kv-k">Python</span><span class="kv-v">' + esc(sys.python) + '</span></div>' +
      '<div class="kv-row"><span class="kv-k">RAM Used</span><span class="kv-v">' + fmtBytes(used) + ' / ' + fmtBytes(sys.mem_total) + '</span></div>' +
      '<div class="kv-row"><span class="kv-k">Load Avg</span><span class="kv-v">' + esc((sys.load_avg || []).join(", ")) + '</span></div>' +
      '<div class="kv-row"><span class="kv-k">Uptime</span><span class="kv-v">' + hrs + 'h ' + mins + 'm</span></div>' +
      '<div class="kv-row"><span class="kv-k">Battery</span><span class="kv-v">' + esc(batStr) + '</span></div>';
  } catch (err) {
    document.getElementById("healthBody").textContent = "Error: " + err.message;
  }
}
function showNetOut(txt) {
  const el = document.getElementById("netOutput");
  el.style.display = "block";
  el.textContent = txt;
}
async function loadWifiInfo() { try { showNetOut(JSON.stringify(await execTool("wifi_info"), null, 2)); } catch (e) { showNetOut(e.message); } }
async function scanWifi() { showNetOut("Scanning nearby Wi-Fi…"); try { showNetOut(JSON.stringify(await execTool("wifi_scan"), null, 2)); } catch (e) { showNetOut(e.message); } }
async function loadIpInfo() { try { showNetOut(JSON.stringify(await execTool("ip_info"), null, 2)); } catch (e) { showNetOut(e.message); } }
async function runPing() { showNetOut("Pinging 1.1.1.1…"); try { showNetOut(JSON.stringify(await execTool("ping", { host: "1.1.1.1" }), null, 2)); } catch (e) { showNetOut(e.message); } }
async function runSpeedtest() { showNetOut("Running Cloudflare speedtest (takes ~10s)…"); try { showNetOut(JSON.stringify(await execTool("speedtest"), null, 2)); } catch (e) { showNetOut(e.message); } }
async function loadLogs(kind) {
  const el = document.getElementById("logsOutput");
  el.style.display = "block";
  el.textContent = "Loading " + kind + ".log…";
  try {
    const d = await execTool("logs_tail", { kind, lines: 45 });
    el.textContent = d.ok ? (d.content || "(empty)") : (d.error || "Failed");
  } catch (e) { el.textContent = e.message; }
}
async function loadProcs() {
  const el = document.getElementById("logsOutput");
  el.style.display = "block";
  try {
    const d = await execTool("procs");
    el.textContent = d.ok ? ((d.processes || []).join("\\n") || "none") : (d.error || "Failed");
  } catch (e) { el.textContent = e.message; }
}
async function loadSchedules() {
  try {
    const d = await execTool("schedule_list");
    const jobs = d.jobs || [];
    const el = document.getElementById("schedList");
    if (jobs.length === 0) { el.textContent = "No scheduled jobs."; return; }
    el.innerHTML = jobs.map(j =>
      '<div class="kv-row"><span><code>' + esc(j.job_id) + '</code> ' + esc(String(j.url).slice(0, 38)) + '</span>' +
      '<button class="btn sm danger" onclick="delSchedule(\\'' + esc(j.job_id) + '\\')">✖</button></div>'
    ).join("");
  } catch {}
}
async function delSchedule(jobId) { await runDeviceTool("schedule_delete", { job_id: jobId }); loadSchedules(); }
document.getElementById("schedForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const when = document.getElementById("schedWhen").value.trim();
  const url = document.getElementById("schedUrl").value.trim();
  const d = await runDeviceTool("schedule_add", { when, url });
  if (d && d.ok) { document.getElementById("schedUrl").value = ""; loadSchedules(); }
});
async function readClip() {
  const d = await execTool("clip_get");
  if (d.ok) { document.getElementById("clipInput").value = d.text || ""; toast("Clipboard loaded"); }
  else toast(d.error || "Failed");
}
async function writeClip() {
  const text = document.getElementById("clipInput").value;
  await runDeviceTool("clip_set", { text });
}

/* --- Modals --- */
function openUpdateLink(deviceId, gid, name) {
  openPromptModal("🔗 Update Source Link", name + " (" + deviceId + ")", "", async (url) => {
    await apiAction({ action: "update_url", device_id: deviceId, gid, url });
    toast("Source link updated!");
    fetchState();
  });
}
function openPromptModal(title, sub, val, onSave) {
  modalCfg = { onSave };
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSub").textContent = sub;
  const inp = document.getElementById("modalInput");
  inp.style.display = "block";
  inp.value = val || "";
  document.getElementById("modalSubmitBtn").style.display = "inline-block";
  document.getElementById("modalBg").classList.add("open");
  inp.focus();
}
function openInfoModal(title, text) {
  modalCfg = null;
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSub").style.whiteSpace = "pre-wrap";
  document.getElementById("modalSub").textContent = text;
  document.getElementById("modalInput").style.display = "none";
  document.getElementById("modalSubmitBtn").style.display = "none";
  document.getElementById("modalBg").classList.add("open");
}
function closeModal() {
  document.getElementById("modalBg").classList.remove("open");
  modalCfg = null;
}
async function submitModal() {
  if (!modalCfg) return closeModal();
  const val = document.getElementById("modalInput").value.trim();
  if (!val) return;
  try { await modalCfg.onSave(val); closeModal(); } catch (err) { toast("Error: " + err.message); }
}

/* --- Realtime Transport --- */
async function fetchState() {
  try {
    const r = await fetch("/api/live/state?t=" + encodeURIComponent(BOOT.token));
    if (r.ok) { state = await r.json(); render(); }
  } catch {}
}
function connectWs() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = proto + "//" + location.host + "/ws/live?t=" + encodeURIComponent(BOOT.token);
  const pill = document.getElementById("connPill");
  const txt = document.getElementById("connText");
  try {
    ws = new WebSocket(url);
    ws.onopen = () => { pill.classList.remove("offline"); txt.textContent = "Live 1s"; };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.devices && msg.snapshots) { state = msg; render(); }
      } catch {}
    };
    ws.onclose = () => {
      pill.classList.add("offline");
      txt.textContent = "Reconnecting…";
      setTimeout(connectWs, 2000);
    };
    ws.onerror = () => ws.close();
  } catch { setTimeout(connectWs, 2500); }
}

fetchState();
connectWs();
setInterval(() => {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
  else fetchState();
}, 4000);
</script>
</body>
</html>`;
}

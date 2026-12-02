/** Self-contained, mobile-first Live View HTML/CSS/JS dashboard for Telegram's in-app browser. */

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
<title>Live Download View</title>
<style>
  :root {
    --bg: #090d16;
    --card: rgba(18, 25, 39, 0.88);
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
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    background: radial-gradient(120% 80% at 50% -10%, rgba(56, 189, 248, 0.16), transparent 60%), var(--bg);
    color: var(--text);
    padding: 14px 14px calc(24px + env(safe-area-inset-bottom));
    min-height: 100vh;
  }
  .wrap { max-width: 780px; margin: 0 auto; }
  .topbar {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    margin-bottom: 12px;
  }
  .brand { display: flex; align-items: center; gap: 9px; font-weight: 700; font-size: 1.08rem; letter-spacing: -0.01em; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 0.76rem; font-weight: 600; padding: 5px 10px; border-radius: 999px;
    background: rgba(52, 211, 153, 0.12); color: var(--green); border: 1px solid rgba(52, 211, 153, 0.28);
  }
  .pill.offline { background: rgba(251, 191, 36, 0.12); color: var(--amber); border-color: rgba(251, 191, 36, 0.28); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }
  .hero {
    background: var(--card); border: 1px solid var(--card-border); border-radius: 16px;
    padding: 14px 16px; backdrop-filter: blur(12px); margin-bottom: 12px;
  }
  .hero-grid { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; }
  .speed-val { font-size: 1.65rem; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .speed-sub { font-size: 0.8rem; color: var(--muted); margin-top: 2px; font-variant-numeric: tabular-nums; }
  .spark { width: 140px; height: 42px; display: block; }
  .quick-add {
    display: flex; gap: 8px; margin-top: 12px;
  }
  .quick-add input {
    flex: 1; min-width: 0; background: rgba(9, 13, 22, 0.75); border: 1px solid var(--card-border);
    color: var(--text); border-radius: 10px; padding: 9px 12px; font-size: 0.88rem; outline: none;
  }
  .quick-add input:focus { border-color: var(--accent); }
  .btn {
    border: 1px solid var(--card-border); background: var(--btn); color: var(--text);
    border-radius: 10px; padding: 8px 12px; font-size: 0.82rem; font-weight: 600;
    cursor: pointer; transition: background 0.15s, transform 0.08s; white-space: nowrap;
  }
  .btn:active { transform: scale(0.97); }
  .btn:hover { background: var(--btn-hover); }
  .btn.primary { background: linear-gradient(135deg, #0ea5e9, #6366f1); border: 0; color: #fff; }
  .btn.danger { color: var(--red); border-color: rgba(248, 113, 113, 0.25); }
  .btn.warn { color: var(--amber); border-color: rgba(251, 191, 36, 0.25); }
  .chips {
    display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; margin-bottom: 10px;
    scrollbar-width: none;
  }
  .chips::-webkit-scrollbar { display: none; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 999px;
    background: var(--card); border: 1px solid var(--card-border); color: var(--muted);
    font-size: 0.8rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  }
  .chip.active { color: #fff; border-color: var(--accent); background: rgba(56, 189, 248, 0.16); }
  .toolbar {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    margin-bottom: 10px;
  }
  .tabs { display: flex; gap: 6px; }
  .tab {
    padding: 5px 10px; border-radius: 8px; font-size: 0.78rem; font-weight: 600;
    color: var(--muted); background: transparent; border: 1px solid transparent; cursor: pointer;
  }
  .tab.active { color: var(--text); background: var(--btn); border-color: var(--card-border); }
  .dev-actions { display: flex; gap: 6px; flex-wrap: wrap; }
  .cards { display: flex; flex-direction: column; gap: 10px; }
  .task {
    background: var(--card); border: 1px solid var(--card-border); border-radius: 15px;
    padding: 13px 14px; transition: border-color 0.2s;
  }
  .task.highlight { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.35); }
  .task-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .task-name { font-weight: 650; font-size: 0.93rem; word-break: break-word; line-height: 1.3; }
  .badge {
    font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; white-space: nowrap;
    text-transform: uppercase; letter-spacing: 0.03em;
  }
  .b-active { background: rgba(56, 189, 248, 0.16); color: var(--accent); }
  .b-waiting { background: rgba(129, 140, 248, 0.16); color: var(--accent2); }
  .b-paused { background: rgba(251, 191, 36, 0.16); color: var(--amber); }
  .b-complete { background: rgba(52, 211, 153, 0.16); color: var(--green); }
  .b-error, .b-removed { background: rgba(248, 113, 113, 0.16); color: var(--red); }
  .bar-track {
    position: relative; height: 9px; border-radius: 999px; background: rgba(255, 255, 255, 0.08);
    overflow: hidden; margin: 10px 0 8px;
  }
  .bar-fill {
    height: 100%; border-radius: 999px;
    background: linear-gradient(90deg, var(--accent), var(--accent2));
    transition: width 0.75s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .bar-fill.complete { background: linear-gradient(90deg, #10b981, #34d399); }
  .bar-fill.paused { background: linear-gradient(90deg, #d97706, #fbbf24); }
  .bar-fill.error { background: #ef4444; }
  .bar-fill.active::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent);
    animation: shimmer 1.6s infinite;
  }
  @keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
  .meta {
    display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 0.79rem; color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .meta b { color: var(--text); font-weight: 600; }
  .task-btns { display: flex; gap: 7px; flex-wrap: wrap; margin-top: 10px; }
  .empty {
    text-align: center; padding: 36px 16px; color: var(--muted);
    background: var(--card); border: 1px dashed var(--card-border); border-radius: 15px;
    font-size: 0.9rem;
  }
  .toast {
    position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom)); transform: translateX(-50%);
    background: #1e293b; color: #fff; border: 1px solid rgba(255,255,255,0.16);
    padding: 9px 14px; border-radius: 10px; font-size: 0.83rem; font-weight: 600;
    opacity: 0; pointer-events: none; transition: opacity 0.2s; z-index: 50; max-width: 90vw;
  }
  .toast.show { opacity: 1; }
  .modal-bg {
    position: fixed; inset: 0; background: rgba(0,0,0,0.65); backdrop-filter: blur(4px);
    display: none; align-items: center; justify-content: center; padding: 16px; z-index: 60;
  }
  .modal-bg.open { display: flex; }
  .modal {
    width: 100%; max-width: 420px; background: #131b2b; border: 1px solid var(--card-border);
    border-radius: 14px; padding: 16px;
  }
  .modal h3 { margin: 0 0 8px; font-size: 1rem; }
  .modal input {
    width: 100%; padding: 9px 11px; border-radius: 9px; border: 1px solid var(--card-border);
    background: #090d16; color: var(--text); font-size: 0.88rem; margin: 8px 0 12px;
  }
  .modal-row { display: flex; gap: 8px; justify-content: flex-end; }
</style>
</head>
<body>
<div class="wrap">
  <div class="topbar">
    <div class="brand">⚡ Live Download View</div>
    <div id="connPill" class="pill offline"><span class="dot"></span><span id="connText">Connecting…</span></div>
  </div>

  <div class="hero">
    <div class="hero-grid">
      <div>
        <div id="globalSpeed" class="speed-val">0 B/s</div>
        <div id="globalSub" class="speed-sub">0 active · 0 queued · -- free</div>
      </div>
      <svg id="spark" class="spark" viewBox="0 0 140 42" preserveAspectRatio="none"></svg>
    </div>
    <form id="addForm" class="quick-add">
      <input id="addUrl" type="url" placeholder="Paste download URL (HTTP/HTTPS/Magnet/Drive)…" required>
      <button class="btn primary" type="submit">+ Queue</button>
    </form>
  </div>

  <div id="deviceChips" class="chips"></div>

  <div class="toolbar">
    <div id="filterTabs" class="tabs">
      <button class="tab active" data-filter="open">Active &amp; Paused</button>
      <button class="tab" data-filter="all">All</button>
      <button class="tab" data-filter="done">Completed</button>
      <button class="tab" data-filter="error">Failed</button>
    </div>
    <div class="dev-actions">
      <button class="btn" onclick="batchAction('pause_all')">⏸ Pause All</button>
      <button class="btn" onclick="batchAction('resume_all')">▶ Resume All</button>
      <button class="btn" onclick="updateSelectedDevice()">🔄 Update Device</button>
    </div>
  </div>

  <div id="cards" class="cards"></div>
</div>

<div id="toast" class="toast"></div>

<div id="modalBg" class="modal-bg">
  <div class="modal">
    <h3 id="modalTitle">Update Source Link</h3>
    <div id="modalSub" style="font-size:0.8rem;color:var(--muted);word-break:break-all;"></div>
    <input id="modalInput" type="url" placeholder="https://...">
    <div class="modal-row">
      <button class="btn" onclick="closeModal()">Cancel</button>
      <button class="btn primary" onclick="submitModal()">Save &amp; Resume</button>
    </div>
  </div>
</div>

<script>
const BOOT = ${boot};
let state = { devices: [], snapshots: {} };
let selectedDevice = BOOT.device || "";
let activeFilter = "open";
let speedHistory = new Array(28).fill(0);
let ws = null;
let modalTarget = null;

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
  window.__toastT = setTimeout(() => el.classList.remove("show"), 2600);
}

function drawSpark() {
  const svg = document.getElementById("spark");
  const max = Math.max(1024, ...speedHistory);
  const w = 140, h = 42, step = w / (speedHistory.length - 1);
  const pts = speedHistory.map((v, i) => {
    const x = (i * step).toFixed(1);
    const y = (h - 4 - ((v / max) * (h - 8))).toFixed(1);
    return x + "," + y;
  }).join(" ");
  const area = "0," + h + " " + pts + " " + w + "," + h;
  svg.innerHTML =
    '<defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/></linearGradient></defs>' +
    '<polygon points="' + area + '" fill="url(#sg)"/>' +
    '<polyline points="' + pts + '" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
}

function render() {
  const devices = state.devices || [];
  if (selectedDevice && !devices.some(d => d.device_id === selectedDevice)) {
    selectedDevice = "";
  }

  const chipsEl = document.getElementById("deviceChips");
  const allChip = '<button class="chip ' + (selectedDevice === "" ? "active" : "") + '" onclick="pickDevice(\\'\\')">🌐 All (' + devices.filter(d => d.online).length + ' online)</button>';
  chipsEl.innerHTML = allChip + devices.map(d => {
    const dot = d.online ? "🟢" : "🔴";
    const active = selectedDevice === d.device_id ? "active" : "";
    const free = fmtBytes(d.free_bytes);
    return '<button class="chip ' + active + '" onclick="pickDevice(\\'' + esc(d.device_id) + '\\')">' + dot + ' ' + esc(d.name) + ' · ' + free + '</button>';
  }).join("");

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
    for (const t of snap) {
      tasks.push({ device: d, task: t });
    }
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
        '<button class="btn" onclick="taskOp(\\'pause\\',\\'' + devLabel + '\\',\\'' + gid + '\\')">⏸ Pause</button>' +
        '<button class="btn" onclick="openModal(\\'' + devLabel + '\\',\\'' + gid + '\\',\\'' + esc(task.filename) + '\\')">🔗 Link</button>' +
        '<button class="btn warn" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',false)">🛑 Stop</button>' +
        '<button class="btn danger" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',true)">🗑 Delete</button>';
    } else if (task.status === "paused") {
      btns =
        '<button class="btn primary" onclick="taskOp(\\'resume\\',\\'' + devLabel + '\\',\\'' + gid + '\\')">▶ Resume</button>' +
        '<button class="btn" onclick="openModal(\\'' + devLabel + '\\',\\'' + gid + '\\',\\'' + esc(task.filename) + '\\')">🔗 Link</button>' +
        '<button class="btn warn" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',false)">🛑 Stop</button>' +
        '<button class="btn danger" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',true)">🗑 Delete</button>';
    } else if (task.status === "error") {
      btns =
        '<button class="btn primary" onclick="openModal(\\'' + devLabel + '\\',\\'' + gid + '\\',\\'' + esc(task.filename) + '\\')">🔗 Fix Link</button>' +
        '<button class="btn danger" onclick="taskOp(\\'cancel\\',\\'' + devLabel + '\\',\\'' + gid + '\\',false)">🗑 Clear</button>';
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

function pickDevice(id) { selectedDevice = id; render(); }

document.getElementById("filterTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  render();
});

async function apiAction(body) {
  const resp = await fetch("/api/live/action?t=" + encodeURIComponent(BOOT.token), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.error || "Action failed");
  return data;
}

function targetDeviceForBatch() {
  if (selectedDevice) return selectedDevice;
  const online = (state.devices || []).find(d => d.online);
  return online ? online.device_id : "";
}

async function taskOp(action, deviceId, gid, deletePartial) {
  try {
    await apiAction({ action, device_id: deviceId, gid, delete_partial: !!deletePartial });
    toast(action + " sent");
    fetchState();
  } catch (err) { toast("Error: " + err.message); }
}

async function batchAction(action) {
  const dev = targetDeviceForBatch();
  if (!dev) return toast("No online device");
  try {
    await apiAction({ action, device_id: dev });
    toast(action + " sent to " + dev);
    fetchState();
  } catch (err) { toast("Error: " + err.message); }
}

async function updateSelectedDevice() {
  const dev = targetDeviceForBatch();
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
  const input = document.getElementById("addUrl");
  const url = input.value.trim();
  const dev = targetDeviceForBatch();
  if (!url) return;
  if (!dev) return toast("No online device");
  try {
    await apiAction({ action: "queue_download", device_id: dev, url });
    input.value = "";
    toast("Queued on " + dev);
    fetchState();
  } catch (err) { toast("Queue failed: " + err.message); }
});

function openModal(deviceId, gid, name) {
  modalTarget = { deviceId, gid };
  document.getElementById("modalSub").textContent = name + " (" + deviceId + ")";
  document.getElementById("modalInput").value = "";
  document.getElementById("modalBg").classList.add("open");
  document.getElementById("modalInput").focus();
}
function closeModal() {
  document.getElementById("modalBg").classList.remove("open");
  modalTarget = null;
}
async function submitModal() {
  if (!modalTarget) return;
  const url = document.getElementById("modalInput").value.trim();
  if (!url) return;
  try {
    await apiAction({ action: "update_url", device_id: modalTarget.deviceId, gid: modalTarget.gid, url });
    closeModal();
    toast("Source link updated!");
    fetchState();
  } catch (err) { toast("Error: " + err.message); }
}

async function fetchState() {
  try {
    const r = await fetch("/api/live/state?t=" + encodeURIComponent(BOOT.token));
    if (r.ok) {
      state = await r.json();
      render();
    }
  } catch {}
}

function connectWs() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = proto + "//" + location.host + "/ws/live?t=" + encodeURIComponent(BOOT.token);
  const pill = document.getElementById("connPill");
  const txt = document.getElementById("connText");
  try {
    ws = new WebSocket(url);
    ws.onopen = () => {
      pill.classList.remove("offline");
      txt.textContent = "Live 1s";
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.devices && msg.snapshots) {
          state = msg;
          render();
        }
      } catch {}
    };
    ws.onclose = () => {
      pill.classList.add("offline");
      txt.textContent = "Reconnecting…";
      setTimeout(connectWs, 2000);
    };
    ws.onerror = () => ws.close();
  } catch {
    setTimeout(connectWs, 2500);
  }
}

fetchState();
connectWs();
setInterval(() => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send('{"type":"ping"}');
  } else {
    fetchState();
  }
}, 4000);
</script>
</body>
</html>`;
}

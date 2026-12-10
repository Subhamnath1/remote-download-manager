/** Complete RDM Nexus v5 Control Center Web UI (HTML + CSS + JS) with zero-shake fleet telemetry, keyed task diffing, 95+ UI upgrades, and 70+ feature upgrades. */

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

  return `<!DOCTYPE html>
<html lang="en" data-theme="obsidian" data-density="comfortable" data-motion="fluid" data-radius="rounded" data-glass="on" data-grid="on">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#06090f" />
<title>RDM Control Center · Nexus v5</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/css/xterm.min.css" />
<script src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.min.js"></script>
<style>
  :root {
    --font-sans: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
    --ui-scale: 1;
    --t-fast: 120ms;
    --t-med: 200ms;
    --ease: cubic-bezier(0.22, 1, 0.36, 1);

    --bg: #06090f;
    --bg-grid: rgba(34, 211, 238, 0.04);
    --bg-elev: #0b101b;
    --surface: #101726;
    --surface-2: #162033;
    --surface-hover: #1b2840;
    --border: rgba(148, 163, 184, 0.14);
    --border-strong: rgba(34, 211, 238, 0.38);

    --text: #f1f5f9;
    --text-2: #cbd5e1;
    --muted: #64748b;

    --accent: #22d3ee;
    --accent-2: #3b82f6;
    --accent-soft: rgba(34, 211, 238, 0.12);
    --green: #10b981;
    --green-soft: rgba(16, 185, 129, 0.14);
    --amber: #f59e0b;
    --amber-soft: rgba(245, 158, 11, 0.14);
    --red: #ef4444;
    --red-soft: rgba(239, 68, 68, 0.14);
    --purple: #a855f7;
    --radius: 14px;
    --shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
    --blur: blur(12px);
  }

  [data-theme="emerald"] {
    --bg: #040a07; --bg-elev: #08130d; --surface: #0d1d14; --surface-2: #12281c; --surface-hover: #173324;
    --accent: #10b981; --accent-2: #06b6d4; --accent-soft: rgba(16, 185, 129, 0.14); --border-strong: rgba(16, 185, 129, 0.4);
  }
  [data-theme="amber"] {
    --bg: #0a0805; --bg-elev: #13100a; --surface: #1b160e; --surface-2: #241d12; --surface-hover: #2e2517;
    --accent: #f59e0b; --accent-2: #f97316; --accent-soft: rgba(245, 158, 11, 0.14); --border-strong: rgba(245, 158, 11, 0.4);
  }
  [data-theme="violet"] {
    --bg: #080610; --bg-elev: #100c1e; --surface: #17122b; --surface-2: #20193a; --surface-hover: #29204a;
    --accent: #a855f7; --accent-2: #ec4899; --accent-soft: rgba(168, 85, 247, 0.14); --border-strong: rgba(168, 85, 247, 0.4);
  }
  [data-theme="rose"] {
    --bg: #0c0609; --bg-elev: #160a10; --surface: #210f18; --surface-2: #2c1420; --surface-hover: #381a29;
    --accent: #f43f5e; --accent-2: #fb7185; --accent-soft: rgba(244, 63, 94, 0.14); --border-strong: rgba(244, 63, 94, 0.4);
  }
  [data-theme="ocean"] {
    --bg: #040914; --bg-elev: #071124; --surface: #0b1933; --surface-2: #102344; --surface-hover: #152d57;
    --accent: #38bdf8; --accent-2: #6366f1; --accent-soft: rgba(56, 189, 248, 0.14); --border-strong: rgba(56, 189, 248, 0.42);
  }
  [data-theme="oled"] {
    --bg: #000000; --bg-elev: #050505; --surface: #0a0a0a; --surface-2: #121212; --surface-hover: #1a1a1a;
    --border: rgba(255, 255, 255, 0.14);
  }
  [data-theme="arctic"] {
    --bg: #f1f5f9; --bg-grid: rgba(15, 23, 42, 0.045); --bg-elev: #ffffff; --surface: #ffffff; --surface-2: #f8fafc; --surface-hover: #e2e8f0;
    --border: rgba(15, 23, 42, 0.12); --border-strong: rgba(14, 165, 233, 0.45);
    --text: #0f172a; --text-2: #334155; --muted: #64748b;
    --accent: #0284c7; --accent-2: #2563eb; --accent-soft: rgba(2, 132, 199, 0.1);
    --shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
  }

  [data-density="cozy"] .card, [data-density="cozy"] .kpi, [data-density="cozy"] .task { padding: 12px 14px; }
  [data-density="compact"] { --radius: 10px; }
  [data-density="compact"] .card, [data-density="compact"] .kpi, [data-density="compact"] .task { padding: 10px 12px; }
  [data-density="ultra"] { --radius: 8px; }
  [data-density="ultra"] .card, [data-density="ultra"] .kpi, [data-density="ultra"] .task { padding: 7px 10px; }

  [data-radius="sharp"] { --radius: 4px; }
  [data-radius="pill"] { --radius: 20px; }
  [data-glass="off"] { --blur: none; }
  [data-grid="off"] body { background-image: none; }

  [data-motion="snappy"] { --t-fast: 60ms; --t-med: 100ms; }
  [data-motion="reduced"], [data-motion="reduced"] * {
    --t-fast: 0ms !important; --t-med: 0ms !important;
    animation: none !important; transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { font-size: calc(15px * var(--ui-scale)); }
  body {
    font-family: var(--font-sans);
    background-color: var(--bg);
    background-image: radial-gradient(var(--bg-grid) 1px, transparent 1px);
    background-size: 22px 22px;
    color: var(--text);
    min-height: 100vh;
    overflow-x: hidden;
    -webkit-font-smoothing: antialiased;
  }
  code, pre, .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .num { font-variant-numeric: tabular-nums; }

  /* App Shell */
  .shell { display: grid; grid-template-columns: 248px 1fr; min-height: 100vh; }
  .shell.collapsed { grid-template-columns: 74px 1fr; }
  .shell.collapsed .brand-text, .shell.collapsed .nav-label, .shell.collapsed .nav-badge, .shell.collapsed .side-footer .kbd { display: none; }
  .shell.collapsed .nav-item { justify-content: center; padding: 10px 6px; }
  .sidebar {
    position: sticky; top: 0; height: 100vh;
    background: var(--bg-elev); border-right: 1px solid var(--border);
    padding: 14px 12px; display: flex; flex-direction: column; gap: 10px; z-index: 30;
    overflow-y: auto;
  }
  .brand {
    display: flex; align-items: center; gap: 10px; padding: 8px 10px;
    border-radius: 12px; background: var(--surface); border: 1px solid var(--border);
  }
  .brand-logo {
    width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    display: grid; place-items: center; font-weight: 800; color: #030712; font-size: 0.95rem;
  }
  .brand-title { font-weight: 800; font-size: 0.92rem; letter-spacing: -0.02em; }
  .brand-sub { font-size: 0.68rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }

  .side-nav { display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .nav-item {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    width: 100%; padding: 9px 11px; border-radius: 10px;
    border: 1px solid transparent; background: transparent; color: var(--text-2);
    font-family: var(--font-sans); font-size: 0.84rem; font-weight: 600;
    cursor: pointer; text-align: left;
    transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
  }
  .nav-item:hover { background: var(--surface); color: var(--text); }
  .nav-item.active {
    background: var(--accent-soft); border-color: var(--border-strong); color: var(--accent);
  }
  .nav-badge {
    font-size: 0.68rem; padding: 1px 7px; border-radius: 999px;
    background: var(--surface-2); color: var(--muted); font-family: var(--font-mono);
  }
  .nav-item.active .nav-badge { background: var(--accent); color: #030712; font-weight: 700; }

  .side-footer { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px solid var(--border); }
  .kbd {
    font-family: var(--font-mono); font-size: 0.68rem; padding: 2px 6px;
    border-radius: 6px; background: var(--surface-2); border: 1px solid var(--border); color: var(--muted);
  }

  /* Main Area */
  .main { min-width: 0; display: flex; flex-direction: column; }
  .topbar {
    position: sticky; top: 0; z-index: 25;
    background: rgba(6, 9, 15, 0.82); backdrop-filter: var(--blur);
    border-bottom: 1px solid var(--border);
    padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  }
  [data-theme="arctic"] .topbar { background: rgba(255, 255, 255, 0.86); }
  .top-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .top-title { font-weight: 800; font-size: 0.96rem; white-space: nowrap; }
  .top-sub {
    font-size: 0.74rem; color: var(--accent); background: var(--accent-soft);
    border: 1px solid var(--border-strong); padding: 3px 9px; border-radius: 999px;
    max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .top-right { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }

  .conn-pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 5px 10px; border-radius: 999px; font-size: 0.74rem; font-weight: 700;
    background: var(--green-soft); color: var(--green); border: 1px solid rgba(16, 185, 129, 0.32);
    font-variant-numeric: tabular-nums;
  }
  .conn-pill.offline { background: var(--amber-soft); color: var(--amber); border-color: rgba(245, 158, 11, 0.32); }
  .conn-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: pulseDot 2s infinite; }
  @keyframes pulseDot { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

  .content { padding: 16px 18px 92px; max-width: 1480px; width: 100%; margin: 0 auto; }

  /* Tablet & Mobile Nav */
  .tablet-nav { display: none; gap: 6px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 12px; scrollbar-width: none; }
  .tablet-nav::-webkit-scrollbar { display: none; }
  .nav-btn {
    flex: 0 0 auto; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--surface); color: var(--text-2); font-family: var(--font-sans); font-size: 0.78rem; font-weight: 700; cursor: pointer;
  }
  .nav-btn.active { background: var(--accent-soft); border-color: var(--border-strong); color: var(--accent); }

  .bottom-nav {
    display: none; position: fixed; bottom: 0; left: 0; right: 0; z-index: 40;
    background: var(--bg-elev); border-top: 1px solid var(--border);
    padding: 6px 4px calc(6px + env(safe-area-inset-bottom));
    grid-template-columns: repeat(7, 1fr); gap: 2px;
  }
  .bottom-nav .nav-btn { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 5px 2px; font-size: 0.62rem; border: none; background: transparent; }

  @media (max-width: 1040px) {
    .shell, .shell.collapsed { grid-template-columns: 1fr; }
    .sidebar { display: none; }
    .tablet-nav { display: flex; }
  }
  @media (max-width: 680px) {
    .tablet-nav { display: none; }
    .bottom-nav { display: grid; }
    .content { padding: 12px 12px 92px; }
    .topbar { padding: 10px 12px; }
  }

  /* ZERO-SHAKE DETERMINISTIC FLEET STRIP */
  .fleet {
    display: flex; gap: 10px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 14px;
    scrollbar-width: thin;
  }
  .dev-card {
    flex: 0 0 228px; width: 228px; min-width: 228px; max-width: 228px; height: 82px;
    background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 11px 13px; cursor: pointer; text-align: left; color: var(--text);
    font-family: var(--font-sans);
    transition: border-color var(--t-fast) var(--ease), background var(--t-fast) var(--ease);
    contain: layout style paint;
    overflow: hidden;
  }
  .dev-card:hover { border-color: var(--border-strong); background: var(--surface-hover); }
  .dev-card.active {
    border-color: var(--accent); background: linear-gradient(145deg, var(--accent-soft), rgba(59, 130, 246, 0.08));
    box-shadow: 0 0 0 1px var(--border-strong);
  }
  .dev-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 22px; }
  .dc-title {
    font-weight: 700; font-size: 0.84rem;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;
  }
  .dc-right { font-size: 0.7rem; font-family: var(--font-mono); flex-shrink: 0; white-space: nowrap; }
  .dev-card-sub {
    font-size: 0.72rem; color: var(--muted); margin-top: 4px; height: 18px;
    font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .mini-bar { height: 4px; border-radius: 999px; background: rgba(148,163,184,0.16); margin-top: 8px; overflow: hidden; }
  .mini-fill { height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2)); border-radius: 999px; transition: width var(--t-med) var(--ease); }

  /* Views */
  .view { display: none; }
  .view.active { display: block; }

  /* Buttons & Inputs */
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 7px 12px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--surface-2); color: var(--text); font-family: var(--font-sans);
    font-size: 0.78rem; font-weight: 700; cursor: pointer; white-space: nowrap;
    transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
  }
  .btn:hover { background: var(--surface-hover); border-color: var(--border-strong); }
  .btn.sm { padding: 5px 9px; font-size: 0.73rem; border-radius: 8px; }
  .btn.primary { background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #030712; border-color: transparent; }
  .btn.primary:hover { filter: brightness(1.08); }
  .btn.warn { background: var(--amber-soft); color: var(--amber); border-color: rgba(245,158,11,0.3); }
  .btn.danger { background: var(--red-soft); color: var(--red); border-color: rgba(239,68,68,0.3); }
  .btn.success { background: var(--green-soft); color: var(--green); border-color: rgba(16,185,129,0.3); }

  .input, .select, .textarea {
    background: var(--bg-elev); border: 1px solid var(--border); color: var(--text);
    border-radius: 10px; padding: 8px 11px; font-family: var(--font-sans); font-size: 0.82rem; outline: none;
  }
  .input:focus, .select:focus, .textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }

  /* Cards & Grid */
  .card {
    background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 14px 16px; box-shadow: var(--shadow);
  }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
  .card-title { font-weight: 800; font-size: 0.92rem; display: flex; align-items: center; gap: 8px; }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
  @media (max-width: 960px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 520px) { .kpi-grid { grid-template-columns: 1fr; } }
  .kpi {
    background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 13px 15px; display: flex; flex-direction: column; gap: 4px;
  }
  .kpi-lbl { font-size: 0.69rem; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .kpi-val { font-size: 1.38rem; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .kpi-sub { font-size: 0.72rem; color: var(--muted); }

  .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 900px) { .grid-2, .grid-3 { grid-template-columns: 1fr; } }

  /* Toolbar & Filters */
  .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
  .pill-tabs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .pill-tab {
    padding: 6px 11px; border-radius: 999px; border: 1px solid var(--border);
    background: var(--surface); color: var(--text-2); font-size: 0.76rem; font-weight: 700; cursor: pointer;
  }
  .pill-tab.active { background: var(--accent-soft); border-color: var(--border-strong); color: var(--accent); }

  /* Tasks */
  .task-list { display: flex; flex-direction: column; gap: 10px; }
  .task {
    background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 13px 15px; display: flex; flex-direction: column; gap: 9px;
    contain: layout style;
  }
  .task.selected { border-color: var(--accent); background: var(--surface-2); }
  .task-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .task-name { font-weight: 700; font-size: 0.88rem; word-break: break-word; }
  .task-meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 0.74rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .badge {
    font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;
    padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border);
  }
  .badge.active { color: var(--accent); background: var(--accent-soft); border-color: var(--border-strong); }
  .badge.waiting { color: var(--amber); background: var(--amber-soft); border-color: rgba(245,158,11,0.3); }
  .badge.paused { color: var(--purple); background: rgba(168,85,247,0.14); border-color: rgba(168,85,247,0.3); }
  .badge.complete { color: var(--green); background: var(--green-soft); border-color: rgba(16,185,129,0.3); }
  .badge.error { color: var(--red); background: var(--red-soft); border-color: rgba(239,68,68,0.3); }

  .pbar { height: 9px; border-radius: 999px; background: rgba(148,163,184,0.13); overflow: hidden; position: relative; contain: layout style; }
  .pfill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--accent), var(--accent-2)); will-change: width; position: relative; }
  .pfill.complete { background: var(--green); }
  .pfill.error { background: var(--red); }
  .pfill.paused { background: var(--purple); }

  /* 6 Innovative GPU-Smooth Progress Bar Designs */
  @keyframes pbarShimmer { 0% { transform: translate3d(-120%,0,0); } 100% { transform: translate3d(240%,0,0); } }
  @keyframes pbarStripe { 0% { background-position: 0 0; } 100% { background-position: 28px 0; } }
  @keyframes orbPulse { 0%, 100% { box-shadow: 0 0 8px #fff, 0 0 16px var(--accent); } 50% { box-shadow: 0 0 14px #fff, 0 0 26px var(--accent); } }

  /* 1. Quantum Plasma Beam */
  html[data-pbar="quantum-pulse"] .pbar, html[data-pbar="neon-flow"] .pbar {
    height: 10px; background: rgba(10,16,30,0.85); border: 1px solid rgba(56,189,248,0.22);
    box-shadow: inset 0 1px 4px rgba(0,0,0,0.6);
  }
  html[data-pbar="quantum-pulse"] .pfill.active, html[data-pbar="neon-flow"] .pfill.active {
    background: linear-gradient(90deg, #0ea5e9, var(--accent), #34d399);
    overflow: visible;
  }
  html[data-pbar="quantum-pulse"] .pfill.active::before, html[data-pbar="neon-flow"] .pfill.active::before {
    content: ""; position: absolute; inset: 0; border-radius: inherit;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent);
    animation: pbarShimmer 1.5s infinite linear;
  }
  html[data-pbar="quantum-pulse"] .pfill.active::after, html[data-pbar="neon-flow"] .pfill.active::after {
    content: ""; position: absolute; right: -3px; top: 50%; width: 10px; height: 10px;
    transform: translateY(-50%); background: #fff; border-radius: 50%;
    animation: orbPulse 1.2s ease-in-out infinite;
  }

  /* 2. Equalizer Spectrum Capsules */
  html[data-pbar="equalizer-eq"] .pbar, html[data-pbar="segmented"] .pbar {
    height: 13px; border-radius: 4px; background: rgba(148,163,184,0.1);
    -webkit-mask-image: repeating-linear-gradient(90deg, #000 0 7px, transparent 7px 10px);
    mask-image: repeating-linear-gradient(90deg, #000 0 7px, transparent 7px 10px);
  }
  html[data-pbar="equalizer-eq"] .pfill, html[data-pbar="segmented"] .pfill {
    border-radius: 3px;
    background: linear-gradient(90deg, var(--accent-2), var(--accent), var(--green));
  }

  /* 3. Cyber Tactical HUD (Chamfered + Telemetry Ruler) */
  html[data-pbar="cyber-hud"] .pbar, html[data-pbar="cyber-notch"] .pbar {
    height: 13px; border-radius: 0;
    clip-path: polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%);
    background: repeating-linear-gradient(90deg, rgba(56,189,248,0.22) 0 1px, rgba(15,23,42,0.75) 1px 16px);
  }
  html[data-pbar="cyber-hud"] .pfill, html[data-pbar="cyber-notch"] .pfill {
    border-radius: 0; clip-path: polygon(0 0, 100% 0, calc(100% - 6px) 100%, 0 100%);
    background: linear-gradient(90deg, #6366f1, #22d3ee, #10b981);
  }
  html[data-pbar="cyber-hud"] .pfill.active::before, html[data-pbar="cyber-notch"] .pfill.active::before {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent);
    animation: pbarShimmer 1.8s infinite linear;
  }

  /* 4. Striped Industrial (45-deg animated barber-pole) */
  html[data-pbar="striped"] .pbar { height: 11px; border-radius: 6px; border: 1px solid rgba(148,163,184,0.22); }
  html[data-pbar="striped"] .pfill { border-radius: 5px; }
  html[data-pbar="striped"] .pfill.active {
    background-image: linear-gradient(
      45deg,
      rgba(255,255,255,0.24) 25%, transparent 25%,
      transparent 50%, rgba(255,255,255,0.24) 50%,
      rgba(255,255,255,0.24) 75%, transparent 75%, transparent
    ), linear-gradient(90deg, var(--accent), var(--accent-2));
    background-size: 28px 28px, 100% 100%;
    animation: pbarStripe 0.8s linear infinite;
  }

  /* 5. Liquid Aurora Glass Tube */
  html[data-pbar="liquid-aurora"] .pbar, html[data-pbar="liquid-wave"] .pbar {
    height: 14px; border-radius: 999px; background: rgba(7,11,20,0.9);
    border: 1px solid rgba(148,163,184,0.2); box-shadow: inset 0 2px 6px rgba(0,0,0,0.7);
  }
  html[data-pbar="liquid-aurora"] .pfill, html[data-pbar="liquid-wave"] .pfill {
    background: linear-gradient(180deg, rgba(255,255,255,0.34) 0%, transparent 52%), linear-gradient(90deg, #06b6d4, #6366f1, #ec4899, #10b981);
    box-shadow: 0 0 14px rgba(56,189,248,0.35);
  }
  html[data-pbar="liquid-aurora"] .pfill.active::before, html[data-pbar="liquid-wave"] .pfill.active::before {
    content: ""; position: absolute; inset: 0; border-radius: inherit;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.38), transparent);
    animation: pbarShimmer 2.1s ease-in-out infinite;
  }

  /* 6. Orbit Laser Rail (3px precision rail + diamond beacon) */
  html[data-pbar="orbit-rail"] .pbar, html[data-pbar="minimal-rail"] .pbar {
    height: 4px; overflow: visible; margin: 6px 0; background: rgba(148,163,184,0.18);
  }
  html[data-pbar="orbit-rail"] .pfill, html[data-pbar="minimal-rail"] .pfill {
    overflow: visible; background: linear-gradient(90deg, transparent 0%, var(--accent-2) 35%, var(--accent) 100%);
  }
  html[data-pbar="orbit-rail"] .pfill.active::after, html[data-pbar="minimal-rail"] .pfill.active::after {
    content: ""; position: absolute; right: -5px; top: 50%; width: 10px; height: 10px;
    transform: translateY(-50%) rotate(45deg);
    background: #fff; border: 2px solid var(--accent); box-shadow: 0 0 12px var(--accent);
  }
  .task-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

  /* Compact Task Table */
  .tbl-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
  table { width: 100%; border-collapse: collapse; font-size: 0.79rem; }
  th, td { padding: 9px 11px; border-bottom: 1px solid var(--border); text-align: left; }
  th { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); background: var(--bg-elev); }
  tr:hover td { background: var(--surface-2); }

  /* 100% Windows CMD / Windows Terminal PTY */
  .wt-window {
    background: #0c0c0c; border: 1px solid #2d2d30; border-radius: 8px;
    overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(0,0,0,0.65);
  }
  .wt-window.maximized { position: fixed; inset: 8px; z-index: 65; border-radius: 6px; }
  .wt-titlebar {
    background: #1f1f1f; border-bottom: 1px solid #2d2d30;
    padding: 0 0 0 8px; min-height: 38px; display: flex; align-items: stretch; justify-content: space-between; gap: 6px; flex-wrap: wrap;
  }
  .wt-tabs { display: flex; align-items: flex-end; gap: 3px; overflow-x: auto; flex: 1; min-width: 0; padding-top: 5px; }
  .wt-tab {
    display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 6px 6px 0 0;
    background: transparent; border: 1px solid transparent; border-bottom: none; color: #9ca3af; font-size: 0.76rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  }
  .wt-tab.active { background: #0c0c0c; border-color: #2d2d30; color: #ffffff; }
  .wt-win-btns { display: inline-flex; align-items: stretch; }
  .wt-win-btn {
    width: 42px; border: none; background: transparent; color: #d1d5db; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; font-size: 0.82rem;
  }
  .wt-win-btn:hover { background: rgba(255,255,255,0.1); }
  .wt-win-btn.close:hover { background: #e81123; color: #fff; }
  .wt-toolbar {
    display: flex; align-items: center; gap: 6px; padding: 5px 10px; background: #18181b;
    border-bottom: 1px solid #27272a; overflow-x: auto; flex-wrap: wrap;
  }
  .wt-xterm-host {
    position: relative; width: 100%; height: 470px; background: #0c0c0c; padding: 6px 8px; overflow-y: hidden; overflow-x: hidden;
  }
  .wt-xterm-host.wide-scroll { overflow-x: auto; }
  .wt-window.maximized .wt-xterm-host { flex: 1; height: auto; min-height: 320px; }
  .wt-xterm-pane { width: 100%; height: 100%; display: none; }
  .wt-xterm-host.wide-scroll .wt-xterm-pane { min-width: 960px; }
  .wt-xterm-pane.active { display: block; }
  .wt-xterm-host .xterm-viewport {
    overflow-y: scroll !important;
    scrollbar-width: auto;
    scrollbar-color: #52525b #141416;
  }
  .wt-xterm-host .xterm-viewport::-webkit-scrollbar,
  .wt-xterm-host::-webkit-scrollbar { width: 10px; height: 10px; }
  .wt-xterm-host .xterm-viewport::-webkit-scrollbar-track,
  .wt-xterm-host::-webkit-scrollbar-track { background: #141416; }
  .wt-xterm-host .xterm-viewport::-webkit-scrollbar-thumb,
  .wt-xterm-host::-webkit-scrollbar-thumb { background: #3f3f46; border-radius: 5px; border: 2px solid #141416; }
  .wt-xterm-host .xterm-viewport::-webkit-scrollbar-thumb:hover,
  .wt-xterm-host::-webkit-scrollbar-thumb:hover { background: #71717a; }
  .wt-keybar {
    display: flex; align-items: center; gap: 5px; padding: 6px 10px;
    background: #141416; border-top: 1px solid #27272a; overflow-x: auto; flex-wrap: wrap;
  }
  .wt-keybar .btn.sm { font-family: var(--font-mono); font-size: 0.72rem; padding: 4px 8px; background: #222226; border-color: #323238; color: #e4e4e7; }
  .wt-keybar .btn.sm:hover { background: #2e2e34; border-color: var(--accent); }
  .wt-fallback-wrap { display: none; flex-direction: column; height: 100%; }
  .wt-fallback-wrap.active { display: flex; }
  .wt-canvas {
    flex: 1; padding: 10px 12px; overflow-y: auto;
    font-family: "Cascadia Mono", Consolas, var(--font-mono); font-size: 0.82rem; line-height: 1.45; color: #cccccc;
    white-space: pre-wrap; word-break: break-word; background: #0c0c0c;
  }
  .wt-prompt-bar {
    display: flex; align-items: center; gap: 8px; padding: 8px 12px;
    background: #0c0c0c; border-top: 1px solid #27272a;
  }
  .wt-prompt-lbl { font-family: "Cascadia Mono", Consolas, var(--font-mono); font-size: 0.78rem; color: #cccccc; white-space: nowrap; }
  .wt-input {
    flex: 1; background: transparent; border: none; outline: none; color: #ffffff;
    font-family: "Cascadia Mono", Consolas, var(--font-mono); font-size: 0.84rem;
  }
  .a-b { font-weight: 700; } .a-d { opacity: 0.65; } .a-i { font-style: italic; } .a-u { text-decoration: underline; }
  .a-30 { color: #64748b; } .a-31 { color: #f87171; } .a-32 { color: #34d399; } .a-33 { color: #fbbf24; }
  .a-34 { color: #60a5fa; } .a-35 { color: #c084fc; } .a-36 { color: #22d3ee; } .a-37 { color: #f1f5f9; }

  /* Storage Explorer */
  .crumbs { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 0.78rem; }
  .crumb { padding: 4px 8px; border-radius: 7px; background: var(--surface-2); border: 1px solid var(--border); cursor: pointer; color: var(--text); }
  .file-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
  .file-item {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2);
  }
  .file-card {
    padding: 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface-2);
    display: flex; flex-direction: column; gap: 8px;
  }

  /* Modals, Drawer, Toast */
  .modal-bg {
    display: none; position: fixed; inset: 0; z-index: 80;
    background: rgba(2, 6, 23, 0.72); backdrop-filter: blur(6px);
    align-items: center; justify-content: center; padding: 16px;
  }
  .modal-bg.open { display: flex; }
  .modal {
    width: 100%; max-width: 580px; max-height: 86vh; overflow-y: auto;
    background: var(--surface); border: 1px solid var(--border-strong); border-radius: 16px;
    padding: 18px; box-shadow: var(--shadow);
  }
  .drawer {
    position: fixed; top: 0; right: -450px; width: 430px; max-width: 94vw; height: 100vh; z-index: 75;
    background: var(--bg-elev); border-left: 1px solid var(--border-strong);
    padding: 18px; overflow-y: auto; transition: right var(--t-med) var(--ease); box-shadow: var(--shadow);
  }
  .drawer.open { right: 0; }
  .toast {
    position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%) translateY(14px);
    opacity: 0; pointer-events: none; z-index: 95;
    background: var(--surface-2); border: 1px solid var(--border-strong); color: var(--text);
    padding: 9px 16px; border-radius: 999px; font-size: 0.8rem; font-weight: 700; box-shadow: var(--shadow);
    transition: opacity var(--t-fast) var(--ease), transform var(--t-fast) var(--ease);
  }
  .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

  .out-box {
    background: #070b12; border: 1px solid var(--border); border-radius: 10px;
    padding: 11px; font-family: var(--font-mono); font-size: 0.77rem; color: #e2e8f0;
    max-height: 280px; overflow: auto; white-space: pre-wrap; word-break: break-word;
  }
  .stat-tile { background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; }
  .stat-tile-k { font-size: 0.68rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .stat-tile-v { font-size: 0.92rem; font-weight: 700; margin-top: 3px; word-break: break-word; }
  .wifi-card {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 9px 11px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2);
  }
  .chip-list { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { font-size: 0.71rem; padding: 4px 8px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); display: inline-flex; align-items: center; gap: 5px; }
  .ico { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; vertical-align: -2px; display: inline-block; }
  .ico-sm { width: 13px; height: 13px; }
  .ico-lg { width: 18px; height: 18px; }
  .dot-status { width: 8px; height: 8px; border-radius: 999px; display: inline-block; flex-shrink: 0; }
  .dot-status.on { background: var(--green); box-shadow: 0 0 8px var(--green); }
  .dot-status.off { background: var(--red); }
  .parts-strip { display: grid; grid-template-columns: repeat(16, 1fr); gap: 3px; margin: 8px 0; }
  .part-seg { height: 7px; border-radius: 3px; background: rgba(148, 163, 184, 0.16); transition: background var(--t-fast) var(--ease); }
  .part-seg.done { background: var(--accent); }
  .part-seg.head { background: var(--green); box-shadow: 0 0 8px rgba(52, 211, 153, 0.5); }
  .server-console {
    margin-top: 12px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm);
    background: #06090f; overflow: hidden;
  }
  .server-console-head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    padding: 8px 12px; background: rgba(255,255,255,0.03); border-bottom: 1px solid var(--border);
  }
  .server-console-out {
    padding: 10px 12px; font-family: var(--font-mono); font-size: 0.77rem; line-height: 1.5;
    max-height: 240px; overflow: auto; white-space: pre-wrap; word-break: break-word; color: #e2e8f0;
  }
</style>
</head>
<body>
<div class="shell" id="appShell">
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-logo">R5</div>
      <div class="brand-text">
        <div class="brand-title">RDM Control Center</div>
        <div class="brand-sub">Nexus Mission v5 · Bulk 100+</div>
      </div>
    </div>

    <nav class="side-nav" id="sideNav">
      <button class="nav-item active" data-view="downloads"><span class="nav-ic"><span data-ico="bolt"></span> <span class="nav-label">Downloads</span></span><span class="nav-badge" id="badgeDownloads">0</span></button>
      <button class="nav-item" data-view="active"><span class="nav-ic"><span data-ico="activity"></span> <span class="nav-label">Active Focus</span></span><span class="nav-badge" id="badgeActiveOnly">0</span></button>
      <button class="nav-item" data-view="terminal"><span class="nav-ic"><span data-ico="terminal"></span> <span class="nav-label">Terminal</span></span><span class="nav-badge" id="badgeTabs">1</span></button>
      <button class="nav-item" data-view="files"><span class="nav-ic"><span data-ico="folder"></span> <span class="nav-label">Storage</span></span><span class="nav-badge" id="badgeFiles">-</span></button>
      <button class="nav-item" data-view="network"><span class="nav-ic"><span data-ico="wifi"></span> <span class="nav-label">Network</span></span><span class="nav-badge">Lab</span></button>
      <button class="nav-item" data-view="device"><span class="nav-ic"><span data-ico="smartphone"></span> <span class="nav-label">Device</span></span><span class="nav-badge" id="badgeOnline">0</span></button>
      <button class="nav-item" data-view="automation"><span class="nav-ic"><span data-ico="clock"></span> <span class="nav-label">Automation</span></span><span class="nav-badge" id="badgeSched">0</span></button>
      <button class="nav-item" data-view="studio"><span class="nav-ic"><span data-ico="sliders"></span> <span class="nav-label">Fleet &amp; Studio</span></span><span class="nav-badge">UI</span></button>
    </nav>

    <div class="side-footer">
      <button class="btn sm" id="openCmdPaletteBtn"><span data-ico="command"></span> <span class="nav-label">Command Palette</span> <span class="kbd">Ctrl+K</span></button>
      <button class="btn sm" id="quickAddSideBtn"><span data-ico="plus"></span> <span class="nav-label">Queue Download</span> <span class="kbd">N</span></button>
      <div style="display:flex;gap:6px;">
        <button class="btn sm" style="flex:1;" id="cycleThemeBtn" title="Cycle Theme"><span data-ico="palette"></span></button>
        <button class="btn sm" style="flex:1;" id="cycleMotionBtn" title="Cycle Motion"><span data-ico="film"></span></button>
        <button class="btn sm" style="flex:1;" id="toggleSidebarBtn" title="Collapse Sidebar"><span data-ico="sidebar"></span></button>
      </div>
    </div>
  </aside>

  <div class="main">
    <header class="topbar">
      <div class="top-left">
        <span class="top-title">Mission Control</span>
        <span class="top-sub" id="topSubLabel">All Devices</span>
      </div>
      <div class="top-right">
        <span class="conn-pill offline" id="connPill"><span class="conn-dot"></span><span id="connText">Connecting...</span></span>
        <span class="kbd" id="syncAgeBadge">0s</span>
        <button class="btn sm" id="forceSyncBtn" title="Force Sync (R)"><span data-ico="refresh"></span> Sync</button>
        <button class="btn sm" id="notifBtn" title="Notifications"><span data-ico="bell"></span> <span id="notifCount">0</span></button>
        <button class="btn sm primary" id="quickAddTopBtn"><span data-ico="plus"></span> Add URL</button>
      </div>
    </header>

    <main class="content">
      <div class="tablet-nav" id="tabletNav">
        <button class="nav-btn active" data-view="downloads"><span data-ico="bolt"></span> Downloads</button>
        <button class="nav-btn" data-view="active"><span data-ico="activity"></span> Active Focus</button>
        <button class="nav-btn" data-view="terminal"><span data-ico="terminal"></span> Terminal</button>
        <button class="nav-btn" data-view="files"><span data-ico="folder"></span> Storage</button>
        <button class="nav-btn" data-view="network"><span data-ico="wifi"></span> Network</button>
        <button class="nav-btn" data-view="device"><span data-ico="smartphone"></span> Device</button>
        <button class="nav-btn" data-view="automation"><span data-ico="clock"></span> Automation</button>
        <button class="nav-btn" data-view="studio"><span data-ico="sliders"></span> Studio</button>
      </div>

      <!-- Zero-Shake Deterministic Fleet Strip -->
      <section class="fleet" id="fleetStrip" aria-label="Connected Devices"></section>

      <!-- VIEW 1: DOWNLOADS -->
      <section class="view active" id="view-downloads">
        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-lbl">Aggregate Speed</div>
            <div class="kpi-val num" id="kpiSpeed">0 B/s</div>
            <div class="kpi-sub" id="kpiPeakSub">Peak: 0 B/s · Avg: 0 B/s</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Active / Waiting</div>
            <div class="kpi-val num" id="kpiQueue">0 / 0</div>
            <div class="kpi-sub" id="kpiQueueSub">0 of 0 online</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Free Storage</div>
            <div class="kpi-val num" id="kpiFree">--</div>
            <div class="kpi-sub" id="kpiFreeSub">Fleet</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Live Throughput</div>
            <svg id="spark" viewBox="0 0 180 42" style="width:100%;height:42px;"></svg>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <div class="toolbar" style="margin-bottom:8px;">
            <div style="display:flex;gap:8px;flex:1;min-width:240px;flex-wrap:wrap;">
              <input class="input" id="quickUrlInput" placeholder="Paste HTTP/HTTPS/Magnet/Google Drive file or folder link, or Drive ID..." style="flex:1;min-width:200px;" />
              <input class="input" id="quickNameInput" placeholder="Optional filename" style="width:165px;" />
              <button class="btn primary" id="quickQueueBtn"><span data-ico="download"></span> Download</button>
              <button class="btn" id="quickGDownloadBtn" title="Download public Google Drive file, folder, or bare ID via gdown"><span data-ico="globe"></span> G Download</button>
              <button class="btn sm" id="advQueueToggleBtn" title="Advanced download options &amp; batch queue"><span data-ico="sliders"></span> Advanced</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm primary" id="openActiveFocusBtn"><span data-ico="activity"></span> Active Focus (<span id="activeFocusBtnCount">0</span>)</button>
              <button class="btn sm" id="pauseAllBtn"><span data-ico="pause"></span> Pause All</button>
              <button class="btn sm" id="resumeAllBtn"><span data-ico="play"></span> Resume All</button>
              <button class="btn sm" id="cleanDoneBtn"><span data-ico="trash"></span> Clean Done</button>
              <button class="btn sm" id="exportQueueBtn"><span data-ico="upload"></span> Export JSON</button>
            </div>
          </div>

          <div id="quickUrlHint" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:0.75rem;color:var(--muted);">
            <span id="quickUrlBadge">Ready · Supports HTTP, Magnet, Google Drive files/folders &amp; Docs</span>
            <span id="gdownStatusChip" style="display:inline-flex;align-items:center;gap:6px;"></span>
          </div>

          <div id="advQueueDrawer" style="display:none;margin-bottom:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:rgba(255,255,255,0.02);">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin-bottom:8px;">
              <div>
                <div style="font-size:0.7rem;color:var(--muted);margin-bottom:4px;">Download Engine</div>
                <select class="select" id="advEngineSelect" style="width:100%;padding:6px 8px;">
                  <option value="auto">Auto (Smart: gdown for Drive)</option>
                  <option value="gdown">gdown (Google Drive File/Folder)</option>
                  <option value="aria2">aria2c (Multi-Connection HTTP/Magnet)</option>
                </select>
              </div>
              <div>
                <div style="font-size:0.7rem;color:var(--muted);margin-bottom:4px;">Target Device</div>
                <select class="select" id="advDeviceSelect" style="width:100%;padding:6px 8px;">
                  <option value="">Auto (Active Device)</option>
                </select>
              </div>
              <div>
                <div style="font-size:0.7rem;color:var(--muted);margin-bottom:4px;">Save Subfolder / Path</div>
                <input class="input" id="advDirInput" placeholder="Default (e.g. Drive or /sdcard/...)" style="width:100%;padding:6px 8px;" />
              </div>
              <div>
                <div style="font-size:0.7rem;color:var(--muted);margin-bottom:4px;">Google Docs Export Format</div>
                <select class="select" id="advDocsFormat" style="width:100%;padding:6px 8px;">
                  <option value="auto">Auto (PDF / XLSX / PPTX)</option>
                  <option value="pdf">PDF (.pdf)</option>
                  <option value="docx">Word (.docx)</option>
                  <option value="xlsx">Excel (.xlsx)</option>
                  <option value="csv">CSV (.csv)</option>
                  <option value="pptx">PowerPoint (.pptx)</option>
                </select>
              </div>
            </div>
            <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;">
              <div style="flex:1;min-width:220px;">
                <div style="font-size:0.7rem;color:var(--muted);margin-bottom:4px;">Batch Queue (one URL or Drive link/ID per line, optional <code>| filename</code>)</div>
                <textarea class="input" id="advBatchUrls" rows="2" placeholder="https://drive.google.com/file/d/.../view&#10;https://drive.google.com/drive/folders/... | MyFolder" style="width:100%;resize:vertical;font-family:var(--mono);font-size:0.74rem;"></textarea>
              </div>
              <button class="btn sm primary" id="advBatchQueueBtn"><span data-ico="plus"></span> Queue Batch</button>
              <button class="btn sm" id="driveCookiesBtn" title="Manage Google Drive cookies.txt to bypass 24h quota"><span data-ico="shield"></span> Drive Cookies</button>
            </div>
          </div>

          <div class="toolbar" style="margin-bottom:0;">
            <div class="pill-tabs" id="statusFilterTabs">
              <button class="pill-tab active" data-filter="active">Active &amp; Queued</button>
              <button class="pill-tab" data-filter="all">All</button>
              <button class="pill-tab" data-filter="paused">Paused</button>
              <button class="pill-tab" data-filter="complete">Completed</button>
              <button class="pill-tab" data-filter="error">Errors</button>
            </div>
            <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;">
              <input class="input" id="taskSearchInput" placeholder="Filter tasks (/)" style="width:180px;padding:6px 10px;" />
              <select class="select" id="taskSortSelect" style="padding:6px 10px;">
                <option value="status">Sort: Status</option>
                <option value="speed">Sort: Speed</option>
                <option value="progress">Sort: Progress</option>
                <option value="size">Sort: Size</option>
                <option value="name">Sort: Name</option>
              </select>
              <select class="select" id="quickPbarSelect" title="Progress Bar Design" style="padding:6px 10px;">
                <option value="quantum-pulse">Bar: Quantum Plasma</option>
                <option value="equalizer-eq">Bar: Spectrum EQ</option>
                <option value="cyber-hud">Bar: Cyber HUD</option>
                <option value="striped">Bar: Turbo Stripe</option>
                <option value="liquid-aurora">Bar: Liquid Aurora</option>
                <option value="orbit-rail">Bar: Orbit Laser</option>
              </select>
              <select class="select" id="quickSizeFmtSelect" title="Download Size Format" style="padding:6px 10px;">
                <option value="auto">Size: 1.45 GB</option>
                <option value="gb_mb">Size: 1 GB 460 MB</option>
                <option value="mb_only">Size: 1484 MB</option>
              </select>
              <select class="select" id="taskPageSizeSelect" title="Tasks per page" style="padding:6px 10px;">
                <option value="25">25 / page</option>
                <option value="50" selected>50 / page</option>
                <option value="100">100 / page</option>
                <option value="0">All</option>
              </select>
              <button class="btn sm" id="toggleTaskViewBtn"><span data-ico="grid"></span> Table</button>
              <button class="btn sm" id="selectAllTasksBtn"><span data-ico="check"></span> Select</button>
              <button class="btn sm primary" id="retryAllErrBtn" style="display:none;" title="Retry all failed downloads"><span data-ico="refresh"></span> Retry All (0)</button>
              <button class="btn sm danger" id="cleanErrBtn" style="display:none;" title="Remove all failed downloads"><span data-ico="trash"></span> Clean Errors (0)</button>
              <button class="btn sm" id="purgeStoppedBtn" title="Clear completed/failed history from aria2"><span data-ico="trash"></span> Clear Done</button>
            </div>
          </div>
          <div id="batchTaskBar" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span class="mono" id="batchCountLbl" style="font-size:0.78rem;">0 selected</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm" id="batchPauseBtn"><span data-ico="pause"></span> Pause Selected</button>
              <button class="btn sm" id="batchResumeBtn"><span data-ico="play"></span> Resume Selected</button>
              <button class="btn sm primary" id="batchRetryBtn"><span data-ico="refresh"></span> Retry Selected</button>
              <button class="btn sm danger" id="batchStopBtn"><span data-ico="stop"></span> Stop Selected</button>
              <button class="btn sm" id="batchClearSelBtn">Clear</button>
            </div>
          </div>
        </div>

        <div id="taskContainer" class="task-list"></div>
        <div id="taskPagerBar" class="card" style="display:none;margin-top:10px;padding:10px 14px;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <span class="mono" id="taskPagerInfo" style="font-size:0.78rem;color:var(--text-2);">Showing 0 of 0</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button class="btn sm" id="taskPrevPageBtn">Prev</button>
            <span class="mono" id="taskPageNumLbl" style="font-size:0.78rem;">Page 1 / 1</span>
            <button class="btn sm" id="taskNextPageBtn">Next</button>
          </div>
        </div>
      </section>

      <!-- VIEW 1B: ACTIVE DOWNLOADS FOCUS (Parts, Speed Graph, Storage ONLY for current downloads) -->
      <section class="view" id="view-active">
        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-lbl">Active Downloads</div>
            <div class="kpi-val num" id="afCount">0</div>
            <div class="kpi-sub" id="afSpeedSub">0 B/s live</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Active Storage (Done / Total)</div>
            <div class="kpi-val num" id="afStorage">0 B / 0 B</div>
            <div class="kpi-sub" id="afRemainSub">0 B remaining</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Disk Impact (Active Only)</div>
            <div class="kpi-val num" id="afDiskPct">0%</div>
            <div class="kpi-sub" id="afDiskSub">-- free on target</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Active Speed Graph</div>
            <svg id="activeSpark" viewBox="0 0 220 46" style="width:100%;height:46px;"></svg>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <div class="card-title"><span data-ico="activity"></span> Current Downloading Monitor (Parts, Speed &amp; Storage)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm primary" id="afRefreshPartsBtn"><span data-ico="refresh"></span> Inspect All Parts</button>
              <button class="btn sm" id="afBackDownloadsBtn"><span data-ico="chevronLeft"></span> All Downloads</button>
            </div>
          </div>
          <div class="pbar" style="height:9px;margin-bottom:8px;"><div class="pfill active" id="afTotalBar" style="width:0%;"></div></div>
          <div id="afStoragePaths" class="chip-list"></div>
        </div>

        <div id="activeFocusList" class="task-list"></div>
      </section>

      <!-- VIEW 2: 100% WINDOWS CMD / INTERACTIVE PTY TERMINAL -->
      <section class="view" id="view-terminal">
        <div class="wt-window" id="wtWindow">
          <div class="wt-titlebar">
            <div style="display:inline-flex;align-items:center;gap:6px;padding-right:6px;color:#cccccc;font-size:0.76rem;font-weight:700;">
              <span data-ico="terminal"></span>
              <span>Command Prompt</span>
            </div>
            <div class="wt-tabs" id="termTabs"></div>
            <div style="display:flex;align-items:center;gap:5px;">
              <span class="kbd" id="termDevLabel">offline</span>
              <button class="btn sm" id="newTermTabBtn" title="New CMD Tab"><span data-ico="plus"></span></button>
              <div class="wt-win-btns">
                <button class="wt-win-btn" id="termReconnectBtn" title="Reconnect PTY Shell"><span data-ico="refresh"></span></button>
                <button class="wt-win-btn" id="termMaxBtn" title="Maximize / Restore"><span data-ico="maximize"></span></button>
                <button class="wt-win-btn close" id="termCloseActiveBtn" title="Close Active Tab"><span data-ico="x"></span></button>
              </div>
            </div>
          </div>
          <div class="wt-toolbar">
            <span class="badge active" id="ptyStatusBadge">PTY READY</span>
            <button class="btn sm" id="termWideBtn" title="Enable wide horizontal scrollbar for long commands &amp; nano">Wide Scroll: OFF</button>
            <button class="btn sm" id="termFontDownBtn">A-</button>
            <button class="btn sm" id="termFontUpBtn">A+</button>
            <button class="btn sm" id="termCopyBtn"><span data-ico="copy"></span> Copy</button>
            <button class="btn sm" id="termPasteBtn"><span data-ico="fileText"></span> Paste</button>
            <button class="btn sm" id="termExportBtn"><span data-ico="save"></span> .log</button>
            <button class="btn sm" id="termClearBtn"><span data-ico="trash"></span> Clear</button>
            <span class="mono" style="margin-left:auto;font-size:0.71rem;color:var(--muted);" id="ptySizeLbl">100x30</span>
          </div>
          <div class="wt-xterm-host" id="wtXtermHost">
            <div class="wt-fallback-wrap" id="wtFallbackWrap">
              <div class="wt-canvas" id="termCanvas">Windows CMD / Termux Shell ready.</div>
              <div class="wt-prompt-bar">
                <span class="wt-prompt-lbl" id="termPromptLbl">C:\Termux&gt;</span>
                <input class="wt-input" id="termInput" placeholder="Enter command..." autocomplete="off" />
                <button class="btn sm primary" id="runShellBtn"><span data-ico="play"></span> Run</button>
              </div>
            </div>
          </div>
          <div class="wt-prompt-bar" id="wtFastBar" style="background:#111114;border-top:1px solid #27272a;">
            <span class="wt-prompt-lbl" id="wtFastPromptLbl">C:\Termux&gt;</span>
            <input class="wt-input" id="wtFastInput" placeholder="Type command here (0ms instant, Enter to run)..." autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
            <button class="btn sm primary" id="wtFastSendBtn"><span data-ico="play"></span> Send</button>
          </div>
          <div class="wt-keybar" id="wtKeybar">
            <button class="btn sm" data-pty-key="ctrl-c" title="Interrupt / Stop server (Ctrl+C)">Ctrl+C</button>
            <button class="btn sm" data-pty-key="ctrl-o" title="Nano Write Out (Ctrl+O)">Ctrl+O</button>
            <button class="btn sm" data-pty-key="ctrl-x" title="Nano Exit (Ctrl+X)">Ctrl+X</button>
            <button class="btn sm" data-pty-key="ctrl-z" title="Suspend (Ctrl+Z)">Ctrl+Z</button>
            <button class="btn sm" data-pty-key="ctrl-d" title="EOF / Exit (Ctrl+D)">Ctrl+D</button>
            <button class="btn sm" data-pty-key="tab">Tab</button>
            <button class="btn sm" data-pty-key="esc">Esc</button>
            <button class="btn sm" data-pty-key="up">Up</button>
            <button class="btn sm" data-pty-key="down">Down</button>
            <button class="btn sm" data-pty-key="left">Left</button>
            <button class="btn sm" data-pty-key="right">Right</button>
            <button class="btn sm" data-pty-key="pgup">PgUp</button>
            <button class="btn sm" data-pty-key="pgdn">PgDn</button>
            <button class="btn sm" data-pty-scroll="top">Top</button>
            <button class="btn sm" data-pty-scroll="bot">Bottom</button>
            <button class="btn sm" data-pty-cmd="nano ">nano</button>
            <button class="btn sm" data-pty-cmd="htop&#13;">htop</button>
            <button class="btn sm" data-pty-cmd="ls -la&#13;">dir / ls</button>
          </div>
        </div>
      </section>

      <!-- VIEW 3: STORAGE EXPLORER -->
      <section class="view" id="view-files">
        <div class="card" style="margin-bottom:12px;">
          <div class="toolbar">
            <div class="crumbs" id="fileBreadcrumbs"></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm" id="filesUpBtn"><span data-ico="arrowUp"></span> Up</button>
              <button class="btn sm" id="filesHomeBtn"><span data-ico="home"></span> Home</button>
              <button class="btn sm" id="filesMkdirBtn"><span data-ico="plus"></span> Mkdir</button>
              <button class="btn sm" id="filesSummaryBtn"><span data-ico="save"></span> Summary</button>
              <button class="btn sm" id="filesLargestBtn"><span data-ico="barChart"></span> Largest</button>
              <button class="btn sm" id="filesOrphansBtn"><span data-ico="trash"></span> Orphans</button>
              <button class="btn sm" id="filesViewModeBtn"><span data-ico="grid"></span> Grid</button>
              <button class="btn sm primary" id="filesRefreshBtn"><span data-ico="refresh"></span> Refresh</button>
            </div>
          </div>
          <div class="toolbar" style="margin-bottom:0;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="pill-tab active" data-ftype="all">All</button>
              <button class="pill-tab" data-ftype="dir">Folders</button>
              <button class="pill-tab" data-ftype="video">Video</button>
              <button class="pill-tab" data-ftype="archive">Archives</button>
              <button class="pill-tab" data-ftype="large">&gt;100 MB</button>
            </div>
            <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
              <input class="input" id="fileSearchInput" placeholder="Filter / deep search..." style="width:180px;padding:6px 10px;" />
              <button class="btn sm" id="fileDeepSearchBtn" title="Search across all folders"><span data-ico="search"></span> Deep</button>
              <select class="select" id="fileSortSelect" style="padding:6px 10px;">
                <option value="size">Sort: Largest</option>
                <option value="date">Sort: Newest</option>
                <option value="name">Sort: Name</option>
              </select>
              <button class="btn sm" id="filesPrevPageBtn"><span data-ico="chevronLeft"></span></button>
              <span class="mono" id="filesPageLbl" style="font-size:0.74rem;">1/1</span>
              <button class="btn sm" id="filesNextPageBtn"><span data-ico="chevronRight"></span></button>
            </div>
          </div>
        </div>
        <div id="filesInsightOut" class="out-box" style="display:none;margin-bottom:12px;"></div>
        <div id="filesContainer"></div>
      </section>

      <!-- VIEW 4: NETWORK & WI-FI LAB -->
      <section class="view" id="view-network">
        <div class="grid-2">
          <div class="card">
            <div class="card-head">
              <div class="card-title"><span data-ico="wifi"></span> Wi-Fi Control &amp; Scanner</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn sm" id="wifiInfoBtn">Info</button>
                <button class="btn sm primary" id="wifiScanBtn"><span data-ico="search"></span> Scan</button>
                <button class="btn sm success" id="wifiOnBtn">ON</button>
                <button class="btn sm danger" id="wifiOffBtn">OFF</button>
              </div>
            </div>
            <div id="wifiOut" class="out-box">Click Info or Scan to inspect Wi-Fi.</div>
            <div id="wifiList" style="display:flex;flex-direction:column;gap:6px;margin-top:10px;"></div>
          </div>

          <div class="card">
            <div class="card-head">
              <div class="card-title"><span data-ico="globe"></span> Diagnostics &amp; Speedtest</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn sm primary" id="speedtestBtn"><span data-ico="bolt"></span> Speedtest</button>
                <button class="btn sm" id="ipInfoBtn"><span data-ico="globe"></span> Public IP</button>
                <button class="btn sm" id="netstatsBtn"><span data-ico="barChart"></span> Netstats</button>
              </div>
            </div>
            <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
              <input class="input" id="netTargetInput" placeholder="Host / Domain / URL (e.g. 1.1.1.1 or https://...)" style="flex:1;" />
              <button class="btn sm" id="pingBtn">Ping</button>
              <button class="btn sm" id="dnsBtn">DNS</button>
              <button class="btn sm" id="probeBtn">HTTP Probe</button>
            </div>
            <div id="netOut" class="out-box">Run a network diagnostic tool above.</div>
          </div>
        </div>
      </section>

      <!-- VIEW 5: DEVICE TELEMETRY & POWER -->
      <section class="view" id="view-device">
        <div class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <div class="card-title"><span data-ico="smartphone"></span> Hardware &amp; Power Controls</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm primary" id="sysinfoBtn"><span data-ico="terminal"></span> SysInfo</button>
              <button class="btn sm" id="batteryBtn"><span data-ico="battery"></span> Battery</button>
              <button class="btn sm" id="screenshotBtn"><span data-ico="camera"></span> Screenshot</button>
              <button class="btn sm" id="locateBtn"><span data-ico="mapPin"></span> GPS Locate</button>
              <button class="btn sm" id="wakeOnBtn"><span data-ico="sun"></span> WakeLock ON</button>
              <button class="btn sm" id="wakeOffBtn"><span data-ico="moon"></span> WakeLock OFF</button>
              <button class="btn sm warn" id="selfUpdateBtn"><span data-ico="arrowUp"></span> Update Agent</button>
            </div>
          </div>
          <div id="deviceTiles" class="grid-3"></div>
          <div id="screenshotPreview" style="margin-top:10px;display:none;"></div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-head">
              <div class="card-title"><span data-ico="copy"></span> Clipboard &amp; SSH Daemon</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn sm" id="clipGetBtn"><span data-ico="download"></span> Get Clip</button>
                <button class="btn sm" id="sshStartBtn">SSH Start</button>
                <button class="btn sm" id="sshStopBtn">SSH Stop</button>
                <button class="btn sm" id="sshStatusBtn">SSH Status</button>
              </div>
            </div>
            <div style="display:flex;gap:6px;margin-bottom:8px;">
              <input class="input" id="clipSetInput" placeholder="Text to push to phone clipboard..." style="flex:1;" />
              <button class="btn sm primary" id="clipSetBtn"><span data-ico="upload"></span> Push</button>
            </div>
            <div id="devMiscOut" class="out-box">Clipboard &amp; SSH output appears here.</div>
          </div>

          <div class="card">
            <div class="card-head">
              <div class="card-title"><span data-ico="fileText"></span> Live Logs &amp; Processes</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <select class="select" id="logKindSelect" style="padding:4px 8px;">
                  <option value="bot">bot</option>
                  <option value="aria2">aria2</option>
                  <option value="supervisor">supervisor</option>
                </select>
                <select class="select" id="logLinesSelect" style="padding:4px 8px;">
                  <option value="30">30 lines</option>
                  <option value="80">80 lines</option>
                  <option value="150">150 lines</option>
                </select>
                <button class="btn sm primary" id="loadLogsBtn"><span data-ico="fileText"></span> Logs</button>
                <button class="btn sm" id="loadProcsBtn"><span data-ico="settings"></span> Procs</button>
              </div>
            </div>
            <div id="devLogsOut" class="out-box">Select a log source or click Procs.</div>
          </div>
        </div>
      </section>

      <!-- VIEW 6: AUTOMATION & AUDIT -->
      <section class="view" id="view-automation">
        <div class="grid-2">
          <div class="card">
            <div class="card-head">
              <div class="card-title"><span data-ico="clock"></span> Scheduled Downloads</div>
              <button class="btn sm" id="refreshSchedBtn"><span data-ico="refresh"></span> Refresh</button>
            </div>
            <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">
              <input class="input" id="schedTimeInput" placeholder="When (e.g. 23:30 or +30m)" style="width:165px;" />
              <input class="input" id="schedUrlInput" placeholder="Download URL" style="flex:1;" />
              <button class="btn sm primary" id="addSchedBtn"><span data-ico="plus"></span> Schedule</button>
            </div>
            <div id="schedList" style="display:flex;flex-direction:column;gap:6px;">
              <div class="out-box">Click Refresh to load schedules.</div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div class="card-title"><span data-ico="shield"></span> Hub Audit Log &amp; Aria2 Engine</div>
              <div style="display:flex;gap:6px;">
                <button class="btn sm" id="saveAriaSessionBtn"><span data-ico="save"></span> Save Session</button>
                <button class="btn sm primary" id="loadAuditBtn"><span data-ico="refresh"></span> Hub Audit</button>
              </div>
            </div>
            <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">
              <input class="input" id="globalSpeedInput" placeholder="Global limit (e.g. 5M, 0=unlim)" style="flex:1;" />
              <button class="btn sm" id="setGlobalSpeedBtn">Set Speed</button>
              <input class="input" id="maxDlInput" placeholder="Max concurrent (e.g. 3)" style="width:150px;" />
              <button class="btn sm" id="setMaxDlBtn">Set Max</button>
            </div>
            <div id="auditOut" class="out-box">Click Hub Audit to view recent events.</div>
          </div>
        </div>
      </section>

      <!-- VIEW 7: FLEET MATRIX & UI STUDIO -->
      <section class="view" id="view-studio">
        <div class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <div class="card-title"><span data-ico="sliders"></span> UI Customization Studio (Nexus v5)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm" id="exportPrefsBtn"><span data-ico="upload"></span> Export Prefs</button>
              <button class="btn sm danger" id="resetPrefsBtn">Reset</button>
            </div>
          </div>
          <div class="grid-3">
            <div class="stat-tile">
              <div class="stat-tile-k">Theme Palette (8 Themes)</div>
              <select class="select" id="prefTheme" style="width:100%;margin-top:6px;">
                <option value="obsidian">Obsidian Cyan</option>
                <option value="emerald">Emerald Matrix</option>
                <option value="amber">Amber Terminal</option>
                <option value="violet">Violet Nebula</option>
                <option value="rose">Rose Crimson</option>
                <option value="ocean">Deep Ocean</option>
                <option value="oled">OLED Pitch Black</option>
                <option value="arctic">Arctic Light</option>
              </select>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">Layout Density</div>
              <select class="select" id="prefDensity" style="width:100%;margin-top:6px;">
                <option value="comfortable">Comfortable</option>
                <option value="cozy">Cozy</option>
                <option value="compact">Compact</option>
                <option value="ultra">Ultra-Dense</option>
              </select>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">Motion Mode</div>
              <select class="select" id="prefMotion" style="width:100%;margin-top:6px;">
                <option value="fluid">Fluid</option>
                <option value="snappy">Snappy</option>
                <option value="reduced">Reduced (Zero Anim)</option>
              </select>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">UI Scale (<span id="scaleValLbl">100%</span>)</div>
              <input type="range" id="prefScale" min="85" max="115" step="5" value="100" style="width:100%;margin-top:10px;" />
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">Corner Radius</div>
              <select class="select" id="prefRadius" style="width:100%;margin-top:6px;">
                <option value="rounded">Rounded (14px)</option>
                <option value="sharp">Sharp (4px)</option>
                <option value="pill">Soft Pill (20px)</option>
              </select>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">Progress Bar Design</div>
              <select class="select" id="prefPbarStyle" style="width:100%;margin-top:6px;">
                <option value="quantum-pulse">Quantum Plasma Beam</option>
                <option value="equalizer-eq">Spectrum Equalizer</option>
                <option value="cyber-hud">Cyber Tactical HUD</option>
                <option value="striped">Turbo Industrial Stripe</option>
                <option value="liquid-aurora">Liquid Aurora Glass</option>
                <option value="orbit-rail">Orbit Laser Rail</option>
              </select>
              <div class="pbar" style="margin-top:9px;"><div class="pfill active" style="width:68%;"></div></div>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">Download Size Format</div>
              <select class="select" id="prefSizeFormat" style="width:100%;margin-top:6px;">
                <option value="auto">Auto (1.45 GB)</option>
                <option value="gb_mb">Compound (1 GB 460 MB)</option>
                <option value="mb_only">Always MB (1484.8 MB)</option>
              </select>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-k">Surface Effects</div>
              <div style="display:flex;gap:8px;margin-top:8px;">
                <button class="btn sm" id="toggleGlassBtn" style="flex:1;">Glass: ON</button>
                <button class="btn sm" id="toggleGridBtn" style="flex:1;">Grid: ON</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <div class="card-title"><span data-ico="barChart"></span> Multi-Device Fleet Matrix</div>
          </div>
          <div class="tbl-wrap">
            <table>
              <thead>
                <tr><th>Pin</th><th>Device</th><th>Status</th><th>Speed</th><th>Active / Wait</th><th>Free / Total</th><th>Aria2</th><th>Platform</th></tr>
              </thead>
              <tbody id="fleetMatrixBody"></tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-title"><span data-ico="bolt"></span> Nexus v5 Upgrades &amp; Capabilities</div>
            <span class="badge active" id="upgradeCountBadge">95+ UI · 70+ Features</span>
          </div>
          <div class="chip-list" id="upgradesInventory"></div>
        </div>
      </section>
    </main>
  </div>
</div>

<!-- Mobile Bottom Nav -->
<nav class="bottom-nav" id="bottomNav">
  <button class="nav-btn active" data-view="downloads"><span data-ico="bolt"></span><span>Tasks</span></button>
  <button class="nav-btn" data-view="active"><span data-ico="activity"></span><span>Live</span></button>
  <button class="nav-btn" data-view="terminal"><span data-ico="terminal"></span><span>Shell</span></button>
  <button class="nav-btn" data-view="files"><span data-ico="folder"></span><span>Files</span></button>
  <button class="nav-btn" data-view="network"><span data-ico="wifi"></span><span>Net</span></button>
  <button class="nav-btn" data-view="device"><span data-ico="smartphone"></span><span>Dev</span></button>
  <button class="nav-btn" data-view="automation"><span data-ico="clock"></span><span>Auto</span></button>
  <button class="nav-btn" data-view="studio"><span data-ico="sliders"></span><span>Studio</span></button>
</nav>

<!-- Inspector Drawer -->
<aside class="drawer" id="inspectorDrawer">
  <div class="card-head">
    <div class="card-title" id="drawerTitle">Inspector</div>
    <button class="btn sm" id="closeDrawerBtn"><span data-ico="x"></span></button>
  </div>
  <div id="drawerBody"></div>
</aside>

<!-- Command Palette Modal -->
<div class="modal-bg" id="cmdPaletteBg">
  <div class="modal">
    <input class="input" id="cpInput" placeholder="Type a command or view name..." style="width:100%;margin-bottom:10px;" />
    <div id="cpList" style="display:flex;flex-direction:column;gap:5px;max-height:340px;overflow-y:auto;"></div>
  </div>
</div>

<!-- Generic Modal -->
<div class="modal-bg" id="modalBg">
  <div class="modal">
    <div class="card-head">
      <div class="card-title" id="modalTitle">Action</div>
      <button class="btn sm" id="closeModalBtn"><span data-ico="x"></span></button>
    </div>
    <div id="modalBody"></div>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
const BOOT = ${boot};
const SVG_PATHS = {
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  smartphone: '<rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  film: '<rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/>',
  sidebar: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="3" x2="9" y2="21"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  play: '<polygon points="5 3 19 12 5 21 5 3"/>',
  stop: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  gauge: '<path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  arrowUp: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  barChart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  battery: '<rect x="1" y="6" width="18" height="12" rx="2" ry="2"/><line x1="23" y1="13" x2="23" y2="11"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  maximize: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor"/>',
  starOff: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
  chevronRight: '<polyline points="9 18 15 12 9 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  hash: '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
};
function svgIcon(name, cls = "") {
  const p = SVG_PATHS[name] || SVG_PATHS.bolt;
  return '<svg class="ico ' + cls + '" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
}
if (typeof document !== "undefined" && typeof document.querySelectorAll === "function") {
  document.querySelectorAll("[data-ico]").forEach((el) => {
    el.innerHTML = svgIcon(el.dataset.ico);
  });
}
let state = { devices: [], snapshots: {} };
let activeSpeedHistory = new Array(32).fill(0);
let activePartsCache = {};
let termBgMode = false;
let lastFgCmd = "";
let scJob = null;
let scTimer = null;
let selectedDevice = BOOT.device || "";
let activeView = "downloads";
let activeFilter = "active";
let taskViewMode = "cards";
let selectedTasks = new Set();
let speedHistory = new Array(32).fill(0);
let peakSpeed = 0;
let ws = null;
let wsReconnectTimer = null;
let lastSyncTs = Date.now();
let initialGidHandled = false;
let filesLoadedOnce = false;
let currentSubdir = "";
let currentFilePage = 0;
let totalFilePages = 1;
let currentFileView = "list";
let currentFileType = "all";
let lastFileItems = [];
let termBroadcast = false;
let termWrap = true;
let termFontSize = 13;
let notifications = [];

const PREFS_KEY = "rdm_nexus_prefs_v5";
let prefs = {
  theme: "obsidian",
  density: "comfortable",
  motion: "fluid",
  radius: "rounded",
  pbarStyle: "quantum-pulse",
  sizeFormat: "auto",
  scale: 100,
  glass: true,
  grid: true,
  sidebarCollapsed: false,
  pinned: [],
};
try {
  const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
  prefs = { ...prefs, ...saved };
} catch {}

function applyPrefs() {
  document.documentElement.setAttribute("data-theme", prefs.theme);
  document.documentElement.setAttribute("data-density", prefs.density);
  document.documentElement.setAttribute("data-motion", prefs.motion);
  document.documentElement.setAttribute("data-radius", prefs.radius || "rounded");
  document.documentElement.setAttribute("data-pbar", prefs.pbarStyle || "neon-flow");
  document.documentElement.setAttribute("data-glass", prefs.glass === false ? "off" : "on");
  document.documentElement.setAttribute("data-grid", prefs.grid === false ? "off" : "on");
  document.documentElement.style?.setProperty?.("--ui-scale", String((prefs.scale || 100) / 100));
  document.getElementById("appShell")?.classList.toggle("collapsed", Boolean(prefs.sidebarCollapsed));

  const pt = document.getElementById("prefTheme"); if (pt) pt.value = prefs.theme;
  const pd = document.getElementById("prefDensity"); if (pd) pd.value = prefs.density;
  const pm = document.getElementById("prefMotion"); if (pm) pm.value = prefs.motion;
  const pr = document.getElementById("prefRadius"); if (pr) pr.value = prefs.radius || "rounded";
  const pp = document.getElementById("prefPbarStyle"); if (pp) pp.value = prefs.pbarStyle || "neon-flow";
  const qpp = document.getElementById("quickPbarSelect"); if (qpp) qpp.value = prefs.pbarStyle || "neon-flow";
  const psf = document.getElementById("prefSizeFormat"); if (psf) psf.value = prefs.sizeFormat || "auto";
  const qsf = document.getElementById("quickSizeFmtSelect"); if (qsf) qsf.value = prefs.sizeFormat || "auto";
  const ps = document.getElementById("prefScale"); if (ps) ps.value = String(prefs.scale || 100);
  const sl = document.getElementById("scaleValLbl"); if (sl) sl.textContent = (prefs.scale || 100) + "%";
  const gb = document.getElementById("toggleGlassBtn"); if (gb) gb.textContent = "Glass: " + (prefs.glass === false ? "OFF" : "ON");
  const grb = document.getElementById("toggleGridBtn"); if (grb) grb.textContent = "Grid: " + (prefs.grid === false ? "OFF" : "ON");
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
}
applyPrefs();

function cycleTheme() {
  const list = ["obsidian", "emerald", "amber", "violet", "rose", "ocean", "oled", "arctic"];
  prefs.theme = list[(list.indexOf(prefs.theme) + 1) % list.length];
  applyPrefs();
  toast("Theme: " + prefs.theme);
}
function cycleMotionMode() {
  const list = ["fluid", "snappy", "reduced"];
  prefs.motion = list[(list.indexOf(prefs.motion) + 1) % list.length];
  applyPrefs();
  toast("Motion: " + prefs.motion);
}

/* Helpers */
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function fmtBytes(n) {
  if (!n || n <= 0) return "0 B";
  const val = Number(n);
  const mode = (prefs && prefs.sizeFormat) || "auto";
  if (mode === "gb_mb") {
    const gb = Math.floor(val / 1073741824);
    const mb = Math.floor((val % 1073741824) / 1048576);
    if (gb > 0) return gb + " GB " + mb + " MB";
    if (val >= 1048576) return (val / 1048576).toFixed(1) + " MB";
  } else if (mode === "mb_only") {
    if (val >= 102400) return (val / 1048576).toFixed(1) + " MB";
  }
  const u = ["B","KB","MB","GB","TB"];
  let v = val, i = 0;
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
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastT);
  window.__toastT = setTimeout(() => el.classList.remove("show"), 2600);
}
function addNotif(msg) {
  notifications.unshift({ ts: new Date().toLocaleTimeString(), msg });
  if (notifications.length > 40) notifications.pop();
  const c = document.getElementById("notifCount");
  if (c) c.textContent = String(notifications.length);
}
function targetDevice() {
  if (selectedDevice) return selectedDevice;
  const online = (state.devices || []).find(d => d.online);
  return online ? online.device_id : "";
}
function onlineDeviceIds() {
  if (selectedDevice) return [selectedDevice];
  return (state.devices || []).filter(d => d.online).map(d => d.device_id);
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

/* Navigation */
function switchView(view) {
  if (!view) return;
  activeView = view;
  document.querySelectorAll("[data-view]").forEach(el => {
    el.classList.toggle("active", el.dataset.view === view);
  });
  document.querySelectorAll(".view").forEach(v => {
    v.classList.toggle("active", v.id === "view-" + view);
  });
  if (view === "files" && !filesLoadedOnce) { filesLoadedOnce = true; loadFiles(0); }
  if (view === "device") { loadDeviceHealth(); }
  if (view === "automation") { loadSchedules(); loadHubAudit(); }
  if (view === "terminal") { setTimeout(() => { ensureActivePtySession(); fitActiveTerminal(); focusTermInput(); }, 40); }
  else { render(false); }
}
["sideNav", "tabletNav", "bottomNav"].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (btn) switchView(btn.dataset.view);
  });
});

/* Deterministic Zero-Shake Fleet Renderer */
const fleetNodes = new Map();
let lastFleetOrder = "";

function sortDevicesDeterministic(devices) {
  return [...devices].sort((a, b) => {
    if (Boolean(a.online) !== Boolean(b.online)) return a.online ? -1 : 1;
    const ap = (prefs.pinned || []).includes(a.device_id) ? 0 : 1;
    const bp = (prefs.pinned || []).includes(b.device_id) ? 0 : 1;
    if (ap !== bp) return ap - bp;
    const n = String(a.name || "").localeCompare(String(b.name || ""));
    return n !== 0 ? n : String(a.device_id).localeCompare(String(b.device_id));
  });
}

function pickDevice(id) {
  selectedDevice = id;
  render(false);
}

function renderFleet(devices) {
  const fleetEl = document.getElementById("fleetStrip");
  if (!fleetEl) return;
  const sorted = sortDevicesDeterministic(devices);
  const onlineCount = sorted.filter(d => d.online).length;
  const items = [
    {
      key: "__all__", id: "",
      titleHtml: svgIcon("globe", "ico-sm") + " <span>All Devices</span>",
      rightHtml: esc(onlineCount + "/" + sorted.length),
      rightColor: "var(--green)", sub: "Fleet overview",
      pct: sorted.length ? (onlineCount / sorted.length) * 100 : 0,
    },
    ...sorted.map(d => ({
      key: d.device_id, id: d.device_id,
      titleHtml: '<span class="dot-status ' + (d.online ? "on" : "off") + '"></span> <span>' + esc(d.name || d.device_id) + '</span>',
      rightHtml: ((prefs.pinned || []).includes(d.device_id) ? svgIcon("star", "ico-sm") + " " : "") + esc(d.device_id),
      rightColor: "var(--muted)",
      sub: fmtBytes(d.download_speed) + "/s · " + fmtBytes(d.free_bytes) + " free",
      pct: d.total_bytes > 0 ? Math.min(100, Math.max(0, ((d.total_bytes - d.free_bytes) / d.total_bytes) * 100)) : 0,
    })),
  ];

  const orderSig = items.map(i => i.key).join("|");
  const activeKeys = new Set(items.map(i => i.key));
  for (const [k, node] of fleetNodes.entries()) {
    if (!activeKeys.has(k)) { node.remove(); fleetNodes.delete(k); }
  }
  const needReorder = orderSig !== lastFleetOrder;
  lastFleetOrder = orderSig;

  items.forEach((it, idx) => {
    let el = fleetNodes.get(it.key);
    if (!el) {
      el = document.createElement("button");
      el.className = "dev-card";
      el.dataset.pickDevice = it.id;
      el.innerHTML =
        '<div class="dev-card-top"><span class="dc-title" style="display:inline-flex;align-items:center;gap:6px;"></span><span class="dc-right" style="display:inline-flex;align-items:center;gap:4px;"></span></div>' +
        '<div class="dev-card-sub"></div>' +
        '<div class="mini-bar"><div class="mini-fill"></div></div>';
      fleetNodes.set(it.key, el);
      fleetEl.appendChild(el);
    }
    el.classList.toggle("active", selectedDevice === it.id);
    const tEl = el.querySelector(".dc-title");
    if (tEl && tEl.innerHTML !== it.titleHtml) tEl.innerHTML = it.titleHtml;
    const rEl = el.querySelector(".dc-right");
    if (rEl && rEl.innerHTML !== it.rightHtml) rEl.innerHTML = it.rightHtml;
    if (rEl) rEl.style.color = it.rightColor;
    const sEl = el.querySelector(".dev-card-sub");
    if (sEl && sEl.textContent !== it.sub) sEl.textContent = it.sub;
    const fEl = el.querySelector(".mini-fill");
    if (fEl) fEl.style.width = it.pct.toFixed(0) + "%";
    if (needReorder && fleetEl.children[idx] !== el) {
      fleetEl.insertBefore(el, fleetEl.children[idx] || null);
    }
  });
}

document.getElementById("fleetStrip")?.addEventListener("click", (e) => {
  const card = e.target.closest("[data-pick-device]");
  if (card) pickDevice(card.dataset.pickDevice || "");
});

/* Sparkline */
function drawSpark() {
  const svg = document.getElementById("spark");
  if (!svg) return;
  const max = Math.max(1024, ...speedHistory);
  const w = 180, h = 42, step = w / (speedHistory.length - 1);
  const pts = speedHistory.map((v, i) => {
    const x = (i * step).toFixed(1);
    const y = (h - 4 - ((v / max) * (h - 8))).toFixed(1);
    return x + "," + y;
  }).join(" ");
  const area = "0," + h + " " + pts + " " + w + "," + h;
  svg.innerHTML =
    '<defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#22d3ee" stop-opacity="0.45"/><stop offset="100%" stop-color="#22d3ee" stop-opacity="0.02"/></linearGradient></defs>' +
    '<polygon points="' + area + '" fill="url(#sg)"/>' +
    '<polyline points="' + pts + '" fill="none" stroke="#22d3ee" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
}

/* Main Render */
function getScopedTasks() {
  const devices = state.devices || [];
  const tasks = [];
  for (const d of devices) {
    if (selectedDevice && d.device_id !== selectedDevice) continue;
    const snap = (state.snapshots && state.snapshots[d.device_id]) || [];
    for (const t of snap) tasks.push({ device: d, task: t });
  }
  return tasks;
}

function render(pushSpark = false) {
  const devices = state.devices || [];
  if (selectedDevice && !devices.some(d => d.device_id === selectedDevice)) selectedDevice = "";
  const onlineCount = devices.filter(d => d.online).length;

  renderFleet(devices);
  if (typeof updateQuickQueueDeviceUi === "function") updateQuickQueueDeviceUi();

  const topSub = document.getElementById("topSubLabel");
  if (topSub) topSub.textContent = selectedDevice || ("All Devices (" + onlineCount + " online)");
  const tDev = document.getElementById("termDevLabel");
  if (tDev) tDev.textContent = targetDevice() || "offline";
  const bOnline = document.getElementById("badgeOnline");
  if (bOnline) bOnline.textContent = String(onlineCount);
  updateTermPromptUi();

  const scopedDevs = selectedDevice ? devices.filter(d => d.device_id === selectedDevice) : devices.filter(d => d.online);
  const totalSpeed = scopedDevs.reduce((a, d) => a + Number(d.download_speed || 0), 0);
  const totalActive = scopedDevs.reduce((a, d) => a + Number(d.num_active || 0), 0);
  const totalWait = scopedDevs.reduce((a, d) => a + Number(d.num_waiting || 0), 0);
  const totalFree = scopedDevs.reduce((a, d) => a + Number(d.free_bytes || 0), 0);

  if (totalSpeed > peakSpeed) peakSpeed = totalSpeed;
  if (pushSpark) {
    speedHistory.push(totalSpeed);
    if (speedHistory.length > 32) speedHistory.shift();
  }
  const avgSpeed = speedHistory.reduce((a, b) => a + b, 0) / speedHistory.length;

  const kSpd = document.getElementById("kpiSpeed"); if (kSpd) kSpd.textContent = fmtBytes(totalSpeed) + "/s";
  const kPk = document.getElementById("kpiPeakSub"); if (kPk) kPk.textContent = "Peak: " + fmtBytes(peakSpeed) + "/s · Avg: " + fmtBytes(avgSpeed) + "/s";
  const kQ = document.getElementById("kpiQueue"); if (kQ) kQ.textContent = totalActive + " / " + totalWait;
  const kQS = document.getElementById("kpiQueueSub"); if (kQS) kQS.textContent = onlineCount + " of " + devices.length + " online";
  const kFr = document.getElementById("kpiFree"); if (kFr) kFr.textContent = scopedDevs.length ? fmtBytes(totalFree) : "--";
  const kFrS = document.getElementById("kpiFreeSub"); if (kFrS) kFrS.textContent = selectedDevice || "All online devices";
  const bDl = document.getElementById("badgeDownloads"); if (bDl) bDl.textContent = String(totalActive + totalWait);

  const activeOnlyTasks = getScopedTasks().filter(x => x.task.status === "active");
  const activeOnlySpeed = activeOnlyTasks.reduce((a, x) => a + Number(x.task.download_speed || 0), 0);
  if (pushSpark) {
    activeSpeedHistory.push(activeOnlySpeed);
    if (activeSpeedHistory.length > 32) activeSpeedHistory.shift();
  }
  const bAf = document.getElementById("badgeActiveOnly"); if (bAf) bAf.textContent = String(activeOnlyTasks.length);
  const bAfBtn = document.getElementById("activeFocusBtnCount"); if (bAfBtn) bAfBtn.textContent = String(activeOnlyTasks.length);

  if (activeView === "terminal") return;

  drawSpark();
  renderTasks();
  renderActiveFocus(activeOnlyTasks, scopedDevs);
  renderFleetMatrix(devices);
}

function drawActiveSpark() {
  const svg = document.getElementById("activeSpark");
  if (!svg) return;
  const max = Math.max(1024, ...activeSpeedHistory);
  const w = 220, h = 46, step = w / (activeSpeedHistory.length - 1);
  const pts = activeSpeedHistory.map((v, i) => {
    const x = (i * step).toFixed(1);
    const y = (h - 4 - ((v / max) * (h - 8))).toFixed(1);
    return x + "," + y;
  }).join(" ");
  const area = "0," + h + " " + pts + " " + w + "," + h;
  svg.innerHTML =
    '<defs><linearGradient id="asg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#34d399" stop-opacity="0.45"/><stop offset="100%" stop-color="#34d399" stop-opacity="0.02"/></linearGradient></defs>' +
    '<polygon points="' + area + '" fill="url(#asg)"/>' +
    '<polyline points="' + pts + '" fill="none" stroke="#34d399" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
}

function renderActiveFocus(activeOnlyTasks, scopedDevs) {
  const listEl = document.getElementById("activeFocusList");
  if (!listEl) return;
  drawActiveSpark();

  const totalLen = activeOnlyTasks.reduce((a, x) => a + Number(x.task.total_length || 0), 0);
  const doneLen = activeOnlyTasks.reduce((a, x) => a + Number(x.task.completed_length || 0), 0);
  const remLen = Math.max(0, totalLen - doneLen);
  const curSpd = activeOnlyTasks.reduce((a, x) => a + Number(x.task.download_speed || 0), 0);
  const freeDisk = (scopedDevs || []).reduce((a, d) => a + Number(d.free_bytes || 0), 0);
  const pctDone = totalLen > 0 ? Math.min(100, (doneLen / totalLen) * 100) : 0;
  const diskImpact = freeDisk > 0 ? Math.min(100, (remLen / freeDisk) * 100) : 0;

  const setT = (id, txt) => { const n = document.getElementById(id); if (n) n.textContent = txt; };
  setT("afCount", String(activeOnlyTasks.length));
  setT("afSpeedSub", fmtBytes(curSpd) + "/s live · ETA " + fmtEta(curSpd > 0 ? remLen / curSpd : Infinity));
  setT("afStorage", fmtBytes(doneLen) + " / " + fmtBytes(totalLen));
  setT("afRemainSub", fmtBytes(remLen) + " remaining for active downloads");
  setT("afDiskPct", diskImpact.toFixed(1) + "%");
  setT("afDiskSub", fmtBytes(freeDisk) + " free on target");
  const bar = document.getElementById("afTotalBar");
  if (bar) bar.style.width = pctDone.toFixed(1) + "%";

  const pathsEl = document.getElementById("afStoragePaths");
  if (pathsEl) {
    if (activeOnlyTasks.length === 0) {
      pathsEl.innerHTML = '<span class="chip">No active downloads writing to disk</span>';
    } else {
      pathsEl.innerHTML = activeOnlyTasks.map(({ device, task }) => {
        const rem = Math.max(0, Number(task.total_length || 0) - Number(task.completed_length || 0));
        return '<span class="chip">' + svgIcon("folder", "ico-sm") + ' ' + esc(device.device_id) + ': ' + esc(task.dir || task.file_path || "~/downloads") + ' (' + fmtBytes(rem) + ' left)</span>';
      }).join("");
    }
  }

  if (activeOnlyTasks.length === 0) {
    listEl.innerHTML = '<div class="card"><div class="muted">No downloads are currently active. Queue or resume a download to monitor its parts, speed graph, and storage here.</div></div>';
    return;
  }

  listEl.innerHTML = activeOnlyTasks.map(({ device, task }) => {
    const tot = Number(task.total_length || 0);
    const comp = Number(task.completed_length || 0);
    const spd = Number(task.download_speed || 0);
    const pct = tot > 0 ? Math.min(100, (comp / tot) * 100) : 0;
    const rem = spd > 0 && tot > comp ? (tot - comp) / spd : Infinity;
    const conns = Number(task.connections || 0);
    const filledSegs = Math.round((pct / 100) * 16);
    let segHtml = "";
    for (let i = 0; i < 16; i++) {
      const cls = i < filledSegs ? "done" : (i === filledSegs && spd > 0 ? "head" : "");
      segHtml += '<div class="part-seg ' + cls + '"></div>';
    }
    const cacheKey = device.device_id + ":" + task.gid;
    const detail = activePartsCache[cacheKey];
    let partsHtml = "";
    if (detail) {
      const files = detail.files || [];
      const servers = (detail.servers || []).flatMap(s => s.servers || []);
      partsHtml =
        '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);font-size:0.74rem;">' +
          '<div class="muted" style="margin-bottom:4px;">Files / Parts (' + files.length + ') · Connected Servers (' + servers.length + ')</div>' +
          files.slice(0, 4).map((f, idx) => {
            const fl = Number(f.length || 0), fc = Number(f.completedLength || 0);
            const fp = fl > 0 ? ((fc / fl) * 100).toFixed(1) : "0.0";
            return '<div class="mono" style="margin-bottom:2px;">Part #' + (idx + 1) + ': ' + esc((f.path || "").split("/").pop() || "part") + ' — ' + fmtBytes(fc) + ' / ' + fmtBytes(fl) + ' (' + fp + '%)</div>';
          }).join("") +
          servers.slice(0, 4).map(sv =>
            '<div class="mono" style="color:var(--accent);">Conn: ' + esc((sv.currentUri || "").slice(0, 68)) + ' @ ' + fmtBytes(Number(sv.downloadSpeed || 0)) + '/s</div>'
          ).join("") +
        '</div>';
    }
    return (
      '<div class="task-card">' +
        '<div class="task-top">' +
          '<div class="task-name">' + esc(task.filename || task.gid) + '</div>' +
          '<span class="badge active">active · ' + conns + ' parts</span>' +
        '</div>' +
        '<div class="parts-strip" title="16-segment progress (' + pct.toFixed(1) + '%)">' + segHtml + '</div>' +
        '<div class="task-meta">' +
          '<span>' + svgIcon("smartphone", "ico-sm") + ' ' + esc(device.device_id) + '</span>' +
          '<span>' + svgIcon("barChart", "ico-sm") + ' ' + pct.toFixed(1) + '%</span>' +
          '<span>' + svgIcon("save", "ico-sm") + ' ' + fmtBytes(comp) + ' / ' + fmtBytes(tot) + '</span>' +
          '<span>' + svgIcon("bolt", "ico-sm") + ' ' + fmtBytes(spd) + '/s</span>' +
          '<span>' + svgIcon("clock", "ico-sm") + ' ' + fmtEta(rem) + '</span>' +
          '<span>' + svgIcon("server", "ico-sm") + ' ' + conns + ' conns</span>' +
        '</div>' +
        '<div class="task-actions">' +
          '<button class="btn sm primary" data-af-parts="' + esc(device.device_id) + ':' + esc(task.gid) + '">' + svgIcon("search", "ico-sm") + ' Parts &amp; Servers</button>' +
          '<button class="btn sm" data-op="pause" data-dev="' + esc(device.device_id) + '" data-gid="' + esc(task.gid) + '">' + svgIcon("pause", "ico-sm") + ' Pause</button>' +
          '<button class="btn sm" data-op="limit" data-dev="' + esc(device.device_id) + '" data-gid="' + esc(task.gid) + '">' + svgIcon("gauge", "ico-sm") + ' Limit</button>' +
          '<button class="btn sm" data-inspect-dev="' + esc(device.device_id) + '" data-inspect-gid="' + esc(task.gid) + '">' + svgIcon("fileText", "ico-sm") + ' Inspect</button>' +
        '</div>' +
        partsHtml +
      '</div>'
    );
  }).join("");
}

/* Keyed Zero-Flicker Task Renderer + Bounded Smooth Interpolator + Bulk Pagination */
const taskNodes = new Map();
const smoothAnchors = new Map();
let smoothRafId = 0;
let lastSmoothPaint = 0;
let lastTaskSig = "";
let lastTaskMode = "";
let taskPage = 0;
let taskPageSize = 50;

function startSmoothProgressLoop() {
  if (smoothRafId || typeof requestAnimationFrame !== "function") return;
  const step = (nowMs) => {
    smoothRafId = 0;
    if (prefs.motion === "reduced" || document.visibilityState === "hidden" || activeView !== "downloads" || smoothAnchors.size === 0 || smoothAnchors.size > 16) {
      return;
    }
    if (nowMs - lastSmoothPaint >= 48) {
      const dtFrame = lastSmoothPaint ? Math.min(0.25, (nowMs - lastSmoothPaint) / 1000) : 0.048;
      lastSmoothPaint = nowMs;
      for (const [key, anc] of smoothAnchors.entries()) {
        const el = taskNodes.get(key);
        if (!el || !anc || anc.tot <= 0 || taskViewMode !== "cards") continue;
        // Strictly bounded interpolation: never drift > 2.2s ahead of last real heartbeat
        const targetNow = Math.min(anc.tot, anc.comp + anc.spd * Math.min(2.2, Math.max(0, (Date.now() - anc.ts) / 1000)));
        if (targetNow >= anc.displayComp) {
          anc.displayComp = Math.min(anc.tot, anc.displayComp + (targetNow - anc.displayComp) * Math.min(1, dtFrame * 5) + anc.spd * dtFrame * 0.2);
          if (anc.displayComp > targetNow) anc.displayComp = targetNow;
        }
        const pct = Math.min(100, (anc.displayComp / anc.tot) * 100);
        const rem = anc.spd > 0 && anc.tot > anc.displayComp ? Math.max(0, Math.round((anc.tot - anc.displayComp) / anc.spd)) : 0;
        const pf = el.querySelector(".pfill");
        if (pf) pf.style.width = pct.toFixed(2) + "%";
        const pEl = el.querySelector(".tm-pct .tv");
        const pTxt = pct.toFixed(1) + "%";
        if (pEl && pEl.textContent !== pTxt) pEl.textContent = pTxt;
        const bEl = el.querySelector(".tm-bytes .tv");
        const bTxt = fmtBytes(anc.displayComp) + " / " + fmtBytes(anc.tot);
        if (bEl && bEl.textContent !== bTxt) bEl.textContent = bTxt;
        const eEl = el.querySelector(".tm-eta .tv");
        const eTxt = fmtEta(rem);
        if (eEl && eEl.textContent !== eTxt) eEl.textContent = eTxt;
      }
    }
    smoothRafId = requestAnimationFrame(step);
  };
  smoothRafId = requestAnimationFrame(step);
}

function updateTaskPager(totalCount, pageTasksLen, totalPages) {
  const bar = document.getElementById("taskPagerBar");
  if (!bar) return;
  if (totalCount === 0 || (taskPageSize === 0 && totalCount <= 25)) {
    bar.style.display = "none";
    return;
  }
  bar.style.display = "flex";
  const startIdx = taskPageSize > 0 ? taskPage * taskPageSize + 1 : 1;
  const endIdx = taskPageSize > 0 ? Math.min(totalCount, taskPage * taskPageSize + pageTasksLen) : totalCount;
  const info = document.getElementById("taskPagerInfo");
  if (info) info.textContent = "Showing " + startIdx + "–" + endIdx + " of " + totalCount + " tasks";
  const lbl = document.getElementById("taskPageNumLbl");
  if (lbl) lbl.textContent = "Page " + (taskPage + 1) + " / " + Math.max(1, totalPages);
  const prevBtn = document.getElementById("taskPrevPageBtn");
  const nextBtn = document.getElementById("taskNextPageBtn");
  if (prevBtn) prevBtn.disabled = taskPage <= 0;
  if (nextBtn) nextBtn.disabled = taskPage >= totalPages - 1;
}

function renderTasks() {
  const container = document.getElementById("taskContainer");
  if (!container) return;
  let tasks = getScopedTasks();
  const errTotal = tasks.filter(x => x.task.status === "error").length;
  const retryAllBtn = document.getElementById("retryAllErrBtn");
  const cleanErrBtn = document.getElementById("cleanErrBtn");
  if (retryAllBtn) {
    retryAllBtn.style.display = (errTotal > 0 || activeFilter === "error") ? "inline-flex" : "none";
    retryAllBtn.disabled = errTotal === 0;
    retryAllBtn.innerHTML = svgIcon("refresh", "ico-sm") + " Retry All (" + errTotal + ")";
  }
  if (cleanErrBtn) {
    cleanErrBtn.style.display = (errTotal > 0 || activeFilter === "error") ? "inline-flex" : "none";
    cleanErrBtn.disabled = errTotal === 0;
    cleanErrBtn.innerHTML = svgIcon("trash", "ico-sm") + " Clean Errors (" + errTotal + ")";
  }

  if (!initialGidHandled && BOOT.gid && tasks.length > 0) {
    initialGidHandled = true;
    const match = tasks.find(x => x.task.gid === BOOT.gid);
    if (match && (match.task.status === "complete" || match.task.status === "error" || match.task.status === "removed")) {
      activeFilter = "all";
      document.querySelectorAll("#statusFilterTabs .pill-tab").forEach(b => b.classList.toggle("active", b.dataset.filter === "all"));
    }
  }

  if (activeFilter === "active") tasks = tasks.filter(x => ["active","waiting","paused"].includes(x.task.status));
  else if (activeFilter === "paused") tasks = tasks.filter(x => x.task.status === "paused");
  else if (activeFilter === "complete") tasks = tasks.filter(x => x.task.status === "complete");
  else if (activeFilter === "error") tasks = tasks.filter(x => x.task.status === "error");

  const q = (document.getElementById("taskSearchInput")?.value || "").trim().toLowerCase();
  if (q) tasks = tasks.filter(x => (x.task.filename || "").toLowerCase().includes(q) || (x.task.gid || "").toLowerCase().includes(q));

  const sortBy = document.getElementById("taskSortSelect")?.value || "status";
  tasks.sort((a, b) => {
    if (sortBy === "speed") return (b.task.download_speed || 0) - (a.task.download_speed || 0);
    if (sortBy === "size") return (b.task.total_length || 0) - (a.task.total_length || 0);
    if (sortBy === "name") return String(a.task.filename || "").localeCompare(String(b.task.filename || ""));
    if (sortBy === "progress") {
      const pa = a.task.total_length ? a.task.completed_length / a.task.total_length : 0;
      const pb = b.task.total_length ? b.task.completed_length / b.task.total_length : 0;
      return pb - pa;
    }
    const order = { active: 0, waiting: 1, paused: 2, error: 3, complete: 4, removed: 5 };
    return (order[a.task.status] ?? 9) - (order[b.task.status] ?? 9);
  });

  const totalCount = tasks.length;
  const totalPages = taskPageSize > 0 ? Math.max(1, Math.ceil(totalCount / taskPageSize)) : 1;
  if (taskPage >= totalPages) taskPage = Math.max(0, totalPages - 1);
  const pageTasks = taskPageSize > 0 ? tasks.slice(taskPage * taskPageSize, (taskPage + 1) * taskPageSize) : tasks;
  updateTaskPager(totalCount, pageTasks.length, totalPages);

  if (pageTasks.length === 0) {
    taskNodes.clear();
    smoothAnchors.clear();
    lastTaskSig = "";
    lastTaskMode = taskViewMode;
    container.innerHTML = '<div class="card" style="text-align:center;color:var(--muted);padding:28px;">No matching tasks. Paste a URL above to start a download.</div>';
    return;
  }

  if (taskViewMode === "table") {
    let tbody = document.getElementById("taskTableBody");
    if (lastTaskMode !== "table" || !tbody) {
      taskNodes.clear();
      smoothAnchors.clear();
      lastTaskSig = "";
      lastTaskMode = "table";
      container.innerHTML = '<div class="tbl-wrap"><table><thead><tr><th></th><th>Name</th><th>Device</th><th>Status</th><th>Progress</th><th>Speed</th><th>Actions</th></tr></thead><tbody id="taskTableBody"></tbody></table></div>';
      tbody = document.getElementById("taskTableBody");
    }
    const sig = pageTasks.map(x => x.device.device_id + ":" + x.task.gid + ":" + x.task.status).join("|");
    const activeKeys = new Set(pageTasks.map(x => x.device.device_id + ":" + x.task.gid));
    for (const [k, node] of taskNodes.entries()) {
      if (!activeKeys.has(k)) { node.remove(); taskNodes.delete(k); }
    }
    const needReorder = sig !== lastTaskSig;
    lastTaskSig = sig;

    pageTasks.forEach(({ device, task }, idx) => {
      const key = device.device_id + ":" + task.gid;
      const pct = task.total_length > 0 ? Math.min(100, (task.completed_length / task.total_length) * 100) : 0;
      let tr = taskNodes.get(key);
      if (!tr || tr.dataset.status !== task.status) {
        const next = document.createElement("tr");
        next.dataset.taskKey = key;
        next.dataset.status = task.status;
        next.innerHTML =
          '<td><input type="checkbox" class="t-chk" data-sel-task="' + esc(key) + '" /></td>' +
          '<td class="t-name"><b></b></td>' +
          '<td class="mono t-dev"></td>' +
          '<td><span class="badge ' + esc(task.status) + '">' + esc(task.status) + '</span></td>' +
          '<td class="num t-prog"></td>' +
          '<td class="num t-spd"></td>' +
          '<td>' + buildTaskButtonsHtml(device.device_id, task) + '</td>';
        if (tr && tr.parentNode === tbody) tbody.replaceChild(next, tr);
        else tbody.appendChild(next);
        tr = next;
        taskNodes.set(key, tr);
      }
      const chk = tr.querySelector(".t-chk");
      if (chk) chk.checked = selectedTasks.has(key);
      const nm = tr.querySelector(".t-name b");
      const nameTxt = task.filename || task.gid;
      if (nm && nm.textContent !== nameTxt) nm.textContent = nameTxt;
      const dv = tr.querySelector(".t-dev");
      if (dv && dv.textContent !== device.device_id) dv.textContent = device.device_id;
      const pr = tr.querySelector(".t-prog");
      const prTxt = pct.toFixed(1) + "% (" + fmtBytes(task.completed_length) + "/" + fmtBytes(task.total_length) + ")";
      if (pr && pr.textContent !== prTxt) pr.textContent = prTxt;
      const sp = tr.querySelector(".t-spd");
      const spTxt = fmtBytes(task.download_speed) + "/s";
      if (sp && sp.textContent !== spTxt) sp.textContent = spTxt;
      if (needReorder && tbody.children[idx] !== tr) {
        tbody.insertBefore(tr, tbody.children[idx] || null);
      }
    });
    return;
  }

  const sig = pageTasks.map(x => x.device.device_id + ":" + x.task.gid + ":" + x.task.status).join("|");
  if (lastTaskMode !== "cards") {
    container.innerHTML = "";
    taskNodes.clear();
  }
  lastTaskMode = "cards";
  const activeKeys = new Set(pageTasks.map(x => x.device.device_id + ":" + x.task.gid));
  for (const [k, node] of taskNodes.entries()) {
    if (!activeKeys.has(k)) { node.remove(); taskNodes.delete(k); }
  }
  const needReorder = sig !== lastTaskSig;
  lastTaskSig = sig;

  pageTasks.forEach(({ device, task }, idx) => {
    const key = device.device_id + ":" + task.gid;
    const pct = task.total_length > 0 ? Math.min(100, (task.completed_length / task.total_length) * 100) : 0;
    const rem = task.total_length > task.completed_length && task.download_speed > 0
      ? Math.floor((task.total_length - task.completed_length) / task.download_speed) : null;

    let el = taskNodes.get(key);
    if (!el || el.dataset.status !== task.status) {
      const next = document.createElement("div");
      next.className = "task";
      next.dataset.taskKey = key;
      next.dataset.status = task.status;
      const isGdown = String(task.gid || "").startsWith("gd_");
      next.innerHTML =
        '<div class="task-top">' +
          '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
            '<input type="checkbox" class="t-chk" data-sel-task="' + esc(key) + '" />' +
            '<div class="task-name"></div>' +
            (isGdown ? '<span class="badge active" style="font-size:0.65rem;padding:2px 6px;">gdown</span>' : '') +
          '</div>' +
          '<span class="badge ' + esc(task.status) + '">' + esc(task.status) + '</span>' +
        '</div>' +
        '<div class="pbar"><div class="pfill ' + esc(task.status) + '"></div></div>' +
        '<div class="task-meta">' +
          '<span class="tm-dev">' + svgIcon("smartphone", "ico-sm") + ' <span class="tv"></span></span>' +
          '<span class="tm-pct">' + svgIcon("barChart", "ico-sm") + ' <span class="tv"></span></span>' +
          '<span class="tm-bytes">' + svgIcon("save", "ico-sm") + ' <span class="tv"></span></span>' +
          '<span class="tm-spd">' + svgIcon("bolt", "ico-sm") + ' <span class="tv"></span></span>' +
          '<span class="tm-eta">' + svgIcon("clock", "ico-sm") + ' <span class="tv"></span></span>' +
          '<span class="mono tm-gid">' + svgIcon("hash", "ico-sm") + ' <span class="tv"></span></span>' +
        '</div>' +
        '<div class="tm-err" style="display:none;margin:6px 0;padding:6px 9px;border-radius:8px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.28);color:#fda4af;font-size:0.75rem;"></div>' +
        '<div class="task-actions">' + buildTaskButtonsHtml(device.device_id, task) +
          '<button class="btn sm" data-inspect-dev="' + esc(device.device_id) + '" data-inspect-gid="' + esc(task.gid) + '">' + svgIcon("search", "ico-sm") + ' Inspect</button>' +
        '</div>';
      if (el && el.parentNode === container) container.replaceChild(next, el);
      else container.appendChild(next);
      el = next;
      taskNodes.set(key, el);
    }

    el.classList.toggle("selected", selectedTasks.has(key));
    const chk = el.querySelector(".t-chk");
    if (chk) chk.checked = selectedTasks.has(key);
    const nm = el.querySelector(".task-name");
    const nameTxt = task.filename || task.gid;
    if (nm && nm.textContent !== nameTxt) nm.textContent = nameTxt;
    const prevAnc = smoothAnchors.get(key);
    const isSmoothActive = task.status === "active" && task.download_speed > 0 && task.total_length > 0 && prefs.motion !== "reduced";
    const pf = el.querySelector(".pfill");
    if (pf && !isSmoothActive) pf.style.width = pct.toFixed(1) + "%";
    else if (pf && !prevAnc) pf.style.width = pct.toFixed(2) + "%";
    const setMeta = (sel, txt) => {
      const n = el.querySelector(sel + " .tv");
      if (n && n.textContent !== txt) n.textContent = txt;
    };
    setMeta(".tm-dev", device.device_id);
    if (!isSmoothActive || !prevAnc) {
      setMeta(".tm-pct", pct.toFixed(1) + "%");
      setMeta(".tm-bytes", fmtBytes(task.completed_length) + " / " + fmtBytes(task.total_length));
      setMeta(".tm-eta", fmtEta(rem));
    }
    setMeta(".tm-spd", fmtBytes(task.download_speed) + "/s");
    setMeta(".tm-gid", task.gid);
    const errBox = el.querySelector(".tm-err");
    if (errBox) {
      if (task.status === "error" && task.error_message) {
        errBox.style.display = "block";
        errBox.textContent = task.error_message;
      } else {
        errBox.style.display = "none";
      }
    }

    if (needReorder && container.children[idx] !== el) {
      container.insertBefore(el, container.children[idx] || null);
    }

    if (isSmoothActive) {
      const compNum = Number(task.completed_length || 0);
      const spdNum = Number(task.download_speed || 0);
      const totNum = Number(task.total_length || 0);
      if (!prevAnc) {
        smoothAnchors.set(key, { comp: compNum, displayComp: compNum, spd: spdNum, tot: totNum, ts: Date.now() });
      } else if (prevAnc.comp !== compNum || prevAnc.spd !== spdNum) {
        // Keep displayComp monotonic unless a genuine file reset (>5% drop) occurred
        const keepDisp = (compNum + totNum * 0.05 < prevAnc.displayComp) ? compNum : prevAnc.displayComp;
        prevAnc.comp = compNum;
        prevAnc.displayComp = keepDisp;
        prevAnc.spd = spdNum;
        prevAnc.tot = totNum;
        prevAnc.ts = Date.now();
      }
    } else {
      smoothAnchors.delete(key);
    }
  });
  for (const k of Array.from(smoothAnchors.keys())) {
    if (!activeKeys.has(k)) smoothAnchors.delete(k);
  }
  if (smoothAnchors.size > 0) startSmoothProgressLoop();
}

function buildTaskButtonsHtml(devId, task) {
  const d = esc(devId), g = esc(task.gid), fn = esc(task.filename || "");
  const isGdown = String(task.gid || "").startsWith("gd_");
  if (task.status === "active" || task.status === "waiting") {
    return (
      '<button class="btn sm" data-op="pause" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("pause", "ico-sm") + ' Pause</button>' +
      (isGdown ? '' : '<button class="btn sm" data-op="link" data-dev="' + d + '" data-gid="' + g + '" data-name="' + fn + '">' + svgIcon("link", "ico-sm") + ' Link</button>') +
      (isGdown ? '' : '<button class="btn sm" data-op="limit" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("gauge", "ico-sm") + ' Limit</button>') +
      (!isGdown && task.status === "waiting" ? '<button class="btn sm" data-op="top" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("arrowUp", "ico-sm") + ' Top</button>' : '') +
      '<button class="btn sm warn" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("stop", "ico-sm") + ' Stop</button>' +
      '<button class="btn sm danger" data-op="delete" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("trash", "ico-sm") + ' Delete</button>'
    );
  }
  if (task.status === "paused") {
    return (
      '<button class="btn sm primary" data-op="resume" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("play", "ico-sm") + ' Resume</button>' +
      (isGdown ? '' : '<button class="btn sm" data-op="link" data-dev="' + d + '" data-gid="' + g + '" data-name="' + fn + '">' + svgIcon("link", "ico-sm") + ' Link</button>') +
      (isGdown ? '' : '<button class="btn sm" data-op="limit" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("gauge", "ico-sm") + ' Limit</button>') +
      '<button class="btn sm warn" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("stop", "ico-sm") + ' Stop</button>' +
      '<button class="btn sm danger" data-op="delete" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("trash", "ico-sm") + ' Delete</button>'
    );
  }
  if (task.status === "error") {
    return (
      '<button class="btn sm primary" data-op="retry" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("refresh", "ico-sm") + ' Retry</button>' +
      (isGdown ? '' : '<button class="btn sm" data-op="link" data-dev="' + d + '" data-gid="' + g + '" data-name="' + fn + '">' + svgIcon("link", "ico-sm") + ' Fix Link</button>') +
      '<button class="btn sm danger" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("trash", "ico-sm") + ' Clear</button>'
    );
  }
  return '<button class="btn sm danger" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">' + svgIcon("trash", "ico-sm") + ' Clear</button>';
}

async function handleTaskOp(op, dev, gid, name) {
  try {
    if (op === "pause" || op === "resume" || op === "retry") {
      await apiAction({ action: op, device_id: dev, gid });
      toast(op === "retry" ? "Retrying download" : op + " sent");
    } else if (op === "stop" || op === "delete") {
      await apiAction({ action: "cancel", device_id: dev, gid, delete_partial: op === "delete" });
      toast(op === "delete" ? "Deleted partial" : "Stopped");
    } else if (op === "top") {
      await apiAction({ action: "exec_tool", device_id: dev, tool: "aria2_top", args: { gid } });
      toast("Moved to top");
    } else if (op === "limit") {
      const lim = prompt("Speed limit for " + gid + " (e.g. 2M, 500K, 0):", "2M");
      if (lim === null) return;
      await apiAction({ action: "exec_tool", device_id: dev, tool: "aria2_task_limit", args: { gid, limit: lim } });
      toast("Limit updated");
    } else if (op === "link") {
      const url = prompt("New mirror/download URL for " + (name || gid) + ":");
      if (!url) return;
      await apiAction({ action: "update_url", device_id: dev, gid, url });
      toast("Link updated");
    }
    fetchState();
  } catch (err) { toast("Error: " + err.message); }
}

document.getElementById("taskContainer")?.addEventListener("click", (e) => {
  const sel = e.target.closest("[data-sel-task]");
  if (sel) {
    const k = sel.dataset.selTask;
    if (sel.checked) selectedTasks.add(k); else selectedTasks.delete(k);
    updateBatchBar();
    return;
  }
  const opBtn = e.target.closest("[data-op]");
  if (opBtn) {
    handleTaskOp(opBtn.dataset.op, opBtn.dataset.dev, opBtn.dataset.gid, opBtn.dataset.name);
    return;
  }
  const insp = e.target.closest("[data-inspect-gid]");
  if (insp) openTaskInspector(insp.dataset.inspectDev, insp.dataset.inspectGid);
});

function updateBatchBar() {
  const bar = document.getElementById("batchTaskBar");
  if (!bar) return;
  bar.style.display = selectedTasks.size > 0 ? "flex" : "none";
  const lbl = document.getElementById("batchCountLbl");
  if (lbl) lbl.textContent = selectedTasks.size + " selected";
}

async function openTaskInspector(dev, gid) {
  const task = ((state.snapshots && state.snapshots[dev]) || []).find(t => t.gid === gid);
  if (!task) return;
  const isGdown = String(task.gid || "").startsWith("gd_");
  document.getElementById("drawerTitle").textContent = isGdown ? "gdown Task Inspector" : "Task Inspector";
  const body = document.getElementById("drawerBody");
  body.innerHTML =
    '<div class="stat-tile" style="margin-bottom:10px;"><div class="stat-tile-k">Filename</div><div class="stat-tile-v">' + esc(task.filename) + '</div></div>' +
    '<div class="stat-tile" style="margin-bottom:10px;"><div class="stat-tile-k">Path</div><div class="stat-tile-v mono" style="font-size:0.78rem;">' + esc(task.file_path || task.dir_path) + '</div></div>' +
    '<div class="stat-tile" style="margin-bottom:10px;"><div class="stat-tile-k">GID / Engine</div><div class="stat-tile-v mono">' + esc(task.gid) + ' · ' + (isGdown ? 'gdown' : ((task.connections || 0) + ' conns')) + '</div></div>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">' +
      '<button class="btn sm" data-copy-text="' + esc(task.gid) + '">Copy GID</button>' +
      '<button class="btn sm" data-copy-text="' + esc(task.file_path || "") + '">Copy Path</button>' +
      (isGdown ? '' : '<button class="btn sm" data-insp-mirror="' + esc(dev) + '" data-insp-gid="' + esc(task.gid) + '">' + svgIcon("plus", "ico-sm") + ' Add Mirror</button>') +
    '</div>' +
    '<div class="stat-tile"><div class="stat-tile-k">' + (isGdown ? 'Live gdown Raw Telemetry &amp; Logs' : 'Live Aria2 Raw Telemetry') + '</div><div id="inspRawOut" class="out-box" style="margin-top:6px;">Loading task info...</div></div>';
  document.getElementById("inspectorDrawer").classList.add("open");
  try {
    const res = await apiAction({ action: "exec_tool", device_id: dev, tool: "aria2_info", args: { gid } });
    const el = document.getElementById("inspRawOut");
    if (el) el.textContent = JSON.stringify((res.data && res.data.raw) || res.data || res, null, 2);
  } catch (e) {
    const el = document.getElementById("inspRawOut");
    if (el) el.textContent = "Info unavailable: " + e.message;
  }
}

document.getElementById("drawerBody")?.addEventListener("click", async (e) => {
  const cp = e.target.closest("[data-copy-text]");
  if (cp) {
    navigator.clipboard?.writeText(cp.dataset.copyText || "");
    toast("Copied to clipboard");
    return;
  }
  const mir = e.target.closest("[data-insp-mirror]");
  if (mir) {
    const url = prompt("Mirror URL to add:");
    if (!url) return;
    try {
      await apiAction({ action: "exec_tool", device_id: mir.dataset.inspMirror, tool: "aria2_mirror", args: { gid: mir.dataset.inspGid, url } });
      toast("Mirror added");
    } catch (err) { toast(err.message); }
  }
});

/* =========================================================
   WINDOWS TERMINAL MULTI-TAB CLI
   ========================================================= */
let termTabs = [{ id: 1, title: "Termux 1", cwd: "~", lines: ["Remote Termux Shell ready."], history: [], histIdx: -1 }];
let activeTermId = 1;
let nextTermId = 2;

const KNOWN_CMDS = ["ls", "cd", "pwd", "df -h", "free -h", "ps aux", "ip a", "uptime", "uname -a", "aria2c --version", "cat ", "tail -n 50 ", "mkdir ", "rm ", "mv ", "cp ", "curl -I ", "ping -c 4 "];

function ansiToHtml(raw) {
  const s = esc(raw);
  let openSpans = 0;
  const out = s.replace(/\\x1b\\[([0-9;]*)m/g, (_, codes) => {
    if (!codes || codes === "0") {
      const close = "</span>".repeat(openSpans);
      openSpans = 0;
      return close;
    }
    const cls = codes.split(";").map(c => {
      if (c === "1") return "a-b";
      if (c === "2") return "a-d";
      if (c === "3") return "a-i";
      if (c === "4") return "a-u";
      if (/^3[0-7]$/.test(c)) return "a-" + c;
      return "";
    }).filter(Boolean).join(" ");
    if (!cls) return "";
    openSpans++;
    return '<span class="' + cls + '">';
  });
  return out + "</span>".repeat(openSpans);
}

function b64EncodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64DecodeBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function renderTermTabs() {
  const el = document.getElementById("termTabs");
  if (!el) return;
  el.innerHTML = termTabs.map(t =>
    '<button class="wt-tab' + (t.id === activeTermId ? " active" : "") + '" data-term-id="' + t.id + '">' +
    '<span>' + esc(t.title) + '</span>' +
    (termTabs.length > 1 ? '<span data-term-close="' + t.id + '" style="opacity:0.6;margin-left:4px;display:inline-flex;">' + svgIcon("x", "ico-sm") + '</span>' : '') +
    '</button>'
  ).join("");
  const b = document.getElementById("badgeTabs");
  if (b) b.textContent = String(termTabs.length);
}

function getActiveTerm() { return termTabs.find(t => t.id === activeTermId) || termTabs[0]; }

function updateTermPromptUi() {
  const tab = getActiveTerm();
  const lbl = document.getElementById("termPromptLbl");
  if (lbl && tab) lbl.textContent = "C:\\\\Termux\\\\" + (targetDevice() || "offline") + ">";
}

function setPtyBadge(text, cls = "active") {
  const b = document.getElementById("ptyStatusBadge");
  if (b) { b.textContent = text; b.className = "badge " + cls; }
}

function sendPtyData(tab, data) {
  if (!tab || !tab.ptySessionId || !tab.ptyDeviceId) return;
  const b64 = b64EncodeUtf8(data);
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: "pty_input", device_id: tab.ptyDeviceId, session_id: tab.ptySessionId, data_b64: b64 }));
  } else {
    apiAction({ action: "exec_tool", device_id: tab.ptyDeviceId, tool: "pty_input", args: { session_id: tab.ptySessionId, data_b64: b64 } }).catch(() => {});
  }
}

function sendPtyResize(tab, cols, rows) {
  const lbl = document.getElementById("ptySizeLbl");
  if (lbl) lbl.textContent = cols + "x" + rows;
  if (!tab || !tab.ptySessionId || !tab.ptyDeviceId) return;
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: "pty_resize", device_id: tab.ptyDeviceId, session_id: tab.ptySessionId, cols, rows }));
  } else {
    apiAction({ action: "exec_tool", device_id: tab.ptyDeviceId, tool: "pty_resize", args: { session_id: tab.ptySessionId, cols, rows } }).catch(() => {});
  }
}

let wideScrollMode = false;

function initTabTerminal(tab) {
  const host = document.getElementById("wtXtermHost");
  const fb = document.getElementById("wtFallbackWrap");
  if (!host) return;
  if (typeof window.Terminal !== "function") {
    if (fb) fb.classList.add("active");
    return;
  }
  if (fb) fb.classList.remove("active");
  if (tab.term) return;

  const pane = document.createElement("div");
  pane.className = "wt-xterm-pane" + (tab.id === activeTermId ? " active" : "");
  pane.id = "wtPane-" + tab.id;
  host.appendChild(pane);

  const term = new window.Terminal({
    cursorBlink: true,
    cursorStyle: "bar",
    fontFamily: '"Cascadia Mono", Consolas, "JetBrains Mono", monospace',
    fontSize: termFontSize,
    scrollback: 5000,
    theme: {
      background: "#0c0c0c",
      foreground: "#cccccc",
      cursor: "#ffffff",
      selectionBackground: "rgba(56, 189, 248, 0.35)",
      black: "#0c0c0c", red: "#c50f1f", green: "#13a10e", yellow: "#c19c00",
      blue: "#0037da", magenta: "#881798", cyan: "#3a96dd", white: "#cccccc",
      brightBlack: "#767676", brightRed: "#e74856", brightGreen: "#16c60c", brightYellow: "#f9f1a5",
      brightBlue: "#3b78ff", brightMagenta: "#b4009e", brightCyan: "#61d6d6", brightWhite: "#f2f2f2",
    },
  });
  let fitAddon = null;
  if (window.FitAddon && typeof window.FitAddon.FitAddon === "function") {
    fitAddon = new window.FitAddon.FitAddon();
    term.loadAddon(fitAddon);
  }
  term.open(pane);
  const helperTa = pane.querySelector(".xterm-helper-textarea");
  if (helperTa) {
    helperTa.setAttribute("autocomplete", "off");
    helperTa.setAttribute("autocorrect", "off");
    helperTa.setAttribute("autocapitalize", "off");
    helperTa.setAttribute("spellcheck", "false");
    helperTa.setAttribute("data-gramm", "false");
  }
  if (fitAddon) { try { fitAddon.fit(); } catch {} }

  term.writeln("Microsoft Windows / Termux PTY [Version 10.0.22631]");
  term.writeln("(c) Remote Download Manager Interactive Terminal. nano, vim, htop & servers supported.");
  term.writeln("");

  term.onData((data) => {
    if (!tab.ptyConnected) {
      if (data === "\\r") openPtyForTab(tab);
      return;
    }
    sendPtyData(tab, data);
  });

  tab.pane = pane;
  tab.term = term;
  tab.fitAddon = fitAddon;
}

function fitActiveTerminal() {
  const tab = getActiveTerm();
  if (!tab) return;
  termTabs.forEach(t => { if (t.pane) t.pane.classList.toggle("active", t.id === tab.id); });
  if (tab.term && tab.fitAddon) {
    try {
      tab.fitAddon.fit();
      sendPtyResize(tab, tab.term.cols, tab.term.rows);
    } catch {}
  }
}

async function openPtyForTab(tab) {
  if (!tab) return;
  initTabTerminal(tab);
  const dev = targetDevice();
  if (!dev) {
    setPtyBadge("OFFLINE", "error");
    if (tab.term) tab.term.writeln("\\x1b[31mNo online device selected.\\x1b[0m");
    return;
  }
  if (tab.ptyOpening) return;
  tab.ptyOpening = true;
  tab.ptyDeviceId = dev;
  tab.ptySessionId = "pty-" + tab.id + "-" + Date.now().toString(36);
  setPtyBadge("CONNECTING...", "waiting");
  const cols = tab.term ? tab.term.cols : 100;
  const rows = tab.term ? tab.term.rows : 30;
  try {
    const res = await apiAction({
      action: "exec_tool",
      device_id: dev,
      tool: "pty_open",
      args: { session_id: tab.ptySessionId, cwd: tab.cwd || "~", cols, rows },
    });
    const d = res.data || res;
    if (!d.ok) throw new Error(d.error || "Failed to open PTY");
    tab.ptyConnected = true;
    tab.title = dev + " · CMD";
    renderTermTabs();
    setPtyBadge("PTY LIVE · PID " + (d.pid || "?"), "active");
    fitActiveTerminal();
    focusTermInput();
  } catch (err) {
    tab.ptyConnected = false;
    setPtyBadge("PTY ERROR", "error");
    if (tab.term) tab.term.writeln("\\x1b[31mFailed to open PTY on " + dev + ": " + err.message + "\\x1b[0m");
  } finally {
    tab.ptyOpening = false;
  }
}

function ensureActivePtySession() {
  const tab = getActiveTerm();
  if (!tab) return;
  initTabTerminal(tab);
  if (typeof window.Terminal === "function" && !tab.ptyConnected && !tab.ptyOpening && targetDevice()) {
    openPtyForTab(tab);
  }
}

function closePtyForTab(tab) {
  if (tab && tab.ptySessionId && tab.ptyDeviceId) {
    apiAction({ action: "exec_tool", device_id: tab.ptyDeviceId, tool: "pty_close", args: { session_id: tab.ptySessionId } }).catch(() => {});
  }
  if (tab && tab.term) { try { tab.term.dispose(); } catch {} }
  if (tab && tab.pane) { tab.pane.remove(); }
}

function renderTermCanvas() {
  const canvas = document.getElementById("termCanvas");
  const tab = getActiveTerm();
  if (!canvas || !tab) return;
  canvas.style.fontSize = termFontSize + "px";
  canvas.innerHTML = (tab.lines || []).map(l => ansiToHtml(l)).join("<br>");
  canvas.scrollTop = canvas.scrollHeight;
}

function createTermTab() {
  const id = nextTermId++;
  const tab = { id, title: "CMD " + id, cwd: "~", lines: ["Session #" + id + " opened."], history: [], histIdx: -1, ptyConnected: false };
  termTabs.push(tab);
  activeTermId = id;
  renderTermTabs();
  updateTermPromptUi();
  if (typeof window.Terminal === "function") {
    openPtyForTab(tab);
  } else {
    renderTermCanvas();
  }
  focusTermInput();
}

function focusTermInput() {
  const fast = document.getElementById("wtFastInput");
  const tab = getActiveTerm();
  const isAlt = tab && tab.term && tab.term.buffer && tab.term.buffer.active && tab.term.buffer.active.type === "alternate";
  if (isAlt && tab && tab.term) { tab.term.focus(); return; }
  if (fast) { fast.focus(); return; }
  if (tab && tab.term) tab.term.focus();
  else document.getElementById("termInput")?.focus();
}

async function runShellCommand(cmdOverride) {
  const input = document.getElementById("termInput");
  const cmd = (cmdOverride ?? (input ? input.value : "")).trim();
  if (!cmd) return;
  if (!cmdOverride && input) input.value = "";
  const tab = getActiveTerm();
  if (tab && tab.term && tab.ptyConnected) {
    sendPtyData(tab, cmd + "\\r");
    return;
  }
  tab.history.unshift(cmd);
  tab.histIdx = -1;
  tab.lines.push("\\x1b[1;36m" + (tab.cwd || "~") + " $ " + cmd + "\\x1b[0m");
  renderTermCanvas();
  const dev = targetDevice();
  if (!dev) { tab.lines.push("\\x1b[31mNo online device.\\x1b[0m"); renderTermCanvas(); return; }
  try {
    const res = await apiAction({ action: "shell_exec", device_id: dev, command: cmd, cwd: tab.cwd || "~", timeout: 60 });
    const d = res.data || res;
    if (d.cwd) tab.cwd = d.cwd;
    if (d.stdout) tab.lines.push(d.stdout);
    if (d.stderr) tab.lines.push("\\x1b[31m" + d.stderr + "\\x1b[0m");
  } catch (err) { tab.lines.push("\\x1b[31mError: " + err.message + "\\x1b[0m"); }
  renderTermCanvas();
}

renderTermTabs();
initTabTerminal(getActiveTerm());

document.getElementById("termTabs")?.addEventListener("click", (e) => {
  const close = e.target.closest("[data-term-close]");
  if (close) {
    const id = Number(close.dataset.termClose);
    const victim = termTabs.find(t => t.id === id);
    if (victim) closePtyForTab(victim);
    termTabs = termTabs.filter(t => t.id !== id);
    if (activeTermId === id) activeTermId = termTabs[0].id;
    renderTermTabs(); fitActiveTerminal(); updateTermPromptUi();
    return;
  }
  const tabBtn = e.target.closest("[data-term-id]");
  if (tabBtn) {
    activeTermId = Number(tabBtn.dataset.termId);
    renderTermTabs(); ensureActivePtySession(); fitActiveTerminal(); updateTermPromptUi(); focusTermInput();
  }
});

document.getElementById("wtKeybar")?.addEventListener("click", (e) => {
  const tab = getActiveTerm();
  const kb = e.target.closest("[data-pty-key]");
  if (kb) {
    const map = {
      "ctrl-c": "\\x03", "ctrl-o": "\\x0f", "ctrl-x": "\\x18", "ctrl-z": "\\x1a", "ctrl-d": "\\x04",
      "tab": "\\t", "esc": "\\x1b", "up": "\\x1b[A", "down": "\\x1b[B", "left": "\\x1b[D", "right": "\\x1b[C",
      "pgup": "\\x1b[5~", "pgdn": "\\x1b[6~",
    };
    const seq = map[kb.dataset.ptyKey];
    if (seq && tab && tab.ptyConnected) {
      tab.echoQueue = [];
      tab.bsQueue = 0;
      sendPtyData(tab, seq);
      focusTermInput();
    }
    return;
  }
  const sb = e.target.closest("[data-pty-scroll]");
  if (sb && tab && tab.term) {
    if (sb.dataset.ptyScroll === "top") tab.term.scrollToTop();
    else tab.term.scrollToBottom();
    focusTermInput();
    return;
  }
  const cb = e.target.closest("[data-pty-cmd]");
  if (cb && tab && tab.ptyConnected) {
    sendPtyData(tab, cb.dataset.ptyCmd);
    focusTermInput();
  }
});

if (typeof ResizeObserver !== "undefined") {
  const hostEl = document.getElementById("wtXtermHost");
  if (hostEl) new ResizeObserver(() => { if (activeView === "terminal") fitActiveTerminal(); }).observe(hostEl);
}

function sendFastInput() {
  const inp = document.getElementById("wtFastInput");
  if (!inp) return;
  const cmd = inp.value;
  inp.value = "";
  const tab = getActiveTerm();
  if (!tab) return;
  if (cmd.trim()) {
    tab.history = tab.history || [];
    tab.history.unshift(cmd);
    if (tab.history.length > 60) tab.history.pop();
    tab.histIdx = -1;
  }
  if (tab.term && tab.ptyConnected) {
    tab.echoQueue = [];
    tab.bsQueue = 0;
    sendPtyData(tab, cmd + "\\r");
  } else {
    runShellCommand(cmd);
  }
}
document.getElementById("wtFastSendBtn")?.addEventListener("click", sendFastInput);
document.getElementById("wtFastInput")?.addEventListener("keydown", (e) => {
  const tab = getActiveTerm();
  if (e.key === "Enter") { e.preventDefault(); sendFastInput(); }
  else if (e.ctrlKey && e.key.toLowerCase() === "c" && e.target.selectionStart === e.target.selectionEnd) {
    if (tab && tab.term && tab.ptyConnected) { e.preventDefault(); sendPtyData(tab, "\\x03"); }
  }
  else if (e.key === "ArrowUp" && tab && tab.history) {
    e.preventDefault();
    if (tab.histIdx + 1 < tab.history.length) { tab.histIdx++; e.target.value = tab.history[tab.histIdx]; }
  } else if (e.key === "ArrowDown" && tab && tab.history) {
    e.preventDefault();
    if (tab.histIdx > 0) { tab.histIdx--; e.target.value = tab.history[tab.histIdx]; }
    else { tab.histIdx = -1; e.target.value = ""; }
  }
});

document.getElementById("termInput")?.addEventListener("keydown", (e) => {
  const tab = getActiveTerm();
  if (e.key === "Enter") { e.preventDefault(); runShellCommand(); }
  else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (tab.histIdx + 1 < tab.history.length) { tab.histIdx++; e.target.value = tab.history[tab.histIdx]; }
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (tab.histIdx > 0) { tab.histIdx--; e.target.value = tab.history[tab.histIdx]; }
    else { tab.histIdx = -1; e.target.value = ""; }
  }
});

/* =========================================================
   STORAGE EXPLORER
   ========================================================= */
function renderBreadcrumbs() {
  const el = document.getElementById("fileBreadcrumbs");
  if (!el) return;
  const parts = currentSubdir ? currentSubdir.split("/").filter(Boolean) : [];
  let acc = "";
  let html = '<button class="crumb" data-crumb="">' + svgIcon("home", "ico-sm") + ' Root</button>';
  for (const p of parts) {
    acc = acc ? acc + "/" + p : p;
    html += '<span>/</span><button class="crumb" data-crumb="' + esc(acc) + '">' + esc(p) + '</button>';
  }
  el.innerHTML = html;
}

async function loadFiles(page = 0) {
  const box = document.getElementById("filesContainer");
  if (!box) return;
  currentFilePage = Math.max(0, page);
  renderBreadcrumbs();
  const sortBy = document.getElementById("fileSortSelect")?.value || "size";
  box.innerHTML = '<div class="card" style="color:var(--muted);">Loading files...</div>';
  try {
    const res = await execTool("files_list", { sort_by: sortBy, page: currentFilePage, page_size: 40, subdir: currentSubdir });
    lastFileItems = res.items || [];
    totalFilePages = Math.max(1, Number(res.total_pages || 1));
    const pLbl = document.getElementById("filesPageLbl");
    if (pLbl) pLbl.textContent = (currentFilePage + 1) + "/" + totalFilePages;
    const bF = document.getElementById("badgeFiles");
    if (bF) bF.textContent = String(res.total_items ?? lastFileItems.length);
    renderFileItems(lastFileItems);
  } catch (err) {
    box.innerHTML = '<div class="card" style="color:var(--red);">' + esc(err.message) + '</div>';
  }
}

function renderFileItems(items) {
  const box = document.getElementById("filesContainer");
  if (!box) return;
  const q = (document.getElementById("fileSearchInput")?.value || "").trim().toLowerCase();
  let filtered = items.filter(it => !q || String(it.name || "").toLowerCase().includes(q));
  if (currentFileType === "dir") filtered = filtered.filter(i => i.is_dir);
  else if (currentFileType === "video") filtered = filtered.filter(i => /\\.(mp4|mkv|webm|avi|mov)$/i.test(i.name || ""));
  else if (currentFileType === "archive") filtered = filtered.filter(i => /\\.(zip|tar|gz|7z|rar|iso|apk)$/i.test(i.name || ""));
  else if (currentFileType === "large") filtered = filtered.filter(i => !i.is_dir && Number(i.size || 0) > 100 * 1024 * 1024);

  if (filtered.length === 0) {
    box.innerHTML = '<div class="card" style="color:var(--muted);text-align:center;">No files match this filter.</div>';
    return;
  }

  const wrapClass = currentFileView === "grid" ? "file-grid" : "task-list";
  const itemClass = currentFileView === "grid" ? "file-card" : "file-item";
  box.innerHTML = '<div class="' + wrapClass + '">' + filtered.map(it => {
    const icon = it.is_dir ? svgIcon("folder", "ico-sm") : svgIcon("file", "ico-sm");
    const meta = it.is_dir ? "Folder" : fmtBytes(it.size);
    const p = it.rel_path || it.path || it.name;
    return '<div class="' + itemClass + '">' +
      '<div style="min-width:0;flex:1;">' +
        '<div style="font-weight:700;font-size:0.84rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + icon + ' ' + esc(it.name) + '</div>' +
        '<div class="mono" style="font-size:0.72rem;color:var(--muted);">' + esc(meta) + '</div>' +
      '</div>' +
      '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
        (it.is_dir
          ? '<button class="btn sm primary" data-open-dir="' + esc(p) + '">Open</button>'
          : '<button class="btn sm" data-fop="hash" data-path="' + esc(p) + '">Hash</button>' +
            '<button class="btn sm" data-fop="send" data-path="' + esc(p) + '">TG</button>') +
        '<button class="btn sm" data-fop="rename" data-path="' + esc(p) + '" data-name="' + esc(it.name) + '">Rename</button>' +
        '<button class="btn sm danger" data-fop="del" data-path="' + esc(p) + '">Del</button>' +
      '</div>' +
    '</div>';
  }).join("") + '</div>';
}

document.getElementById("fileBreadcrumbs")?.addEventListener("click", (e) => {
  const c = e.target.closest("[data-crumb]");
  if (c) { currentSubdir = c.dataset.crumb || ""; loadFiles(0); }
});

document.getElementById("filesContainer")?.addEventListener("click", async (e) => {
  const dirBtn = e.target.closest("[data-open-dir]");
  if (dirBtn) { currentSubdir = dirBtn.dataset.openDir || ""; loadFiles(0); return; }
  const fop = e.target.closest("[data-fop]");
  if (!fop) return;
  const op = fop.dataset.fop, path = fop.dataset.path, fname = fop.dataset.name || path;
  try {
    if (op === "hash") {
      const r = await execTool("file_hash", { path });
      toast("SHA256: " + String(r.sha256 || "").slice(0, 16) + "…");
      addNotif("Hash " + path + ": " + (r.sha256 || ""));
    } else if (op === "send") {
      await execTool("get_file", { path });
      toast("Sent to Telegram");
    } else if (op === "rename") {
      const nn = prompt("New name for " + fname + ":", fname);
      if (!nn || nn === fname) return;
      await execTool("file_rename", { path, new_name: nn });
      loadFiles(currentFilePage);
    } else if (op === "del") {
      if (!confirm("Delete " + path + "?")) return;
      await execTool("file_delete", { path });
      loadFiles(currentFilePage);
    }
  } catch (err) { toast("File error: " + err.message); }
});

/* =========================================================
   NETWORK, DEVICE & AUTOMATION HANDLERS
   ========================================================= */
async function loadDeviceHealth() {
  const tiles = document.getElementById("deviceTiles");
  if (!tiles) return;
  try {
    const sys = await execTool("sysinfo", {});
    const entries = Object.entries(sys).filter(([k]) => k !== "ok").slice(0, 12);
    tiles.innerHTML = entries.map(([k, v]) =>
      '<div class="stat-tile"><div class="stat-tile-k">' + esc(k) + '</div><div class="stat-tile-v">' + esc(typeof v === "object" ? JSON.stringify(v) : String(v)) + '</div></div>'
    ).join("");
  } catch (err) {
    tiles.innerHTML = '<div class="stat-tile"><div class="stat-tile-k">Status</div><div class="stat-tile-v">' + esc(err.message) + '</div></div>';
  }
}

async function loadSchedules() {
  const el = document.getElementById("schedList");
  if (!el) return;
  try {
    const res = await execTool("schedule_list", {});
    const items = res.jobs || res.schedules || [];
    const bS = document.getElementById("badgeSched"); if (bS) bS.textContent = String(items.length);
    if (!items.length) {
      el.innerHTML = '<div class="out-box">No scheduled downloads.</div>';
      return;
    }
    el.innerHTML = items.map(j =>
      '<div class="wifi-card">' +
        '<div style="min-width:0;flex:1;"><div style="font-weight:700;font-size:0.82rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(j.url) + '</div>' +
        '<div class="mono" style="font-size:0.72rem;color:var(--muted);">' + esc(j.run_at || j.when || "") + ' · ' + esc(j.job_id) + '</div></div>' +
        '<button class="btn sm danger" data-del-sched="' + esc(j.job_id) + '">' + svgIcon("trash", "ico-sm") + '</button>' +
      '</div>'
    ).join("");
  } catch (err) { el.innerHTML = '<div class="out-box">Error: ' + esc(err.message) + '</div>'; }
}

document.getElementById("schedList")?.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-del-sched]");
  if (!b) return;
  try { await execTool("schedule_delete", { job_id: b.dataset.delSched }); loadSchedules(); toast("Schedule removed"); }
  catch (err) { toast(err.message); }
});

async function loadHubAudit() {
  const el = document.getElementById("auditOut");
  if (!el) return;
  try {
    const res = await apiAction({ action: "hub_audit", device_id: "__hub__" });
    const logs = (res.data && res.data.logs) || [];
    el.textContent = logs.map(l => new Date(l.ts).toLocaleTimeString() + " [" + l.action + "] " + l.detail).join("\\n") || "No audit events.";
  } catch (err) { el.textContent = "Error: " + err.message; }
}

function renderFleetMatrix(devices) {
  const tbody = document.getElementById("fleetMatrixBody");
  if (!tbody) return;
  const sorted = sortDevicesDeterministic(devices);
  tbody.innerHTML = sorted.map(d => {
    const isPinned = (prefs.pinned || []).includes(d.device_id);
    return '<tr><td><button class="btn sm" data-pin-dev="' + esc(d.device_id) + '">' + svgIcon(isPinned ? "star" : "starOff", "ico-sm") + '</button></td>' +
      '<td><b>' + esc(d.name) + '</b> <span class="mono" style="color:var(--muted);">(' + esc(d.device_id) + ')</span></td>' +
      '<td>' + (d.online ? '<span class="badge active">Online</span>' : '<span class="badge error">Offline</span>') + '</td>' +
      '<td class="num">' + fmtBytes(d.download_speed) + '/s</td>' +
      '<td class="num">' + (d.num_active || 0) + ' / ' + (d.num_waiting || 0) + '</td>' +
      '<td class="num">' + fmtBytes(d.free_bytes) + ' / ' + fmtBytes(d.total_bytes) + '</td>' +
      '<td class="mono">' + esc(d.aria2_version || "--") + '</td>' +
      '<td>' + esc(d.platform || "--") + '</td></tr>';
  }).join("");
}

document.getElementById("fleetMatrixBody")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pin-dev]");
  if (!b) return;
  const id = b.dataset.pinDev;
  prefs.pinned = prefs.pinned || [];
  if (prefs.pinned.includes(id)) prefs.pinned = prefs.pinned.filter(x => x !== id);
  else prefs.pinned.push(id);
  applyPrefs();
  render(false);
});

/* Render Upgrades Inventory */
(function renderUpgradesInventory() {
  const box = document.getElementById("upgradesInventory");
  if (!box) return;
  const tags = [
    "8 Theme Palettes", "4 Density Modes", "3 Motion Modes", "UI Scale Slider", "Corner Radius Presets",
    "Glass Blur Toggle", "Grid Pattern Toggle", "Collapsible Sidebar", "Zero-Shake Fleet Strip", "Keyed Task DOM Diffing",
    "Card & Table Views", "Task Inspector Drawer", "Live Aria2 Raw Info", "Mirror URL Injector", "Per-Task Speed Limit",
    "Move to Queue Top", "Batch Multi-Select", "Pause/Resume All Devices", "Clean Completed Tasks", "Export Queue JSON",
    "SVG Throughput Sparkline", "Peak & Avg Speed KPIs", "Command Palette (Ctrl+K)", "Notification Center", "Multi-Tab Windows Terminal",
    "ANSI SGR Color Parser", "Per-Tab CWD Tracking", "Command History (↑↓)", "Tab Autocomplete", "1-Click Shell Macros",
    "Broadcast All Devices", "Background Jobs (shell_bg)", "Terminal Output Search", "Export .log File", "Fullscreen Terminal",
    "Storage Breadcrumbs", "List/Grid File Explorer", "Type & Size Filters", "Deep File Search", "Pagination Controls",
    "Storage Summary & Orphans", "SHA256 File Hashing", "Send File to Telegram", "Remote Rename & Mkdir", "Wi-Fi Visual Scanner",
    "Wi-Fi Toggle & Connect", "Speedtest & Public IP", "Netstats, Ping & DNS", "HTTP URL Probe", "Hardware SysInfo Tiles",
    "Battery & GPS Locate", "WakeLock Control", "Clipboard Get & Push", "SSH Daemon Control", "Live Service Logs",
    "Process Monitor", "Remote Agent Self-Update", "Download Scheduler", "Global Aria2 Limits", "Hub SQLite Audit Log"
  ];
  box.innerHTML = tags.map(t => '<span class="chip">' + svgIcon("check", "ico-sm") + ' ' + esc(t) + '</span>').join("");
})();

/* =========================================================
   COMMAND PALETTE
   ========================================================= */
let cpFiltered = [];
const CP_COMMANDS = [
  { label: "Go to Downloads", run: () => switchView("downloads") },
  { label: "Go to Terminal", run: () => switchView("terminal") },
  { label: "Go to Storage Explorer", run: () => switchView("files") },
  { label: "Go to Network Lab", run: () => switchView("network") },
  { label: "Go to Device Telemetry", run: () => switchView("device") },
  { label: "Go to Automation & Audit", run: () => switchView("automation") },
  { label: "Go to Fleet & Studio", run: () => switchView("studio") },
  { label: "New Terminal Tab", run: () => { switchView("terminal"); createTermTab(); } },
  { label: "Cycle Theme", run: () => cycleTheme() },
  { label: "Cycle Motion Mode", run: () => cycleMotionMode() },
  { label: "Toggle Sidebar Collapse", run: () => { prefs.sidebarCollapsed = !prefs.sidebarCollapsed; applyPrefs(); } },
  { label: "Force Sync State", run: () => fetchState() },
];

function renderCmdPalette() {
  const q = (document.getElementById("cpInput")?.value || "").trim().toLowerCase();
  cpFiltered = CP_COMMANDS.filter(c => !q || c.label.toLowerCase().includes(q));
  const list = document.getElementById("cpList");
  if (!list) return;
  list.innerHTML = cpFiltered.map((c, i) => '<button class="btn" style="justify-content:flex-start;" data-cp-idx="' + i + '">' + esc(c.label) + '</button>').join("");
}

function openCmdPalette() {
  document.getElementById("cmdPaletteBg")?.classList.add("open");
  const inp = document.getElementById("cpInput");
  if (inp) { inp.value = ""; inp.focus(); }
  renderCmdPalette();
}
function closeCmdPalette() { document.getElementById("cmdPaletteBg")?.classList.remove("open"); }

/* Wire UI Event Listeners */
document.getElementById("openCmdPaletteBtn")?.addEventListener("click", openCmdPalette);
document.getElementById("cpInput")?.addEventListener("input", renderCmdPalette);
document.getElementById("cpList")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-cp-idx]");
  if (b) { closeCmdPalette(); cpFiltered[Number(b.dataset.cpIdx)]?.run(); }
});
document.getElementById("cmdPaletteBg")?.addEventListener("click", (e) => { if (e.target.id === "cmdPaletteBg") closeCmdPalette(); });
document.getElementById("closeModalBtn")?.addEventListener("click", () => document.getElementById("modalBg")?.classList.remove("open"));
document.getElementById("closeDrawerBtn")?.addEventListener("click", () => document.getElementById("inspectorDrawer")?.classList.remove("open"));

document.getElementById("cycleThemeBtn")?.addEventListener("click", cycleTheme);
document.getElementById("cycleMotionBtn")?.addEventListener("click", cycleMotionMode);
document.getElementById("toggleSidebarBtn")?.addEventListener("click", () => { prefs.sidebarCollapsed = !prefs.sidebarCollapsed; applyPrefs(); });
document.getElementById("forceSyncBtn")?.addEventListener("click", () => { fetchState(); toast("Synced"); });
document.getElementById("prefTheme")?.addEventListener("change", (e) => { prefs.theme = e.target.value; applyPrefs(); });
document.getElementById("prefDensity")?.addEventListener("change", (e) => { prefs.density = e.target.value; applyPrefs(); });
document.getElementById("prefMotion")?.addEventListener("change", (e) => { prefs.motion = e.target.value; applyPrefs(); });
document.getElementById("prefRadius")?.addEventListener("change", (e) => { prefs.radius = e.target.value; applyPrefs(); });
document.getElementById("prefPbarStyle")?.addEventListener("change", (e) => { prefs.pbarStyle = e.target.value; applyPrefs(); toast("Progress style: " + prefs.pbarStyle); });
document.getElementById("quickPbarSelect")?.addEventListener("change", (e) => { prefs.pbarStyle = e.target.value; applyPrefs(); toast("Progress style: " + prefs.pbarStyle); });
document.getElementById("prefSizeFormat")?.addEventListener("change", (e) => { prefs.sizeFormat = e.target.value; applyPrefs(); render(false); toast("Size format: " + prefs.sizeFormat); });
document.getElementById("quickSizeFmtSelect")?.addEventListener("change", (e) => { prefs.sizeFormat = e.target.value; applyPrefs(); render(false); toast("Size format: " + prefs.sizeFormat); });
document.getElementById("prefScale")?.addEventListener("input", (e) => { prefs.scale = Number(e.target.value); applyPrefs(); });
document.getElementById("toggleGlassBtn")?.addEventListener("click", () => { prefs.glass = prefs.glass === false; applyPrefs(); });
document.getElementById("toggleGridBtn")?.addEventListener("click", () => { prefs.grid = prefs.grid === false; applyPrefs(); });
document.getElementById("resetPrefsBtn")?.addEventListener("click", () => {
  prefs = { theme: "obsidian", density: "comfortable", motion: "fluid", radius: "rounded", pbarStyle: "neon-flow", sizeFormat: "auto", scale: 100, glass: true, grid: true, sidebarCollapsed: false, pinned: [] };
  applyPrefs(); render(false); toast("Reset");
});
document.getElementById("exportPrefsBtn")?.addEventListener("click", () => { navigator.clipboard?.writeText(JSON.stringify(prefs, null, 2)); toast("Prefs copied"); });

function focusQuickAdd() {
  switchView("downloads");
  setTimeout(() => document.getElementById("quickUrlInput")?.focus(), 40);
}
document.getElementById("quickAddSideBtn")?.addEventListener("click", focusQuickAdd);
document.getElementById("quickAddTopBtn")?.addEventListener("click", focusQuickAdd);

function classifyDownloadUrl(raw) {
  const s = (raw || "").trim();
  if (!s) return { kind: "empty", url: "", isDrive: false, isFolder: false, isDocs: false };
  if (/^[A-Za-z0-9_-]{15,}$/.test(s)) {
    return { kind: "drive_id", url: "https://drive.google.com/file/d/" + s + "/view", isDrive: true, isFolder: false, isDocs: false };
  }
  const isDocs = /^https?:\\/\\/docs\\.google\\.com\\/(document|spreadsheets|presentation)\\//i.test(s);
  const isFolder = /^https?:\\/\\/drive\\.google\\.com\\/drive(?:\\/u\\/\\d+)?\\/folders\\//i.test(s);
  const isDrive = isDocs || isFolder || /^https?:\\/\\/(drive\\.google\\.com|drive\\.usercontent\\.google\\.com)\\//i.test(s);
  return { kind: isFolder ? "drive_folder" : isDocs ? "google_docs" : isDrive ? "drive_file" : "direct", url: s, isDrive, isFolder, isDocs };
}

function applyDocsExportFormat(url, fmt) {
  if (!fmt || fmt === "auto") return url;
  const m = url.match(/^https?:\\/\\/docs\\.google\\.com\\/(document|spreadsheets|presentation)(?:\\/u\\/\\d+)?\\/d\\/([A-Za-z0-9_-]+)/i);
  if (!m) return url;
  return "https://docs.google.com/" + m[1].toLowerCase() + "/d/" + m[2] + "/export?format=" + encodeURIComponent(fmt);
}

function updateUrlHint() {
  const badge = document.getElementById("quickUrlBadge");
  if (!badge) return;
  const info = classifyDownloadUrl(document.getElementById("quickUrlInput")?.value || "");
  if (info.kind === "empty") {
    badge.innerHTML = "Ready · Supports HTTP, Magnet, Google Drive files/folders &amp; Docs";
    badge.style.color = "var(--muted)";
  } else if (info.kind === "drive_folder") {
    badge.innerHTML = '<b style="color:var(--accent);">Google Drive Folder</b> detected · Engine: <code>gdown --folder</code>';
    badge.style.color = "var(--text)";
  } else if (info.kind === "drive_id" || info.kind === "drive_file") {
    badge.innerHTML = '<b style="color:var(--accent);">Google Drive File</b> detected · Engine: <code>gdown</code> (with resume &amp; cookie auth)';
    badge.style.color = "var(--text)";
  } else if (info.kind === "google_docs") {
    badge.innerHTML = '<b style="color:var(--accent);">Google Docs/Sheets/Slides</b> detected · Direct export';
    badge.style.color = "var(--text)";
  } else if (/^magnet:\\?/i.test(info.url)) {
    badge.innerHTML = '<b style="color:var(--accent);">Magnet / Torrent</b> detected · Engine: <code>aria2c</code>';
    badge.style.color = "var(--text)";
  } else {
    badge.innerHTML = 'Direct URL detected · Engine: <code>aria2c</code> multi-connection';
    badge.style.color = "var(--text)";
  }
}

function updateQuickQueueDeviceUi() {
  const sel = document.getElementById("advDeviceSelect");
  const online = (state.devices || []).filter(d => d.online);
  if (sel) {
    const prev = sel.value;
    const opts = ['<option value="">Auto (Active: ' + esc(targetDevice() || "none") + ')</option>']
      .concat(online.map(d => '<option value="' + esc(d.device_id) + '">' + esc(d.name || d.device_id) + ' (' + esc(d.device_id) + ')</option>'));
    const nextHtml = opts.join("");
    if (sel.innerHTML !== nextHtml) {
      sel.innerHTML = nextHtml;
      if (prev && online.some(d => d.device_id === prev)) sel.value = prev;
    }
  }
  const chip = document.getElementById("gdownStatusChip");
  if (!chip) return;
  const devId = (sel && sel.value) || targetDevice();
  const devObj = (state.devices || []).find(d => d.device_id === devId);
  if (!devObj || !devObj.online) {
    chip.innerHTML = '<span class="badge">No online device</span>';
  } else if (devObj.gdown_available) {
    chip.innerHTML = '<span class="badge active" style="font-size:0.68rem;">gdown ready on ' + esc(devId) + '</span> <button class="btn sm" data-open-drive-cookies="1" style="padding:2px 8px;font-size:0.68rem;">Drive Cookies</button>';
  } else {
    chip.innerHTML = '<span class="badge error" style="font-size:0.68rem;">gdown missing</span> <button class="btn sm" id="installGdownBtn" data-dev="' + esc(devId) + '" style="padding:2px 8px;font-size:0.68rem;">Install gdown</button> <button class="btn sm" data-open-drive-cookies="1" style="padding:2px 8px;font-size:0.68rem;">Drive Cookies</button>';
  }
}

document.getElementById("quickUrlInput")?.addEventListener("input", updateUrlHint);
document.getElementById("advDeviceSelect")?.addEventListener("change", updateQuickQueueDeviceUi);
document.getElementById("advQueueToggleBtn")?.addEventListener("click", () => {
  const d = document.getElementById("advQueueDrawer");
  if (d) d.style.display = d.style.display === "none" ? "block" : "none";
});

document.getElementById("gdownStatusChip")?.addEventListener("click", async (e) => {
  if (e.target.closest("[data-open-drive-cookies]")) { openDriveCookiesModal(); return; }
  const btn = e.target.closest("#installGdownBtn");
  if (!btn) return;
  const dev = btn.dataset.dev;
  if (!dev) return;
  btn.disabled = true;
  btn.textContent = "Installing...";
  try {
    const res = await apiAction({ action: "exec_tool", device_id: dev, tool: "gdown_install", args: {} });
    if (res.ok) toast("gdown installed on " + dev);
    else toast("gdown install failed: " + (res.error || "check shell"));
    fetchState();
  } catch (err) { toast("gdown install error: " + err.message); }
});

async function submitQuickQueue(isGDrive = false) {
  const rawInput = (document.getElementById("quickUrlInput")?.value || "").trim();
  const filename = (document.getElementById("quickNameInput")?.value || "").trim();
  const advDev = (document.getElementById("advDeviceSelect")?.value || "").trim();
  const dev = advDev || targetDevice();
  const engineSel = (document.getElementById("advEngineSelect")?.value || "auto").trim();
  const customDir = (document.getElementById("advDirInput")?.value || "").trim();
  const docsFmt = (document.getElementById("advDocsFormat")?.value || "auto").trim();

  if (!rawInput) {
    if (isGDrive) {
      document.getElementById("quickUrlInput")?.focus();
      return toast("Paste any public Google Drive file/folder link or File ID");
    }
    return toast("Enter URL and ensure device is online");
  }
  if (!dev) return toast("Ensure a device is online");

  const info = classifyDownloadUrl(rawInput);
  if (isGDrive && !info.isDrive) {
    return toast("Enter a valid Google Drive file/folder link or File ID");
  }
  const url = info.isDocs ? applyDocsExportFormat(info.url, docsFmt) : info.url;
  const engine = info.isDocs
    ? (engineSel === "aria2" ? "aria2" : undefined)
    : (info.isFolder ? "gdown" : (engineSel !== "auto" ? engineSel : undefined));

  try {
    await apiAction({
      action: "queue_download",
      device_id: dev,
      url,
      ...(filename ? { filename } : {}),
      ...(engine ? { engine } : {}),
      ...(customDir ? { dir: customDir } : {}),
    });
    document.getElementById("quickUrlInput").value = "";
    document.getElementById("quickNameInput").value = "";
    updateUrlHint();
    toast((isGDrive || info.isDrive ? "Queued Google Drive download on " : "Queued download on ") + dev);
    fetchState();
  } catch (err) { toast("Queue failed: " + err.message); }
}

document.getElementById("advBatchQueueBtn")?.addEventListener("click", async () => {
  const btn = document.getElementById("advBatchQueueBtn");
  const rawLines = (document.getElementById("advBatchUrls")?.value || "").split(/\\r?\\n/).map(l => l.trim()).filter(Boolean);
  const advDev = (document.getElementById("advDeviceSelect")?.value || "").trim();
  const dev = advDev || targetDevice();
  const engineSel = (document.getElementById("advEngineSelect")?.value || "auto").trim();
  const customDir = (document.getElementById("advDirInput")?.value || "").trim();
  const docsFmt = (document.getElementById("advDocsFormat")?.value || "auto").trim();
  if (!rawLines.length) return toast("Paste one or more URLs in Batch Queue");
  if (!dev) return toast("Ensure a device is online");

  const items = [];
  let parseFail = 0;
  for (const line of rawLines) {
    const parts = line.split("|").map(s => s.trim());
    const info = classifyDownloadUrl(parts[0]);
    if (!info.url) { parseFail++; continue; }
    const url = info.isDocs ? applyDocsExportFormat(info.url, docsFmt) : info.url;
    const filename = parts[1] || "";
    const engine = engineSel !== "auto" ? engineSel : (info.isFolder ? "gdown" : undefined);
    items.push({
      url,
      ...(filename ? { filename } : {}),
      ...(engine ? { engine } : {}),
      ...(customDir ? { dir: customDir } : {}),
    });
  }
  if (!items.length) return toast("No valid URLs found");

  if (btn) { btn.disabled = true; btn.textContent = "Queuing " + items.length + "..."; }
  let okCount = 0;
  let failCount = parseFail;
  try {
    for (let i = 0; i < items.length; i += 100) {
      const chunk = items.slice(i, i + 100);
      const res = await apiAction({ action: "batch_queue_download", device_id: dev, items: chunk });
      okCount += Number(res.queued || 0);
      failCount += Number(res.failed || 0);
    }
    if (okCount > 0) document.getElementById("advBatchUrls").value = "";
    toast("Batch queued: " + okCount + " ok" + (failCount ? ", " + failCount + " failed" : ""));
    fetchState();
  } catch (err) {
    toast("Batch queue error: " + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Queue Batch"; }
  }
});

async function openDriveCookiesModal() {
  const dev = targetDevice();
  if (!dev) return toast("Select an online device first");
  document.getElementById("modalTitle").textContent = "Google Drive Cookies (" + dev + ")";
  const body = document.getElementById("modalBody");
  body.innerHTML =
    '<div class="stat-tile" style="margin-bottom:10px;"><div class="stat-tile-k">Status</div><div class="stat-tile-v" id="dcStatusTxt">Checking...</div></div>' +
    '<div style="font-size:0.75rem;color:var(--text-2);margin-bottom:8px;">When Google Drive shows <b>"Too many users have viewed or downloaded this file recently"</b> (24h anonymous quota), export Netscape <code>cookies.txt</code> from a logged-in <code>drive.google.com</code> browser tab and paste it below.</div>' +
    '<textarea class="input" id="dcCookiesInput" rows="6" placeholder="# Netscape HTTP Cookie File..." style="width:100%;font-family:var(--mono);font-size:0.72rem;margin-bottom:8px;"></textarea>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">' +
      '<button class="btn sm danger" id="dcClearBtn">Clear Cookies</button>' +
      '<button class="btn sm primary" id="dcSaveBtn">Save Cookies to Device</button>' +
    '</div>';
  document.getElementById("modalBg")?.classList.add("open");
  try {
    const st = await apiAction({ action: "exec_tool", device_id: dev, tool: "gdown_cookies", args: { action: "status" } });
    const d = st.data || st;
    const el = document.getElementById("dcStatusTxt");
    if (el) el.textContent = d.has_auth ? ("Authenticated Google cookies active (" + fmtBytes(d.size) + ")") : (d.exists ? ("Cookies file exists (" + fmtBytes(d.size) + ", no auth SID)") : "No cookies saved (using --no-cookies)");
  } catch (err) {
    const el = document.getElementById("dcStatusTxt");
    if (el) el.textContent = "Error: " + err.message;
  }
  document.getElementById("dcSaveBtn")?.addEventListener("click", async () => {
    const content = (document.getElementById("dcCookiesInput")?.value || "").trim();
    if (!content) return toast("Paste cookies.txt content first");
    try {
      const r = await apiAction({ action: "exec_tool", device_id: dev, tool: "gdown_cookies", args: { action: "set", content } });
      const d = r.data || r;
      toast(d.has_auth ? "Saved authenticated Drive cookies!" : "Saved cookies.txt");
      document.getElementById("modalBg")?.classList.remove("open");
    } catch (err) { toast(err.message); }
  });
  document.getElementById("dcClearBtn")?.addEventListener("click", async () => {
    try {
      await apiAction({ action: "exec_tool", device_id: dev, tool: "gdown_cookies", args: { action: "clear" } });
      toast("Cleared cookies.txt");
      document.getElementById("modalBg")?.classList.remove("open");
    } catch (err) { toast(err.message); }
  });
}
document.getElementById("driveCookiesBtn")?.addEventListener("click", openDriveCookiesModal);

document.getElementById("quickQueueBtn")?.addEventListener("click", () => submitQuickQueue(false));
document.getElementById("quickGDownloadBtn")?.addEventListener("click", () => submitQuickQueue(true));
document.getElementById("quickUrlInput")?.addEventListener("keydown", (e) => { if (e.key === "Enter") submitQuickQueue(false); });

document.getElementById("pauseAllBtn")?.addEventListener("click", async () => {
  const devs = onlineDeviceIds(); if (!devs.length) return toast("No online devices");
  await Promise.all(devs.map(d => apiAction({ action: "pause_all", device_id: d }).catch(() => {})));
  toast("Paused all on " + devs.length + " device(s)"); fetchState();
});
document.getElementById("resumeAllBtn")?.addEventListener("click", async () => {
  const devs = onlineDeviceIds(); if (!devs.length) return toast("No online devices");
  await Promise.all(devs.map(d => apiAction({ action: "resume_all", device_id: d }).catch(() => {})));
  toast("Resumed all on " + devs.length + " device(s)"); fetchState();
});
document.getElementById("cleanDoneBtn")?.addEventListener("click", async () => {
  const done = getScopedTasks().filter(x => ["complete","error","removed"].includes(x.task.status));
  if (!done.length) return toast("No completed/error tasks to clear");
  await Promise.all(done.map(x => apiAction({ action: "cancel", device_id: x.device.device_id, gid: x.task.gid, delete_partial: false }).catch(() => {})));
  toast("Cleared " + done.length + " finished task(s)"); fetchState();
});
document.getElementById("exportQueueBtn")?.addEventListener("click", () => {
  navigator.clipboard?.writeText(JSON.stringify(getScopedTasks(), null, 2));
  toast("Queue JSON copied");
});

document.getElementById("statusFilterTabs")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-filter]");
  if (!b) return;
  activeFilter = b.dataset.filter;
  document.querySelectorAll("#statusFilterTabs .pill-tab").forEach(x => x.classList.toggle("active", x === b));
  renderTasks();
});
document.getElementById("taskSearchInput")?.addEventListener("input", renderTasks);
document.getElementById("taskSortSelect")?.addEventListener("change", renderTasks);
document.getElementById("toggleTaskViewBtn")?.addEventListener("click", (e) => {
  taskViewMode = taskViewMode === "cards" ? "table" : "cards";
  e.currentTarget.innerHTML = taskViewMode === "cards" ? svgIcon("grid", "ico-sm") + " Table" : svgIcon("list", "ico-sm") + " Cards";
  renderTasks();
});
document.getElementById("openActiveFocusBtn")?.addEventListener("click", () => switchView("active"));
document.getElementById("afBackDownloadsBtn")?.addEventListener("click", () => switchView("downloads"));
document.getElementById("afRefreshPartsBtn")?.addEventListener("click", async () => {
  const act = getScopedTasks().filter(x => x.task.status === "active");
  if (!act.length) return toast("No active downloads");
  toast("Fetching parts & servers for " + act.length + " active download(s)...");
  for (const { device, task } of act) {
    try {
      const res = await apiAction({ action: "exec_tool", device_id: device.device_id, tool: "aria2_info", args: { gid: task.gid } });
      activePartsCache[device.device_id + ":" + task.gid] = res.data || res;
    } catch {}
  }
  render(false);
});
document.getElementById("activeFocusList")?.addEventListener("click", async (e) => {
  const partsBtn = e.target.closest("[data-af-parts]");
  if (partsBtn) {
    const [dev, gid] = (partsBtn.dataset.afParts || "").split(":");
    if (dev && gid) {
      partsBtn.textContent = "Loading...";
      try {
        const res = await apiAction({ action: "exec_tool", device_id: dev, tool: "aria2_info", args: { gid } });
        activePartsCache[dev + ":" + gid] = res.data || res;
        render(false);
      } catch (err) { toast(err.message); }
    }
    return;
  }
  const insp = e.target.closest("[data-inspect-gid]");
  if (insp) { openTaskInspector(insp.dataset.inspectDev, insp.dataset.inspectGid); return; }
  const btn = e.target.closest("[data-op]");
  if (btn) handleTaskOp(btn.dataset.op, btn.dataset.dev, btn.dataset.gid, btn.dataset.name);
});
document.getElementById("selectAllTasksBtn")?.addEventListener("click", () => {
  const all = getScopedTasks();
  if (selectedTasks.size > 0) selectedTasks.clear();
  else all.forEach(x => selectedTasks.add(x.device.device_id + ":" + x.task.gid));
  updateBatchBar(); renderTasks();
});
document.getElementById("batchClearSelBtn")?.addEventListener("click", () => { selectedTasks.clear(); updateBatchBar(); renderTasks(); });
async function runBatchSelectedOp(op) {
  const byDev = new Map();
  for (const k of selectedTasks) {
    const idx = k.indexOf(":");
    if (idx <= 0) continue;
    const d = k.slice(0, idx);
    const g = k.slice(idx + 1);
    if (!byDev.has(d)) byDev.set(d, []);
    byDev.get(d).push(g);
  }
  for (const [d, gids] of byDev.entries()) {
    await apiAction({ action: "batch_task_action", device_id: d, op, gids }).catch(() => {});
  }
  selectedTasks.clear();
  updateBatchBar();
  fetchState();
}
document.getElementById("batchPauseBtn")?.addEventListener("click", () => runBatchSelectedOp("pause"));
document.getElementById("batchResumeBtn")?.addEventListener("click", () => runBatchSelectedOp("resume"));
document.getElementById("batchRetryBtn")?.addEventListener("click", () => runBatchSelectedOp("retry"));
document.getElementById("batchStopBtn")?.addEventListener("click", () => runBatchSelectedOp("cancel"));
async function runAllErrorOp(op, btnEl, busyLabel, doneLabel) {
  const errs = getScopedTasks().filter(x => x.task.status === "error");
  if (!errs.length) return toast("No failed downloads to " + op);
  const byDev = new Map();
  for (const x of errs) {
    if (!byDev.has(x.device.device_id)) byDev.set(x.device.device_id, []);
    byDev.get(x.device.device_id).push(x.task.gid);
  }
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = busyLabel; }
  let ok = 0, fail = 0;
  try {
    for (const [d, gids] of byDev.entries()) {
      for (let i = 0; i < gids.length; i += 100) {
        const res = await apiAction({ action: "batch_task_action", device_id: d, op, gids: gids.slice(i, i + 100) });
        ok += Number(res.succeeded || 0);
        fail += Number(res.failed || 0);
      }
    }
    toast(doneLabel + ": " + ok + " ok" + (fail ? ", " + fail + " failed" : ""));
    fetchState();
  } catch (err) {
    toast("Error: " + err.message);
  } finally {
    if (btnEl) btnEl.disabled = false;
  }
}
document.getElementById("retryAllErrBtn")?.addEventListener("click", (e) => runAllErrorOp("retry", e.currentTarget, "Retrying...", "Retried errors"));
document.getElementById("cleanErrBtn")?.addEventListener("click", (e) => runAllErrorOp("cancel", e.currentTarget, "Cleaning...", "Cleaned errors"));
document.getElementById("taskPageSizeSelect")?.addEventListener("change", (e) => {
  taskPageSize = Number(e.target.value || 50);
  taskPage = 0;
  renderTasks();
});
document.getElementById("taskPrevPageBtn")?.addEventListener("click", () => {
  if (taskPage > 0) { taskPage--; renderTasks(); }
});
document.getElementById("taskNextPageBtn")?.addEventListener("click", () => {
  taskPage++;
  renderTasks();
});
document.getElementById("purgeStoppedBtn")?.addEventListener("click", async () => {
  const dev = targetDevice();
  if (!dev) return toast("Select an online device first");
  try {
    await apiAction({ action: "purge_stopped", device_id: dev });
    toast("Cleared completed/failed history on " + dev);
    fetchState();
  } catch (err) { toast("Clear failed: " + err.message); }
});

document.getElementById("newTermTabBtn")?.addEventListener("click", createTermTab);
document.getElementById("termEchoBtn")?.addEventListener("click", (e) => {
  instantEcho = !instantEcho;
  e.currentTarget.textContent = instantEcho ? "Echo: Instant" : "Echo: Raw";
  e.currentTarget.classList.toggle("primary", instantEcho);
  const t = getActiveTerm();
  if (t) { t.echoQueue = []; t.bsQueue = 0; t.typedCount = 0; }
});
document.getElementById("termWideBtn")?.addEventListener("click", (e) => {
  wideScrollMode = !wideScrollMode;
  e.currentTarget.textContent = wideScrollMode ? "Wide Scroll: ON" : "Wide Scroll: OFF";
  e.currentTarget.classList.toggle("primary", wideScrollMode);
  document.getElementById("wtXtermHost")?.classList.toggle("wide-scroll", wideScrollMode);
  setTimeout(fitActiveTerminal, 30);
});
document.getElementById("runShellBtn")?.addEventListener("click", () => runShellCommand());
document.getElementById("termReconnectBtn")?.addEventListener("click", () => openPtyForTab(getActiveTerm()));
document.getElementById("termCloseActiveBtn")?.addEventListener("click", () => {
  if (termTabs.length <= 1) { openPtyForTab(getActiveTerm()); return; }
  const cur = getActiveTerm();
  closePtyForTab(cur);
  termTabs = termTabs.filter(t => t.id !== cur.id);
  activeTermId = termTabs[0].id;
  renderTermTabs(); fitActiveTerminal(); updateTermPromptUi();
});
document.getElementById("termFontUpBtn")?.addEventListener("click", () => {
  termFontSize = Math.min(22, termFontSize + 1);
  const t = getActiveTerm();
  if (t && t.term) { t.term.options.fontSize = termFontSize; fitActiveTerminal(); } else renderTermCanvas();
});
document.getElementById("termFontDownBtn")?.addEventListener("click", () => {
  termFontSize = Math.max(10, termFontSize - 1);
  const t = getActiveTerm();
  if (t && t.term) { t.term.options.fontSize = termFontSize; fitActiveTerminal(); } else renderTermCanvas();
});
document.getElementById("termClearBtn")?.addEventListener("click", () => {
  const t = getActiveTerm();
  if (t && t.term) t.term.clear();
  else { t.lines = []; renderTermCanvas(); }
});
document.getElementById("termCopyBtn")?.addEventListener("click", () => {
  const t = getActiveTerm();
  const txt = t && t.term ? (t.term.getSelection() || "Select text in terminal first") : (t.lines || []).join("\\n");
  navigator.clipboard?.writeText(txt);
  toast("Copied");
});
document.getElementById("termPasteBtn")?.addEventListener("click", async () => {
  const t = getActiveTerm();
  let txt = "";
  try { txt = await navigator.clipboard.readText(); } catch {}
  if (!txt) txt = prompt("Paste text to send to terminal:") || "";
  if (txt && t && t.ptyConnected) { sendPtyData(t, txt); focusTermInput(); }
});
document.getElementById("termExportBtn")?.addEventListener("click", () => {
  const t = getActiveTerm();
  let out = "";
  if (t && t.term && t.term.buffer && t.term.buffer.active) {
    const buf = t.term.buffer.active;
    const arr = [];
    for (let i = 0; i < buf.length; i++) arr.push(buf.getLine(i)?.translateToString(true) || "");
    out = arr.join("\\n").trimEnd();
  } else {
    out = (t.lines || []).join("\\n");
  }
  const blob = new Blob([out], { type: "text/plain" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "cmd-session.log"; a.click();
});
document.getElementById("termMaxBtn")?.addEventListener("click", () => {
  document.getElementById("wtWindow")?.classList.toggle("maximized");
  setTimeout(fitActiveTerminal, 40);
});

document.getElementById("filesRefreshBtn")?.addEventListener("click", () => loadFiles(currentFilePage));
document.getElementById("filesHomeBtn")?.addEventListener("click", () => { currentSubdir = ""; loadFiles(0); });
document.getElementById("filesUpBtn")?.addEventListener("click", () => {
  const parts = currentSubdir.split("/").filter(Boolean); parts.pop(); currentSubdir = parts.join("/"); loadFiles(0);
});
document.getElementById("filesPrevPageBtn")?.addEventListener("click", () => { if (currentFilePage > 0) loadFiles(currentFilePage - 1); });
document.getElementById("filesNextPageBtn")?.addEventListener("click", () => { if (currentFilePage + 1 < totalFilePages) loadFiles(currentFilePage + 1); });
document.getElementById("filesMkdirBtn")?.addEventListener("click", async () => {
  const dir = prompt("Folder name:"); if (!dir) return;
  try { await execTool("file_mkdir", { path: currentSubdir ? currentSubdir + "/" + dir : dir }); loadFiles(currentFilePage); } catch (e) { toast(e.message); }
});
async function showFilesInsight(tool, args = {}) {
  const out = document.getElementById("filesInsightOut");
  if (!out) return;
  out.style.display = "block";
  out.textContent = "Running " + tool + "...";
  try { const r = await execTool(tool, args); out.textContent = JSON.stringify(r, null, 2); }
  catch (e) { out.textContent = "Error: " + e.message; }
}
document.getElementById("filesSummaryBtn")?.addEventListener("click", () => showFilesInsight("storage_summary"));
document.getElementById("filesLargestBtn")?.addEventListener("click", () => showFilesInsight("files_largest", { limit: 15 }));
document.getElementById("filesOrphansBtn")?.addEventListener("click", () => showFilesInsight("files_orphans"));
document.getElementById("fileDeepSearchBtn")?.addEventListener("click", () => {
  const q = (document.getElementById("fileSearchInput")?.value || "").trim();
  if (!q) return toast("Type a search query first");
  showFilesInsight("files_search", { query: q });
});
document.getElementById("filesViewModeBtn")?.addEventListener("click", (e) => {
  currentFileView = currentFileView === "list" ? "grid" : "list";
  e.currentTarget.innerHTML = currentFileView === "list" ? svgIcon("grid", "ico-sm") + " Grid" : svgIcon("list", "ico-sm") + " List";
  renderFileItems(lastFileItems);
});
document.getElementById("fileSearchInput")?.addEventListener("input", () => renderFileItems(lastFileItems));
document.getElementById("fileSortSelect")?.addEventListener("change", () => loadFiles(0));
document.querySelectorAll("[data-ftype]").forEach(b => b.addEventListener("click", () => {
  currentFileType = b.dataset.ftype;
  document.querySelectorAll("[data-ftype]").forEach(x => x.classList.toggle("active", x === b));
  renderFileItems(lastFileItems);
}));

/* Network Lab Buttons */
async function runNetTool(tool, args, outId) {
  const out = document.getElementById(outId);
  if (out) out.textContent = "Running " + tool + "...";
  try { const r = await execTool(tool, args); if (out) out.textContent = JSON.stringify(r, null, 2); return r; }
  catch (e) { if (out) out.textContent = "Error: " + e.message; return null; }
}
document.getElementById("wifiInfoBtn")?.addEventListener("click", () => runNetTool("wifi_info", {}, "wifiOut"));
document.getElementById("wifiScanBtn")?.addEventListener("click", async () => {
  const res = await runNetTool("wifi_scan", {}, "wifiOut");
  const list = document.getElementById("wifiList");
  if (!list || !res) return;
  const nets = res.networks || res.results || [];
  list.innerHTML = nets.slice(0, 12).map(n =>
    '<div class="wifi-card">' +
      '<div><b>' + esc(n.ssid || "<Hidden>") + '</b> <span class="mono" style="font-size:0.72rem;color:var(--muted);">' + esc(n.bssid || "") + '</span></div>' +
      '<div class="mono" style="font-size:0.74rem;">' + esc(String(n.level ?? n.rssi ?? "")) + ' dBm · ' + esc(n.capabilities || "") + '</div>' +
    '</div>'
  ).join("");
});
document.getElementById("wifiOnBtn")?.addEventListener("click", () => runNetTool("wifi_toggle", { enabled: true }, "wifiOut"));
document.getElementById("wifiOffBtn")?.addEventListener("click", () => runNetTool("wifi_toggle", { enabled: false }, "wifiOut"));
document.getElementById("speedtestBtn")?.addEventListener("click", () => runNetTool("speedtest", {}, "netOut"));
document.getElementById("ipInfoBtn")?.addEventListener("click", () => runNetTool("ip_info", {}, "netOut"));
document.getElementById("netstatsBtn")?.addEventListener("click", () => runNetTool("net_stats", {}, "netOut"));
document.getElementById("pingBtn")?.addEventListener("click", () => runNetTool("ping", { host: document.getElementById("netTargetInput").value || "1.1.1.1" }, "netOut"));
document.getElementById("dnsBtn")?.addEventListener("click", () => runNetTool("dns_lookup", { domain: document.getElementById("netTargetInput").value || "google.com" }, "netOut"));
document.getElementById("probeBtn")?.addEventListener("click", () => runNetTool("probe_url", { url: document.getElementById("netTargetInput").value }, "netOut"));

/* Device & Automation Buttons */
document.getElementById("sysinfoBtn")?.addEventListener("click", loadDeviceHealth);
document.getElementById("batteryBtn")?.addEventListener("click", () => runNetTool("battery", {}, "devMiscOut"));
document.getElementById("locateBtn")?.addEventListener("click", () => runNetTool("locate", {}, "devMiscOut"));
document.getElementById("wakeOnBtn")?.addEventListener("click", () => runNetTool("wakelock", { enabled: true }, "devMiscOut"));
document.getElementById("wakeOffBtn")?.addEventListener("click", () => runNetTool("wakelock", { enabled: false }, "devMiscOut"));
document.getElementById("screenshotBtn")?.addEventListener("click", async () => {
  const res = await runNetTool("screenshot", {}, "devMiscOut");
  const prev = document.getElementById("screenshotPreview");
  if (prev && res) {
    prev.style.display = "block";
    prev.innerHTML = '<div class="stat-tile"><div class="stat-tile-k">Screenshot Result</div><div class="stat-tile-v">' + esc(res.ok ? "Captured & uploaded to Telegram" : (res.error || "Failed")) + '</div></div>';
  }
});
document.getElementById("selfUpdateBtn")?.addEventListener("click", async () => {
  const dev = targetDevice(); if (!dev) return;
  toast("Updating " + dev + "...");
  try { await apiAction({ action: "self_update", device_id: dev }); toast("Update triggered"); } catch (e) { toast(e.message); }
});
document.getElementById("clipGetBtn")?.addEventListener("click", () => runNetTool("clip_get", {}, "devMiscOut"));
document.getElementById("clipSetBtn")?.addEventListener("click", () => runNetTool("clip_set", { text: document.getElementById("clipSetInput").value }, "devMiscOut"));
document.getElementById("sshStartBtn")?.addEventListener("click", () => runNetTool("ssh_ctrl", { action: "start" }, "devMiscOut"));
document.getElementById("sshStopBtn")?.addEventListener("click", () => runNetTool("ssh_ctrl", { action: "stop" }, "devMiscOut"));
document.getElementById("sshStatusBtn")?.addEventListener("click", () => runNetTool("ssh_ctrl", { action: "status" }, "devMiscOut"));
document.getElementById("loadLogsBtn")?.addEventListener("click", () => runNetTool("logs_tail", {
  kind: document.getElementById("logKindSelect").value,
  lines: Number(document.getElementById("logLinesSelect")?.value || 50),
}, "devLogsOut"));
document.getElementById("loadProcsBtn")?.addEventListener("click", () => runNetTool("procs", {}, "devLogsOut"));

document.getElementById("refreshSchedBtn")?.addEventListener("click", loadSchedules);
document.getElementById("loadAuditBtn")?.addEventListener("click", loadHubAudit);
document.getElementById("saveAriaSessionBtn")?.addEventListener("click", () => execTool("aria2_save", {}).then(() => toast("Session saved")).catch(e => toast(e.message)));
document.getElementById("setGlobalSpeedBtn")?.addEventListener("click", () => execTool("aria2_global_limits", { download_limit: document.getElementById("globalSpeedInput").value }).then(() => toast("Updated")).catch(e => toast(e.message)));
document.getElementById("setMaxDlBtn")?.addEventListener("click", () => execTool("aria2_global_limits", { max_concurrent: Number(document.getElementById("maxDlInput").value || 3) }).then(() => toast("Updated")).catch(e => toast(e.message)));
document.getElementById("addSchedBtn")?.addEventListener("click", async () => {
  const when = document.getElementById("schedTimeInput").value.trim();
  const url = document.getElementById("schedUrlInput").value.trim();
  if (!when || !url) return toast("When and URL required");
  try { await execTool("schedule_add", { when, url }); loadSchedules(); toast("Scheduled"); } catch (e) { toast(e.message); }
});

document.getElementById("notifBtn")?.addEventListener("click", () => {
  document.getElementById("modalTitle").textContent = "Notifications";
  document.getElementById("modalBody").innerHTML = notifications.length
    ? notifications.map(n => '<div class="stat-tile" style="margin-bottom:6px;"><div class="stat-tile-k">' + esc(n.ts) + '</div><div>' + esc(n.msg) + '</div></div>').join("")
    : '<div style="color:var(--muted);">No notifications yet.</div>';
  document.getElementById("modalBg")?.classList.add("open");
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeCmdPalette();
    document.getElementById("modalBg")?.classList.remove("open");
    document.getElementById("inspectorDrawer")?.classList.remove("open");
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCmdPalette(); return; }
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.key === "1") switchView("downloads");
  else if (e.key === "2") switchView("terminal");
  else if (e.key === "3") switchView("files");
  else if (e.key === "4") switchView("network");
  else if (e.key === "5") switchView("device");
  else if (e.key === "6") switchView("automation");
  else if (e.key === "7") switchView("studio");
  else if (e.key.toLowerCase() === "r") fetchState();
  else if (e.key === "/") { e.preventDefault(); document.getElementById("taskSearchInput")?.focus(); }
  else if (e.key.toLowerCase() === "n") { e.preventDefault(); focusQuickAdd(); }
});

/* =========================================================
   REALTIME TRANSPORT (WS + HTTP FALLBACK)
   ========================================================= */
async function fetchState() {
  try {
    const r = await fetch("/api/live/state?t=" + encodeURIComponent(BOOT.token));
    if (r.ok) {
      state = await r.json();
      lastSyncTs = Date.now();
      render(true);
    }
  } catch {}
}

function connectWs() {
  if (typeof WebSocket === "undefined") return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  clearTimeout(wsReconnectTimer);
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = proto + "//" + location.host + "/ws/live?t=" + encodeURIComponent(BOOT.token);
  const pill = document.getElementById("connPill");
  const txt = document.getElementById("connText");
  try {
    ws = new WebSocket(url);
    ws.onopen = () => {
      if (pill) pill.classList.remove("offline");
      if (txt) txt.textContent = "Live WS";
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "pty_output" && msg.session_id && msg.data_b64) {
          const tab = termTabs.find(t => t.ptySessionId === msg.session_id);
          if (tab && tab.term) tab.term.write(b64DecodeBytes(msg.data_b64));
          return;
        }
        if (msg.type === "pty_exit" && msg.session_id) {
          const tab = termTabs.find(t => t.ptySessionId === msg.session_id);
          if (tab) {
            tab.ptyConnected = false;
            if (tab.id === activeTermId) setPtyBadge("EXITED (" + (msg.exit_code ?? 0) + ")", "paused");
            if (tab.term) tab.term.writeln("\\r\\n\\x1b[33m[Process exited with code " + (msg.exit_code ?? 0) + " — press Enter to reconnect]\\x1b[0m");
          }
          return;
        }
        if (msg.devices && msg.snapshots) {
          state = msg;
          lastSyncTs = Date.now();
          render(true);
        }
      } catch {}
    };
    ws.onclose = () => {
      if (pill) pill.classList.add("offline");
      if (txt) txt.textContent = "Polling…";
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = setTimeout(connectWs, 2500);
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  } catch {
    wsReconnectTimer = setTimeout(connectWs, 3000);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { fetchState(); connectWs(); }
});

fetchState();
connectWs();
setInterval(() => {
  const age = Math.floor((Date.now() - lastSyncTs) / 1000);
  const badge = document.getElementById("syncAgeBadge");
  if (badge) badge.textContent = age + "s";
  if (document.hidden) return;
  if (ws && ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
  else fetchState();
}, 2000);
</script>
</body>
</html>`;
}

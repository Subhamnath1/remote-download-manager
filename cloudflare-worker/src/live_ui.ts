/** Self-contained, flagship Remote Control Center & Live View Web UI. */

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
<html lang="en" data-motion="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#070b14">
<title>RDM Control Center</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #070b14;
    --bg-elev: #0c1220;
    --surface: rgba(15, 23, 42, 0.78);
    --surface-solid: #0f172a;
    --surface-2: rgba(23, 33, 56, 0.75);
    --border: rgba(148, 163, 184, 0.14);
    --border-strong: rgba(148, 163, 184, 0.24);
    --text: #f8fafc;
    --text-soft: #cbd5e1;
    --muted: #94a3b8;
    --accent: #38bdf8;
    --accent-2: #6366f1;
    --accent-glow: rgba(56, 189, 248, 0.28);
    --green: #34d399;
    --amber: #fbbf24;
    --red: #fb7185;
    --btn: rgba(255, 255, 255, 0.055);
    --btn-hover: rgba(255, 255, 255, 0.12);
    --font-sans: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --font-mono: "JetBrains Mono", "Cascadia Code", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    --radius: 16px;
    --radius-sm: 10px;
    --ease-spring: cubic-bezier(0.22, 1, 0.36, 1);
    --t-fast: 160ms;
    --t-med: 260ms;
    --sidebar-w: 248px;
  }

  /* Animation / Performance Optimization Modes */
  html[data-motion="eco"] {
    --t-fast: 0ms;
    --t-med: 0ms;
  }
  html[data-motion="eco"] *,
  html[data-motion="eco"] *::before,
  html[data-motion="eco"] *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    backdrop-filter: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    html[data-motion="auto"] {
      --t-fast: 0ms;
      --t-med: 0ms;
    }
    html[data-motion="auto"] *,
    html[data-motion="auto"] *::before,
    html[data-motion="auto"] *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
    }
  }

  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; max-width: 100%; overflow-x: hidden; }
  body {
    font-family: var(--font-sans);
    background:
      radial-gradient(80% 50% at 8% -10%, rgba(56, 189, 248, 0.14), transparent 60%),
      radial-gradient(70% 45% at 96% 2%, rgba(99, 102, 241, 0.14), transparent 55%),
      var(--bg);
    color: var(--text);
    min-height: 100vh;
    min-height: 100dvh;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
  }

  /* App Shell Layout */
  .shell {
    display: flex;
    min-height: 100vh;
    min-height: 100dvh;
  }

  /* Desktop Sidebar Rail */
  .sidebar {
    display: none;
    width: var(--sidebar-w);
    flex: 0 0 var(--sidebar-w);
    background: rgba(10, 15, 28, 0.88);
    backdrop-filter: blur(18px);
    border-right: 1px solid var(--border);
    padding: 18px 14px;
    flex-direction: column;
    gap: 18px;
    position: sticky;
    top: 0;
    height: 100vh;
    overflow-y: auto;
  }
  .sidebar-section-lbl {
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
    padding: 0 8px 6px;
  }
  .side-nav { display: flex; flex-direction: column; gap: 4px; }
  .side-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    border-radius: 11px;
    padding: 10px 12px;
    font-family: var(--font-sans);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    transition: background var(--t-fast) ease, color var(--t-fast) ease, border-color var(--t-fast) ease, transform var(--t-fast) var(--ease-spring);
  }
  .side-btn:hover { background: var(--btn); color: var(--text); }
  .side-btn.active {
    background: linear-gradient(135deg, rgba(56, 189, 248, 0.16), rgba(99, 102, 241, 0.18));
    color: #fff;
    border-color: rgba(56, 189, 248, 0.35);
    box-shadow: 0 4px 18px rgba(14, 165, 233, 0.14);
  }
  .side-btn-left { display: flex; align-items: center; gap: 10px; }
  .kbd {
    font-family: var(--font-mono);
    font-size: 0.66rem;
    color: var(--muted);
    background: rgba(255,255,255,0.06);
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 1px 5px;
  }

  .main-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding-bottom: calc(80px + env(safe-area-inset-bottom));
  }

  /* Topbar */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 40;
    background: rgba(7, 11, 20, 0.84);
    backdrop-filter: blur(18px);
    border-bottom: 1px solid var(--border);
    padding: 10px 16px;
  }
  .topbar-inner {
    max-width: 1400px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 800;
    font-size: 1rem;
    letter-spacing: -0.02em;
    min-width: 0;
  }
  .brand-icon {
    width: 32px;
    height: 32px;
    flex: 0 0 32px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    background: linear-gradient(135deg, #0ea5e9, #6366f1);
    font-size: 1rem;
    box-shadow: 0 4px 18px rgba(14, 165, 233, 0.38);
  }
  .brand-sub { font-size: 0.7rem; font-weight: 600; color: var(--muted); display: block; line-height: 1.1; }
  .top-right { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; justify-content: flex-end; }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.74rem;
    font-weight: 700;
    padding: 5px 10px;
    border-radius: 999px;
    background: rgba(52, 211, 153, 0.12);
    color: var(--green);
    border: 1px solid rgba(52, 211, 153, 0.28);
    white-space: nowrap;
  }
  .pill.offline { background: rgba(251, 191, 36, 0.12); color: var(--amber); border-color: rgba(251, 191, 36, 0.28); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }
  html[data-motion="ultra"] .pill:not(.offline) .dot,
  html[data-motion="auto"] .pill:not(.offline) .dot {
    animation: pulseDot 2s infinite;
  }
  @keyframes pulseDot {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.5; transform: scale(0.82); }
  }

  .wrap {
    width: 100%;
    max-width: 1400px;
    margin: 0 auto;
    padding: 14px 16px;
  }

  /* Fleet Strip */
  .fleet {
    display: flex;
    gap: 10px;
    overflow-x: auto;
    padding-bottom: 6px;
    margin-bottom: 14px;
    scrollbar-width: none;
    scroll-snap-type: x proximity;
  }
  .fleet::-webkit-scrollbar { display: none; }
  .dev-card {
    min-width: 184px;
    flex: 0 0 auto;
    scroll-snap-align: start;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 11px 13px;
    cursor: pointer;
    text-align: left;
    color: var(--text);
    font-family: var(--font-sans);
    transition: transform var(--t-fast) var(--ease-spring), border-color var(--t-fast) ease, background var(--t-fast) ease;
  }
  .dev-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }
  .dev-card.active {
    border-color: var(--accent);
    background: linear-gradient(145deg, rgba(56, 189, 248, 0.13), rgba(99, 102, 241, 0.1));
    box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.28), 0 8px 24px rgba(14, 165, 233, 0.12);
  }
  .dev-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 700; font-size: 0.84rem; }
  .dev-card-sub { font-size: 0.72rem; color: var(--muted); margin-top: 4px; font-variant-numeric: tabular-nums; }
  .mini-bar { height: 4px; border-radius: 999px; background: rgba(255,255,255,0.08); margin-top: 8px; overflow: hidden; }
  .mini-fill { height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2)); border-radius: 999px; transition: width var(--t-med) var(--ease-spring); }

  /* Tablet Nav */
  .tablet-nav {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    background: var(--bg-elev);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 5px;
    margin-bottom: 14px;
  }
  .nav-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    border-radius: 10px;
    padding: 9px 6px;
    font-family: var(--font-sans);
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    transition: all var(--t-fast) var(--ease-spring);
  }
  .nav-btn.active {
    background: linear-gradient(135deg, rgba(14,165,233,0.22), rgba(99,102,241,0.22));
    color: #fff;
    border-color: rgba(56, 189, 248, 0.36);
  }

  /* Mobile Bottom Nav */
  .bottom-nav {
    display: none;
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 50;
    background: rgba(7, 11, 20, 0.92);
    backdrop-filter: blur(20px);
    border-top: 1px solid var(--border);
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
  }
  .bnav-btn {
    border: 0;
    background: transparent;
    color: var(--muted);
    border-radius: 11px;
    padding: 7px 4px;
    font-family: var(--font-sans);
    font-size: 0.68rem;
    font-weight: 700;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    cursor: pointer;
    transition: color var(--t-fast) ease, background var(--t-fast) ease;
  }
  .bnav-btn .ico { font-size: 1.15rem; line-height: 1; }
  .bnav-btn.active { color: var(--accent); background: rgba(56, 189, 248, 0.12); }

  /* Views */
  .view { display: none; }
  .view.active { display: block; animation: viewEnter var(--t-med) var(--ease-spring); }
  @keyframes viewEnter {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }

  /* KPI Grid */
  .kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
  .kpi {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px 16px;
    backdrop-filter: blur(12px);
    min-width: 0;
  }
  .kpi-lbl { font-size: 0.7rem; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .kpi-val { font-size: 1.38rem; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .kpi-sub { font-size: 0.74rem; color: var(--muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .spark { width: 100%; height: 42px; display: block; margin-top: 6px; }

  /* Cards & Controls */
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    margin-bottom: 14px;
    backdrop-filter: blur(14px);
    min-width: 0;
  }
  .card-title {
    font-size: 0.94rem;
    font-weight: 700;
    margin: 0 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .input-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  input[type="text"], input[type="url"], input[type="password"], textarea, select {
    flex: 1;
    min-width: 120px;
    background: rgba(6, 10, 19, 0.88);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: var(--radius-sm);
    padding: 9px 12px;
    font-size: 0.85rem;
    outline: none;
    font-family: var(--font-sans);
    transition: border-color var(--t-fast) ease, box-shadow var(--t-fast) ease;
  }
  textarea { min-height: 90px; resize: vertical; }
  input:focus, textarea:focus, select:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.14);
  }

  .btn {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    border-radius: var(--radius-sm);
    padding: 9px 13px;
    font-family: var(--font-sans);
    font-size: 0.81rem;
    font-weight: 600;
    cursor: pointer;
    transition: background var(--t-fast) ease, border-color var(--t-fast) ease, transform 90ms var(--ease-spring);
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
  }
  .btn:hover { background: var(--btn-hover); border-color: var(--border-strong); }
  .btn:active { transform: scale(0.97); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn.primary { background: linear-gradient(135deg, #0ea5e9, #6366f1); border: 0; color: #fff; box-shadow: 0 4px 14px rgba(14, 165, 233, 0.25); }
  .btn.primary:hover { filter: brightness(1.08); }
  .btn.danger { color: var(--red); border-color: rgba(251, 113, 133, 0.3); }
  .btn.warn { color: var(--amber); border-color: rgba(251, 191, 36, 0.3); }
  .btn.ok { color: var(--green); border-color: rgba(52, 211, 153, 0.3); }
  .btn.sm { padding: 6px 10px; font-size: 0.75rem; border-radius: 8px; }
  .btn.xs { padding: 4px 8px; font-size: 0.71rem; border-radius: 7px; }

  .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab {
    padding: 6px 11px;
    border-radius: 9px;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--muted);
    background: transparent;
    border: 1px solid transparent;
    cursor: pointer;
    font-family: var(--font-sans);
    transition: all var(--t-fast) ease;
  }
  .tab:hover { color: var(--text); background: var(--btn); }
  .tab.active { color: var(--text); background: var(--btn-hover); border-color: var(--border-strong); }
  .tab-count {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    opacity: 0.75;
    margin-left: 3px;
  }

  /* Download Task Cards */
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 12px; }
  .task {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px 15px;
    transition: border-color var(--t-fast) ease, transform var(--t-fast) var(--ease-spring), box-shadow var(--t-fast) ease;
    min-width: 0;
  }
  .task.entering { animation: cardIn var(--t-med) var(--ease-spring); }
  @keyframes cardIn { from { opacity: 0; transform: translateY(8px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
  .task.highlight { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.4), 0 10px 28px rgba(14, 165, 233, 0.14); }
  .task-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .task-name { font-weight: 600; font-size: 0.91rem; word-break: break-word; line-height: 1.35; }
  .badge {
    font-size: 0.67rem;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 999px;
    white-space: nowrap;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .b-active { background: rgba(56, 189, 248, 0.16); color: var(--accent); }
  .b-waiting { background: rgba(99, 102, 241, 0.18); color: #a5b4fc; }
  .b-paused { background: rgba(251, 191, 36, 0.16); color: var(--amber); }
  .b-complete { background: rgba(52, 211, 153, 0.16); color: var(--green); }
  .b-error, .b-removed { background: rgba(251, 113, 133, 0.16); color: var(--red); }

  .bar-track {
    position: relative;
    height: 8px;
    border-radius: 999px;
    background: rgba(255,255,255,0.08);
    overflow: hidden;
    margin: 10px 0 8px;
  }
  .bar-fill {
    position: relative;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--accent), var(--accent-2));
    transition: width 0.65s var(--ease-spring);
    will-change: width;
  }
  .bar-fill.complete { background: linear-gradient(90deg, #10b981, #34d399); }
  .bar-fill.paused { background: linear-gradient(90deg, #d97706, #fbbf24); }
  .bar-fill.error { background: #ef4444; }
  .bar-fill.active::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.32), transparent);
    animation: shimmer 1.6s infinite linear;
  }
  @keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }

  .meta { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 0.77rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .meta b { color: var(--text); font-weight: 600; }
  .task-err { margin-top: 7px; font-size: 0.77rem; color: var(--red); word-break: break-word; }
  .task-btns { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }

  /* =========================================================
     WINDOWS TERMINAL-STYLE COMMAND INTERFACE
     ========================================================= */
  .wt-window {
    background: #080b12;
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    margin-bottom: 14px;
  }
  .wt-window.maximized {
    position: fixed;
    inset: 10px;
    z-index: 75;
    margin: 0;
    border-radius: 14px;
  }
  .wt-titlebar {
    background: #111726;
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px 0;
    min-height: 42px;
    user-select: none;
  }
  .wt-tabs {
    display: flex;
    align-items: flex-end;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    flex: 1;
    min-width: 0;
  }
  .wt-tabs::-webkit-scrollbar { display: none; }
  .wt-tab {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 12px;
    border-radius: 8px 8px 0 0;
    font-size: 0.77rem;
    font-weight: 600;
    color: var(--muted);
    background: transparent;
    border: 1px solid transparent;
    border-bottom: 0;
    cursor: pointer;
    white-space: nowrap;
    transition: background var(--t-fast) ease, color var(--t-fast) ease;
  }
  .wt-tab:hover { background: rgba(255,255,255,0.05); color: var(--text); }
  .wt-tab.active {
    background: #06080d;
    color: var(--text);
    border-color: rgba(148, 163, 184, 0.18);
  }
  .wt-tab-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .wt-tab-close {
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1;
    padding: 1px 4px;
    border-radius: 4px;
    cursor: pointer;
  }
  .wt-tab-close:hover { background: rgba(255,255,255,0.12); color: #fff; }
  .wt-new-tab {
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 1rem;
    padding: 5px 9px;
    margin-bottom: 3px;
    border-radius: 6px;
    cursor: pointer;
  }
  .wt-new-tab:hover { background: rgba(255,255,255,0.08); color: #fff; }

  .wt-win-ctrls {
    display: flex;
    align-items: center;
    gap: 4px;
    padding-bottom: 6px;
    flex: 0 0 auto;
  }
  .wt-ctrl-btn {
    border: 0;
    background: rgba(255,255,255,0.05);
    color: var(--text-soft);
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
    font-family: var(--font-sans);
  }
  .wt-ctrl-btn:hover { background: rgba(255,255,255,0.14); color: #fff; }

  .wt-toolbar {
    background: #0b101b;
    border-bottom: 1px solid rgba(148, 163, 184, 0.1);
    padding: 7px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .wt-presets { display: flex; gap: 5px; flex-wrap: wrap; }

  .wt-canvas {
    background: #06080d;
    padding: 14px 14px 8px;
    font-family: var(--font-mono);
    font-size: 0.81rem;
    line-height: 1.54;
    min-height: 310px;
    max-height: 520px;
    overflow-y: auto;
    color: #e2e8f0;
    cursor: text;
    flex: 1;
  }
  .wt-window.maximized .wt-canvas { max-height: none; }
  .wt-banner {
    color: #94a3b8;
    border-left: 2px solid var(--accent);
    padding-left: 10px;
    margin-bottom: 12px;
    font-size: 0.76rem;
  }
  .wt-entry { margin-bottom: 12px; }
  .wt-cmd-line { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; word-break: break-all; }
  .wt-p-user { color: #34d399; font-weight: 700; }
  .wt-p-host { color: #38bdf8; font-weight: 600; }
  .wt-p-cwd { color: #a5b4fc; font-weight: 600; }
  .wt-p-cmd { color: #f8fafc; font-weight: 600; }
  .wt-out { margin-top: 4px; white-space: pre-wrap; word-break: break-word; color: #dbeafe; }
  .wt-err { margin-top: 4px; white-space: pre-wrap; word-break: break-word; color: #fda4af; }
  .wt-meta { margin-top: 4px; font-size: 0.7rem; color: #64748b; display: flex; gap: 10px; align-items: center; }
  .wt-rc-ok { color: #34d399; }
  .wt-rc-bad { color: #fb7185; }

  /* ANSI colors */
  .a-b { font-weight: 700; }
  .a-dim { opacity: 0.65; }
  .a-u { text-decoration: underline; }
  .a-30 { color: #475569; } .a-31 { color: #f87171; } .a-32 { color: #34d399; } .a-33 { color: #fbbf24; }
  .a-34 { color: #60a5fa; } .a-35 { color: #c084fc; } .a-36 { color: #22d3ee; } .a-37 { color: #f1f5f9; }
  .a-90 { color: #64748b; } .a-91 { color: #fca5a5; } .a-92 { color: #6ee7b7; } .a-93 { color: #fde68a; }
  .a-94 { color: #93c5fd; } .a-95 { color: #d8b4fe; } .a-96 { color: #67e8f9; } .a-97 { color: #ffffff; }

  .wt-prompt-bar {
    background: #080c14;
    border-top: 1px solid rgba(56, 189, 248, 0.18);
    padding: 9px 12px;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    position: relative;
  }
  .wt-prompt-prefix {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    white-space: nowrap;
    max-width: 45vw;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wt-input-wrap {
    position: relative;
    flex: 1;
    min-width: 170px;
    display: flex;
    align-items: center;
  }
  .wt-input {
    width: 100%;
    background: transparent !important;
    border: 0 !important;
    box-shadow: none !important;
    padding: 4px 2px !important;
    font-family: var(--font-mono) !important;
    font-size: 0.84rem !important;
    color: #fff !important;
    caret-color: var(--accent);
  }
  .wt-suggest {
    position: absolute;
    left: 2px;
    pointer-events: none;
    font-family: var(--font-mono);
    font-size: 0.84rem;
    color: rgba(148, 163, 184, 0.36);
    white-space: pre;
    overflow: hidden;
    max-width: 100%;
  }
  .wt-statusbar {
    background: #0d1424;
    border-top: 1px solid rgba(148, 163, 184, 0.12);
    padding: 5px 12px;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  /* Grid & Lists */
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
  .kv-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid rgba(148,163,184,0.09); font-size: 0.83rem; }
  .kv-row:last-child { border-bottom: 0; }
  .kv-k { color: var(--muted); }
  .kv-v { font-weight: 600; text-align: right; word-break: break-word; font-variant-numeric: tabular-nums; }

  .stat-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 9px; margin-top: 10px; }
  .stat-tile { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 10px 11px; }
  .stat-tile-k { font-size: 0.69rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .stat-tile-v { font-size: 1rem; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums; }

  .breadcrumbs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; font-size: 0.79rem; }
  .crumb {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text-soft);
    border-radius: 7px;
    padding: 4px 9px;
    cursor: pointer;
    font-family: var(--font-mono);
    font-size: 0.74rem;
  }
  .crumb:hover { background: var(--btn-hover); color: #fff; }

  .file-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px 6px;
    border-bottom: 1px solid rgba(148,163,184,0.1);
    border-radius: 8px;
    transition: background var(--t-fast) ease;
  }
  .file-row:hover { background: rgba(255,255,255,0.03); }
  .file-row:last-child { border-bottom: 0; }
  .file-name { font-size: 0.85rem; font-weight: 600; word-break: break-all; }
  .file-name.is-dir { color: var(--accent); cursor: pointer; }
  .file-name.is-dir:hover { text-decoration: underline; }
  .file-sub { font-size: 0.74rem; color: var(--muted); margin-top: 2px; font-variant-numeric: tabular-nums; }

  .out-pre {
    background: #05080f;
    border: 1px solid var(--border);
    border-radius: 11px;
    padding: 11px;
    font-family: var(--font-mono);
    font-size: 0.76rem;
    max-height: 260px;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
    margin-top: 10px;
  }

  .empty {
    text-align: center;
    padding: 32px 16px;
    color: var(--muted);
    background: var(--surface);
    border: 1px dashed var(--border);
    border-radius: var(--radius);
    font-size: 0.87rem;
  }

  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(82px + env(safe-area-inset-bottom));
    transform: translateX(-50%) translateY(10px);
    background: #131c31;
    color: #fff;
    border: 1px solid rgba(56, 189, 248, 0.35);
    box-shadow: 0 12px 32px rgba(0,0,0,0.45);
    padding: 9px 16px;
    border-radius: 11px;
    font-size: 0.82rem;
    font-weight: 600;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--t-fast) ease, transform var(--t-fast) var(--ease-spring);
    z-index: 95;
    max-width: 92vw;
  }
  .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

  .modal-bg {
    position: fixed;
    inset: 0;
    background: rgba(3, 6, 14, 0.74);
    backdrop-filter: blur(6px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 85;
  }
  .modal-bg.open { display: flex; animation: fadeBg var(--t-fast) ease; }
  @keyframes fadeBg { from { opacity: 0; } to { opacity: 1; } }
  .modal {
    width: 100%;
    max-width: 480px;
    background: #0f172a;
    border: 1px solid var(--border-strong);
    border-radius: 16px;
    padding: 18px;
    box-shadow: 0 24px 60px rgba(0,0,0,0.6);
  }
  .modal h3 { margin: 0 0 8px; font-size: 1rem; font-weight: 700; }
  .modal-sub { font-size: 0.81rem; color: var(--muted); word-break: break-word; margin-bottom: 10px; max-height: 50vh; overflow: auto; }
  .modal-row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; }

  /* Command Palette */
  .cp-modal { max-width: 540px; padding: 14px; }
  .cp-input { width: 100%; font-size: 0.92rem; padding: 11px 13px; margin-bottom: 10px; }
  .cp-list { max-height: 320px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
  .cp-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 11px;
    border-radius: 10px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text);
    font-family: var(--font-sans);
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
  }
  .cp-item:hover, .cp-item.active {
    background: rgba(56, 189, 248, 0.14);
    border-color: rgba(56, 189, 248, 0.35);
  }
  .cp-item-sub { font-size: 0.72rem; color: var(--muted); font-weight: 500; }

  /* Responsive Breakpoints */
  @media (min-width: 1024px) {
    .sidebar { display: flex; }
    .tablet-nav { display: none; }
    .main-col { padding-bottom: 24px; }
    .toast { bottom: 22px; }
  }
  @media (max-width: 639px) {
    .tablet-nav { display: none; }
    .bottom-nav { display: grid; }
    .kpi-grid { grid-template-columns: 1fr 1fr; }
    .kpi-grid .kpi:first-child { grid-column: span 2; }
    .cards { grid-template-columns: 1fr; }
    .grid-2 { grid-template-columns: 1fr; }
    .wrap { padding: 12px; }
    .wt-titlebar { flex-wrap: wrap; padding-top: 6px; }
    .wt-tabs { flex: 1 1 calc(100% - 42px); }
    .wt-win-ctrls { width: 100%; justify-content: flex-end; border-top: 1px solid rgba(148,163,184,0.1); padding: 5px 0; }
    .wt-prompt-bar { padding: 8px 10px; gap: 6px; }
    .wt-prompt-prefix { flex: 1 1 100%; max-width: 100%; font-size: 0.75rem; }
    .wt-input-wrap { min-width: 0; }
    .wt-canvas { min-height: 250px; max-height: 55vh; font-size: 0.77rem; }
  }
</style>
</head>
<body>
<div class="shell">
  <!-- Desktop Sidebar -->
  <aside class="sidebar">
    <div class="brand">
      <span class="brand-icon">⚡</span>
      <div>
        <span>RDM Control Center</span>
        <span class="brand-sub">Fleet &amp; Termux Hub</span>
      </div>
    </div>

    <div>
      <div class="sidebar-section-lbl">Workspace</div>
      <nav class="side-nav" id="sideNav">
        <button class="side-btn active" data-view="downloads"><span class="side-btn-left">📥 Downloads</span><span class="kbd">1</span></button>
        <button class="side-btn" data-view="terminal"><span class="side-btn-left">💻 Terminal</span><span class="kbd">2</span></button>
        <button class="side-btn" data-view="files"><span class="side-btn-left">🗂 Files</span><span class="kbd">3</span></button>
        <button class="side-btn" data-view="device"><span class="side-btn-left">📱 Device &amp; Net</span><span class="kbd">4</span></button>
      </nav>
    </div>

    <div>
      <div class="sidebar-section-lbl">Quick Actions</div>
      <div class="side-nav">
        <button class="side-btn" id="openCmdPaletteBtn"><span class="side-btn-left">⌘ Command Palette</span><span class="kbd">Ctrl+K</span></button>
        <button class="side-btn" onclick="fetchState()"><span class="side-btn-left">↻ Sync State</span><span class="kbd">R</span></button>
      </div>
    </div>
  </aside>

  <div class="main-col">
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <span class="brand-icon">⚡</span>
          <div>
            <span>RDM Control Center</span>
            <span id="topSubLabel" class="brand-sub">All Devices</span>
          </div>
        </div>
        <div class="top-right">
          <button id="motionBtn" class="btn sm" title="Animation &amp; Performance Optimization" onclick="cycleMotionMode()">✨ Motion: Auto</button>
          <button class="btn sm" onclick="fetchState()">↻ Sync</button>
          <div id="connPill" class="pill offline"><span class="dot"></span><span id="connText">Connecting…</span></div>
        </div>
      </div>
    </header>

    <main class="wrap">
      <div id="fleetStrip" class="fleet"></div>

      <!-- Tablet Nav -->
      <div class="tablet-nav" id="tabletNav">
        <button class="nav-btn active" data-view="downloads">📥 Downloads</button>
        <button class="nav-btn" data-view="terminal">💻 Terminal</button>
        <button class="nav-btn" data-view="files">🗂 Files</button>
        <button class="nav-btn" data-view="device">📱 Device &amp; Net</button>
      </div>

      <!-- VIEW 1: DOWNLOADS -->
      <section id="view-downloads" class="view active">
        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-lbl">Download Speed</div>
            <div id="kpiSpeed" class="kpi-val">0 B/s</div>
            <svg id="spark" class="spark" viewBox="0 0 180 42" preserveAspectRatio="none"></svg>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Queue</div>
            <div id="kpiQueue" class="kpi-val">0 / 0</div>
            <div id="kpiQueueSub" class="kpi-sub">Active / Queued</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">Free Storage</div>
            <div id="kpiFree" class="kpi-val">--</div>
            <div id="kpiFreeSub" class="kpi-sub">Across selected</div>
          </div>
        </div>

        <div class="card">
          <form id="addForm">
            <div class="input-row">
              <input id="addUrl" type="url" placeholder="Paste download URL (HTTP/HTTPS/Magnet/Drive)…" required>
              <input id="addName" type="text" placeholder="Optional filename" style="max-width:190px;">
              <button class="btn primary" type="submit">+ Queue</button>
              <button class="btn" type="button" onclick="openBatchModal()">📋 Batch</button>
            </div>
          </form>
        </div>

        <div class="toolbar">
          <div id="filterTabs" class="tabs">
            <button class="tab active" data-filter="open">Active &amp; Paused <span class="tab-count" id="cntOpen">0</span></button>
            <button class="tab" data-filter="all">All <span class="tab-count" id="cntAll">0</span></button>
            <button class="tab" data-filter="done">Completed <span class="tab-count" id="cntDone">0</span></button>
            <button class="tab" data-filter="error">Failed <span class="tab-count" id="cntErr">0</span></button>
          </div>
          <div class="input-row" style="flex:0 0 auto;">
            <input id="taskSearch" type="text" placeholder="Filter tasks…" style="min-width:130px;max-width:190px;padding:6px 10px;font-size:0.78rem;">
            <button class="btn sm" onclick="batchAction('pause_all')">⏸ Pause All</button>
            <button class="btn sm" onclick="batchAction('resume_all')">▶ Resume All</button>
            <button class="btn sm" onclick="openGlobalLimitModal()">🚦 Limits</button>
            <button class="btn sm" onclick="runDeviceTool('aria2_save')">💾 Save</button>
          </div>
        </div>

        <div id="cards" class="cards"></div>
      </section>

      <!-- VIEW 2: WINDOWS TERMINAL-STYLE REMOTE SHELL -->
      <section id="view-terminal" class="view">
        <div id="wtWindow" class="wt-window" aria-label="Remote Termux Shell">
          <div class="wt-titlebar">
            <div class="wt-tabs" id="wtTabs"></div>
            <button class="wt-new-tab" title="New Terminal Tab" onclick="createTermTab()">＋</button>
            <div class="wt-win-ctrls">
              <select id="termTimeout" title="Command Timeout" style="min-width:68px;padding:3px 6px;font-size:0.72rem;border-radius:6px;">
                <option value="45">45s</option>
                <option value="120">120s</option>
                <option value="300">300s</option>
              </select>
              <button class="wt-ctrl-btn" onclick="resetTermCwd()" title="Reset Working Directory to ~">~ Home</button>
              <button class="wt-ctrl-btn" onclick="copyLastTerm()" title="Copy Last Output">Copy</button>
              <button class="wt-ctrl-btn" onclick="clearTerm()" title="Clear Screen (Ctrl+L)">Clear</button>
              <button class="wt-ctrl-btn" id="wtMaxBtn" onclick="toggleTermMaximize()" title="Maximize / Restore">⛶</button>
            </div>
          </div>

          <div class="wt-toolbar">
            <div class="wt-presets">
              <button class="btn xs" onclick="runPreset('pgrep -af &quot;aria2c|main.py|crond&quot;')">Processes</button>
              <button class="btn xs" onclick="runPreset('df -h')">Disk</button>
              <button class="btn xs" onclick="runPreset('free -h')">RAM</button>
              <button class="btn xs" onclick="runPreset('git status -sb && git log -n 3 --oneline')">Git</button>
              <button class="btn xs" onclick="runPreset('tail -n 30 ~/remote-download-manager/logs/bot.log')">Bot Log</button>
              <button class="btn xs" onclick="runPreset('tail -n 30 ~/remote-download-manager/logs/aria2.log')">Aria2 Log</button>
              <button class="btn xs" onclick="runPreset('ip -4 -br addr')">IPs</button>
              <button class="btn xs" onclick="runPreset('ls -la --color=always')">ls -la</button>
            </div>
            <span style="font-family:var(--font-mono);font-size:0.7rem;color:var(--muted);">Tab: autocomplete · ↑/↓: history · Ctrl+L: clear · Ctrl+Enter: BG</span>
          </div>

          <div id="termOutput" class="wt-canvas" onclick="focusTermInput()"></div>

          <form id="termForm" class="wt-prompt-bar">
            <span id="termPromptPrefix" class="wt-prompt-prefix"></span>
            <div class="wt-input-wrap">
              <span id="termSuggest" class="wt-suggest"></span>
              <input id="termInput" class="wt-input" type="text" placeholder="Type command (help, clear, ls, git status…)…" autocomplete="off" autocapitalize="off" spellcheck="false">
            </div>
            <button id="termRunBtn" class="btn sm primary" type="submit">▶ Run</button>
            <button class="btn sm warn" type="button" onclick="runTermBg()" title="Run in background (shell_bg)">⚡ BG</button>
          </form>

          <div class="wt-statusbar">
            <span>Remote Termux Shell · Target: <b id="termDevLabel" style="color:var(--accent);">--</b></span>
            <span id="termStatusRight">Ready · cwd: ~</span>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>🧵 Background Shell Jobs</span>
            <button class="btn sm" onclick="loadShellJobs()">↻ Refresh Jobs</button>
          </div>
          <div id="shellJobsList" class="file-sub">No background jobs yet. Use ⚡ BG or Ctrl+Enter for long-running commands.</div>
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
              <button class="btn sm" onclick="loadOldFiles()">⏳ 7d+ Old</button>
              <button class="btn sm primary" onclick="loadFiles(0)">↻ Refresh</button>
            </div>
          </div>
          <div id="storageStats" class="file-sub" style="margin-bottom:6px;">Tap Refresh to scan download folder.</div>
          <div class="bar-track" style="height:6px;margin:4px 0 12px;"><div id="storageBar" class="bar-fill" style="width:0%;"></div></div>
          <div id="fileBreadcrumbs" class="breadcrumbs"></div>
          <div class="input-row" style="margin-bottom:10px;">
            <input id="fileSearch" type="text" placeholder="Search filename…" onkeydown="if(event.key==='Enter'){event.preventDefault();searchFiles();}">
            <button class="btn sm" onclick="searchFiles()">🔎 Search</button>
            <select id="fileSort" style="max-width:140px;" onchange="loadFiles(0)">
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
              <button class="btn sm" onclick="loadWifiInfo()">📶 Wi-Fi</button>
              <button class="btn sm" onclick="scanWifi()">📡 Scan Wi-Fi</button>
              <button class="btn sm" onclick="loadIpInfo()">🌐 IP &amp; SSH</button>
              <button class="btn sm" onclick="runPing()">🏓 Ping</button>
              <button class="btn sm" onclick="probeUrlPrompt()">🔎 Probe</button>
            </div>
            <div id="netVisual" style="margin-top:10px;"></div>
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
              <input id="schedWhen" type="text" placeholder="When (30m / 23:30)" style="max-width:145px;" required>
              <input id="schedUrl" type="url" placeholder="https://..." required>
              <button class="btn sm primary" type="submit">+ Schedule</button>
            </form>
            <div id="schedList" class="file-sub">No scheduled jobs loaded.</div>
            <div class="input-row" style="margin-top:12px;">
              <input id="clipInput" type="text" placeholder="Text for device clipboard…">
              <button class="btn sm" onclick="readClip()">📋 Read</button>
              <button class="btn sm" onclick="writeClip()">📝 Write</button>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</div>

<!-- Mobile Bottom Navigation -->
<nav class="bottom-nav" id="bottomNav">
  <button class="bnav-btn active" data-view="downloads"><span class="ico">📥</span><span>Downloads</span></button>
  <button class="bnav-btn" data-view="terminal"><span class="ico">💻</span><span>Terminal</span></button>
  <button class="bnav-btn" data-view="files"><span class="ico">🗂</span><span>Files</span></button>
  <button class="bnav-btn" data-view="device"><span class="ico">📱</span><span>Device</span></button>
</nav>

<div id="toast" class="toast"></div>

<div id="modalBg" class="modal-bg" onclick="if(event.target===this)closeModal()">
  <div class="modal">
    <h3 id="modalTitle">Modal</h3>
    <div id="modalSub" class="modal-sub"></div>
    <input id="modalInput" type="text" placeholder="" onkeydown="if(event.key==='Enter'){event.preventDefault();submitModal();}">
    <textarea id="modalTextarea" style="display:none;" placeholder="Paste one URL per line…"></textarea>
    <div class="modal-row">
      <button class="btn" onclick="closeModal()">Cancel</button>
      <button id="modalSubmitBtn" class="btn primary" onclick="submitModal()">Save</button>
    </div>
  </div>
</div>

<div id="cmdPaletteBg" class="modal-bg" onclick="if(event.target===this)closeCmdPalette()">
  <div class="modal cp-modal">
    <input id="cpInput" class="cp-input" type="text" placeholder="Type a command, view, or device… (Esc to close)" autocomplete="off">
    <div id="cpList" class="cp-list"></div>
  </div>
</div>

<script>
const BOOT = ${boot};
let state = { devices: [], snapshots: {} };
let selectedDevice = BOOT.device || "";
let activeFilter = "open";
let activeView = "downloads";
let speedHistory = new Array(32).fill(0);
let ws = null;
let wsReconnectTimer = null;
let modalCfg = null;
let filesLoadedOnce = false;
let currentSubdir = "";
let initialGidHandled = false;

/* Motion Optimization Mode */
const MOTION_MODES = ["auto", "ultra", "eco"];
let motionMode = localStorage.getItem("rdm_motion") || "auto";
if (!MOTION_MODES.includes(motionMode)) motionMode = "auto";
function applyMotionMode() {
  document.documentElement.setAttribute("data-motion", motionMode);
  const labels = { auto: "✨ Motion: Auto", ultra: "🚀 Motion: Ultra", eco: "🔋 Motion: Eco" };
  const btn = document.getElementById("motionBtn");
  if (btn) btn.textContent = labels[motionMode];
}
function cycleMotionMode() {
  motionMode = MOTION_MODES[(MOTION_MODES.indexOf(motionMode) + 1) % MOTION_MODES.length];
  localStorage.setItem("rdm_motion", motionMode);
  applyMotionMode();
  toast("Animation mode: " + motionMode.toUpperCase());
}
applyMotionMode();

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
  if (view === "device") { loadDeviceHealth(); loadSchedules(); }
  if (view === "terminal") { loadShellJobs(); setTimeout(focusTermInput, 40); }
}
["sideNav", "tabletNav", "bottomNav"].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (btn) switchView(btn.dataset.view);
  });
});

/* Sparkline */
function drawSpark() {
  const svg = document.getElementById("spark");
  const max = Math.max(1024, ...speedHistory);
  const w = 180, h = 42, step = w / (speedHistory.length - 1);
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

/* Keyed DOM Reconciliation for Smooth 60fps Updates */
const fleetNodes = new Map();
const taskNodes = new Map();

function renderFleet(devices) {
  const onlineCount = devices.filter(d => d.online).length;
  const fleetEl = document.getElementById("fleetStrip");
  const items = [
    {
      key: "__all__",
      id: "",
      title: "🌐 All Devices",
      right: onlineCount + "/" + devices.length,
      rightColor: "var(--green)",
      sub: "Fleet overview",
      pct: devices.length ? (onlineCount / devices.length) * 100 : 0,
    },
    ...devices.map(d => ({
      key: d.device_id,
      id: d.device_id,
      title: (d.online ? "🟢 " : "🔴 ") + d.name,
      right: d.device_id,
      rightColor: "var(--muted)",
      sub: fmtBytes(d.download_speed) + "/s · " + fmtBytes(d.free_bytes) + " free",
      pct: d.total_bytes > 0 ? Math.min(100, Math.max(0, ((d.total_bytes - d.free_bytes) / d.total_bytes) * 100)) : 0,
    })),
  ];

  const activeKeys = new Set(items.map(i => i.key));
  for (const [k, node] of fleetNodes.entries()) {
    if (!activeKeys.has(k)) { node.remove(); fleetNodes.delete(k); }
  }

  items.forEach((it, idx) => {
    let el = fleetNodes.get(it.key);
    if (!el) {
      el = document.createElement("button");
      el.className = "dev-card";
      el.dataset.pickDevice = it.id;
      el.innerHTML =
        '<div class="dev-card-top"><span class="dc-title"></span><span class="dc-right" style="font-size:0.72rem;"></span></div>' +
        '<div class="dev-card-sub"></div>' +
        '<div class="mini-bar"><div class="mini-fill"></div></div>';
      fleetNodes.set(it.key, el);
    }
    el.classList.toggle("active", selectedDevice === it.id);
    el.querySelector(".dc-title").textContent = it.title;
    const rightEl = el.querySelector(".dc-right");
    rightEl.textContent = it.right;
    rightEl.style.color = it.rightColor;
    el.querySelector(".dev-card-sub").textContent = it.sub;
    el.querySelector(".mini-fill").style.width = it.pct.toFixed(0) + "%";

    const currentAtIdx = fleetEl.children[idx];
    if (currentAtIdx !== el) fleetEl.insertBefore(el, currentAtIdx || null);
  });
}

document.getElementById("fleetStrip").addEventListener("click", (e) => {
  const card = e.target.closest("[data-pick-device]");
  if (card) pickDevice(card.dataset.pickDevice || "");
});

function buildTaskButtonsHtml(devId, task) {
  const d = esc(devId), g = esc(task.gid), fn = esc(task.filename || "");
  if (task.status === "active" || task.status === "waiting") {
    return (
      '<button class="btn sm" data-op="pause" data-dev="' + d + '" data-gid="' + g + '">⏸ Pause</button>' +
      '<button class="btn sm" data-op="link" data-dev="' + d + '" data-gid="' + g + '" data-name="' + fn + '">🔗 Link</button>' +
      '<button class="btn sm" data-op="limit" data-dev="' + d + '" data-gid="' + g + '">🎚 Limit</button>' +
      (task.status === "waiting" ? '<button class="btn sm" data-op="top" data-dev="' + d + '" data-gid="' + g + '">⬆ Top</button>' : '') +
      '<button class="btn sm warn" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">🛑 Stop</button>' +
      '<button class="btn sm danger" data-op="delete" data-dev="' + d + '" data-gid="' + g + '">🗑 Delete</button>'
    );
  }
  if (task.status === "paused") {
    return (
      '<button class="btn sm primary" data-op="resume" data-dev="' + d + '" data-gid="' + g + '">▶ Resume</button>' +
      '<button class="btn sm" data-op="link" data-dev="' + d + '" data-gid="' + g + '" data-name="' + fn + '">🔗 Link</button>' +
      '<button class="btn sm" data-op="limit" data-dev="' + d + '" data-gid="' + g + '">🎚 Limit</button>' +
      '<button class="btn sm warn" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">🛑 Stop</button>' +
      '<button class="btn sm danger" data-op="delete" data-dev="' + d + '" data-gid="' + g + '">🗑 Delete</button>'
    );
  }
  if (task.status === "error") {
    return (
      '<button class="btn sm primary" data-op="link" data-dev="' + d + '" data-gid="' + g + '" data-name="' + fn + '">🔗 Fix Link</button>' +
      '<button class="btn sm danger" data-op="stop" data-dev="' + d + '" data-gid="' + g + '">🗑 Clear</button>'
    );
  }
  return "";
}

function render(pushSpark = false) {
  const devices = state.devices || [];
  if (selectedDevice && !devices.some(d => d.device_id === selectedDevice)) selectedDevice = "";
  const onlineCount = devices.filter(d => d.online).length;

  renderFleet(devices);

  const scopedLabel = selectedDevice || ("All Devices (" + onlineCount + " online)");
  document.getElementById("topSubLabel").textContent = scopedLabel;
  document.getElementById("termDevLabel").textContent = targetDevice() || "offline";
  updateTermPromptUi();

  const scopedDevs = selectedDevice ? devices.filter(d => d.device_id === selectedDevice) : devices.filter(d => d.online);
  const totalSpeed = scopedDevs.reduce((a, d) => a + Number(d.download_speed || 0), 0);
  const totalActive = scopedDevs.reduce((a, d) => a + Number(d.num_active || 0), 0);
  const totalWait = scopedDevs.reduce((a, d) => a + Number(d.num_waiting || 0), 0);
  const totalFree = scopedDevs.reduce((a, d) => a + Number(d.free_bytes || 0), 0);

  document.getElementById("kpiSpeed").textContent = fmtBytes(totalSpeed) + "/s";
  document.getElementById("kpiQueue").textContent = totalActive + " / " + totalWait;
  document.getElementById("kpiQueueSub").textContent = onlineCount + " of " + devices.length + " online";
  document.getElementById("kpiFree").textContent = scopedDevs.length ? fmtBytes(totalFree) : "--";
  document.getElementById("kpiFreeSub").textContent = selectedDevice || "All online devices";

  if (pushSpark) {
    speedHistory.push(totalSpeed);
    if (speedHistory.length > 32) speedHistory.shift();
  }
  drawSpark();

  const tasks = [];
  for (const d of devices) {
    if (selectedDevice && d.device_id !== selectedDevice) continue;
    const snap = (state.snapshots && state.snapshots[d.device_id]) || [];
    for (const t of snap) tasks.push({ device: d, task: t });
  }

  if (!initialGidHandled && BOOT.gid && tasks.length > 0) {
    initialGidHandled = true;
    const match = tasks.find(x => x.task.gid === BOOT.gid);
    if (match && (match.task.status === "complete" || match.task.status === "error" || match.task.status === "removed")) {
      activeFilter = "all";
      document.querySelectorAll("#filterTabs .tab").forEach(t => t.classList.toggle("active", t.dataset.filter === "all"));
    }
  }

  let cntOpen = 0, cntDone = 0, cntErr = 0;
  for (const { task } of tasks) {
    if (task.status === "active" || task.status === "waiting" || task.status === "paused") cntOpen++;
    else if (task.status === "complete") cntDone++;
    else if (task.status === "error" || task.status === "removed") cntErr++;
  }
  document.getElementById("cntOpen").textContent = String(cntOpen);
  document.getElementById("cntAll").textContent = String(tasks.length);
  document.getElementById("cntDone").textContent = String(cntDone);
  document.getElementById("cntErr").textContent = String(cntErr);

  const q = (document.getElementById("taskSearch").value || "").trim().toLowerCase();
  const filtered = tasks.filter(({ device, task }) => {
    if (activeFilter === "open" && !(task.status === "active" || task.status === "waiting" || task.status === "paused")) return false;
    if (activeFilter === "done" && task.status !== "complete") return false;
    if (activeFilter === "error" && !(task.status === "error" || task.status === "removed")) return false;
    if (q) {
      const hay = (task.filename + " " + task.gid + " " + device.device_id).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const order = { active: 0, waiting: 1, paused: 2, error: 3, complete: 4, removed: 5 };
  filtered.sort((a, b) => (order[a.task.status] ?? 9) - (order[b.task.status] ?? 9));

  const cardsEl = document.getElementById("cards");
  if (filtered.length === 0) {
    for (const node of taskNodes.values()) node.remove();
    taskNodes.clear();
    if (!cardsEl.querySelector(".empty")) {
      cardsEl.innerHTML = '<div class="empty">No downloads in this view. Paste a URL above to start downloading.</div>';
    }
    return;
  }
  const emptyEl = cardsEl.querySelector(".empty");
  if (emptyEl) emptyEl.remove();

  const seenKeys = new Set();
  filtered.forEach(({ device, task }, idx) => {
    const key = device.device_id + ":" + task.gid;
    seenKeys.add(key);
    const pct = task.total_length > 0
      ? Math.min(100, Math.max(0, (task.completed_length / task.total_length) * 100))
      : (task.status === "complete" ? 100 : 0);
    const eta = (task.status === "active" && task.download_speed > 0 && task.total_length > 0)
      ? fmtEta(Math.floor(Math.max(0, task.total_length - task.completed_length) / task.download_speed))
      : "--";

    let el = taskNodes.get(key);
    if (!el) {
      el = document.createElement("div");
      el.className = "task entering" + (BOOT.gid && BOOT.gid === task.gid ? " highlight" : "");
      el.dataset.taskKey = key;
      el.innerHTML =
        '<div class="task-head"><div class="task-name"></div><span class="badge"></span></div>' +
        '<div class="bar-track"><div class="bar-fill"></div></div>' +
        '<div class="meta"></div>' +
        '<div class="task-err" style="display:none;"></div>' +
        '<div class="task-btns"></div>';
      taskNodes.set(key, el);
      setTimeout(() => el && el.classList.remove("entering"), 320);
    }

    el.querySelector(".task-name").textContent = task.filename || ("download-" + task.gid.slice(0, 8));
    const badge = el.querySelector(".badge");
    badge.className = "badge b-" + task.status;
    badge.textContent = task.status;

    const fill = el.querySelector(".bar-fill");
    fill.className = "bar-fill " + task.status;
    fill.style.width = pct.toFixed(1) + "%";

    el.querySelector(".meta").innerHTML =
      '<span><b>' + pct.toFixed(1) + '%</b></span>' +
      '<span>' + fmtBytes(task.completed_length) + ' / ' + (task.total_length > 0 ? fmtBytes(task.total_length) : "?") + '</span>' +
      (task.status === "active" ? '<span>⚡ <b>' + fmtBytes(task.download_speed) + '/s</b></span><span>⏱ ' + eta + '</span><span>🔌 ' + esc(task.connections) + '</span>' : '') +
      '<span>📱 ' + esc(device.device_id) + '</span>';

    const errEl = el.querySelector(".task-err");
    if (task.status === "error" && task.error_message) {
      errEl.style.display = "block";
      errEl.textContent = "⚠ " + task.error_message;
    } else {
      errEl.style.display = "none";
    }

    const btnsEl = el.querySelector(".task-btns");
    if (el.dataset.renderedStatus !== task.status) {
      el.dataset.renderedStatus = task.status;
      btnsEl.innerHTML = buildTaskButtonsHtml(device.device_id, task);
      btnsEl.style.display = btnsEl.innerHTML ? "flex" : "none";
    }

    const cur = cardsEl.children[idx];
    if (cur !== el) cardsEl.insertBefore(el, cur || null);
  });

  for (const [k, node] of taskNodes.entries()) {
    if (!seenKeys.has(k)) { node.remove(); taskNodes.delete(k); }
  }
}

document.getElementById("cards").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-op]");
  if (!btn) return;
  const op = btn.dataset.op, dev = btn.dataset.dev, gid = btn.dataset.gid;
  if (op === "pause" || op === "resume") taskOp(op, dev, gid, false);
  else if (op === "stop") taskOp("cancel", dev, gid, false);
  else if (op === "delete") taskOp("cancel", dev, gid, true);
  else if (op === "link") {
    const snap = (state.snapshots && state.snapshots[dev]) || [];
    const liveTask = snap.find(t => t.gid === gid);
    openUpdateLink(dev, gid, (liveTask && liveTask.filename) || btn.dataset.name || "");
  }
  else if (op === "limit") openTaskLimit(dev, gid);
  else if (op === "top") moveTop(dev, gid);
});

document.getElementById("taskSearch").addEventListener("input", () => render());

function pickDevice(id) {
  selectedDevice = id;
  speedHistory = new Array(32).fill(0);
  render(true);
  if (activeView === "files") { currentSubdir = ""; loadFiles(0); }
  if (activeView === "device") { loadDeviceHealth(); loadSchedules(); }
  if (activeView === "terminal") { loadShellJobs(); }
}

document.getElementById("filterTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  document.querySelectorAll("#filterTabs .tab").forEach(t => t.classList.remove("active"));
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
  try { await apiAction({ action, device_id: dev }); toast(action + " sent"); fetchState(); }
  catch (err) { toast("Error: " + err.message); }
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

function openTaskLimit(deviceId, gid) {
  openPromptModal("🎚 Task Speed Limit", "e.g. 2M, 500K, or 0 for unlimited", "2M", async (limit) => {
    const res = await apiAction({ action: "exec_tool", device_id: deviceId, tool: "aria2_task_limit", args: { gid, limit } });
    toast(res.ok ? "Speed limit set to " + limit : (res.error || "Failed"));
  });
}
async function moveTop(deviceId, gid) {
  try {
    await apiAction({ action: "exec_tool", device_id: deviceId, tool: "aria2_top", args: { gid } });
    toast("Moved to front of queue");
  } catch (err) { toast(err.message); }
}
function openGlobalLimitModal() {
  openPromptModal("🚦 Global Download Limit", "e.g. 5M, 1M, or 0 for unlimited", "0", async (download_limit) => {
    await runDeviceTool("aria2_global_limits", { download_limit });
  });
}
function openBatchModal() {
  openTextareaModal("📋 Batch Queue URLs", "Paste multiple links (one per line):", async (text) => {
    const urls = text.split(/\\s+/).map(s => s.trim()).filter(s => /^(https?:|ftp:|magnet:)/i.test(s));
    const dev = targetDevice();
    if (!dev) throw new Error("No online device");
    if (urls.length === 0) throw new Error("No valid URLs found");
    for (const url of urls) await apiAction({ action: "queue_download", device_id: dev, url });
    toast("Queued " + urls.length + " link(s)");
    fetchState();
  });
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

/* =========================================================
   WINDOWS TERMINAL-STYLE MULTI-TAB CLI ENGINE
   ========================================================= */
const COMMON_CMDS = [
  "ls -la", "ls -la --color=always", "cd ~/remote-download-manager", "pwd", "df -h", "free -h",
  "git status -sb", "git log -n 5 --oneline", "git pull --ff-only",
  "pgrep -af aria2c", "tail -n 30 ~/remote-download-manager/logs/bot.log",
  "tail -n 30 ~/remote-download-manager/logs/aria2.log", "ip -4 -br addr",
  "python3 --version", "clear", "help", "history"
];
let termHistory = [];
try { termHistory = JSON.parse(localStorage.getItem("rdm_term_hist") || "[]").slice(0, 80); } catch {}
let termHistIdx = -1;
let termTabCounter = 1;
let termTabs = [
  { id: "t1", title: "bash", cwd: "~", entries: [], lastOut: "", lastRc: 0, lastMs: 0, running: false }
];
let activeTermTabId = "t1";

function activeTermTab() {
  return termTabs.find(t => t.id === activeTermTabId) || termTabs[0];
}
function saveTermHistory(cmd) {
  termHistory = [cmd, ...termHistory.filter(c => c !== cmd)].slice(0, 80);
  try { localStorage.setItem("rdm_term_hist", JSON.stringify(termHistory)); } catch {}
}

function ansiToHtml(raw) {
  const text = String(raw ?? "");
  const re = /\\x1b\\[([0-9;]*)m/g;
  let out = "", last = 0, m;
  let openSpan = false;
  let classes = [];
  while ((m = re.exec(text)) !== null) {
    out += esc(text.slice(last, m.index));
    last = re.lastIndex;
    const codes = (m[1] || "0").split(";").map(Number);
    for (const c of codes) {
      if (c === 0) classes = [];
      else if (c === 1) classes.push("a-b");
      else if (c === 2) classes.push("a-dim");
      else if (c === 4) classes.push("a-u");
      else if ((c >= 30 && c <= 37) || (c >= 90 && c <= 97)) {
        classes = classes.filter(k => !/^a-(3|9)[0-7]$/.test(k));
        classes.push("a-" + c);
      }
    }
    if (openSpan) { out += "</span>"; openSpan = false; }
    if (classes.length) { out += '<span class="' + classes.join(" ") + '">'; openSpan = true; }
  }
  out += esc(text.slice(last));
  if (openSpan) out += "</span>";
  return out;
}

function renderTermTabs() {
  const bar = document.getElementById("wtTabs");
  bar.innerHTML = termTabs.map(t =>
    '<div class="wt-tab ' + (t.id === activeTermTabId ? "active" : "") + '" data-wt-tab="' + esc(t.id) + '">' +
      '<span class="wt-tab-dot" style="background:' + (t.running ? "var(--amber)" : "var(--accent)") + '"></span>' +
      '<span>' + esc(t.title) + ' — ' + esc(t.cwd === "~" ? "~" : t.cwd.split("/").pop() || "/") + '</span>' +
      (termTabs.length > 1 ? '<button class="wt-tab-close" data-wt-close="' + esc(t.id) + '" title="Close Tab">×</button>' : '') +
    '</div>'
  ).join("");
}

document.getElementById("wtTabs").addEventListener("click", (e) => {
  const closeBtn = e.target.closest("[data-wt-close]");
  if (closeBtn) {
    e.stopPropagation();
    closeTermTab(closeBtn.dataset.wtClose);
    return;
  }
  const tabEl = e.target.closest("[data-wt-tab]");
  if (tabEl) {
    activeTermTabId = tabEl.dataset.wtTab;
    renderTermCanvas();
    focusTermInput();
  }
});

function createTermTab() {
  if (termTabs.length >= 6) return toast("Max 6 terminal tabs");
  termTabCounter++;
  const id = "t" + termTabCounter;
  termTabs.push({ id, title: "bash #" + termTabCounter, cwd: "~", entries: [], lastOut: "", lastRc: 0, lastMs: 0, running: false });
  activeTermTabId = id;
  renderTermCanvas();
  focusTermInput();
}
function closeTermTab(id) {
  if (termTabs.length <= 1) return;
  const idx = termTabs.findIndex(t => t.id === id);
  termTabs = termTabs.filter(t => t.id !== id);
  if (activeTermTabId === id) activeTermTabId = termTabs[Math.max(0, idx - 1)].id;
  renderTermCanvas();
}

function updateTermPromptUi() {
  const tab = activeTermTab();
  const dev = targetDevice() || "offline";
  const cwd = tab ? tab.cwd : "~";
  document.getElementById("termPromptPrefix").innerHTML =
    '<span class="wt-p-user">termux</span>@<span class="wt-p-host">' + esc(dev) + '</span>:<span class="wt-p-cwd">' + esc(cwd) + '</span>$';
  document.getElementById("termStatusRight").textContent =
    (tab.running ? "Running… · " : "") + "exit " + tab.lastRc + " · " + tab.lastMs + "ms · cwd: " + cwd;
}

function renderTermCanvas() {
  renderTermTabs();
  updateTermPromptUi();
  const tab = activeTermTab();
  const box = document.getElementById("termOutput");
  const banner = '<div class="wt-banner">RDM Windows-Style Termux Shell [v2.0] — Type <b>help</b> for shortcuts, <b>Tab</b> to autocomplete, <b>Ctrl+L</b> to clear.</div>';
  if (!tab.entries.length) {
    box.innerHTML = banner;
  } else {
    box.innerHTML = banner + tab.entries.map(en => {
      const rcClass = en.rc === 0 ? "wt-rc-ok" : "wt-rc-bad";
      return '<div class="wt-entry">' +
        '<div class="wt-cmd-line">' +
          '<span><span class="wt-p-user">termux</span>@<span class="wt-p-host">' + esc(en.dev) + '</span>:<span class="wt-p-cwd">' + esc(en.cwd) + '</span>$</span>' +
          '<span class="wt-p-cmd">' + esc(en.cmd) + '</span>' +
        '</div>' +
        (en.outHtml ? '<div class="wt-out">' + en.outHtml + '</div>' : '') +
        (en.errHtml ? '<div class="wt-err">' + en.errHtml + '</div>' : '') +
        '<div class="wt-meta"><span class="' + rcClass + '">exit ' + esc(en.rc) + '</span><span>' + esc(en.ms) + ' ms</span></div>' +
      '</div>';
    }).join("");
  }
  box.scrollTop = box.scrollHeight;
}

function focusTermInput() {
  const inp = document.getElementById("termInput");
  if (inp) inp.focus();
}
function toggleTermMaximize() {
  const win = document.getElementById("wtWindow");
  const max = win.classList.toggle("maximized");
  document.getElementById("wtMaxBtn").textContent = max ? "🗗" : "⛶";
  focusTermInput();
}

function appendTermEntry(tab, dev, cmd, res) {
  const cwdUsed = tab.cwd || "~";
  if (res.cwd) tab.cwd = res.cwd;
  const rc = res.returncode ?? (res.ok ? 0 : -1);
  const out = (res.stdout || "").replace(/\\s+$/, "");
  const err = (res.stderr || "").replace(/\\s+$/, "");
  const errMsg = !res.ok && !out && !err ? (res.error || "Failed") : "";
  tab.lastOut = [out, err, errMsg].filter(Boolean).join("\\n");
  tab.lastRc = rc;
  tab.lastMs = res.duration_ms ?? 0;
  tab.entries.push({
    dev,
    cwd: cwdUsed,
    cmd,
    outHtml: out ? ansiToHtml(out) : "",
    errHtml: [err, errMsg].filter(Boolean).map(ansiToHtml).join("\\n"),
    rc,
    ms: tab.lastMs,
  });
  if (tab.entries.length > 120) tab.entries.shift();
  if (tab.id === activeTermTabId) renderTermCanvas();
}

async function runTermCmd(cmd) {
  const tab = activeTermTab();
  if (cmd === "clear" || cmd === "cls") { clearTerm(); return; }
  if (cmd === "help") {
    appendTermEntry(tab, targetDevice() || "local", cmd, {
      ok: true, returncode: 0, duration_ms: 0,
      stdout: "Shortcuts:\\n  Tab         Autocomplete command\\n  Up / Down   Command history\\n  Ctrl+L      Clear terminal\\n  Ctrl+C      Cancel input\\n  Ctrl+Enter  Run as background job (shell_bg)\\nBuilt-ins: clear, cls, history, help"
    });
    return;
  }
  if (cmd === "history") {
    appendTermEntry(tab, targetDevice() || "local", cmd, {
      ok: true, returncode: 0, duration_ms: 0,
      stdout: termHistory.slice(0, 25).map((h, i) => "  " + String(i + 1).padStart(2, " ") + "  " + h).join("\\n") || "(empty)"
    });
    return;
  }

  const dev = targetDevice();
  if (!dev) return toast("No online device");
  const timeout = Number(document.getElementById("termTimeout").value || 45);
  const btn = document.getElementById("termRunBtn");
  tab.running = true;
  btn.disabled = true;
  btn.textContent = "⏳…";
  renderTermTabs();
  updateTermPromptUi();
  try {
    const res = await apiAction({
      action: "shell_exec",
      device_id: dev,
      command: cmd,
      cwd: tab.cwd || "~",
      timeout,
    });
    appendTermEntry(tab, dev, cmd, res.data || res);
  } catch (err) {
    appendTermEntry(tab, dev, cmd, { ok: false, returncode: -1, error: err.message });
  } finally {
    tab.running = false;
    btn.disabled = false;
    btn.textContent = "▶ Run";
    renderTermTabs();
    updateTermPromptUi();
  }
}

async function runTermBg() {
  const inp = document.getElementById("termInput");
  const cmd = inp.value.trim();
  if (!cmd) return toast("Enter a command first");
  saveTermHistory(cmd);
  inp.value = "";
  updateTermSuggest();
  const tab = activeTermTab();
  const d = await runDeviceTool("shell_bg", { command: cmd, cwd: tab.cwd || "~" });
  if (d && d.ok) loadShellJobs();
}

async function loadShellJobs() {
  try {
    const d = await execTool("shell_jobs");
    const jobs = d.jobs || [];
    const el = document.getElementById("shellJobsList");
    if (jobs.length === 0) { el.textContent = "No background jobs yet."; return; }
    el.innerHTML = jobs.map(j => {
      const badge = j.running ? '<span class="badge b-active">Running</span>' : (j.returncode === 0 ? '<span class="badge b-complete">Done</span>' : '<span class="badge b-error">Exit ' + esc(j.returncode) + '</span>');
      return '<div class="file-row">' +
        '<div><div class="file-name"><code>' + esc(j.job_id) + '</code> ' + esc(j.command) + '</div><div class="file-sub">PID ' + esc(j.pid) + '</div></div>' +
        '<div class="input-row" style="flex:0 0 auto;">' + badge +
          '<button class="btn sm" data-job-view="' + esc(j.job_id) + '">📄 Output</button>' +
          (j.running ? '<button class="btn sm danger" data-job-kill="' + esc(j.job_id) + '">🛑 Kill</button>' : '') +
        '</div></div>';
    }).join("");
  } catch {}
}
document.getElementById("shellJobsList").addEventListener("click", (e) => {
  const v = e.target.closest("[data-job-view]");
  if (v) return viewShellJob(v.dataset.jobView);
  const k = e.target.closest("[data-job-kill]");
  if (k) return killShellJob(k.dataset.jobKill);
});
async function viewShellJob(jobId) {
  try {
    const d = await execTool("shell_job", { job_id: jobId });
    if (d.ok && d.job) {
      openInfoModal("🧵 Job " + jobId + (d.job.running ? " (Running)" : " (Exit " + d.job.returncode + ")"), d.job.output || "(no output yet)");
    }
  } catch (e) { toast(e.message); }
}
async function killShellJob(jobId) {
  await runDeviceTool("shell_kill", { job_id: jobId });
  loadShellJobs();
}
async function resetTermCwd() {
  const tab = activeTermTab();
  tab.cwd = "~";
  renderTermCanvas();
  await runDeviceTool("shell_reset");
}
function runPreset(cmd) {
  saveTermHistory(cmd);
  termHistIdx = -1;
  const inp = document.getElementById("termInput");
  if (inp) inp.value = "";
  updateTermSuggest();
  runTermCmd(cmd);
}
function clearTerm() {
  const tab = activeTermTab();
  tab.entries = [];
  tab.lastOut = "";
  renderTermCanvas();
}
async function copyLastTerm() {
  const tab = activeTermTab();
  if (!tab.lastOut) return toast("Nothing to copy");
  try { await navigator.clipboard.writeText(tab.lastOut); toast("Copied output"); } catch { toast("Copy failed"); }
}

function getAutocompleteMatch(val) {
  if (!val) return "";
  const pool = [...termHistory, ...COMMON_CMDS];
  return pool.find(c => c.startsWith(val) && c !== val) || "";
}
function updateTermSuggest() {
  const inp = document.getElementById("termInput");
  const sug = document.getElementById("termSuggest");
  const val = inp ? inp.value : "";
  const match = (!inp || inp.scrollLeft > 0) ? "" : getAutocompleteMatch(val);
  if (!match) { sug.innerHTML = ""; return; }
  sug.innerHTML = '<span style="visibility:hidden;">' + esc(val) + '</span>' + esc(match.slice(val.length));
}

document.getElementById("termForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const inp = document.getElementById("termInput");
  const cmd = inp.value.trim();
  if (!cmd) return;
  saveTermHistory(cmd);
  termHistIdx = -1;
  inp.value = "";
  updateTermSuggest();
  runTermCmd(cmd);
});
document.getElementById("termInput").addEventListener("input", updateTermSuggest);
document.getElementById("termInput").addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    const match = getAutocompleteMatch(e.target.value);
    if (match) { e.preventDefault(); e.target.value = match; updateTermSuggest(); }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (termHistIdx + 1 < termHistory.length) { termHistIdx++; e.target.value = termHistory[termHistIdx]; updateTermSuggest(); }
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (termHistIdx > 0) { termHistIdx--; e.target.value = termHistory[termHistIdx]; }
    else { termHistIdx = -1; e.target.value = ""; }
    updateTermSuggest();
  } else if (e.ctrlKey && e.key.toLowerCase() === "l") {
    e.preventDefault(); clearTerm();
  } else if (e.ctrlKey && e.key.toLowerCase() === "c") {
    e.preventDefault();
    e.target.value = "";
    updateTermSuggest();
    toast("^C");
  } else if (e.ctrlKey && e.key === "Enter") {
    e.preventDefault();
    runTermBg();
  }
});
renderTermCanvas();

/* =========================================================
   STORAGE EXPLORER
   ========================================================= */
function renderBreadcrumbs() {
  const box = document.getElementById("fileBreadcrumbs");
  const parts = currentSubdir ? currentSubdir.split("/").filter(Boolean) : [];
  let html = '<button class="crumb" data-subdir="">🏠 Root</button>';
  let acc = "";
  for (const p of parts) {
    acc = acc ? acc + "/" + p : p;
    html += '<span style="color:var(--muted);">/</span><button class="crumb" data-subdir="' + esc(acc) + '">' + esc(p) + '</button>';
  }
  box.innerHTML = html;
}
document.getElementById("fileBreadcrumbs").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-subdir]");
  if (!btn) return;
  currentSubdir = btn.dataset.subdir || "";
  loadFiles(0);
});

async function loadFiles(page = 0) {
  renderBreadcrumbs();
  try {
    const sortBy = document.getElementById("fileSort").value;
    const [sum, list] = await Promise.all([
      execTool("storage_summary"),
      execTool("files_list", { sort_by: sortBy, page, page_size: 12, subdir: currentSubdir }),
    ]);
    if (sum && sum.ok) {
      const usedPct = sum.total_bytes > 0 ? Math.min(100, ((sum.total_bytes - sum.free_bytes) / sum.total_bytes) * 100) : 0;
      document.getElementById("storageBar").style.width = usedPct.toFixed(1) + "%";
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
  try { const res = await execTool("files_search", { query: q }); renderFileItems(res.items || [], 0, 1); }
  catch (err) { toast(err.message); }
}
async function loadOrphans() {
  try { const res = await execTool("files_orphans"); renderFileItems(res.items || [], 0, 1); toast("Found " + ((res.items || []).length) + " orphan(s)"); }
  catch (err) { toast(err.message); }
}
async function loadOldFiles() {
  try { const res = await execTool("files_old", { days: 7 }); renderFileItems(res.items || [], 0, 1); toast("Files older than 7 days"); }
  catch (err) { toast(err.message); }
}
function renderFileItems(items, page, totalPages) {
  const box = document.getElementById("filesList");
  const pager = document.getElementById("filesPager");
  if (!items || items.length === 0) {
    box.innerHTML = '<div class="empty">No files found in this folder.</div>'; pager.innerHTML = ""; return;
  }
  box.innerHTML = items.map(it => {
    const icon = it.is_dir ? "📁" : "📄";
    const sizeStr = it.is_dir ? "Folder" : fmtBytes(it.size);
    const p = esc(it.rel_path);
    return '<div class="file-row">' +
      '<div style="min-width:0;flex:1;">' +
        '<div class="file-name ' + (it.is_dir ? "is-dir" : "") + '" ' + (it.is_dir ? 'data-open-dir="' + p + '"' : '') + '>' + icon + ' ' + p + '</div>' +
        '<div class="file-sub">' + sizeStr + '</div>' +
      '</div>' +
      '<div class="input-row" style="flex:0 0 auto;">' +
        (!it.is_dir ? '<button class="btn sm" data-file-op="hash" data-path="' + p + '">🔐 Hash</button>' : '') +
        '<button class="btn sm" data-file-op="rename" data-path="' + p + '">✏️</button>' +
        '<button class="btn sm" data-file-op="move" data-path="' + p + '">📦</button>' +
        '<button class="btn sm danger" data-file-op="delete" data-path="' + p + '">🗑</button>' +
      '</div></div>';
  }).join("");

  let pHtml = '<span class="file-sub">Page ' + (page + 1) + ' / ' + totalPages + '</span><div class="input-row" style="flex:0 0 auto;">';
  if (page > 0) pHtml += '<button class="btn sm" data-file-page="' + (page - 1) + '">◀ Prev</button>';
  if (page + 1 < totalPages) pHtml += '<button class="btn sm" data-file-page="' + (page + 1) + '">Next ▶</button>';
  pHtml += '</div>';
  pager.innerHTML = pHtml;
}
document.getElementById("filesList").addEventListener("click", (e) => {
  const dirEl = e.target.closest("[data-open-dir]");
  if (dirEl) { currentSubdir = dirEl.dataset.openDir || ""; loadFiles(0); return; }
  const btn = e.target.closest("[data-file-op]");
  if (!btn) return;
  const op = btn.dataset.fileOp, p = btn.dataset.path;
  if (op === "hash") hashFile(p);
  else if (op === "rename") renameFilePrompt(p);
  else if (op === "move") moveFilePrompt(p);
  else if (op === "delete") deleteFileConfirm(p);
});
document.getElementById("filesPager").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-file-page]");
  if (btn) loadFiles(Number(btn.dataset.filePage));
});

async function hashFile(relPath) {
  toast("Hashing " + relPath + "…");
  try {
    const d = await execTool("file_hash", { path: relPath });
    if (!d.ok) return toast(d.error || "Hash failed");
    openInfoModal("🔐 Checksums: " + relPath, "MD5: " + d.md5 + "\\nSHA-256: " + d.sha256);
  } catch (err) { toast(err.message); }
}
function deleteFileConfirm(relPath) {
  openConfirmModal("🗑 Delete File", "Permanently delete " + relPath + "?", async () => {
    const d = await runDeviceTool("file_delete", { path: relPath });
    if (d && d.ok) loadFiles(0);
  });
}
function renameFilePrompt(relPath) {
  openPromptModal("✏️ Rename File", relPath, relPath.split("/").pop(), async (val) => {
    const d = await runDeviceTool("file_rename", { path: relPath, new_name: val });
    if (d && d.ok) loadFiles(0);
  });
}
function moveFilePrompt(relPath) {
  openPromptModal("📦 Move File", "Target subfolder inside download dir", "Movies", async (dest) => {
    const d = await runDeviceTool("file_move", { src: relPath, dest });
    if (d && d.ok) loadFiles(0);
  });
}
function createFolderPrompt() {
  openPromptModal("📁 New Folder", "Inside download directory", currentSubdir ? currentSubdir + "/NewFolder" : "Movies", async (val) => {
    const d = await runDeviceTool("file_mkdir", { path: val });
    if (d && d.ok) loadFiles(0);
  });
}

/* =========================================================
   DEVICE & NETWORK
   ========================================================= */
async function loadDeviceHealth() {
  try {
    const [sys, bat] = await Promise.all([execTool("sysinfo"), execTool("battery")]);
    const total = Number(sys.mem_total || 0);
    const used = Math.max(0, total - Number(sys.mem_available || 0));
    const ramPct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
    const hrs = Math.floor(Number(sys.uptime_seconds || 0) / 3600);
    const mins = Math.floor((Number(sys.uptime_seconds || 0) % 3600) / 60);
    const batPct = bat.ok && bat.percentage !== undefined ? Number(bat.percentage) : null;
    const batStr = batPct !== null ? (batPct + "% (" + (bat.status || "?") + ")" + (bat.temperature !== undefined ? " · " + bat.temperature + "°C" : "")) : (bat.error || "Unavailable");
    document.getElementById("healthBody").innerHTML =
      '<div class="kv-row"><span class="kv-k">OS</span><span class="kv-v">' + esc(sys.os) + ' (' + esc(sys.machine) + ')</span></div>' +
      '<div class="kv-row"><span class="kv-k">Python</span><span class="kv-v">' + esc(sys.python) + '</span></div>' +
      '<div class="kv-row"><span class="kv-k">RAM Used</span><span class="kv-v">' + fmtBytes(used) + ' / ' + fmtBytes(total) + ' (' + ramPct.toFixed(0) + '%)</span></div>' +
      '<div class="bar-track" style="height:6px;margin:4px 0 8px;"><div class="bar-fill" style="width:' + ramPct.toFixed(0) + '%;"></div></div>' +
      '<div class="kv-row"><span class="kv-k">Load Avg</span><span class="kv-v">' + esc((sys.load_avg || []).join(", ")) + '</span></div>' +
      '<div class="kv-row"><span class="kv-k">Uptime</span><span class="kv-v">' + hrs + 'h ' + mins + 'm</span></div>' +
      '<div class="kv-row"><span class="kv-k">Battery</span><span class="kv-v">' + esc(batStr) + '</span></div>' +
      (batPct !== null ? '<div class="bar-track" style="height:6px;margin:4px 0 0;"><div class="bar-fill complete" style="width:' + Math.min(100, batPct) + '%;"></div></div>' : '');
  } catch (err) {
    document.getElementById("healthBody").textContent = "Error: " + err.message;
  }
}

function renderNetTiles(tiles) {
  return '<div class="stat-tiles">' + tiles.map(([k, v]) =>
    '<div class="stat-tile"><div class="stat-tile-k">' + esc(k) + '</div><div class="stat-tile-v">' + esc(v) + '</div></div>'
  ).join("") + '</div>';
}

async function loadWifiInfo() {
  const box = document.getElementById("netVisual");
  box.innerHTML = '<div class="file-sub">Loading Wi-Fi info…</div>';
  try {
    const d = await execTool("wifi_info");
    if (!d.ok) { box.innerHTML = '<div class="wt-err">' + esc(d.error || "Unavailable") + '</div>'; return; }
    box.innerHTML = renderNetTiles([
      ["SSID", d.ssid ?? d.SSID ?? "unknown"],
      ["IP", d.ip ?? "--"],
      ["Signal", d.rssi !== undefined ? d.rssi + " dBm" : (d.signal ?? "--")],
      ["Speed", d.link_speed_mbps ? d.link_speed_mbps + " Mbps" : (d.frequency_mhz ? d.frequency_mhz + " MHz" : "--")],
    ]);
  } catch (e) { box.innerHTML = '<div class="wt-err">' + esc(e.message) + '</div>'; }
}

async function scanWifi() {
  const box = document.getElementById("netVisual");
  box.innerHTML = '<div class="file-sub">Scanning nearby Wi-Fi networks…</div>';
  try {
    const d = await execTool("wifi_scan");
    if (!d.ok) { box.innerHTML = '<div class="wt-err">' + esc(d.error || "Scan failed") + '</div>'; return; }
    const nets = d.networks || [];
    if (nets.length === 0) { box.innerHTML = '<div class="file-sub">No networks found.</div>'; return; }
    box.innerHTML = nets.slice(0, 10).map(n => {
      const ssid = String(n.ssid || "<hidden>");
      const sig = n.rssi !== undefined ? n.rssi + " dBm" : (n.signal || "");
      const sec = String(n.security || "").includes("WPA") ? "🔒" : "🔓";
      return '<div class="kv-row"><span>' + sec + ' <b>' + esc(ssid) + '</b> <span class="file-sub">(' + esc(sig) + ')</span></span>' +
        (ssid !== "<hidden>" ? '<button class="btn sm" data-wifi-ssid="' + esc(ssid) + '">🔌 Connect</button>' : '') +
      '</div>';
    }).join("");
  } catch (e) { box.innerHTML = '<div class="wt-err">' + esc(e.message) + '</div>'; }
}
document.getElementById("netVisual").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-wifi-ssid]");
  if (btn) connectWifiPrompt(btn.dataset.wifiSsid);
});

function connectWifiPrompt(ssid) {
  openPromptModal("🔌 Connect to " + ssid, "Enter Wi-Fi password (or leave empty for open):", "", async (pw) => {
    const d = await runDeviceTool("wifi_connect", { ssid, password: pw || undefined });
    if (d && d.ok) loadWifiInfo();
  });
}

async function loadIpInfo() {
  const box = document.getElementById("netVisual");
  try {
    const d = await execTool("ip_info");
    if (!d.ok) { box.innerHTML = '<div class="wt-err">' + esc(d.error || "Failed") + '</div>'; return; }
    box.innerHTML = renderNetTiles([
      ["Public IP", d.public_ip || "?"],
      ["Colo", d.colo || "--"],
      ["LAN IPs", (d.local_ips || []).join(", ") || "none"],
      ["SSH (8022)", d.sshd_running ? "🟢 Running" : "🔴 Stopped"],
    ]);
  } catch (e) { box.innerHTML = '<div class="wt-err">' + esc(e.message) + '</div>'; }
}

async function runPing() {
  const box = document.getElementById("netVisual");
  box.innerHTML = '<div class="file-sub">Pinging 1.1.1.1…</div>';
  try {
    const d = await execTool("ping", { host: "1.1.1.1" });
    if (!d.ok) { box.innerHTML = '<div class="wt-err">' + esc(d.error || "Unreachable") + '</div>'; return; }
    box.innerHTML = renderNetTiles([
      ["Host", d.host],
      ["Avg RTT", d.avg_ms + " ms"],
      ["Min RTT", d.min_ms + " ms"],
      ["Max RTT", d.max_ms + " ms"],
    ]);
  } catch (e) { box.innerHTML = '<div class="wt-err">' + esc(e.message) + '</div>'; }
}

async function runSpeedtest() {
  const box = document.getElementById("netVisual");
  box.innerHTML = '<div class="file-sub">⚡ Running Cloudflare edge speedtest (~10s)…</div>';
  try {
    const d = await execTool("speedtest");
    if (!d.ok) { box.innerHTML = '<div class="wt-err">' + esc(d.error || "Failed") + '</div>'; return; }
    box.innerHTML = renderNetTiles([
      ["Download", d.download_mbps + " Mbps"],
      ["Upload", d.upload_mbps + " Mbps"],
      ["Ping", d.ping_ms + " ms"],
      ["Jitter", d.jitter_ms + " ms"],
    ]);
  } catch (e) { box.innerHTML = '<div class="wt-err">' + esc(e.message) + '</div>'; }
}

function probeUrlPrompt() {
  openPromptModal("🔎 Probe Download URL", "Inspect headers, file size, and resume support:", "https://", async (url) => {
    const box = document.getElementById("netVisual");
    box.innerHTML = '<div class="file-sub">Probing URL…</div>';
    const d = await execTool("probe_url", { url });
    if (!d.ok) { box.innerHTML = '<div class="wt-err">' + esc(d.error || "Failed") + '</div>'; return; }
    box.innerHTML = renderNetTiles([
      ["HTTP", d.status_code],
      ["Size", fmtBytes(Number(d.content_length || 0))],
      ["Resume", d.accept_ranges || "none"],
      ["Type", String(d.content_type || "?").split(";")[0]],
    ]);
  });
}

async function loadLogs(kind) {
  const el = document.getElementById("logsOutput");
  el.style.display = "block";
  el.textContent = "Loading " + kind + ".log…";
  try {
    const d = await execTool("logs_tail", { kind, lines: 50 });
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
      '<button class="btn sm danger" data-del-sched="' + esc(j.job_id) + '">✖</button></div>'
    ).join("");
  } catch {}
}
document.getElementById("schedList").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-del-sched]");
  if (btn) delSchedule(btn.dataset.delSched);
});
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

/* =========================================================
   MODALS & KEYBOARD SHORTCUTS
   ========================================================= */
function resetModalSub() {
  const sub = document.getElementById("modalSub");
  sub.style.whiteSpace = "normal";
  sub.style.fontFamily = "inherit";
}
function openUpdateLink(deviceId, gid, name) {
  openPromptModal("🔗 Update Source Link", name + " (" + deviceId + ")", "", async (url) => {
    if (!url) throw new Error("URL cannot be empty");
    await apiAction({ action: "update_url", device_id: deviceId, gid, url });
    toast("Source link updated!");
    fetchState();
  });
}
function openPromptModal(title, sub, val, onSave) {
  resetModalSub();
  modalCfg = { mode: "input", onSave };
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSub").textContent = sub;
  const inp = document.getElementById("modalInput");
  inp.style.display = "block"; inp.value = val || "";
  document.getElementById("modalTextarea").style.display = "none";
  const btn = document.getElementById("modalSubmitBtn");
  btn.style.display = "inline-flex"; btn.textContent = "Save"; btn.className = "btn primary";
  document.getElementById("modalBg").classList.add("open");
  inp.focus();
}
function openConfirmModal(title, sub, onConfirm) {
  resetModalSub();
  modalCfg = { mode: "confirm", onSave: onConfirm };
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSub").textContent = sub;
  const inp = document.getElementById("modalInput");
  inp.style.display = "none"; inp.value = "";
  document.getElementById("modalTextarea").style.display = "none";
  const btn = document.getElementById("modalSubmitBtn");
  btn.style.display = "inline-flex"; btn.textContent = "Confirm"; btn.className = "btn danger";
  document.getElementById("modalBg").classList.add("open");
}
function openTextareaModal(title, sub, onSave) {
  resetModalSub();
  modalCfg = { mode: "textarea", onSave };
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSub").textContent = sub;
  document.getElementById("modalInput").style.display = "none";
  const ta = document.getElementById("modalTextarea");
  ta.style.display = "block"; ta.value = "";
  const btn = document.getElementById("modalSubmitBtn");
  btn.style.display = "inline-flex"; btn.textContent = "Queue All"; btn.className = "btn primary";
  document.getElementById("modalBg").classList.add("open");
  ta.focus();
}
function openInfoModal(title, text) {
  modalCfg = null;
  document.getElementById("modalTitle").textContent = title;
  const sub = document.getElementById("modalSub");
  sub.style.whiteSpace = "pre-wrap";
  sub.style.fontFamily = "var(--font-mono)";
  sub.textContent = text;
  document.getElementById("modalInput").style.display = "none";
  document.getElementById("modalTextarea").style.display = "none";
  document.getElementById("modalSubmitBtn").style.display = "none";
  document.getElementById("modalBg").classList.add("open");
}
function closeModal() { document.getElementById("modalBg").classList.remove("open"); modalCfg = null; }
async function submitModal() {
  if (!modalCfg) return closeModal();
  const val = modalCfg.mode === "textarea"
    ? document.getElementById("modalTextarea").value.trim()
    : document.getElementById("modalInput").value.trim();
  try { await modalCfg.onSave(val); closeModal(); } catch (err) { toast("Error: " + err.message); }
}

/* Command Palette */
let cpIdx = 0;
let cpFiltered = [];
function buildPaletteItems() {
  const items = [
    { label: "📥 Go to Downloads", sub: "Shortcut: 1", run: () => switchView("downloads") },
    { label: "💻 Go to Windows-Style Terminal", sub: "Shortcut: 2", run: () => { switchView("terminal"); focusTermInput(); } },
    { label: "🗂 Go to Storage Explorer", sub: "Shortcut: 3", run: () => switchView("files") },
    { label: "📱 Go to Device & Network", sub: "Shortcut: 4", run: () => switchView("device") },
    { label: "＋ New Terminal Tab", sub: "Windows Terminal", run: () => { switchView("terminal"); createTermTab(); } },
    { label: "✨ Cycle Motion Mode (" + motionMode.toUpperCase() + ")", sub: "Auto / Ultra / Eco", run: () => cycleMotionMode() },
    { label: "↻ Sync Fleet State", sub: "Shortcut: R", run: () => fetchState() },
    { label: "⏸ Pause All Downloads", sub: "Target device", run: () => batchAction("pause_all") },
    { label: "▶ Resume All Downloads", sub: "Target device", run: () => batchAction("resume_all") },
    { label: "🌐 Scope: All Devices", sub: "Fleet overview", run: () => pickDevice("") },
  ];
  for (const d of (state.devices || [])) {
    items.push({
      label: (d.online ? "🟢 " : "🔴 ") + "Select Device: " + d.name,
      sub: d.device_id,
      run: () => pickDevice(d.device_id),
    });
  }
  return items;
}
function renderCmdPalette() {
  const q = (document.getElementById("cpInput").value || "").trim().toLowerCase();
  const all = buildPaletteItems();
  cpFiltered = q ? all.filter(it => (it.label + " " + it.sub).toLowerCase().includes(q)) : all;
  if (cpIdx >= cpFiltered.length) cpIdx = 0;
  const list = document.getElementById("cpList");
  if (!cpFiltered.length) {
    list.innerHTML = '<div class="file-sub" style="padding:10px;">No matching commands.</div>';
    return;
  }
  list.innerHTML = cpFiltered.map((it, i) =>
    '<button class="cp-item ' + (i === cpIdx ? "active" : "") + '" data-cp-idx="' + i + '">' +
      '<span>' + esc(it.label) + '</span>' +
      '<span class="cp-item-sub">' + esc(it.sub) + '</span>' +
    '</button>'
  ).join("");
}
function openCmdPalette() {
  cpIdx = 0;
  const bg = document.getElementById("cmdPaletteBg");
  const inp = document.getElementById("cpInput");
  inp.value = "";
  renderCmdPalette();
  bg.classList.add("open");
  inp.focus();
}
function closeCmdPalette() {
  document.getElementById("cmdPaletteBg").classList.remove("open");
}
document.getElementById("cpInput").addEventListener("input", () => { cpIdx = 0; renderCmdPalette(); });
document.getElementById("cpInput").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); if (cpFiltered.length) { cpIdx = (cpIdx + 1) % cpFiltered.length; renderCmdPalette(); } }
  else if (e.key === "ArrowUp") { e.preventDefault(); if (cpFiltered.length) { cpIdx = (cpIdx - 1 + cpFiltered.length) % cpFiltered.length; renderCmdPalette(); } }
  else if (e.key === "Enter") {
    e.preventDefault();
    const item = cpFiltered[cpIdx];
    if (item) { closeCmdPalette(); item.run(); }
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeCmdPalette();
  }
});
document.getElementById("cpList").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cp-idx]");
  if (!btn) return;
  const item = cpFiltered[Number(btn.dataset.cpIdx)];
  if (item) { closeCmdPalette(); item.run(); }
});

document.getElementById("openCmdPaletteBtn")?.addEventListener("click", () => openCmdPalette());

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (document.getElementById("cmdPaletteBg").classList.contains("open")) { closeCmdPalette(); return; }
    if (document.getElementById("modalBg").classList.contains("open")) { closeModal(); return; }
    const wt = document.getElementById("wtWindow");
    if (wt && wt.classList.contains("maximized")) { toggleTermMaximize(); return; }
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openCmdPalette();
    return;
  }
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.key === "1") switchView("downloads");
  else if (e.key === "2") switchView("terminal");
  else if (e.key === "3") switchView("files");
  else if (e.key === "4") switchView("device");
  else if (e.key.toLowerCase() === "r") fetchState();
});

/* =========================================================
   REALTIME TRANSPORT
   ========================================================= */
async function fetchState() {
  try {
    const r = await fetch("/api/live/state?t=" + encodeURIComponent(BOOT.token));
    if (r.ok) { state = await r.json(); render(true); }
  } catch {}
}
function connectWs() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  clearTimeout(wsReconnectTimer);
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
        if (msg.devices && msg.snapshots) { state = msg; render(true); }
      } catch {}
    };
    ws.onclose = () => {
      pill.classList.add("offline");
      txt.textContent = "Reconnecting…";
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = setTimeout(connectWs, 2000);
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  } catch {
    wsReconnectTimer = setTimeout(connectWs, 2500);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    fetchState();
    connectWs();
  }
});

fetchState();
connectWs();
setInterval(() => {
  if (document.hidden) return;
  if (ws && ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
  else fetchState();
}, 4000);
</script>
</body>
</html>`;
}

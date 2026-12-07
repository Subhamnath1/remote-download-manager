import assert from "node:assert/strict";
import test from "node:test";

import { BOT_COMMANDS, renderControlCenter } from "../src/commands_catalog.js";
import { formatStorageBrowser, formatSysInfo, formatWifiScan } from "../src/feature_handlers.js";
import { renderLiveViewHtml } from "../src/live_ui.js";
import {
  buildTaskKeyboard,
  formatBytes,
  formatProgressBar,
  renderDevicePicker,
  renderDevicesList,
  renderTaskCard,
} from "../src/renderer.js";
import {
  encodeTaskCallback,
  extractUrls,
  isValidDeviceId,
  normalizeGoogleDriveInput,
  parseCallbackData,
} from "../src/router_utils.js";
import {
  attachDeviceSocketMeta,
  getActiveDeviceSockets,
  markSocketSuperseded,
  safeWebSocketSend,
} from "../src/socket_utils.js";
import type { DownloadTaskDTO, StoredDevice } from "../src/types.js";

test("callback encoding stays under Telegram 64-byte limit and roundtrips", () => {
  const encoded = encodeTaskCallback("ca", "redmi-note-12", "2089b05e03d850d6");
  assert.ok(Buffer.byteLength(encoded, "utf8") <= 64);

  const parsed = parseCallbackData(encoded);
  assert.deepEqual(parsed, {
    kind: "task",
    action: "ca",
    deviceId: "redmi-note-12",
    gid: "2089b05e03d850d6",
  });
  assert.equal(isValidDeviceId("redmi-note-12"), true);
  assert.equal(isValidDeviceId("bad|id"), false);
});

test("extractUrls deduplicates and strips trailing punctuation", () => {
  const urls = extractUrls("Download https://example.com/a.zip, and https://example.com/a.zip.");
  assert.deepEqual(urls, ["https://example.com/a.zip"]);
});

test("renderTaskCard formats HTML safely and builds state keyboards", () => {
  const task: DownloadTaskDTO = {
    gid: "abc123",
    status: "active",
    filename: "movie<2026>&hd.mkv",
    total_length: 1024 * 1024 * 200,
    completed_length: 1024 * 1024 * 100,
    download_speed: 1024 * 1024 * 4,
    upload_speed: 0,
    connections: 8,
    dir_path: "/downloads",
    file_path: "/downloads/movie<2026>&hd.mkv",
  };
  const card = renderTaskCard("phone-1", task);
  assert.match(card.text, /movie&lt;2026&gt;&amp;hd\.mkv/);
  assert.match(card.text, /phone-1/);
  assert.ok(card.keyboard);
  assert.equal(card.keyboard?.inline_keyboard[0][0].callback_data, "t|p|phone-1|abc123");

  const doneKb = buildTaskKeyboard("phone-1", { ...task, status: "complete" });
  assert.equal(doneKb, undefined);
  assert.equal(formatBytes(1024 * 1024), "1.00 MB");
  assert.equal(formatProgressBar(50, 10), "[█████░░░░░] 50.0%");
});

test("renderDevicesList and renderDevicePicker include multi-device controls", () => {
  const devices: StoredDevice[] = [
    {
      device_id: "phone-1",
      name: "Redmi",
      platform: "Linux aarch64",
      last_seen: Date.now(),
      online: 1,
      aria2_version: "1.37.0",
      free_bytes: 20 * 1024 ** 3,
      total_bytes: 64 * 1024 ** 3,
      download_speed: 0,
      num_active: 0,
      num_waiting: 0,
    },
    {
      device_id: "pc-home",
      name: "Desktop",
      platform: "Windows AMD64",
      last_seen: Date.now(),
      online: 1,
      aria2_version: "1.37.0",
      free_bytes: 200 * 1024 ** 3,
      total_bytes: 500 * 1024 ** 3,
      download_speed: 0,
      num_active: 0,
      num_waiting: 0,
    },
  ];
  const list = renderDevicesList(devices, "phone-1");
  assert.match(list.text, /Redmi/);
  assert.match(list.text, /Desktop/);

  const picker = renderDevicePicker("req123", 2, devices);
  assert.equal(picker.keyboard.inline_keyboard[0][0].callback_data, "pk|req123|phone-1");
  assert.equal(picker.keyboard.inline_keyboard[1][0].callback_data, "pk|req123|pc-home");
});

test("BOT_COMMANDS menu entries and Control Center tabs are valid", () => {
  assert.ok(BOT_COMMANDS.length >= 40);
  for (const cmd of BOT_COMMANDS) {
    assert.match(cmd.command, /^[a-z0-9_]{1,32}$/);
    assert.ok(cmd.description.length >= 3 && cmd.description.length <= 256);
  }
  const wifiMenu = renderControlCenter("wifi", "phone-1", 1);
  assert.match(wifiMenu.text, /Wi-Fi/);
  assert.equal(wifiMenu.keyboard.inline_keyboard[0][0].callback_data, "x|phone-1|wifi_info");

  assert.ok(BOT_COMMANDS.some((c) => c.command === "screenshot"));
  const devMenu = renderControlCenter("dev", "phone-1", 1);
  assert.equal(devMenu.keyboard.inline_keyboard[2][0].callback_data, "x|phone-1|screenshot");
});

test("formatStorageBrowser and formatWifiScan build compact callbacks", () => {
  const storage = formatStorageBrowser(
    "phone-1",
    {
      ok: true,
      sort_by: "size",
      page: 0,
      total_pages: 1,
      total_items: 1,
      items: [{ rel_path: "Very/Long/Path/ubuntu-24.04.iso", name: "ubuntu-24.04.iso", size: 2048, mtime: 0, is_dir: false }],
    },
    () => "tok123",
  );
  assert.equal(storage.keyboard.inline_keyboard[1][0].callback_data, "fd|phone-1|tok123");

  const saved: string[] = [];
  const scan = formatWifiScan(
    "phone-1",
    { ok: true, networks: [{ ssid: "Home_5G", rssi: -45, security: "WPA2" }] },
    (_, ssid) => saved.push(ssid),
  );
  assert.deepEqual(saved, ["Home_5G"]);
  assert.equal(scan.keyboard.inline_keyboard[0][0].callback_data, "wc|phone-1|0");
});

test("Live View URL button, /update command, and Live View HTML render cleanly", () => {
  const task: DownloadTaskDTO = {
    gid: "live123",
    status: "active",
    filename: "debian.iso",
    total_length: 1000,
    completed_length: 250,
    download_speed: 500,
    upload_speed: 0,
    connections: 4,
    dir_path: "/dl",
    file_path: "/dl/debian.iso",
  };
  const liveUrl = "https://hub.example.workers.dev/live?t=abc&d=phone-1&g=live123";
  const card = renderTaskCard("phone-1", task, liveUrl);
  assert.ok(card.keyboard);
  const rows = card.keyboard.inline_keyboard;
  assert.equal(rows[rows.length - 1][0].text, "📊 Live View");
  assert.equal(rows[rows.length - 1][0].url, liveUrl);

  const mainMenu = renderControlCenter("main", "phone-1", 1, liveUrl);
  assert.equal(mainMenu.keyboard.inline_keyboard[0][0].url, liveUrl);
  assert.ok(BOT_COMMANDS.some((c) => c.command === "update"));

  const devMenu = renderControlCenter("dev", "phone-1", 1, liveUrl);
  assert.ok(
    devMenu.keyboard.inline_keyboard.flat().some((b) => b.callback_data === "x|phone-1|self_update"),
  );

  const html = renderLiveViewHtml({ token: "tok123", initialDevice: "phone-1", initialGid: "live123" });
  assert.match(html, /RDM Control Center/);
  assert.match(html, /\/ws\/live/);
  assert.match(html, /\/api\/live\/action/);
  assert.match(html, /self_update/);
  assert.match(html, /shell_exec/);
  assert.match(html, /shell_bg/);
  assert.match(html, /aria2_task_limit/);
  assert.match(html, /Remote Termux Shell/);
  assert.ok(BOT_COMMANDS.some((c) => c.command === "sh"));
  assert.ok(BOT_COMMANDS.some((c) => c.command === "sh_bg"));
  assert.ok(BOT_COMMANDS.some((c) => c.command === "getfile"));
});

function makeFakeSocket(opts: {
  readyState: number;
  throwOnSend?: boolean;
}): WebSocket & { sent: string[] } {
  let attachment: unknown = null;
  const sent: string[] = [];
  const fake = {
    readyState: opts.readyState,
    sent,
    send(data: string) {
      if (opts.throwOnSend || fake.readyState !== 1) {
        throw new TypeError("Can't call WebSocket send() after close().");
      }
      sent.push(data);
    },
    close() {
      fake.readyState = 3;
    },
    serializeAttachment(val: unknown) {
      attachment = val;
    },
    deserializeAttachment() {
      return attachment;
    },
  };
  return fake as unknown as WebSocket & { sent: string[] };
}

test("getActiveDeviceSockets filters closed/superseded sockets and picks newest open socket", () => {
  const closingOld = makeFakeSocket({ readyState: 2, throwOnSend: true });
  attachDeviceSocketMeta(closingOld, "c1", 1000);
  markSocketSuperseded(closingOld);

  const openSuperseded = makeFakeSocket({ readyState: 1 });
  attachDeviceSocketMeta(openSuperseded, "c2", 1500);
  markSocketSuperseded(openSuperseded);

  const liveOlder = makeFakeSocket({ readyState: 1 });
  attachDeviceSocketMeta(liveOlder, "c3", 2000);

  const liveNewest = makeFakeSocket({ readyState: 1 });
  attachDeviceSocketMeta(liveNewest, "c4", 3000);

  const active = getActiveDeviceSockets([closingOld, openSuperseded, liveOlder, liveNewest]);
  assert.equal(active.length, 2);
  assert.equal(active[0], liveNewest);
  assert.equal(active[1], liveOlder);

  // Excluding liveNewest (e.g. during webSocketClose) still preserves liveOlder
  const remaining = getActiveDeviceSockets([closingOld, liveOlder, liveNewest], liveNewest);
  assert.deepEqual(remaining, [liveOlder]);

  // Without attachments, later index in array wins over earlier index
  const anonOld = makeFakeSocket({ readyState: 1 });
  const anonNew = makeFakeSocket({ readyState: 1 });
  assert.deepEqual(getActiveDeviceSockets([anonOld, anonNew]), [anonNew, anonOld]);
});

test("safeWebSocketSend never throws on closed or throwing sockets", () => {
  const closedSock = makeFakeSocket({ readyState: 3 });
  assert.equal(safeWebSocketSend(closedSock, '{"type":"rpc"}'), false);

  const staleThrowingSock = makeFakeSocket({ readyState: 1, throwOnSend: true });
  assert.equal(safeWebSocketSend(staleThrowingSock, '{"type":"rpc"}'), false);

  const openSock = makeFakeSocket({ readyState: 1 });
  assert.equal(safeWebSocketSend(openSock, '{"type":"ack"}'), true);
  assert.deepEqual(openSock.sent, ['{"type":"ack"}']);
});

test("formatSysInfo renders error cleanly when tool returns ok=false", () => {
  const out = formatSysInfo("RMX3511", { ok: false, error: "Device 'RMX3511' is offline." });
  assert.match(out, /System Health Error/);
  assert.match(out, /RMX3511/);
  assert.match(out, /offline/);
});

test("rebuilt Live View UI has valid inline JS, fonts, motion modes, responsive nav, and Windows-style CLI", () => {
  const html = renderLiveViewHtml({ token: "tok123", initialDevice: "phone-1", initialGid: "g1" });

  // Extract inline <script> and verify it parses with zero syntax errors
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  assert.ok(match && match[1], "Expected inline <script> block");
  assert.doesNotThrow(() => new Function(match[1]));

  // Fonts & Animation Optimization
  assert.match(html, /Plus Jakarta Sans/);
  assert.match(html, /JetBrains Mono/);
  assert.match(html, /cycleMotionMode/);
  assert.match(html, /prefers-reduced-motion/);

  // Responsive navigation (desktop sidebar, tablet nav, mobile bottom nav)
  assert.match(html, /class="sidebar"/);
  assert.match(html, /class="tablet-nav"/);
  assert.match(html, /class="bottom-nav"/);

  // Windows Terminal-style multi-tab CLI + ANSI + autocomplete + cwd + Command Palette
  assert.match(html, /wt-window/);
  assert.match(html, /createTermTab/);
  assert.match(html, /ansiToHtml/);
  assert.match(html, /openPtyForTab/);
  assert.match(html, /openCmdPalette/);
  assert.match(html, /cwd: tab\.cwd \|\| "~"/);

  // Execute extracted helper functions (esc, ansiToHtml, fmtBytes, fmtEta) in Node to verify runtime behavior
  const scriptBody = match[1];
  const ansiStart = scriptBody.indexOf("function ansiToHtml(");
  const ansiEnd = scriptBody.indexOf("\nfunction renderTermTabs()");
  const helperSlice = scriptBody.slice(0, scriptBody.indexOf("/* Navigation */")) +
    "\n" + scriptBody.slice(ansiStart, ansiEnd);
  const fnRunner = new Function(
    "localStorage",
    "document",
    helperSlice + "\nreturn { esc, ansiToHtml, fmtBytes, fmtEta };"
  );
  const helpers = fnRunner(
    { getItem: () => null, setItem: () => {} },
    { documentElement: { setAttribute: () => {}, style: { setProperty: () => {} } }, getElementById: () => null }
  );
  assert.equal(helpers.esc('<img src=x onerror="1">'), "&lt;img src=x onerror=&quot;1&quot;&gt;");
  assert.equal(helpers.ansiToHtml("\x1b[1;32mOK\x1b[0m <tag>"), '<span class="a-b a-32">OK</span> &lt;tag&gt;');
  assert.equal(helpers.fmtBytes(1536), "1.50 KB");
  assert.equal(helpers.fmtEta(125), "2m 05s");

  // Storage Explorer folder navigation
  assert.match(html, /renderBreadcrumbs/);
  assert.match(html, /currentSubdir/);

  // No unsafe inline onclick string-interpolation for dynamic filenames/GIDs
  assert.doesNotMatch(html, /onclick="taskOp\(/);
  assert.doesNotMatch(html, /onclick="hashFile\(/);
});

test("Nexus v5 UI executes cleanly in mock DOM, keeps fleet order deterministic, and uses valid RPC tool names", () => {
  const html = renderLiveViewHtml({ token: "tok123", initialDevice: "", initialGid: "" });
  assert.match(html, /Nexus v5/);
  assert.match(html, /data-theme="obsidian"/);
  assert.match(html, /view-automation/);
  assert.match(html, /view-studio/);
  assert.match(html, /hub_audit/);
  assert.match(html, /flex: 0 0 228px; width: 228px/);

  // Zero inline onclick attributes anywhere in generated HTML
  assert.doesNotMatch(html, /onclick=/);

  // Corrected backend RPC tool names (matching agent/client.py and hub.ts)
  for (const tool of [
    "net_stats",
    "probe_url",
    "clip_get",
    "clip_set",
    "ssh_ctrl",
    "logs_tail",
    "aria2_save",
    "aria2_global_limits",
    "aria2_info",
    "aria2_mirror",
    "schedule_delete",
  ]) {
    assert.ok(html.includes(tool), `Expected tool ${tool} in live_ui.ts`);
  }
  for (const badTool of ["aria2_save_session", "aria2_clean", "clipboard_get", "url_probe", '"netstats"']) {
    assert.ok(!html.includes(badTool), `Did not expect broken tool ${badTool} in live_ui.ts`);
  }

  const match = html.match(/<script>([\s\S]*)<\/script>/);
  assert.ok(match && match[1]);

  // Minimal DOM mock to actually run the entire inline script without errors
  function makeEl(tag = "div") {
    const children: any[] = [];
    const attrs: Record<string, string> = {};
    const cls = new Set<string>();
    const el: any = {
      tagName: tag.toUpperCase(),
      children,
      dataset: {},
      style: { setProperty: () => {} },
      value: "",
      textContent: "",
      innerHTML: "",
      checked: false,
      classList: {
        add: (...c: string[]) => c.forEach((x) => cls.add(x)),
        remove: (...c: string[]) => c.forEach((x) => cls.delete(x)),
        toggle: (c: string, f?: boolean) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : f ? cls.add(c) : cls.delete(c)),
        contains: (c: string) => cls.has(c),
      },
      setAttribute: (k: string, v: string) => { attrs[k] = String(v); },
      getAttribute: (k: string) => attrs[k] ?? null,
      addEventListener: () => {},
      querySelector: (sel: string) => {
        if (
          sel === ".dc-title" ||
          sel === ".dc-right" ||
          sel === ".dev-card-sub" ||
          sel === ".mini-fill" ||
          sel === ".t-chk" ||
          sel === ".task-name" ||
          sel === ".pfill" ||
          sel.startsWith(".tm-")
        ) {
          return makeEl("span");
        }
        return null;
      },
      appendChild: (c: any) => { children.push(c); return c; },
      replaceChild: (n: any, o: any) => {
        const idx = children.indexOf(o);
        if (idx >= 0) children[idx] = n;
        return o;
      },
      insertBefore: (c: any, ref: any) => {
        const idx = children.indexOf(c);
        if (idx >= 0) children.splice(idx, 1);
        const rIdx = ref ? children.indexOf(ref) : -1;
        if (rIdx >= 0) children.splice(rIdx, 0, c);
        else children.push(c);
        return c;
      },
      remove: () => {},
      focus: () => {},
      closest: () => null,
    };
    return el;
  }

  const els = new Map<string, any>();
  const getEl = (id: string) => {
    if (!els.has(id)) els.set(id, makeEl("div"));
    return els.get(id);
  };
  const mockDoc = {
    documentElement: makeEl("html"),
    hidden: false,
    visibilityState: "visible",
    getElementById: getEl,
    querySelectorAll: () => [],
    createElement: (t: string) => makeEl(t),
    addEventListener: () => {},
  };

  const runner = new Function(
    "document",
    "window",
    "localStorage",
    "location",
    "fetch",
    "WebSocket",
    "setInterval",
    "setTimeout",
    "clearTimeout",
    match[1] + "\nreturn { renderFleet, render, setState: (s) => { state = s; }, getFleetEl: () => document.getElementById('fleetStrip'), getTaskEl: () => document.getElementById('taskContainer') };"
  );

  const api = runner(
    mockDoc,
    {},
    { getItem: () => null, setItem: () => {} },
    { protocol: "https:", host: "example.workers.dev" },
    () => Promise.resolve({ ok: false }),
    undefined,
    () => 1,
    () => 1,
    () => {}
  );

  // Feed devices in reversed order across two ticks; fleet DOM order must remain identical (online, name asc)
  api.renderFleet([
    { device_id: "phone-1", name: "Secondary Android", online: 1, download_speed: 500, free_bytes: 1000, total_bytes: 2000 },
    { device_id: "RMX3511", name: "RMX3511", online: 1, download_speed: 100, free_bytes: 1000, total_bytes: 2000 },
  ]);
  const order1 = api.getFleetEl().children.map((c: any) => c.dataset.pickDevice);

  api.renderFleet([
    { device_id: "RMX3511", name: "RMX3511", online: 1, download_speed: 9000, free_bytes: 1000, total_bytes: 2000 },
    { device_id: "phone-1", name: "Secondary Android", online: 1, download_speed: 0, free_bytes: 1000, total_bytes: 2000 },
  ]);
  const order2 = api.getFleetEl().children.map((c: any) => c.dataset.pickDevice);

  assert.deepEqual(order1, ["", "RMX3511", "phone-1"]);
  assert.deepEqual(order2, ["", "RMX3511", "phone-1"]);

  // Verify keyed renderTasks reuses the same DOM node across progress ticks
  const dev = { device_id: "RMX3511", name: "RMX3511", online: 1, download_speed: 1000, free_bytes: 1000, total_bytes: 2000 };
  api.setState({
    devices: [dev],
    snapshots: {
      RMX3511: [{ gid: "g1", status: "active", filename: "test.iso", total_length: 1000, completed_length: 200, download_speed: 100 }],
    },
  });
  api.render(true);
  const firstNode = api.getTaskEl().children[0];
  assert.ok(firstNode);

  api.setState({
    devices: [dev],
    snapshots: {
      RMX3511: [{ gid: "g1", status: "active", filename: "test.iso", total_length: 1000, completed_length: 500, download_speed: 200 }],
    },
  });
  api.render(true);
  const secondNode = api.getTaskEl().children[0];
  assert.equal(firstNode, secondNode, "Expected keyed task card DOM node to be reused without recreation");

  // Verify zero emojis remain and Active Focus + Server Console features are present
  const hasAstralEmoji = Array.from(html).some((ch) => (ch.codePointAt(0) ?? 0) >= 0x1f000);
  assert.equal(hasAstralEmoji, false, "Expected zero astral emojis in Live View HTML");
  assert.match(html, /view-active/);
  assert.match(html, /activeSpark/);
  assert.match(html, /activeFocusList/);
  assert.match(html, /wtXtermHost/);
  assert.match(html, /wtKeybar/);
  assert.match(html, /pty_open/);
  assert.match(html, /pty_input/);
  assert.match(html, /pty_resize/);
  assert.match(html, /xterm\.min\.js/);
  assert.match(html, /quickGDownloadBtn/);
  assert.match(html, /prefPbarStyle/);
  assert.match(html, /prefSizeFormat/);
  assert.match(html, /data-pbar="segmented"/);
  assert.match(html, /startSmoothProgressLoop/);
});

test("normalizeGoogleDriveInput supports Drive share URLs and bare file IDs", () => {
  assert.equal(
    normalizeGoogleDriveInput("1AbCdEfGhIjKlMnOpQrStUvWxYz"),
    "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view"
  );
  assert.equal(
    normalizeGoogleDriveInput("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing"),
    "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing"
  );
  assert.equal(normalizeGoogleDriveInput("https://example.com/file.zip"), null);
  assert.ok(BOT_COMMANDS.some((c) => c.command === "gdownload"));
});




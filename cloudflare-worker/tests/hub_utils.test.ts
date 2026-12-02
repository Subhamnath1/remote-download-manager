import assert from "node:assert/strict";
import test from "node:test";

import { BOT_COMMANDS, renderControlCenter } from "../src/commands_catalog.js";
import { formatStorageBrowser, formatWifiScan } from "../src/feature_handlers.js";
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
  parseCallbackData,
} from "../src/router_utils.js";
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
  assert.match(html, /Live Download View/);
  assert.match(html, /\/ws\/live/);
  assert.match(html, /\/api\/live\/action/);
  assert.match(html, /self_update/);
});

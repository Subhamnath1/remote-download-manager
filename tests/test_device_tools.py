"""Unit tests for DeviceTools (storage sorter, security sandbox, log redaction) and ScheduleStore."""

from __future__ import annotations

from pathlib import Path

import pytest

from config.settings import Settings
from core.device_tools import DeviceTools
from core.scheduler import ScheduleStore, parse_schedule_time


def _make_settings(tmp_path: Path) -> Settings:
    dl = tmp_path / "downloads"
    logs = tmp_path / "logs"
    dl.mkdir(parents=True, exist_ok=True)
    logs.mkdir(parents=True, exist_ok=True)
    return Settings(
        telegram_bot_token="999:SUPERSECRETTOKEN",
        authorized_user_id=12345,
        aria2_rpc_url="http://127.0.0.1:6800/jsonrpc",
        aria2_rpc_port=6800,
        aria2_rpc_secret="ARIA2SECRET999",
        download_dir=dl,
        session_file=tmp_path / "aria2.session",
        state_db_path=tmp_path / "state.db",
        log_dir=logs,
        poll_interval_active=3.0,
        poll_interval_idle=15.0,
        stall_timeout_seconds=120,
        telegram_edit_min_interval=3.0,
        max_concurrent_downloads=3,
        log_level="INFO",
        cloudflare_hub_ws_url="wss://hub.example/ws/device",
        device_auth_token="DEVICETOKEN999",
    )


def test_storage_sorter_and_path_sandbox(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)

    (settings.download_dir / "small.txt").write_bytes(b"a" * 10)
    (settings.download_dir / "large.bin").write_bytes(b"b" * 500)
    sub = settings.download_dir / "Movies"
    sub.mkdir()
    (sub / "clip.mp4").write_bytes(b"c" * 200)

    # Ensure traversal is blocked
    with pytest.raises(ValueError, match="escapes"):
        tools.delete_file("../outside.txt")

    by_size = tools.list_files(sort_by="size", files_only=True)
    names = [item["name"] for item in by_size["items"]]
    assert names == ["large.bin", "clip.mp4", "small.txt"]

    largest = tools.find_largest_files(limit=2)
    assert [i["name"] for i in largest["items"]] == ["large.bin", "clip.mp4"]

    hashes = tools.compute_hashes("small.txt")
    assert hashes["ok"] is True
    assert len(hashes["sha256"]) == 64

    renamed = tools.rename_file("small.txt", "renamed.txt")
    assert renamed["ok"] is True
    moved = tools.move_file("renamed.txt", "Movies")
    assert moved["moved_to"] == "Movies/renamed.txt"

    deleted = tools.delete_file("large.bin")
    assert deleted["ok"] is True
    assert deleted["freed_bytes"] == 500


def test_orphans_and_log_redaction(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)

    orphan_ctrl = settings.download_dir / "dead.iso.aria2"
    orphan_ctrl.write_bytes(b"ctrl")
    active_payload = settings.download_dir / "live.iso"
    active_payload.write_bytes(b"part")
    (settings.download_dir / "live.iso.aria2").write_bytes(b"ctrl")

    orphans = tools.find_orphans({str(active_payload)})
    assert [o["name"] for o in orphans["items"]] == ["dead.iso.aria2"]

    (settings.log_dir / "bot.log").write_text(
        "Token=999:SUPERSECRETTOKEN\nRpc=ARIA2SECRET999\nDev=DEVICETOKEN999\nOK\n",
        encoding="utf-8",
    )
    tailed = tools.tail_log("bot", 10)
    assert tailed["ok"] is True
    assert "SUPERSECRETTOKEN" not in tailed["content"]
    assert "ARIA2SECRET999" not in tailed["content"]
    assert "DEVICETOKEN999" not in tailed["content"]
    assert "[REDACTED]" in tailed["content"]


def test_scheduler_parse_and_pop_due_jobs(tmp_path: Path) -> None:
    now = 1_700_000_000.0
    run_at = parse_schedule_time("30m", now_ts=now)
    assert run_at == pytest.approx(now + 1800.0)

    store = ScheduleStore(tmp_path / "sched.db")
    job1 = store.add_job("https://example.com/a.zip", now - 10)
    job2 = store.add_job("https://example.com/b.zip", now + 600)

    assert len(store.list_jobs()) == 2
    due = store.pop_due_jobs(now_ts=now)
    assert [j.job_id for j in due] == [job1.job_id]
    assert [j.job_id for j in store.list_jobs()] == [job2.job_id]
    assert store.delete_job(job2.job_id) is True
    store.close()


async def test_wifi_info_falls_back_when_termux_api_times_out(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)

    monkeypatch.setattr("shutil.which", lambda name: f"/usr/bin/{name}" if name in {"termux-wifi-connectioninfo", "ip"} else None)

    async def fake_run_proc(*args: str, timeout: float = 10.0):
        if args[0] == "termux-wifi-connectioninfo":
            return 124, "", "Timed out running termux-wifi-connectioninfo"
        if args[0] == "ip":
            return 0, "18: wlan0    inet 10.128.23.206/24 brd 10.128.23.255 scope global wlan0", ""
        return 1, "", "err"

    monkeypatch.setattr(tools, "_run_proc", fake_run_proc)
    res = await tools.get_wifi_info()
    assert res["ok"] is True
    assert res["backend"] == "ip+proc"
    assert res["ip"] == "10.128.23.206"


async def test_capture_screenshot_screencap_and_guidance(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)

    monkeypatch.setattr("platform.system", lambda: "Linux")
    monkeypatch.setattr("shutil.which", lambda name: "/usr/bin/screencap" if name == "screencap" else None)

    async def fake_ok(*args: str, timeout: float = 10.0):
        Path(args[2]).write_bytes(b"\x89PNG\r\n\x1a\nFAKEPNG")
        return 0, "", ""

    monkeypatch.setattr(tools, "_run_proc", fake_ok)
    ok_res = await tools.capture_screenshot(tmp_path / "shot.png")
    assert ok_res["ok"] is True
    assert ok_res["backend"] == "screencap"

    async def fake_denied(*args: str, timeout: float = 10.0):
        return 1, "", "Permission denied"

    monkeypatch.setattr(tools, "_run_proc", fake_denied)
    fail_res = await tools.capture_screenshot(tmp_path / "shot2.png")
    assert fail_res["ok"] is False
    assert "android-tools" in fail_res["error"]


async def test_wifi_info_falls_back_to_non_wlan0_global_interface(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)

    monkeypatch.setattr("shutil.which", lambda name: f"/usr/bin/{name}" if name in {"termux-wifi-connectioninfo", "ip"} else None)

    async def fake_run_proc(*args: str, timeout: float = 10.0):
        if args[0] == "termux-wifi-connectioninfo":
            return 124, "", "Timed out"
        if args == ("ip", "-4", "-o", "addr", "show", "wlan0"):
            return 0, "", ""
        if args == ("ip", "-4", "-o", "addr", "show", "up", "scope", "global"):
            return 0, "22: rmnet_data0    inet 100.64.12.5/32 scope global rmnet_data0", ""
        return 1, "", "err"

    monkeypatch.setattr(tools, "_run_proc", fake_run_proc)
    res = await tools.get_wifi_info()
    assert res["ok"] is True
    assert res["backend"] == "ip+proc"
    assert res["ip"] == "100.64.12.5"
    assert "rmnet_data0" in res["ssid"]


async def test_speedtest_returns_error_dict_on_http_failure(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx

    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)

    class _FailClient:
        def __init__(self, *args, **kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, *args, **kwargs):
            raise httpx.ConnectError("network unreachable")

    monkeypatch.setattr("httpx.AsyncClient", _FailClient)
    res = await tools.run_speedtest()
    assert res["ok"] is False
    assert "Speedtest failed" in res["error"]


async def test_run_shell_persists_cwd_redacts_secrets_and_times_out(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)
    tools = DeviceTools(settings)
    sub = tmp_path / "subdir"
    sub.mkdir()

    res1 = await tools.run_shell(f"cd '{sub}' && pwd && echo '{settings.telegram_bot_token}'", timeout=5.0)
    assert res1["ok"] is True
    assert res1["returncode"] == 0
    assert Path(res1["cwd"]).resolve() == sub.resolve()
    assert "[REDACTED]" in res1["stdout"]
    assert settings.telegram_bot_token not in res1["stdout"]

    res2 = await tools.run_shell("pwd", timeout=5.0)
    assert res2["ok"] is True
    assert Path(res2["stdout"].strip()).resolve() == sub.resolve()

    res3 = await tools.run_shell("sleep 10", timeout=1.0)
    assert res3["ok"] is False
    assert res3["timed_out"] is True
    assert res3["returncode"] == 124

    # ANSI color codes are stripped
    res4 = await tools.run_shell(r"printf '\033[32mgreen_ok\033[0m\n'", timeout=5.0)
    assert res4["ok"] is True
    assert res4["stdout"] == "green_ok"

    # Background shell job lifecycle (start -> list -> get -> kill)
    bg = await tools.start_shell_job("echo bg_started && sleep 10")
    assert bg["ok"] is True
    jid = bg["job_id"]
    jobs = tools.list_shell_jobs()
    assert any(j["job_id"] == jid for j in jobs["jobs"])
    killed = await tools.kill_shell_job(jid)
    assert killed["ok"] is True
    info = tools.get_shell_job(jid)
    assert info["ok"] is True
    assert info["job"]["running"] is False

    # Reset cwd
    reset_res = tools.reset_shell_cwd()
    assert reset_res["ok"] is True


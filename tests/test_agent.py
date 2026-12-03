"""Unit tests for the outbound Cloudflare DeviceAgent."""

from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path

import pytest

from agent.client import DeviceAgent, build_photo_upload_url, build_ws_url
from config.settings import load_settings
from core.download_service import UpdateLinkResult
from core.models import DownloadTask, GlobalStats, TaskStatus


class _StubService:
    def __init__(self) -> None:
        self.tasks = [
            DownloadTask(
                gid="gid1",
                status=TaskStatus.ACTIVE,
                filename="ubuntu.iso",
                total_length=1000,
                completed_length=250,
                download_speed=0,
                upload_speed=0,
                connections=4,
                num_seeders=0,
                dir_path="/dl",
                file_path="/dl/ubuntu.iso",
            )
        ]

    async def check_health(self) -> str:
        return "1.37.0"

    async def list_tasks(self, stopped_limit: int = 25):
        return self.tasks, GlobalStats(0, 0, 1, 0, 0)

    async def queue_download(self, raw_url: str, custom_filename: str | None = None) -> DownloadTask:
        return self.tasks[0]

    async def pause(self, gid: str) -> DownloadTask:
        return self.tasks[0]

    async def resume(self, gid: str) -> DownloadTask:
        return self.tasks[0]

    async def cancel(self, gid: str, delete_partial: bool = False) -> None:
        return None

    async def update_source_url(self, gid: str, new_raw_url: str) -> UpdateLinkResult:
        return UpdateLinkResult(task=self.tasks[0], previous_gid=gid, replaced_in_place=True)

    async def get_task(self, gid: str) -> DownloadTask:
        return self.tasks[0]


def test_cloud_agent_settings_without_telegram_token(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device",
                "DEVICE_AUTH_TOKEN=devsecret123",
                "DEVICE_ID=redmi note 12!",
                "ARIA2_RPC_SECRET=aria2secret",
            ]
        ),
        encoding="utf-8",
    )
    for var in (
        "TELEGRAM_BOT_TOKEN",
        "AUTHORIZED_USER_ID",
        "CLOUDFLARE_HUB_WS_URL",
        "DEVICE_AUTH_TOKEN",
        "DEVICE_ID",
        "ARIA2_RPC_SECRET",
    ):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    assert cfg.is_cloud_agent_mode is True
    assert cfg.device_id == "redmi-note-12"
    assert build_ws_url(cfg.cloudflare_hub_ws_url or "", cfg.device_id).endswith("device_id=redmi-note-12")
    assert build_photo_upload_url(cfg.cloudflare_hub_ws_url or "") == "https://hub.example.workers.dev/api/device/upload-photo"


async def test_agent_rpc_and_event_detection(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=phone-1\n"
        "ARIA2_RPC_SECRET=aria2sec\n"
        "STALL_TIMEOUT_SECONDS=60\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET", "STALL_TIMEOUT_SECONDS"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    stub = _StubService()
    agent = DeviceAgent(settings=cfg, service=stub)  # type: ignore[arg-type]

    resp = await agent.handle_rpc_command(
        {"type": "rpc", "request_id": "req1", "action": "queue_download", "payload": {"url": "https://example.com/u.iso"}}
    )
    assert resp["ok"] is True
    assert resp["task"]["gid"] == "gid1"

    # Prime state and simulate stall + completion
    base_ts = time.time()
    assert agent.detect_task_events(stub.tasks, now=base_ts) == []
    stalled_events = agent.detect_task_events(stub.tasks, now=base_ts + 70)
    assert len(stalled_events) == 1
    assert stalled_events[0]["event"] == "stalled"

    stub.tasks = [
        DownloadTask(
            gid="gid1",
            status=TaskStatus.COMPLETE,
            filename="ubuntu.iso",
            total_length=1000,
            completed_length=1000,
            download_speed=0,
            upload_speed=0,
            connections=0,
            num_seeders=0,
            dir_path="/dl",
            file_path="/dl/ubuntu.iso",
        )
    ]
    done_events = agent.detect_task_events(stub.tasks, now=base_ts + 80)
    assert len(done_events) == 1
    assert done_events[0]["event"] == "completed"


async def test_agent_live_mode_interval_and_self_update(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=phone-1\n"
        "ARIA2_RPC_SECRET=aria2sec\n"
        "POLL_INTERVAL_ACTIVE=3.0\n"
        "POLL_INTERVAL_IDLE=15.0\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    stub = _StubService()
    agent = DeviceAgent(settings=cfg, service=stub)  # type: ignore[arg-type]
    agent._stop_event = asyncio.Event()

    # Normal intervals vs live-mode 1.0s interval
    assert agent._next_poll_interval(has_active=False) == 15.0
    assert agent._next_poll_interval(has_active=True) == 3.0
    agent._live_until = time.monotonic() + 30.0
    assert agent._next_poll_interval(has_active=False) == 1.0

    # Mock git pull -> updated
    calls: list[tuple[str, ...]] = []

    async def fake_run(*args: str, timeout: float = 90.0):
        calls.append(args)
        if args[:3] == ("git", "rev-parse", "--short"):
            return 0, "abc1234" if len(calls) == 1 else "def5678"
        if args[:2] == ("git", "pull"):
            return 0, "Updating abc1234..def5678\nFast-forward"
        if args[:2] == ("git", "diff"):
            return 0, "agent/client.py"
        return 0, ""

    monkeypatch.setattr(agent, "_run_local_cmd", fake_run)
    res = await agent.handle_rpc_command(
        {"type": "rpc", "request_id": "u1", "action": "exec_tool", "payload": {"tool": "self_update", "args": {}}}
    )
    assert res["ok"] is True
    assert res["data"]["updated"] is True
    assert res["data"]["from_commit"] == "abc1234"
    assert res["data"]["to_commit"] == "def5678"
    assert agent.restart_requested is True
    assert agent._update_marker_path.exists()
    marker = json.loads(agent._update_marker_path.read_text(encoding="utf-8"))
    assert marker == {"from_commit": "abc1234", "to_commit": "def5678"}

    await asyncio.sleep(0.5)
    assert agent._stop_event.is_set()


async def test_agent_rpc_catches_unexpected_tool_exception(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=RMX3511\n"
        "ARIA2_RPC_SECRET=aria2sec\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    agent = DeviceAgent(settings=cfg, service=_StubService())  # type: ignore[arg-type]

    async def boom(*args, **kwargs):
        raise RuntimeError("transient network failure")

    monkeypatch.setattr(agent, "execute_tool", boom)
    resp = await agent.handle_rpc_command(
        {"type": "rpc", "request_id": "r_err", "action": "exec_tool", "payload": {"tool": "speedtest"}}
    )
    assert resp["ok"] is False
    assert "RuntimeError: transient network failure" in resp["error"]


async def test_agent_concurrent_rpcs_and_ack_timeout(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=RMX3511\n"
        "ARIA2_RPC_SECRET=aria2sec\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    agent = DeviceAgent(settings=cfg, service=_StubService())  # type: ignore[arg-type]

    slow_started = asyncio.Event()
    release_slow = asyncio.Event()

    async def fake_execute_tool(tool_name: str, args: dict):
        if tool_name == "slow_tool":
            slow_started.set()
            await release_slow.wait()
            return {"ok": True, "done": "slow"}
        return {"ok": True, "done": "fast"}

    monkeypatch.setattr(agent, "execute_tool", fake_execute_tool)

    incoming = asyncio.Queue()
    sent: list[dict] = []

    class _FakeWs:
        async def recv(self):
            item = await incoming.get()
            if item is None:
                raise asyncio.CancelledError
            return item

        async def send(self, raw: str):
            sent.append(json.loads(raw))

        async def close(self):
            pass

    stop_event = asyncio.Event()
    ws = _FakeWs()
    recv_task = asyncio.create_task(agent._recv_loop(ws, stop_event))

    await incoming.put(json.dumps({"type": "rpc", "request_id": "slow1", "action": "exec_tool", "payload": {"tool": "slow_tool"}}))
    await asyncio.wait_for(slow_started.wait(), timeout=2.0)

    # Fast RPC must complete while slow1 is still blocked
    await incoming.put(json.dumps({"type": "rpc", "request_id": "fast1", "action": "exec_tool", "payload": {"tool": "fast_tool"}}))
    for _ in range(40):
        if any(m.get("request_id") == "fast1" for m in sent):
            break
        await asyncio.sleep(0.02)
    assert any(m.get("request_id") == "fast1" and m["ok"] for m in sent)
    assert not any(m.get("request_id") == "slow1" for m in sent)

    release_slow.set()
    for _ in range(40):
        if any(m.get("request_id") == "slow1" for m in sent):
            break
        await asyncio.sleep(0.02)
    assert any(m.get("request_id") == "slow1" and m["ok"] for m in sent)

    stop_event.set()
    await incoming.put(None)
    await asyncio.gather(recv_task, return_exceptions=True)

    # Verify stale half-open ack timeout triggers ConnectionError in _heartbeat_loop
    hb_stop = asyncio.Event()
    agent._awaiting_ack_since = time.monotonic() - 25.0
    with pytest.raises(ConnectionError, match="ack timed out"):
        await agent._heartbeat_loop(ws, hb_stop)


async def test_agent_run_forever_reconnects_after_drop(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from websockets.asyncio.server import serve as ws_serve

    connections: list[int] = []
    rpc_verified = asyncio.Event()
    stop_event = asyncio.Event()

    async def server_handler(ws):
        conn_num = len(connections) + 1
        connections.append(conn_num)
        hello_raw = await ws.recv()
        hello = json.loads(hello_raw)
        assert hello["type"] == "hello"
        assert hello["device"]["device_id"] == "RMX3511"

        if conn_num == 1:
            # Simulate abrupt network drop (e.g. phone switches Wi-Fi)
            await ws.close(1011, "Simulated network switch")
            return

        # Second connection: send an RPC and verify result comes back
        await ws.send(json.dumps({"type": "rpc", "request_id": "ping1", "action": "get_status", "payload": {}}))
        while True:
            msg = json.loads(await ws.recv())
            if msg.get("type") == "rpc_result" and msg.get("request_id") == "ping1":
                assert msg["ok"] is True
                rpc_verified.set()
                stop_event.set()
                break

    async with ws_serve(server_handler, "127.0.0.1", 0) as srv:
        port = srv.sockets[0].getsockname()[1]
        env_file = tmp_path / ".env"
        env_file.write_text(
            f"CLOUDFLARE_HUB_WS_URL=ws://127.0.0.1:{port}/ws/device\n"
            "DEVICE_AUTH_TOKEN=devsecret\n"
            "DEVICE_ID=RMX3511\n"
            "ARIA2_RPC_SECRET=aria2sec\n",
            encoding="utf-8",
        )
        for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
            monkeypatch.delenv(var, raising=False)

        cfg = load_settings(env_file=env_file, base_dir=tmp_path)
        agent = DeviceAgent(settings=cfg, service=_StubService())  # type: ignore[arg-type]

        # Speed up sleep in test so reconnect happens immediately
        async def fast_sleep(_stop, _delay):
            await asyncio.sleep(0.05)

        monkeypatch.setattr(agent, "_sleep_or_stop", fast_sleep)

        runner = asyncio.create_task(agent.run_forever(stop_event))
        await asyncio.wait_for(rpc_verified.wait(), timeout=5.0)
        await asyncio.wait_for(runner, timeout=5.0)
        assert len(connections) >= 2


async def test_agent_shell_exec_tool(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=phone-1\n"
        "ARIA2_RPC_SECRET=aria2sec\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    agent = DeviceAgent(settings=cfg, service=_StubService())  # type: ignore[arg-type]

    resp = await agent.handle_rpc_command(
        {
            "type": "rpc",
            "request_id": "sh1",
            "action": "exec_tool",
            "payload": {"tool": "shell_exec", "args": {"command": "echo hello_termux"}},
        }
    )
    assert resp["ok"] is True
    assert resp["data"]["ok"] is True
    assert "hello_termux" in resp["data"]["stdout"]


async def test_health_alerts_throttles_battery_polling(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=phone-1\n"
        "ARIA2_RPC_SECRET=aria2sec\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    agent = DeviceAgent(settings=cfg, service=_StubService())  # type: ignore[arg-type]

    calls: list[bool] = []

    async def fake_bat(allow_termux_api: bool = True):
        calls.append(allow_termux_api)
        return {"ok": True, "percentage": 85, "status": "DISCHARGING"}

    monkeypatch.setattr(agent._tools, "get_battery_status", fake_bat)

    class _DummyWs:
        async def send(self, _data: str) -> None:
            return None

    ws = _DummyWs()
    dto = {"free_bytes": 10_000_000_000}
    await agent._check_health_alerts(ws, dto)
    await agent._check_health_alerts(ws, dto)
    await agent._check_health_alerts(ws, dto)
    assert calls == [False]


async def test_collect_snapshot_transient_aria2_grace(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from core.exceptions import RPCConnectionError

    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=phone-1\n"
        "ARIA2_RPC_SECRET=aria2sec\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    svc = _StubService()
    agent = DeviceAgent(settings=cfg, service=svc)  # type: ignore[arg-type]

    revive_calls = 0

    async def fake_revive() -> None:
        nonlocal revive_calls
        revive_calls += 1

    monkeypatch.setattr(agent, "_maybe_revive_aria2", fake_revive)

    # First snapshot succeeds and caches aria2 version & tasks
    dto1, tasks1 = await agent.collect_snapshot()
    assert dto1["aria2_version"] == "1.37.0"
    assert len(tasks1) == 1

    # Simulate transient RPCConnectionError -> 1st failure keeps cached online status
    async def fail_health() -> str:
        raise RPCConnectionError("busy allocating")

    monkeypatch.setattr(svc, "check_health", fail_health)
    dto2, tasks2 = await agent.collect_snapshot()
    assert dto2["aria2_version"] == "1.37.0"
    assert len(tasks2) == 1
    assert revive_calls == 0

    # 2nd consecutive failure marks offline and triggers auto-revive
    dto3, tasks3 = await agent.collect_snapshot()
    assert dto3["aria2_version"] == "offline"
    assert tasks3 == []
    assert revive_calls == 1


async def test_pty_interactive_shell_roundtrip(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import base64
    import platform

    if platform.system().lower() == "windows":
        return

    env_file = tmp_path / ".env"
    env_file.write_text(
        "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device\n"
        "DEVICE_AUTH_TOKEN=devsecret\n"
        "DEVICE_ID=phone-1\n"
        "ARIA2_RPC_SECRET=aria2sec\n",
        encoding="utf-8",
    )
    for var in ("CLOUDFLARE_HUB_WS_URL", "DEVICE_AUTH_TOKEN", "DEVICE_ID", "ARIA2_RPC_SECRET"):
        monkeypatch.delenv(var, raising=False)

    cfg = load_settings(env_file=env_file, base_dir=tmp_path)
    agent = DeviceAgent(settings=cfg, service=_StubService())  # type: ignore[arg-type]

    chunks: list[bytes] = []
    got_marker = asyncio.Event()

    def on_out(_sid: str, b64: str) -> None:
        raw = base64.b64decode(b64.encode("ascii"))
        chunks.append(raw)
        if b"PTY_OK_123" in b"".join(chunks):
            got_marker.set()

    res = await agent._tools.start_pty_session(
        on_output=on_out,
        on_exit=lambda _sid, _rc: None,
        session_id="test-pty",
        cwd=str(tmp_path),
        cols=90,
        rows=28,
    )
    assert res["ok"] is True
    assert agent._tools.resize_pty("test-pty", 120, 40)["ok"] is True

    cmd_b64 = base64.b64encode(b"echo PTY_OK_123\r").decode("ascii")
    assert agent._tools.write_pty_input("test-pty", cmd_b64)["ok"] is True

    await asyncio.wait_for(got_marker.wait(), timeout=5.0)
    assert (await agent._tools.close_pty("test-pty"))["ok"] is True




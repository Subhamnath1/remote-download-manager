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

"""Unit tests for SQLite StateStore and DownloadPoller."""

from __future__ import annotations

import time
from pathlib import Path

from core.models import DownloadTask, GlobalStats, TaskStatus
from monitors.poller import DownloadPoller
from state.store import StateStore, TrackedCard


class _FakeService:
    def __init__(self, tasks: list[DownloadTask]) -> None:
        self.tasks = tasks

    async def list_tasks(self, stopped_limit: int = 50):
        active = sum(1 for t in self.tasks if t.status == TaskStatus.ACTIVE)
        waiting = sum(1 for t in self.tasks if t.status in {TaskStatus.WAITING, TaskStatus.PAUSED})
        stopped = sum(1 for t in self.tasks if t.is_terminal)
        return self.tasks, GlobalStats(
            download_speed=sum(t.download_speed for t in self.tasks),
            upload_speed=0,
            num_active=active,
            num_waiting=waiting,
            num_stopped=stopped,
        )

    async def get_task(self, gid: str) -> DownloadTask:
        for t in self.tasks:
            if t.gid == gid:
                return t
        raise AssertionError(f"Unexpected gid {gid}")


class _FakeSink:
    def __init__(self) -> None:
        self.updated: list[str] = []
        self.completed: list[str] = []
        self.failed: list[str] = []
        self.stalled: list[tuple[str, int]] = []

    async def update_card(self, card: TrackedCard, task: DownloadTask) -> str | None:
        self.updated.append(task.gid)
        return f"hash-{task.status.value}-{task.completed_length}"

    async def notify_completed(self, chat_id: int, task: DownloadTask) -> None:
        self.completed.append(task.gid)

    async def notify_failed(self, chat_id: int, task: DownloadTask) -> None:
        self.failed.append(task.gid)

    async def notify_stalled(self, chat_id: int, task: DownloadTask, stalled_seconds: int) -> None:
        self.stalled.append((task.gid, stalled_seconds))


def test_state_store_rebind_and_pending_actions(tmp_path: Path) -> None:
    store = StateStore(tmp_path / "state.db")
    store.upsert_card("gid_old", chat_id=111, message_id=222, status="error", completed_bytes=512)
    store.set_pending_action(user_id=111, action="update_link", target_gid="gid_old", prompt_message_id=333)

    pending = store.get_pending_action(111)
    assert pending is not None
    assert pending.target_gid == "gid_old"

    rebound = store.rebind_gid("gid_old", "gid_new", "active")
    assert rebound is not None
    assert rebound.message_id == 222
    assert rebound.last_completed_bytes == 512
    assert store.get_card("gid_old") is None

    store.clear_pending_action(111)
    assert store.get_pending_action(111) is None
    store.close()


async def test_poller_detects_stall_and_completion(tmp_path: Path) -> None:
    store = StateStore(tmp_path / "state.db")
    store.upsert_card("gid1", chat_id=42, message_id=99, status="active", completed_bytes=100)
    # Backdate last_progress_ts to trigger stall detection
    store.update_card_progress(
        "gid1",
        status="active",
        completed_bytes=100,
        progress_ts=time.time() - 150,
        stall_notified=False,
        terminal_notified=False,
    )

    stalled_task = DownloadTask(
        gid="gid1",
        status=TaskStatus.ACTIVE,
        filename="ubuntu.iso",
        total_length=1000,
        completed_length=100,
        download_speed=0,
        upload_speed=0,
        connections=1,
        num_seeders=0,
        dir_path=str(tmp_path),
        file_path=str(tmp_path / "ubuntu.iso"),
    )
    fake_service = _FakeService([stalled_task])
    fake_sink = _FakeSink()
    poller = DownloadPoller(
        download_service=fake_service,  # type: ignore[arg-type]
        state_store=store,
        sink=fake_sink,
        stall_timeout_seconds=120,
        min_edit_interval=0.0,
    )

    has_active = await poller.poll_once()
    assert has_active is True
    assert len(fake_sink.stalled) == 1
    assert fake_sink.stalled[0][0] == "gid1"

    # Now transition to complete
    fake_service.tasks = [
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
            dir_path=str(tmp_path),
            file_path=str(tmp_path / "ubuntu.iso"),
        )
    ]
    await poller.poll_once()
    assert fake_sink.completed == ["gid1"]
    assert store.list_open_cards() == []
    store.close()

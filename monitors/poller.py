"""Adaptive background poller syncing aria2 state to live dashboard cards."""

from __future__ import annotations

import asyncio
import logging
import time

from core.download_service import DownloadService
from core.exceptions import DownloadNotFoundError, RPCConnectionError
from core.models import DownloadTask, TaskStatus
from monitors.notifier import NotificationSink
from state.store import StateStore, TrackedCard


logger = logging.getLogger(__name__)


class DownloadPoller:
    """Polls aria2c periodically, updates dashboard cards, and emits alerts."""

    def __init__(
        self,
        download_service: DownloadService,
        state_store: StateStore,
        sink: NotificationSink,
        *,
        poll_interval_active: float = 3.0,
        poll_interval_idle: float = 15.0,
        stall_timeout_seconds: int = 120,
        min_edit_interval: float = 3.0,
    ) -> None:
        self._service = download_service
        self._store = state_store
        self._sink = sink
        self._poll_active = poll_interval_active
        self._poll_idle = poll_interval_idle
        self._stall_timeout = stall_timeout_seconds
        self._min_edit_interval = min_edit_interval
        self._wake_event = asyncio.Event()

    def wake(self) -> None:
        """Trigger an immediate poll cycle (e.g., right after queueing a link)."""
        self._wake_event.set()

    async def run_forever(self, stop_event: asyncio.Event) -> None:
        """Run the adaptive polling loop until `stop_event` is set."""
        logger.info(
            "DownloadPoller started (active=%.1fs, idle=%.1fs, stall=%ds)",
            self._poll_active,
            self._poll_idle,
            self._stall_timeout,
        )
        while not stop_event.is_set():
            has_active = False
            try:
                has_active = await self.poll_once()
            except RPCConnectionError as exc:
                logger.warning("aria2 RPC temporarily unreachable: %s", exc)
            except Exception:
                logger.exception("Unexpected error during background poll cycle")

            interval = self._poll_active if has_active else self._poll_idle
            await self._wait_next_cycle(stop_event, interval)

        logger.info("DownloadPoller stopped.")

    async def poll_once(self) -> bool:
        """Execute a single poll & reconciliation pass. Returns True if work is active."""
        open_cards = self._store.list_open_cards()
        if not open_cards:
            return False

        tasks, stats = await self._service.list_tasks(stopped_limit=50)
        tasks_by_gid: dict[str, DownloadTask] = {task.gid: task for task in tasks}

        now = time.time()
        for card in open_cards:
            task = tasks_by_gid.get(card.gid)
            if task is None:
                task = await self._fetch_missing_task(card.gid)
                if task is None:
                    self._store.update_card_progress(
                        card.gid,
                        status=TaskStatus.REMOVED.value,
                        completed_bytes=card.last_completed_bytes,
                        progress_ts=card.last_progress_ts,
                        stall_notified=card.stall_notified,
                        terminal_notified=True,
                    )
                    continue

            await self._reconcile_card(card, task, now)

        return (stats.num_active + stats.num_waiting) > 0 or any(
            t.status in {TaskStatus.ACTIVE, TaskStatus.WAITING}
            for t in tasks_by_gid.values()
        )

    async def _fetch_missing_task(self, gid: str) -> DownloadTask | None:
        """Fallback lookup for tasks outside the recent tellStopped window."""
        try:
            return await self._service.get_task(gid)
        except DownloadNotFoundError:
            return None

    async def _reconcile_card(
        self,
        card: TrackedCard,
        task: DownloadTask,
        now: float,
    ) -> None:
        """Compare current task state against tracked state, edit card, and emit alerts."""
        progress_ts = card.last_progress_ts
        stall_notified = card.stall_notified
        terminal_notified = card.terminal_notified

        if task.completed_length > card.last_completed_bytes:
            progress_ts = now
            stall_notified = False
        elif task.status != TaskStatus.ACTIVE and card.last_status == TaskStatus.PAUSED.value:
            # Reset stall timer while intentionally paused
            progress_ts = now
            stall_notified = False

        # Detect stalled active download (0 bytes/s & no byte increase past threshold)
        if (
            task.status == TaskStatus.ACTIVE
            and task.download_speed == 0
            and not stall_notified
            and (now - progress_ts) >= self._stall_timeout
        ):
            stalled_for = int(now - progress_ts)
            await self._sink.notify_stalled(card.chat_id, task, stalled_for)
            stall_notified = True

        status_changed = task.status.value != card.last_status
        due_for_edit = (now - card.last_edit_ts) >= self._min_edit_interval

        rendered_hash: str | None = None
        edit_ts: float | None = None
        if status_changed or due_for_edit or task.is_terminal:
            new_hash = await self._sink.update_card(card, task)
            if new_hash is not None:
                rendered_hash = new_hash
                edit_ts = now

        if task.is_terminal and not terminal_notified:
            if task.status == TaskStatus.COMPLETE:
                await self._sink.notify_completed(card.chat_id, task)
            elif task.status == TaskStatus.ERROR:
                await self._sink.notify_failed(card.chat_id, task)
            terminal_notified = True

        self._store.update_card_progress(
            card.gid,
            status=task.status.value,
            completed_bytes=task.completed_length,
            progress_ts=progress_ts,
            stall_notified=stall_notified,
            terminal_notified=terminal_notified,
            rendered_hash=rendered_hash,
            edit_ts=edit_ts,
        )

    async def _wait_next_cycle(self, stop_event: asyncio.Event, timeout: float) -> None:
        """Sleep until timeout, wake signal, or shutdown event."""
        self._wake_event.clear()
        stop_task = asyncio.create_task(stop_event.wait())
        wake_task = asyncio.create_task(self._wake_event.wait())
        try:
            await asyncio.wait(
                {stop_task, wake_task},
                timeout=timeout,
                return_when=asyncio.FIRST_COMPLETED,
            )
        finally:
            for pending in (stop_task, wake_task):
                if not pending.done():
                    pending.cancel()

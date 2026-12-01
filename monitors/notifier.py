"""Notification interface decoupling background monitors from Telegram UI."""

from __future__ import annotations

from typing import Protocol

from core.models import DownloadTask
from state.store import TrackedCard


class NotificationSink(Protocol):
    """Protocol implemented by any UI adapter (Telegram, WebSocket, etc.)."""

    async def update_card(self, card: TrackedCard, task: DownloadTask) -> str | None:
        """Refresh a live status card if its rendered representation changed.

        Returns:
            The new rendered content hash if an edit was performed, or None if skipped.
        """

    async def notify_completed(self, chat_id: int, task: DownloadTask) -> None:
        """Send a proactive push notification when a download finishes."""

    async def notify_failed(self, chat_id: int, task: DownloadTask) -> None:
        """Send a proactive push notification when a download fails."""

    async def notify_stalled(
        self,
        chat_id: int,
        task: DownloadTask,
        stalled_seconds: int,
    ) -> None:
        """Send a proactive push notification when an active download stalls."""

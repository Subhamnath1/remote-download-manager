"""UI-agnostic domain models for downloads, metrics, and resolved links."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path


class TaskStatus(str, Enum):
    """Normalized download states matching aria2 lifecycle states."""

    ACTIVE = "active"
    WAITING = "waiting"
    PAUSED = "paused"
    COMPLETE = "complete"
    ERROR = "error"
    REMOVED = "removed"

    @classmethod
    def from_raw(cls, raw: str) -> TaskStatus:
        """Convert an aria2 status string into TaskStatus safely."""
        try:
            return cls(raw.lower())
        except ValueError:
            return cls.ERROR


@dataclass(frozen=True, slots=True)
class DownloadTask:
    """Normalized representation of an aria2 download item."""

    gid: str
    status: TaskStatus
    filename: str
    total_length: int
    completed_length: int
    download_speed: int
    upload_speed: int
    connections: int
    num_seeders: int
    dir_path: str
    file_path: str
    uris: tuple[str, ...] = ()
    error_code: str | None = None
    error_message: str | None = None

    @property
    def progress_percent(self) -> float:
        """Return completion percentage in [0.0, 100.0]."""
        if self.total_length <= 0:
            return 100.0 if self.status == TaskStatus.COMPLETE else 0.0
        pct = (self.completed_length / self.total_length) * 100.0
        return min(100.0, max(0.0, pct))

    @property
    def eta_seconds(self) -> int | None:
        """Estimate remaining seconds based on current download speed."""
        if self.status != TaskStatus.ACTIVE or self.download_speed <= 0 or self.total_length <= 0:
            return None
        remaining = max(0, self.total_length - self.completed_length)
        return remaining // self.download_speed

    @property
    def is_terminal(self) -> bool:
        """Return True if the task has finished, errored, or been removed."""
        return self.status in {TaskStatus.COMPLETE, TaskStatus.ERROR, TaskStatus.REMOVED}

    @property
    def short_name(self) -> str:
        """Return the base filename or a GID fallback if metadata is pending."""
        if self.filename:
            return self.filename
        if self.file_path:
            return Path(self.file_path).name
        return f"download-{self.gid[:8]}"


@dataclass(frozen=True, slots=True)
class GlobalStats:
    """Global bandwidth and queue counters reported by aria2."""

    download_speed: int
    upload_speed: int
    num_active: int
    num_waiting: int
    num_stopped: int


@dataclass(frozen=True, slots=True)
class ResolvedLink:
    """Normalized download URL and optional metadata extracted prior to queuing."""

    url: str
    original_url: str
    filename: str | None = None
    headers: dict[str, str] = field(default_factory=dict)

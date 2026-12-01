"""Persistent SQLite download scheduler for delayed/off-peak queuing."""

from __future__ import annotations

import sqlite3
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path


@dataclass(frozen=True, slots=True)
class ScheduledJob:
    """Represents a queued future download."""

    job_id: str
    url: str
    run_at: float
    created_at: float


def parse_schedule_time(spec: str, now_ts: float | None = None) -> float:
    """Parse either relative minutes (`30m` / `30`) or `HH:MM` 24h clock into a Unix timestamp."""
    cleaned = spec.strip().lower()
    now = datetime.fromtimestamp(now_ts if now_ts is not None else time.time())

    if cleaned.endswith("m") and cleaned[:-1].isdigit():
        return (now + timedelta(minutes=int(cleaned[:-1]))).timestamp()
    if cleaned.endswith("h") and cleaned[:-1].isdigit():
        return (now + timedelta(hours=int(cleaned[:-1]))).timestamp()
    if cleaned.isdigit():
        return (now + timedelta(minutes=int(cleaned))).timestamp()

    if ":" in cleaned:
        parts = cleaned.split(":", 1)
        if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
            hour, minute = int(parts[0]), int(parts[1])
            if 0 <= hour <= 23 and 0 <= minute <= 59:
                candidate = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
                if candidate <= now:
                    candidate += timedelta(days=1)
                return candidate.timestamp()

    raise ValueError(f"Invalid schedule time '{spec}'. Use e.g. '30m', '2h', or '23:30'.")


class ScheduleStore:
    """SQLite-backed scheduler persisting future downloads across restarts."""

    def __init__(self, db_path: Path) -> None:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(db_path), check_same_thread=False, timeout=10.0)
        self._conn.row_factory = sqlite3.Row
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS scheduled_jobs (
                    job_id TEXT PRIMARY KEY,
                    url TEXT NOT NULL,
                    run_at REAL NOT NULL,
                    created_at REAL NOT NULL
                );
                """
            )

    def add_job(self, url: str, run_at: float) -> ScheduledJob:
        job_id = uuid.uuid4().hex[:8]
        now = time.time()
        with self._conn:
            self._conn.execute(
                "INSERT INTO scheduled_jobs (job_id, url, run_at, created_at) VALUES (?, ?, ?, ?)",
                (job_id, url, run_at, now),
            )
        return ScheduledJob(job_id=job_id, url=url, run_at=run_at, created_at=now)

    def list_jobs(self) -> list[ScheduledJob]:
        rows = self._conn.execute("SELECT * FROM scheduled_jobs ORDER BY run_at ASC").fetchall()
        return [
            ScheduledJob(
                job_id=str(r["job_id"]),
                url=str(r["url"]),
                run_at=float(r["run_at"]),
                created_at=float(r["created_at"]),
            )
            for r in rows
        ]

    def pop_due_jobs(self, now_ts: float | None = None) -> list[ScheduledJob]:
        cutoff = now_ts if now_ts is not None else time.time()
        rows = self._conn.execute(
            "SELECT * FROM scheduled_jobs WHERE run_at <= ? ORDER BY run_at ASC",
            (cutoff,),
        ).fetchall()
        jobs = [
            ScheduledJob(
                job_id=str(r["job_id"]),
                url=str(r["url"]),
                run_at=float(r["run_at"]),
                created_at=float(r["created_at"]),
            )
            for r in rows
        ]
        if jobs:
            with self._conn:
                self._conn.execute("DELETE FROM scheduled_jobs WHERE run_at <= ?", (cutoff,))
        return jobs

    def delete_job(self, job_id: str) -> bool:
        with self._conn:
            cur = self._conn.execute("DELETE FROM scheduled_jobs WHERE job_id = ?", (job_id,))
        return cur.rowcount > 0

    def close(self) -> None:
        self._conn.close()

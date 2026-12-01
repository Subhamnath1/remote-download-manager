"""SQLite persistence for Telegram dashboard card bindings and pending user actions."""

from __future__ import annotations

import sqlite3
import time
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True, slots=True)
class TrackedCard:
    """Represents a live Telegram dashboard message bound to an aria2 GID."""

    gid: str
    chat_id: int
    message_id: int
    last_status: str
    last_completed_bytes: int
    last_progress_ts: float
    stall_notified: bool
    terminal_notified: bool
    last_rendered_hash: str
    last_edit_ts: float
    created_at: float


@dataclass(frozen=True, slots=True)
class PendingAction:
    """Represents a multi-step conversational prompt awaiting user input."""

    user_id: int
    action: str
    target_gid: str
    prompt_message_id: int | None
    created_at: float


class StateStore:
    """Thread-safe SQLite store surviving bot restarts."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(
            str(self._db_path),
            check_same_thread=False,
            timeout=10.0,
        )
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        """Create required tables and enable WAL mode for crash resilience."""
        with self._conn:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tracked_cards (
                    gid TEXT PRIMARY KEY,
                    chat_id INTEGER NOT NULL,
                    message_id INTEGER NOT NULL,
                    last_status TEXT NOT NULL,
                    last_completed_bytes INTEGER NOT NULL DEFAULT 0,
                    last_progress_ts REAL NOT NULL,
                    stall_notified INTEGER NOT NULL DEFAULT 0,
                    terminal_notified INTEGER NOT NULL DEFAULT 0,
                    last_rendered_hash TEXT NOT NULL DEFAULT '',
                    last_edit_ts REAL NOT NULL DEFAULT 0.0,
                    created_at REAL NOT NULL
                );
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_actions (
                    user_id INTEGER PRIMARY KEY,
                    action TEXT NOT NULL,
                    target_gid TEXT NOT NULL,
                    prompt_message_id INTEGER,
                    created_at REAL NOT NULL
                );
                """
            )

    def close(self) -> None:
        """Close the SQLite database connection."""
        self._conn.close()

    def upsert_card(
        self,
        gid: str,
        chat_id: int,
        message_id: int,
        status: str,
        completed_bytes: int = 0,
        rendered_hash: str = "",
    ) -> TrackedCard:
        """Insert or update a tracked Telegram dashboard card."""
        now = time.time()
        with self._conn:
            self._conn.execute(
                """
                INSERT INTO tracked_cards (
                    gid, chat_id, message_id, last_status,
                    last_completed_bytes, last_progress_ts,
                    stall_notified, terminal_notified,
                    last_rendered_hash, last_edit_ts, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
                ON CONFLICT(gid) DO UPDATE SET
                    chat_id = excluded.chat_id,
                    message_id = excluded.message_id,
                    last_status = excluded.last_status,
                    last_completed_bytes = excluded.last_completed_bytes,
                    last_progress_ts = excluded.last_progress_ts,
                    stall_notified = 0,
                    terminal_notified = 0,
                    last_rendered_hash = excluded.last_rendered_hash,
                    last_edit_ts = excluded.last_edit_ts;
                """,
                (
                    gid,
                    chat_id,
                    message_id,
                    status,
                    completed_bytes,
                    now,
                    rendered_hash,
                    now,
                    now,
                ),
            )
        card = self.get_card(gid)
        assert card is not None
        return card

    def get_card(self, gid: str) -> TrackedCard | None:
        """Retrieve a tracked card by GID."""
        row = self._conn.execute(
            "SELECT * FROM tracked_cards WHERE gid = ?;",
            (gid,),
        ).fetchone()
        return self._row_to_card(row) if row else None

    def list_open_cards(self) -> list[TrackedCard]:
        """Return all cards that have not yet reached a notified terminal state."""
        rows = self._conn.execute(
            "SELECT * FROM tracked_cards WHERE terminal_notified = 0 ORDER BY created_at ASC;"
        ).fetchall()
        return [self._row_to_card(row) for row in rows]

    def update_card_progress(
        self,
        gid: str,
        *,
        status: str,
        completed_bytes: int,
        progress_ts: float,
        stall_notified: bool,
        terminal_notified: bool,
        rendered_hash: str | None = None,
        edit_ts: float | None = None,
    ) -> None:
        """Update polling metadata and notification flags for a tracked card."""
        with self._conn:
            if rendered_hash is not None and edit_ts is not None:
                self._conn.execute(
                    """
                    UPDATE tracked_cards
                    SET last_status = ?,
                        last_completed_bytes = ?,
                        last_progress_ts = ?,
                        stall_notified = ?,
                        terminal_notified = ?,
                        last_rendered_hash = ?,
                        last_edit_ts = ?
                    WHERE gid = ?;
                    """,
                    (
                        status,
                        completed_bytes,
                        progress_ts,
                        int(stall_notified),
                        int(terminal_notified),
                        rendered_hash,
                        edit_ts,
                        gid,
                    ),
                )
            else:
                self._conn.execute(
                    """
                    UPDATE tracked_cards
                    SET last_status = ?,
                        last_completed_bytes = ?,
                        last_progress_ts = ?,
                        stall_notified = ?,
                        terminal_notified = ?
                    WHERE gid = ?;
                    """,
                    (
                        status,
                        completed_bytes,
                        progress_ts,
                        int(stall_notified),
                        int(terminal_notified),
                        gid,
                    ),
                )

    def rebind_gid(self, old_gid: str, new_gid: str, new_status: str) -> TrackedCard | None:
        """Reassign an existing Telegram card to a new GID after stopped-task URL replacement."""
        existing = self.get_card(old_gid)
        if not existing:
            return None
        now = time.time()
        with self._conn:
            self._conn.execute("DELETE FROM tracked_cards WHERE gid = ?;", (old_gid,))
            self._conn.execute(
                """
                INSERT OR REPLACE INTO tracked_cards (
                    gid, chat_id, message_id, last_status,
                    last_completed_bytes, last_progress_ts,
                    stall_notified, terminal_notified,
                    last_rendered_hash, last_edit_ts, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, 0, 0, '', ?, ?);
                """,
                (
                    new_gid,
                    existing.chat_id,
                    existing.message_id,
                    new_status,
                    existing.last_completed_bytes,
                    now,
                    now,
                    existing.created_at,
                ),
            )
        return self.get_card(new_gid)

    def delete_card(self, gid: str) -> None:
        """Delete a tracked card record."""
        with self._conn:
            self._conn.execute("DELETE FROM tracked_cards WHERE gid = ?;", (gid,))

    def set_pending_action(
        self,
        user_id: int,
        action: str,
        target_gid: str,
        prompt_message_id: int | None = None,
    ) -> None:
        """Store an interactive prompt waiting for the user's next message."""
        now = time.time()
        with self._conn:
            self._conn.execute(
                """
                INSERT INTO pending_actions (user_id, action, target_gid, prompt_message_id, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    action = excluded.action,
                    target_gid = excluded.target_gid,
                    prompt_message_id = excluded.prompt_message_id,
                    created_at = excluded.created_at;
                """,
                (user_id, action, target_gid, prompt_message_id, now),
            )

    def get_pending_action(self, user_id: int) -> PendingAction | None:
        """Fetch an active pending action for a user, if any."""
        row = self._conn.execute(
            "SELECT * FROM pending_actions WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
        if not row:
            return None
        return PendingAction(
            user_id=int(row["user_id"]),
            action=str(row["action"]),
            target_gid=str(row["target_gid"]),
            prompt_message_id=int(row["prompt_message_id"]) if row["prompt_message_id"] is not None else None,
            created_at=float(row["created_at"]),
        )

    def clear_pending_action(self, user_id: int) -> None:
        """Clear any pending conversational action for a user."""
        with self._conn:
            self._conn.execute("DELETE FROM pending_actions WHERE user_id = ?;", (user_id,))

    @staticmethod
    def _row_to_card(row: sqlite3.Row) -> TrackedCard:
        return TrackedCard(
            gid=str(row["gid"]),
            chat_id=int(row["chat_id"]),
            message_id=int(row["message_id"]),
            last_status=str(row["last_status"]),
            last_completed_bytes=int(row["last_completed_bytes"]),
            last_progress_ts=float(row["last_progress_ts"]),
            stall_notified=bool(row["stall_notified"]),
            terminal_notified=bool(row["terminal_notified"]),
            last_rendered_hash=str(row["last_rendered_hash"]),
            last_edit_ts=float(row["last_edit_ts"]),
            created_at=float(row["created_at"]),
        )

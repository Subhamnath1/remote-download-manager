"""Dynamic inline keyboard builders for download dashboard cards."""

from __future__ import annotations

from telegram import InlineKeyboardButton, InlineKeyboardMarkup

from core.models import DownloadTask, TaskStatus


def build_task_keyboard(task: DownloadTask) -> InlineKeyboardMarkup | None:
    """Build inline action buttons appropriate for the task's current state."""
    gid = task.gid

    if task.status in {TaskStatus.ACTIVE, TaskStatus.WAITING}:
        rows = [
            [
                InlineKeyboardButton("⏸ Pause", callback_data=f"pause:{gid}"),
                InlineKeyboardButton("🔄 Refresh", callback_data=f"refresh:{gid}"),
            ],
            [
                InlineKeyboardButton("🔗 Update Link", callback_data=f"updatelink:{gid}"),
                InlineKeyboardButton("✖ Cancel", callback_data=f"cancel_ask:{gid}"),
            ],
        ]
        return InlineKeyboardMarkup(rows)

    if task.status == TaskStatus.PAUSED:
        rows = [
            [
                InlineKeyboardButton("▶ Resume", callback_data=f"resume:{gid}"),
                InlineKeyboardButton("🔄 Refresh", callback_data=f"refresh:{gid}"),
            ],
            [
                InlineKeyboardButton("🔗 Update Link", callback_data=f"updatelink:{gid}"),
                InlineKeyboardButton("✖ Cancel", callback_data=f"cancel_ask:{gid}"),
            ],
        ]
        return InlineKeyboardMarkup(rows)

    if task.status == TaskStatus.ERROR:
        rows = [
            [
                InlineKeyboardButton("🔗 Update Link", callback_data=f"updatelink:{gid}"),
                InlineKeyboardButton("🗑 Remove", callback_data=f"cancel_keep:{gid}"),
            ],
        ]
        return InlineKeyboardMarkup(rows)

    return None


def build_cancel_confirm_keyboard(gid: str) -> InlineKeyboardMarkup:
    """Build confirmation choices before cancelling or deleting partial files."""
    rows = [
        [
            InlineKeyboardButton("🛑 Stop (Keep Partial)", callback_data=f"cancel_keep:{gid}"),
            InlineKeyboardButton("🗑 Stop & Delete File", callback_data=f"cancel_del:{gid}"),
        ],
        [
            InlineKeyboardButton("⬅ Back", callback_data=f"cancel_abort:{gid}"),
        ],
    ]
    return InlineKeyboardMarkup(rows)

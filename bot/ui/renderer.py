"""Dashboard card renderer and Telegram notification sink."""

from __future__ import annotations

import hashlib
import html
import logging
import shutil
from pathlib import Path

from telegram import Bot
from telegram.constants import ParseMode
from telegram.error import BadRequest, RetryAfter, TelegramError

from bot.ui.keyboards import build_task_keyboard
from core.models import DownloadTask, GlobalStats, TaskStatus
from monitors.notifier import NotificationSink
from state.store import TrackedCard


logger = logging.getLogger(__name__)

_STATUS_BADGES: dict[TaskStatus, str] = {
    TaskStatus.ACTIVE: "⬇ Downloading",
    TaskStatus.WAITING: "⏳ Queued",
    TaskStatus.PAUSED: "⏸ Paused",
    TaskStatus.COMPLETE: "✅ Completed",
    TaskStatus.ERROR: "❌ Failed",
    TaskStatus.REMOVED: "🗑 Cancelled",
}


def format_bytes(num_bytes: int) -> str:
    """Format byte counts into human-readable IEC/decimal units."""
    if num_bytes <= 0:
        return "0 B"
    units = ("B", "KB", "MB", "GB", "TB")
    value = float(num_bytes)
    idx = 0
    while value >= 1024.0 and idx < len(units) - 1:
        value /= 1024.0
        idx += 1
    if idx == 0:
        return f"{int(value)} {units[idx]}"
    return f"{value:.2f} {units[idx]}"


def format_eta(seconds: int | None) -> str:
    """Format remaining seconds into compact HH:MM:SS or Xm Ys text."""
    if seconds is None:
        return "--"
    if seconds < 60:
        return f"{seconds}s"
    minutes, sec = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    if hours > 0:
        return f"{hours}h {minutes:02d}m {sec:02d}s"
    return f"{minutes}m {sec:02d}s"


def format_progress_bar(percent: float, width: int = 16) -> str:
    """Render a crisp Unicode block progress bar."""
    clamped = max(0.0, min(100.0, percent))
    filled = int(round((clamped / 100.0) * width))
    empty = width - filled
    return f"[{'█' * filled}{'░' * empty}] {clamped:5.1f}%"


def render_task_card(task: DownloadTask) -> tuple[str, str]:
    """Render a live Telegram HTML card and compute its content hash."""
    badge = _STATUS_BADGES.get(task.status, task.status.value)
    safe_name = html.escape(task.short_name)
    bar = format_progress_bar(task.progress_percent)
    done_str = format_bytes(task.completed_length)
    total_str = format_bytes(task.total_length) if task.total_length > 0 else "Unknown"
    speed_str = f"{format_bytes(task.download_speed)}/s"
    eta_str = format_eta(task.eta_seconds)

    lines = [
        f"<b>{badge}</b>",
        f"📄 <code>{safe_name}</code>",
        f"<code>{bar}</code>",
        f"📦 <b>Size:</b> {done_str} / {total_str}",
    ]

    if task.status == TaskStatus.ACTIVE:
        lines.append(
            f"⚡ <b>Speed:</b> {speed_str}  |  ⏱ <b>ETA:</b> {eta_str}  |  🔌 {task.connections} conn"
        )
    elif task.status in {TaskStatus.PAUSED, TaskStatus.WAITING}:
        lines.append(f"🆔 <code>{task.gid}</code>")
    elif task.status == TaskStatus.ERROR:
        err = html.escape(task.error_message or f"Error code {task.error_code or 'unknown'}")
        lines.append(f"⚠️ <b>Reason:</b> <code>{err}</code>")
        lines.append(f"🆔 <code>{task.gid}</code>")
    elif task.status == TaskStatus.COMPLETE:
        lines.append(f"📁 <code>{html.escape(task.file_path or task.dir_path)}</code>")

    text = "\n".join(lines)
    digest_input = f"{text}|{task.status.value}"
    content_hash = hashlib.sha256(digest_input.encode("utf-8")).hexdigest()[:16]
    return text, content_hash


def render_status_overview(
    aria2_version: str,
    stats: GlobalStats,
    tasks: list[DownloadTask],
    download_dir: Path,
) -> str:
    """Render system health, storage availability, and queue summary."""
    try:
        usage = shutil.disk_usage(download_dir)
        free_str = format_bytes(usage.free)
        total_str = format_bytes(usage.total)
    except OSError:
        free_str = "unknown"
        total_str = "unknown"

    lines = [
        "🖥 <b>Download Engine Status</b>",
        f"• <b>aria2c:</b> <code>v{html.escape(aria2_version)}</code>",
        f"• <b>Global Speed:</b> {format_bytes(stats.download_speed)}/s",
        (
            f"• <b>Queue:</b> {stats.num_active} active, "
            f"{stats.num_waiting} waiting/paused, {stats.num_stopped} stopped"
        ),
        f"• <b>Storage Free:</b> {free_str} / {total_str}",
        f"• <b>Download Dir:</b> <code>{html.escape(str(download_dir))}</code>",
    ]

    active_or_paused = [t for t in tasks if not t.is_terminal]
    if active_or_paused:
        lines.append("\n<b>Current Tasks:</b>")
        for task in active_or_paused[:10]:
            badge = _STATUS_BADGES.get(task.status, task.status.value)
            lines.append(
                f"• {badge} — <code>{html.escape(task.short_name)}</code> "
                f"({task.progress_percent:.1f}% | <code>{task.gid}</code>)"
            )
    return "\n".join(lines)


class TelegramNotificationSink(NotificationSink):
    """NotificationSink implementation that updates Telegram cards and sends alerts."""

    def __init__(self, bot: Bot) -> None:
        self._bot = bot

    async def update_card(self, card: TrackedCard, task: DownloadTask) -> str | None:
        """Edit the live dashboard message only if its content/buttons changed."""
        text, new_hash = render_task_card(task)
        if new_hash == card.last_rendered_hash:
            return None

        markup = build_task_keyboard(task)
        try:
            await self._bot.edit_message_text(
                chat_id=card.chat_id,
                message_id=card.message_id,
                text=text,
                parse_mode=ParseMode.HTML,
                reply_markup=markup,
            )
            return new_hash
        except RetryAfter as exc:
            logger.warning("Telegram flood limit hit; retry after %ss", exc.retry_after)
            return None
        except BadRequest as exc:
            msg = str(exc).lower()
            if "message is not modified" in msg:
                return new_hash
            if "message to edit not found" in msg:
                logger.info("Tracked card message %s no longer exists", card.message_id)
                return None
            logger.warning("Failed to edit card %s: %s", card.gid, exc)
            return None
        except TelegramError as exc:
            logger.warning("Telegram error updating card %s: %s", card.gid, exc)
            return None

    async def notify_completed(self, chat_id: int, task: DownloadTask) -> None:
        """Send push notification when a download finishes."""
        text = (
            f"✅ <b>Download Completed</b>\n"
            f"📄 <code>{html.escape(task.short_name)}</code>\n"
            f"📦 <b>Size:</b> {format_bytes(task.total_length)}\n"
            f"📁 <code>{html.escape(task.file_path or task.dir_path)}</code>"
        )
        await self._send_message_safe(chat_id, text)

    async def notify_failed(self, chat_id: int, task: DownloadTask) -> None:
        """Send push notification when a download errors out."""
        reason = html.escape(task.error_message or f"Error code {task.error_code or 'unknown'}")
        text = (
            f"❌ <b>Download Failed</b>\n"
            f"📄 <code>{html.escape(task.short_name)}</code>\n"
            f"⚠️ <b>Reason:</b> <code>{reason}</code>\n"
            f"💡 Use <b>Update Link</b> on the status card to swap the URL and resume."
        )
        await self._send_message_safe(chat_id, text)

    async def notify_stalled(
        self,
        chat_id: int,
        task: DownloadTask,
        stalled_seconds: int,
    ) -> None:
        """Send push notification when an active download stalls."""
        text = (
            f"⚠️ <b>Download Stalled ({stalled_seconds}s at 0 B/s)</b>\n"
            f"📄 <code>{html.escape(task.short_name)}</code>\n"
            f"📊 <b>Progress:</b> {task.progress_percent:.1f}% "
            f"({format_bytes(task.completed_length)} / {format_bytes(task.total_length)})\n"
            f"💡 Tap <b>Update Link</b> or <b>Pause</b> on the card if the link expired."
        )
        await self._send_message_safe(chat_id, text)

    async def _send_message_safe(self, chat_id: int, text: str) -> None:
        try:
            await self._bot.send_message(
                chat_id=chat_id,
                text=text,
                parse_mode=ParseMode.HTML,
            )
        except TelegramError as exc:
            logger.warning("Failed to send notification to chat %s: %s", chat_id, exc)

"""Telegram slash-command handlers (/start, /status, /list, /pauseall, etc.)."""

from __future__ import annotations

import asyncio
import html
import logging
import sys
from typing import TYPE_CHECKING

from telegram import Update
from telegram.constants import ParseMode
from telegram.ext import Application, CommandHandler, ContextTypes

from bot.ui.keyboards import build_task_keyboard
from bot.ui.renderer import render_status_overview, render_task_card
from config.settings import PROJECT_ROOT
from core.exceptions import DownloadManagerError
from core.link_resolver import LinkResolver

if TYPE_CHECKING:
    from bot.app import BotContext


logger = logging.getLogger(__name__)


def _ctx(context: ContextTypes.DEFAULT_TYPE) -> BotContext:
    return context.application.bot_data["ctx"]


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Show welcome instructions and command overview."""
    if not update.effective_message:
        return
    help_text = (
        "🤖 <b>Remote Download Manager Ready</b>\n\n"
        "Send any direct download URL (HTTP/HTTPS/FTP/Magnet/Google Drive) or a "
        "<code>.txt</code> file containing links to start downloading.\n\n"
        "<b>Commands:</b>\n"
        "• /status — Engine health, speeds, and Android storage free space\n"
        "• /list — Show all tasks and attach live cards\n"
        "• /gdownload — Download a public Google Drive file link or ID\n"
        "• /pauseall — Pause all active downloads\n"
        "• /resumeall — Resume all paused downloads\n"
        "• /clean — Clear stopped/completed history from aria2 memory\n"
        "• /update — Pull latest code via git, upgrade dependencies, and restart\n"
        "• /cancel_prompt — Cancel a pending Update Link prompt\n"
        "• /help — Show this help message"
    )
    await update.effective_message.reply_text(help_text, parse_mode=ParseMode.HTML)


async def cmd_status(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Report aria2 version, global speeds, queue counts, and free storage."""
    if not update.effective_message:
        return
    app_ctx = _ctx(context)
    try:
        version = await app_ctx.service.check_health()
        tasks, stats = await app_ctx.service.list_tasks()
        overview = render_status_overview(
            aria2_version=version,
            stats=stats,
            tasks=tasks,
            download_dir=app_ctx.settings.download_dir,
        )
        await update.effective_message.reply_text(overview, parse_mode=ParseMode.HTML)
    except DownloadManagerError as exc:
        await update.effective_message.reply_text(
            f"❌ Engine unreachable: <code>{html.escape(str(exc))}</code>",
            parse_mode=ParseMode.HTML,
        )


async def cmd_list(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """List open tasks and spawn live cards for any untracked active/paused tasks."""
    if not update.effective_message or not update.effective_chat:
        return
    app_ctx = _ctx(context)
    try:
        tasks, _ = await app_ctx.service.list_tasks(stopped_limit=10)
    except DownloadManagerError as exc:
        await update.effective_message.reply_text(
            f"❌ Failed to list tasks: <code>{html.escape(str(exc))}</code>",
            parse_mode=ParseMode.HTML,
        )
        return

    open_tasks = [t for t in tasks if not t.is_terminal]
    if not open_tasks:
        await update.effective_message.reply_text("📭 No active, queued, or paused downloads.")
        return

    for task in open_tasks:
        text, content_hash = render_task_card(task)
        sent = await update.effective_message.reply_text(
            text,
            parse_mode=ParseMode.HTML,
            reply_markup=build_task_keyboard(task),
        )
        app_ctx.store.upsert_card(
            gid=task.gid,
            chat_id=update.effective_chat.id,
            message_id=sent.message_id,
            status=task.status.value,
            completed_bytes=task.completed_length,
            rendered_hash=content_hash,
        )
    app_ctx.poller.wake()


async def cmd_pauseall(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Pause all active and waiting downloads."""
    if not update.effective_message:
        return
    app_ctx = _ctx(context)
    try:
        await app_ctx.service.pause_all()
        app_ctx.poller.wake()
        await update.effective_message.reply_text("⏸ All active downloads paused.")
    except DownloadManagerError as exc:
        await update.effective_message.reply_text(f"❌ Error: {exc}")


async def cmd_resumeall(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Resume all paused downloads."""
    if not update.effective_message:
        return
    app_ctx = _ctx(context)
    try:
        await app_ctx.service.resume_all()
        app_ctx.poller.wake()
        await update.effective_message.reply_text("▶ All paused downloads resumed.")
    except DownloadManagerError as exc:
        await update.effective_message.reply_text(f"❌ Error: {exc}")


async def cmd_clean(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Purge stopped/completed download records from aria2 memory."""
    if not update.effective_message:
        return
    app_ctx = _ctx(context)
    try:
        await app_ctx.service.purge_stopped()
        await update.effective_message.reply_text("🧹 Cleared stopped download history.")
    except DownloadManagerError as exc:
        await update.effective_message.reply_text(f"❌ Error: {exc}")


async def cmd_cancel_prompt(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Cancel an active conversational prompt (such as Update Link)."""
    if not update.effective_message or not update.effective_user:
        return
    app_ctx = _ctx(context)
    pending = app_ctx.store.get_pending_action(update.effective_user.id)
    if pending is None:
        await update.effective_message.reply_text("No pending action to cancel.")
        return
    app_ctx.store.clear_pending_action(update.effective_user.id)
    await update.effective_message.reply_text("❎ Cancelled pending link update.")


async def _run_cmd(cwd: str, *args: str) -> tuple[int, str]:
    """Run a local subprocess asynchronously and return (returncode, combined_output)."""
    proc = await asyncio.create_subprocess_exec(
        *args,
        cwd=cwd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    stdout, _ = await proc.communicate()
    output = stdout.decode("utf-8", errors="replace").strip()
    return int(proc.returncode or 0), output


async def cmd_update(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Pull latest code via git, upgrade dependencies, and restart cleanly."""
    if not update.effective_message:
        return

    if not (PROJECT_ROOT / ".git").exists():
        await update.effective_message.reply_text(
            "ℹ️ This installation is not a git repository yet.\n"
            "Use <code>./scripts/update.sh --no-git</code> in Termux after copying new files, "
            "or link a git remote to enable one-tap <code>/update</code>.",
            parse_mode=ParseMode.HTML,
        )
        return

    status_msg = await update.effective_message.reply_text("⏳ Checking for updates...")
    rc, pull_out = await _run_cmd(str(PROJECT_ROOT), "git", "pull", "--ff-only")
    if rc != 0:
        await status_msg.edit_text(
            f"❌ <code>git pull</code> failed:\n<pre>{html.escape(pull_out[-1500:])}</pre>",
            parse_mode=ParseMode.HTML,
        )
        return

    if "already up to date" in pull_out.lower():
        await status_msg.edit_text("✅ Already up to date.")
        return

    await status_msg.edit_text("📦 Updating Python dependencies...")
    pip_rc, pip_out = await _run_cmd(
        str(PROJECT_ROOT),
        sys.executable,
        "-m",
        "pip",
        "install",
        "--upgrade",
        "-e",
        str(PROJECT_ROOT),
    )
    if pip_rc != 0:
        await status_msg.edit_text(
            f"❌ Dependency upgrade failed:\n<pre>{html.escape(pip_out[-1500:])}</pre>",
            parse_mode=ParseMode.HTML,
        )
        return

    summary = html.escape(pull_out[-800:]) if pull_out else "Updated."
    await status_msg.edit_text(
        f"✅ Update applied!\n<pre>{summary}</pre>\n🔄 Restarting bot now...",
        parse_mode=ParseMode.HTML,
    )
    app_ctx = _ctx(context)
    app_ctx.restart_requested = True
    context.application.stop_running()


async def cmd_gdownload(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Queue a public Google Drive file link (or bare Drive ID) for download."""
    message = update.effective_message
    chat = update.effective_chat
    if not message or not chat:
        return

    raw_args = " ".join(context.args or []).strip()
    if not raw_args:
        await message.reply_text(
            "📥 <b>Google Drive Download (Public File)</b>\n\n"
            "Usage: <code>/gdownload &lt;google_drive_link_or_id&gt; [| custom_name]</code>\n\n"
            "Example:\n<code>/gdownload https://drive.google.com/file/d/1AbCdEf.../view?usp=sharing</code>",
            parse_mode=ParseMode.HTML,
        )
        return

    parts = [p.strip() for p in raw_args.split("|", 1)]
    raw_input = parts[0]
    custom_name = parts[1] if len(parts) > 1 and parts[1] else None

    app_ctx = _ctx(context)
    try:
        normalized_url = LinkResolver.normalize_google_drive_input(raw_input)
        task = await app_ctx.service.queue_download(
            normalized_url,
            custom_filename=custom_name,
            engine="gdown",
        )
    except DownloadManagerError as exc:
        await message.reply_text(
            f"❌ Google Drive download failed: <code>{html.escape(str(exc))}</code>",
            parse_mode=ParseMode.HTML,
        )
        return

    text, content_hash = render_task_card(task)
    sent = await message.reply_text(
        text,
        parse_mode=ParseMode.HTML,
        reply_markup=build_task_keyboard(task),
    )
    app_ctx.store.upsert_card(
        gid=task.gid,
        chat_id=chat.id,
        message_id=sent.message_id,
        status=task.status.value,
        completed_bytes=task.completed_length,
        rendered_hash=content_hash,
    )
    app_ctx.poller.wake()


def register_command_handlers(app: Application) -> None:
    """Register all slash command handlers on the Telegram application."""
    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("help", cmd_start))
    app.add_handler(CommandHandler("status", cmd_status))
    app.add_handler(CommandHandler("list", cmd_list))
    app.add_handler(CommandHandler("gdownload", cmd_gdownload))
    app.add_handler(CommandHandler("gd", cmd_gdownload))
    app.add_handler(CommandHandler("pauseall", cmd_pauseall))
    app.add_handler(CommandHandler("resumeall", cmd_resumeall))
    app.add_handler(CommandHandler("clean", cmd_clean))
    app.add_handler(CommandHandler("update", cmd_update))
    app.add_handler(CommandHandler("cancel_prompt", cmd_cancel_prompt))

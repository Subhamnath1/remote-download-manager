"""Handlers for URL ingestion, batch .txt link files, and Update Link replies."""

from __future__ import annotations

import html
import logging
from typing import TYPE_CHECKING

from telegram import Update
from telegram.constants import ParseMode
from telegram.ext import Application, ContextTypes, MessageHandler, filters

from bot.ui.keyboards import build_task_keyboard
from bot.ui.renderer import render_task_card
from core.exceptions import DownloadManagerError
from core.link_resolver import LinkResolver

if TYPE_CHECKING:
    from bot.app import BotContext


logger = logging.getLogger(__name__)


def _ctx(context: ContextTypes.DEFAULT_TYPE) -> BotContext:
    return context.application.bot_data["ctx"]


async def handle_text_links(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Queue pasted URLs or process a pending Update Link replacement URL."""
    message = update.effective_message
    user = update.effective_user
    chat = update.effective_chat
    if not message or not user or not chat or not message.text:
        return

    app_ctx = _ctx(context)
    urls = LinkResolver.extract_urls(message.text)

    pending = app_ctx.store.get_pending_action(user.id)
    if pending and pending.action == "update_link":
        await _handle_pending_url_update(message, chat.id, user.id, pending.target_gid, urls, app_ctx)
        return

    if not urls:
        await message.reply_text(
            "🔗 Send a valid download link (HTTP/HTTPS/FTP/Magnet) or use /help."
        )
        return

    await _queue_urls(message, chat.id, urls, app_ctx)


async def handle_document_links(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Parse a small `.txt` file of URLs (one link per line) and queue each."""
    message = update.effective_message
    chat = update.effective_chat
    if not message or not chat or not message.document:
        return

    doc = message.document
    filename = (doc.file_name or "").lower()
    if not filename.endswith(".txt"):
        await message.reply_text("📄 Only `.txt` link-list files are supported right now.")
        return

    if doc.file_size and doc.file_size > 512 * 1024:
        await message.reply_text("⚠️ Link file is too large (max 512 KB).")
        return

    tg_file = await doc.get_file()
    raw_bytes = await tg_file.download_as_bytearray()
    text = raw_bytes.decode("utf-8", errors="ignore")
    urls = LinkResolver.extract_urls(text)
    if not urls:
        await message.reply_text("⚠️ No valid URLs found inside the uploaded `.txt` file.")
        return

    app_ctx = _ctx(context)
    await _queue_urls(message, chat.id, urls, app_ctx)


async def _handle_pending_url_update(
    message,
    chat_id: int,
    user_id: int,
    target_gid: str,
    urls: list[str],
    app_ctx: BotContext,
) -> None:
    """Process replacement URL for a paused/stalled/errored task."""
    if not urls:
        await message.reply_text(
            "⚠️ Please send a valid replacement URL, or send /cancel_prompt to abort."
        )
        return

    new_url = urls[0]
    status_msg = await message.reply_text("🔄 Updating download source URL...")

    try:
        result = await app_ctx.service.update_source_url(target_gid, new_url)
    except DownloadManagerError as exc:
        await status_msg.edit_text(
            f"❌ Failed to update link: <code>{html.escape(str(exc))}</code>\n"
            "Send another URL or /cancel_prompt to abort.",
            parse_mode=ParseMode.HTML,
        )
        return

    app_ctx.store.clear_pending_action(user_id)
    task = result.task

    if not result.replaced_in_place:
        rebound = app_ctx.store.rebind_gid(
            result.previous_gid,
            task.gid,
            task.status.value,
        )
        if rebound is None:
            text, content_hash = render_task_card(task)
            sent = await message.reply_text(
                text,
                parse_mode=ParseMode.HTML,
                reply_markup=build_task_keyboard(task),
            )
            app_ctx.store.upsert_card(
                gid=task.gid,
                chat_id=chat_id,
                message_id=sent.message_id,
                status=task.status.value,
                completed_bytes=task.completed_length,
                rendered_hash=content_hash,
            )

    card = app_ctx.store.get_card(task.gid)
    if card is not None:
        new_hash = await app_ctx.sink.update_card(card, task)
        if new_hash is not None:
            app_ctx.store.update_card_progress(
                task.gid,
                status=task.status.value,
                completed_bytes=task.completed_length,
                progress_ts=card.last_progress_ts,
                stall_notified=False,
                terminal_notified=False,
                rendered_hash=new_hash,
                edit_ts=card.last_edit_ts,
            )

    app_ctx.poller.wake()
    await status_msg.edit_text(
        f"✅ Source URL updated for <code>{html.escape(task.short_name)}</code> "
        f"(GID <code>{task.gid}</code>). Resuming download.",
        parse_mode=ParseMode.HTML,
    )


async def _queue_urls(
    message,
    chat_id: int,
    urls: list[str],
    app_ctx: BotContext,
) -> None:
    """Queue each URL via DownloadService and create a tracked dashboard card."""
    for url in urls:
        placeholder = await message.reply_text("⏳ Resolving & queuing link...")
        try:
            task = await app_ctx.service.queue_download(url)
        except DownloadManagerError as exc:
            await placeholder.edit_text(
                f"❌ Failed to queue URL:\n<code>{html.escape(str(exc))}</code>",
                parse_mode=ParseMode.HTML,
            )
            continue

        text, content_hash = render_task_card(task)
        await placeholder.edit_text(
            text,
            parse_mode=ParseMode.HTML,
            reply_markup=build_task_keyboard(task),
        )
        app_ctx.store.upsert_card(
            gid=task.gid,
            chat_id=chat_id,
            message_id=placeholder.message_id,
            status=task.status.value,
            completed_bytes=task.completed_length,
            rendered_hash=content_hash,
        )

    app_ctx.poller.wake()


def register_link_handlers(app: Application) -> None:
    """Register text-URL and `.txt` document ingestion handlers."""
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_text_links))
    app.add_handler(MessageHandler(filters.Document.ALL, handle_document_links))

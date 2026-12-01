"""Inline keyboard callback handlers for Pause, Resume, Cancel, and Update Link."""

from __future__ import annotations

import html
import logging
import time
from typing import TYPE_CHECKING

from telegram import Update
from telegram.constants import ParseMode
from telegram.ext import Application, CallbackQueryHandler, ContextTypes

from bot.ui.keyboards import build_cancel_confirm_keyboard, build_task_keyboard
from bot.ui.renderer import render_task_card
from core.exceptions import DownloadManagerError, DownloadNotFoundError
from core.models import TaskStatus

if TYPE_CHECKING:
    from bot.app import BotContext


logger = logging.getLogger(__name__)


def _ctx(context: ContextTypes.DEFAULT_TYPE) -> BotContext:
    return context.application.bot_data["ctx"]


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Dispatch inline button callbacks formatted as `<action>:<gid>`."""
    query = update.callback_query
    user = update.effective_user
    if not query or not query.data or not user:
        return

    if ":" not in query.data:
        await query.answer("Invalid action.")
        return

    action, gid = query.data.split(":", 1)
    app_ctx = _ctx(context)

    try:
        if action == "pause":
            task = await app_ctx.service.pause(gid)
            await query.answer("Paused")
            await _refresh_card_message(query, task, app_ctx)

        elif action == "resume":
            task = await app_ctx.service.resume(gid)
            await query.answer("Resumed")
            await _refresh_card_message(query, task, app_ctx)
            app_ctx.poller.wake()

        elif action == "refresh":
            task = await app_ctx.service.get_task(gid)
            await query.answer("Refreshed")
            await _refresh_card_message(query, task, app_ctx)

        elif action == "updatelink":
            task = await app_ctx.service.get_task(gid)
            prompt = await query.message.reply_text(
                f"🔗 Send the new replacement URL for:\n"
                f"<code>{html.escape(task.short_name)}</code> (GID <code>{gid}</code>)\n\n"
                "Send /cancel_prompt to abort.",
                parse_mode=ParseMode.HTML,
            )
            app_ctx.store.set_pending_action(
                user_id=user.id,
                action="update_link",
                target_gid=gid,
                prompt_message_id=prompt.message_id,
            )
            await query.answer("Waiting for new URL...")

        elif action == "cancel_ask":
            await query.answer()
            await query.edit_message_reply_markup(
                reply_markup=build_cancel_confirm_keyboard(gid)
            )

        elif action == "cancel_abort":
            task = await app_ctx.service.get_task(gid)
            await query.answer("Kept download")
            await query.edit_message_reply_markup(
                reply_markup=build_task_keyboard(task)
            )

        elif action in {"cancel_keep", "cancel_del"}:
            delete_partial = action == "cancel_del"
            await app_ctx.service.cancel(gid, delete_partial=delete_partial)
            label = "🗑 <b>Cancelled &amp; Deleted Partial Data</b>" if delete_partial else "🛑 <b>Cancelled (Partial Data Kept)</b>"
            await query.answer("Cancelled")
            await query.edit_message_text(
                f"{label}\n🆔 <code>{html.escape(gid)}</code>",
                parse_mode=ParseMode.HTML,
                reply_markup=None,
            )
            card = app_ctx.store.get_card(gid)
            if card:
                app_ctx.store.update_card_progress(
                    gid,
                    status=TaskStatus.REMOVED.value,
                    completed_bytes=card.last_completed_bytes,
                    progress_ts=card.last_progress_ts,
                    stall_notified=card.stall_notified,
                    terminal_notified=True,
                )

        else:
            await query.answer("Unknown action.")

    except DownloadNotFoundError:
        await query.answer("Task is no longer in aria2.", show_alert=True)
        card = app_ctx.store.get_card(gid)
        if card:
            app_ctx.store.update_card_progress(
                gid,
                status=TaskStatus.REMOVED.value,
                completed_bytes=card.last_completed_bytes,
                progress_ts=card.last_progress_ts,
                stall_notified=card.stall_notified,
                terminal_notified=True,
            )
    except DownloadManagerError as exc:
        await query.answer(f"Error: {str(exc)[:150]}", show_alert=True)


async def _refresh_card_message(query, task, app_ctx: BotContext) -> None:
    """Update the card message immediately after a user button action."""
    text, new_hash = render_task_card(task)
    card = app_ctx.store.get_card(task.gid)
    if card and card.last_rendered_hash == new_hash:
        return

    try:
        await query.edit_message_text(
            text=text,
            parse_mode=ParseMode.HTML,
            reply_markup=build_task_keyboard(task),
        )
    except Exception as exc:
        logger.debug("Card edit skipped during callback: %s", exc)
        return

    if card:
        app_ctx.store.update_card_progress(
            task.gid,
            status=task.status.value,
            completed_bytes=task.completed_length,
            progress_ts=time.time(),
            stall_notified=False,
            terminal_notified=task.is_terminal,
            rendered_hash=new_hash,
            edit_ts=time.time(),
        )


def register_callback_handlers(app: Application) -> None:
    """Register inline button callback router."""
    app.add_handler(CallbackQueryHandler(handle_callback))

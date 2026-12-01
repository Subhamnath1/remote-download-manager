"""Strict single-user access control middleware for Telegram updates."""

from __future__ import annotations

import logging
from typing import Callable

from telegram import Update
from telegram.ext import ApplicationHandlerStop, ContextTypes


logger = logging.getLogger(__name__)


def make_auth_middleware(
    authorized_user_id: int,
) -> Callable[[Update, ContextTypes.DEFAULT_TYPE], object]:
    """Create a global update guard allowing only a single Telegram user ID."""

    async def auth_guard(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        user = update.effective_user
        if user is None or user.id != authorized_user_id:
            uid = user.id if user else "unknown"
            uname = user.username if user and user.username else "no-username"
            logger.warning(
                "Blocked unauthorized Telegram update from user_id=%s (@%s)",
                uid,
                uname,
            )
            if update.callback_query is not None:
                try:
                    await update.callback_query.answer(
                        "Unauthorized.",
                        show_alert=True,
                    )
                except Exception:
                    pass
            raise ApplicationHandlerStop

    return auth_guard

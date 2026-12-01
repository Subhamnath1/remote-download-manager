"""Telegram handler registration subpackage."""

from bot.handlers.callbacks import register_callback_handlers
from bot.handlers.commands import register_command_handlers
from bot.handlers.links import register_link_handlers
from bot.handlers.tools import register_tool_handlers

__all__ = [
    "register_callback_handlers",
    "register_command_handlers",
    "register_link_handlers",
    "register_tool_handlers",
]

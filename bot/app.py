"""Telegram Application factory, dependency wiring, and lifecycle hooks."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass

from telegram import BotCommand, MenuButtonCommands, Update
from telegram.ext import Application, TypeHandler

from bot.handlers import (
    register_callback_handlers,
    register_command_handlers,
    register_link_handlers,
    register_tool_handlers,
)
from bot.middleware import make_auth_middleware
from bot.ui.renderer import TelegramNotificationSink
from config.settings import Settings, configure_logging, load_settings
from core.download_service import DownloadService
from core.exceptions import RPCConnectionError
from core.link_resolver import LinkResolver
from core.rpc_client import Aria2RPCClient
from monitors.poller import DownloadPoller
from state.store import StateStore


logger = logging.getLogger(__name__)


@dataclass(slots=True)
class BotContext:
    """Shared dependency container attached to `application.bot_data['ctx']`."""

    settings: Settings
    rpc: Aria2RPCClient
    service: DownloadService
    store: StateStore
    sink: TelegramNotificationSink
    poller: DownloadPoller
    stop_event: asyncio.Event
    poller_task: asyncio.Task[None] | None = None
    restart_requested: bool = False


async def _wait_for_aria2(service: DownloadService, attempts: int = 10) -> str | None:
    """Retry RPC health check briefly while aria2c finishes booting."""
    for attempt in range(1, attempts + 1):
        try:
            return await service.check_health()
        except RPCConnectionError:
            if attempt == attempts:
                return None
            await asyncio.sleep(1.0)
    return None


async def _post_init(application: Application) -> None:
    """Start background poller, register command menu button, and verify aria2c."""
    ctx: BotContext = application.bot_data["ctx"]
    try:
        await application.bot.set_my_commands(
            [
                BotCommand("start", "Welcome & overview"),
                BotCommand("status", "Engine speed & storage free"),
                BotCommand("list", "Active & paused download cards"),
                BotCommand("gdownload", "Download public Google Drive link"),
                BotCommand("wifi", "Current Wi-Fi signal & SSID"),
                BotCommand("wifiscan", "Scan nearby Wi-Fi networks"),
                BotCommand("speedtest", "Run live download/upload speedtest"),
                BotCommand("ip", "Public IP, LAN IPs & SSH status"),
                BotCommand("probe", "Check link size & resume support"),
                BotCommand("storage", "Disk usage & download folder"),
                BotCommand("largest", "Find largest files to delete"),
                BotCommand("sysinfo", "CPU load, RAM & uptime"),
                BotCommand("battery", "Battery %, temp & charging state"),
                BotCommand("screenshot", "Capture live screen of device"),
                BotCommand("sh", "Run command in Termux shell"),
                BotCommand("logs", "Tail bot/aria2 logs"),
                BotCommand("pauseall", "Pause all downloads"),
                BotCommand("resumeall", "Resume all paused downloads"),
                BotCommand("clean", "Purge stopped history"),
                BotCommand("update", "Pull git updates & restart"),
            ]
        )
        await application.bot.set_chat_menu_button(menu_button=MenuButtonCommands())
    except Exception as exc:
        logger.warning("Failed to register Telegram command menu: %s", exc)

    version = await _wait_for_aria2(ctx.service)
    if version:
        logger.info("Connected to aria2c v%s at %s", version, ctx.settings.aria2_rpc_url)
    else:
        logger.warning(
            "aria2c RPC not reachable yet at %s; poller will keep retrying.",
            ctx.settings.aria2_rpc_url,
        )

    ctx.poller_task = asyncio.create_task(
        ctx.poller.run_forever(ctx.stop_event),
        name="aria2-poller",
    )


async def _post_shutdown(application: Application) -> None:
    """Gracefully stop background tasks, persist aria2 session, and close resources."""
    ctx: BotContext = application.bot_data["ctx"]
    logger.info("Shutting down bot and saving state...")
    ctx.stop_event.set()
    ctx.poller.wake()

    if ctx.poller_task is not None:
        try:
            await asyncio.wait_for(ctx.poller_task, timeout=10.0)
        except asyncio.TimeoutError:
            ctx.poller_task.cancel()

    await ctx.service.safe_save_session()
    await ctx.rpc.aclose()
    ctx.store.close()
    logger.info("Shutdown complete.")


def build_application(settings: Settings) -> Application:
    """Assemble the Telegram Application with security guard, handlers, and monitors."""
    settings.ensure_directories()

    application = (
        Application.builder()
        .token(settings.telegram_bot_token)
        .post_init(_post_init)
        .post_shutdown(_post_shutdown)
        .build()
    )

    rpc = Aria2RPCClient(
        rpc_url=settings.aria2_rpc_url,
        secret=settings.aria2_rpc_secret,
    )
    service = DownloadService(
        rpc=rpc,
        download_dir=settings.download_dir,
        link_resolver=LinkResolver(),
    )
    store = StateStore(settings.state_db_path)
    sink = TelegramNotificationSink(application.bot)
    poller = DownloadPoller(
        download_service=service,
        state_store=store,
        sink=sink,
        poll_interval_active=settings.poll_interval_active,
        poll_interval_idle=settings.poll_interval_idle,
        stall_timeout_seconds=settings.stall_timeout_seconds,
        min_edit_interval=settings.telegram_edit_min_interval,
    )

    application.bot_data["ctx"] = BotContext(
        settings=settings,
        rpc=rpc,
        service=service,
        store=store,
        sink=sink,
        poller=poller,
        stop_event=asyncio.Event(),
    )

    # Group -1 firewall runs before every other handler
    application.add_handler(
        TypeHandler(Update, make_auth_middleware(settings.authorized_user_id)),
        group=-1,
    )
    register_command_handlers(application)
    register_tool_handlers(application)
    register_callback_handlers(application)
    register_link_handlers(application)

    return application


def _ensure_event_loop() -> None:
    """Ensure a current asyncio event loop exists on MainThread (required in Python 3.14+)."""
    try:
        asyncio.get_event_loop()
    except RuntimeError:
        asyncio.set_event_loop(asyncio.new_event_loop())


def run_bot() -> int:
    """Load settings, configure logging, and run the Telegram polling loop."""
    settings = load_settings()
    configure_logging(settings.log_dir, level=settings.log_level)
    logger.info("Starting remote-download-manager for authorized user %s", settings.authorized_user_id)
    _ensure_event_loop()
    app = build_application(settings)
    app.run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=False)
    ctx: BotContext = app.bot_data["ctx"]
    return 42 if ctx.restart_requested else 0

"""Standalone bot handlers exposing Wi-Fi, speedtest, storage, and device tools."""

from __future__ import annotations

import html
from pathlib import Path
from typing import TYPE_CHECKING

from telegram import Update
from telegram.constants import ParseMode
from telegram.ext import Application, CommandHandler, ContextTypes

from bot.ui.renderer import format_bytes
from core.device_tools import DeviceTools

if TYPE_CHECKING:
    from bot.app import BotContext


def _tools(context: ContextTypes.DEFAULT_TYPE) -> DeviceTools:
    ctx: BotContext = context.application.bot_data["ctx"]
    return DeviceTools(ctx.settings)


async def cmd_wifi(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = await _tools(context).get_wifi_info()
    await update.effective_message.reply_text(
        f"📶 <b>Wi-Fi:</b> <code>{html.escape(str(d))}</code>",
        parse_mode=ParseMode.HTML,
    )


async def cmd_wifiscan(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = await _tools(context).scan_wifi()
    nets = d.get("networks", []) if d.get("ok") else []
    lines = ["📡 <b>Nearby Wi-Fi:</b>"] + [
        f"• <b>{html.escape(str(n.get('ssid')))}</b> ({n.get('rssi', n.get('signal', ''))})"
        for n in nets[:12]
    ]
    await update.effective_message.reply_text(
        "\n".join(lines) if d.get("ok") else f"❌ {d.get('error')}",
        parse_mode=ParseMode.HTML,
    )


async def cmd_speedtest(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    msg = await update.effective_message.reply_text("⚡ Running speedtest...")
    d = await _tools(context).run_speedtest()
    await msg.edit_text(
        f"⚡ <b>Speedtest</b>\n• Down: <code>{d['download_mbps']} Mbps</code>\n"
        f"• Up: <code>{d['upload_mbps']} Mbps</code>\n• Ping: <code>{d['ping_ms']} ms</code>",
        parse_mode=ParseMode.HTML,
    )


async def cmd_ip(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = await _tools(context).get_ip_info()
    await update.effective_message.reply_text(
        f"🌐 <b>Public IP:</b> <code>{d['public_ip']}</code>\n"
        f"• <b>LAN IPs:</b> <code>{', '.join(d['local_ips']) or 'none'}</code>\n"
        f"• <b>SSH:</b> {'🟢 Running' if d['sshd_running'] else '🔴 Stopped'}",
        parse_mode=ParseMode.HTML,
    )


async def cmd_probe(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not context.args:
        if update.effective_message:
            await update.effective_message.reply_text("Usage: /probe <url>")
        return
    d = await _tools(context).probe_url(context.args[0])
    await update.effective_message.reply_text(
        f"🔎 <b>HTTP {d.get('status_code')}</b> | Size: {format_bytes(int(d.get('content_length', 0)))} | "
        f"Ranges: <code>{d.get('accept_ranges')}</code>"
        if d.get("ok")
        else f"❌ {d.get('error')}",
        parse_mode=ParseMode.HTML,
    )


async def cmd_storage(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = _tools(context).get_storage_summary()
    await update.effective_message.reply_text(
        f"💾 <b>Storage:</b> {format_bytes(d['free_bytes'])} free / {format_bytes(d['total_bytes'])}\n"
        f"• <b>Files:</b> {d['managed_files']} ({format_bytes(d['managed_bytes'])})",
        parse_mode=ParseMode.HTML,
    )


async def cmd_largest(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = _tools(context).find_largest_files()
    items = d.get("items", [])
    text = "\n".join(
        [f"• <code>{html.escape(i['rel_path'])}</code> ({format_bytes(i['size'])})" for i in items]
    ) or "Empty."
    await update.effective_message.reply_text(f"🔥 <b>Largest Files</b>\n{text}", parse_mode=ParseMode.HTML)


async def cmd_sysinfo(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = _tools(context).get_sysinfo()
    await update.effective_message.reply_text(
        f"🧠 <b>{html.escape(d['os'])}</b> | Python {d['python']} | Load: {d['load_avg']}",
        parse_mode=ParseMode.HTML,
    )


async def cmd_battery(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    d = await _tools(context).get_battery_status()
    await update.effective_message.reply_text(
        f"🔋 {d.get('percentage')}% ({d.get('status')})" if d.get("ok") else f"❌ {d.get('error')}"
    )


async def cmd_logs(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    kind = context.args[0] if context.args else "bot"
    d = _tools(context).tail_log(kind=kind)
    await update.effective_message.reply_text(
        f"<pre>{html.escape(d['content'])}</pre>" if d.get("ok") else f"❌ {d.get('error')}",
        parse_mode=ParseMode.HTML,
    )


async def cmd_screenshot(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message:
        return
    status = await update.effective_message.reply_text("📸 Capturing screenshot...")
    d = await _tools(context).capture_screenshot()
    if not d.get("ok"):
        await status.edit_text(
            f"❌ <b>Screenshot Failed</b>\n<code>{html.escape(str(d.get('error', 'Unknown')))}</code>",
            parse_mode=ParseMode.HTML,
        )
        return
    img_path = Path(str(d["path"]))
    try:
        with img_path.open("rb") as fh:
            await update.effective_message.reply_photo(photo=fh, caption=f"📸 Backend: {d.get('backend')}")
        await status.delete()
    finally:
        img_path.unlink(missing_ok=True)


def register_tool_handlers(app: Application) -> None:
    """Register device, Wi-Fi, network, and storage commands on the local bot."""
    app.add_handler(CommandHandler("wifi", cmd_wifi))
    app.add_handler(CommandHandler("wifiscan", cmd_wifiscan))
    app.add_handler(CommandHandler("speedtest", cmd_speedtest))
    app.add_handler(CommandHandler("ip", cmd_ip))
    app.add_handler(CommandHandler("probe", cmd_probe))
    app.add_handler(CommandHandler("storage", cmd_storage))
    app.add_handler(CommandHandler("largest", cmd_largest))
    app.add_handler(CommandHandler("sysinfo", cmd_sysinfo))
    app.add_handler(CommandHandler("battery", cmd_battery))
    app.add_handler(CommandHandler("screenshot", cmd_screenshot))
    app.add_handler(CommandHandler("logs", cmd_logs))

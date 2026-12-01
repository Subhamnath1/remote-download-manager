"""Unit tests for single-user Telegram auth middleware and UI rendering."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from telegram.ext import ApplicationHandlerStop

from bot.app import _ensure_event_loop
from bot.handlers.commands import cmd_update
from bot.middleware import make_auth_middleware
from bot.ui.keyboards import build_task_keyboard
from bot.ui.renderer import format_bytes, format_progress_bar, render_task_card
from core.models import DownloadTask, TaskStatus


async def test_auth_middleware_blocks_unauthorized_user() -> None:
    guard = make_auth_middleware(authorized_user_id=1001)

    allowed_update = SimpleNamespace(effective_user=SimpleNamespace(id=1001, username="owner"), callback_query=None)
    await guard(allowed_update, None)  # type: ignore[arg-type]

    blocked_update = SimpleNamespace(effective_user=SimpleNamespace(id=9999, username="intruder"), callback_query=None)
    with pytest.raises(ApplicationHandlerStop):
        await guard(blocked_update, None)  # type: ignore[arg-type]


def test_renderer_and_keyboards_per_status() -> None:
    active_task = DownloadTask(
        gid="abc123",
        status=TaskStatus.ACTIVE,
        filename="file<1>&test.zip",
        total_length=1024 * 1024 * 100,
        completed_length=1024 * 1024 * 50,
        download_speed=1024 * 1024 * 5,
        upload_speed=0,
        connections=8,
        num_seeders=0,
        dir_path="/downloads",
        file_path="/downloads/file<1>&test.zip",
    )
    text, content_hash = render_task_card(active_task)
    assert "file&lt;1&gt;&amp;test.zip" in text
    assert "50.0%" in text
    assert "5.00 MB/s" in text
    assert len(content_hash) == 16

    active_kb = build_task_keyboard(active_task)
    assert active_kb is not None
    assert active_kb.inline_keyboard[0][0].callback_data == "pause:abc123"

    done_task = DownloadTask(
        gid="abc123",
        status=TaskStatus.COMPLETE,
        filename="done.zip",
        total_length=1024,
        completed_length=1024,
        download_speed=0,
        upload_speed=0,
        connections=0,
        num_seeders=0,
        dir_path="/downloads",
        file_path="/downloads/done.zip",
    )
    assert build_task_keyboard(done_task) is None
    assert format_bytes(1024 * 1024) == "1.00 MB"
    assert format_progress_bar(50.0, width=10) == "[█████░░░░░]  50.0%"


async def test_cmd_update_triggers_restart_on_changes(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / ".git").mkdir()
    monkeypatch.setattr("bot.handlers.commands.PROJECT_ROOT", tmp_path)

    async def fake_run_cmd(cwd: str, *args: str):
        if args[:2] == ("git", "pull"):
            return 0, "Updating a1b2c3..d4e5f6\n 1 file changed"
        return 0, "Successfully installed remote-download-manager"

    monkeypatch.setattr("bot.handlers.commands._run_cmd", fake_run_cmd)

    status_msg = SimpleNamespace(edit_text=AsyncMock())
    message = SimpleNamespace(reply_text=AsyncMock(return_value=status_msg))
    app_ctx = SimpleNamespace(restart_requested=False)
    application = SimpleNamespace(bot_data={"ctx": app_ctx}, stop_running=MagicMock())
    update = SimpleNamespace(effective_message=message)
    context = SimpleNamespace(application=application)

    await cmd_update(update, context)  # type: ignore[arg-type]
    assert app_ctx.restart_requested is True
    application.stop_running.assert_called_once()


def test_ensure_event_loop_creates_loop_when_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    import asyncio

    created: list[asyncio.AbstractEventLoop] = []
    orig_new_loop = asyncio.new_event_loop
    fake_loop = orig_new_loop()
    try:
        def fake_get_loop():
            raise RuntimeError("There is no current event loop in thread 'MainThread'.")

        monkeypatch.setattr(asyncio, "get_event_loop", fake_get_loop)
        monkeypatch.setattr(asyncio, "new_event_loop", lambda: fake_loop)
        monkeypatch.setattr(asyncio, "set_event_loop", lambda lp: created.append(lp))

        _ensure_event_loop()
        assert created == [fake_loop]
    finally:
        fake_loop.close()



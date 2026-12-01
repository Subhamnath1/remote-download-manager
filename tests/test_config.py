"""Unit tests for configuration validation and path resolution."""

from __future__ import annotations

from pathlib import Path

import pytest

from config.settings import ConfigError, load_settings


def test_load_settings_valid(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                "TELEGRAM_BOT_TOKEN=123456:ABCDEF",
                "AUTHORIZED_USER_ID=987654321",
                "ARIA2_RPC_SECRET=supersecret123",
                "DOWNLOAD_DIR=./dl",
                "SESSION_FILE=./data/aria2.session",
                "STATE_DB_PATH=./data/state.db",
                "LOG_DIR=./logs",
            ]
        ),
        encoding="utf-8",
    )
    for var in (
        "TELEGRAM_BOT_TOKEN",
        "AUTHORIZED_USER_ID",
        "ARIA2_RPC_SECRET",
        "DOWNLOAD_DIR",
        "SESSION_FILE",
        "STATE_DB_PATH",
        "LOG_DIR",
    ):
        monkeypatch.delenv(var, raising=False)

    settings = load_settings(env_file=env_file, base_dir=tmp_path)
    assert settings.authorized_user_id == 987654321
    assert settings.aria2_rpc_secret == "supersecret123"
    assert settings.download_dir == (tmp_path / "dl").resolve()

    settings.ensure_directories()
    assert settings.download_dir.is_dir()
    assert settings.session_file.is_file()
    assert settings.log_dir.is_dir()


def test_load_settings_rejects_zero_user_id(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "TELEGRAM_BOT_TOKEN=123:ABC\nAUTHORIZED_USER_ID=0\nARIA2_RPC_SECRET=secret\n",
        encoding="utf-8",
    )
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("AUTHORIZED_USER_ID", raising=False)
    monkeypatch.delenv("ARIA2_RPC_SECRET", raising=False)

    with pytest.raises(ConfigError, match="AUTHORIZED_USER_ID"):
        load_settings(env_file=env_file, base_dir=tmp_path)

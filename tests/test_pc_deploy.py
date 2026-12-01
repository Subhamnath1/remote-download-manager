"""Unit tests for the PC-to-Termux one-command updater."""

from __future__ import annotations

from pathlib import Path

from scripts.pc_deploy import (
    build_remote_command,
    load_deploy_config,
    should_normalize_lf,
)


def test_load_deploy_config(tmp_path: Path, monkeypatch) -> None:
    deploy_env = tmp_path / ".deploy.env"
    deploy_env.write_text(
        "TERMUX_HOST=192.168.1.50\nTERMUX_PORT=8022\nTERMUX_USER=u0_a1\nTERMUX_PASS=1234\n",
        encoding="utf-8",
    )
    for key in ("TERMUX_HOST", "TERMUX_PORT", "TERMUX_USER", "TERMUX_PASS", "TERMUX_REMOTE_DIR"):
        monkeypatch.delenv(key, raising=False)

    cfg = load_deploy_config(deploy_env)
    assert cfg["host"] == "192.168.1.50"
    assert cfg["port"] == "8022"
    assert cfg["user"] == "u0_a1"
    assert cfg["password"] == "1234"


def test_normalize_lf_and_remote_command() -> None:
    assert should_normalize_lf("start_all.sh") is True
    assert should_normalize_lf(".env") is True
    assert should_normalize_lf("main.py") is False

    cmd = build_remote_command("/home/rdm", force_setup=True, no_restart=False)
    assert "bash scripts/update.sh --no-git" in cmd
    assert "pkg install -y" in cmd

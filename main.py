"""Entrypoint for the remote headless download manager."""

from __future__ import annotations

import sys

from bot.app import run_bot
from config.settings import ConfigError


def main() -> int:
    """Launch the Telegram bot and background aria2 monitor."""
    try:
        return run_bot()
    except ConfigError as exc:
        print(f"[CONFIG ERROR] {exc}", file=sys.stderr)
        print(
            "Please configure .env (including AUTHORIZED_USER_ID and TELEGRAM_BOT_TOKEN) before starting.",
            file=sys.stderr,
        )
        return 2
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())

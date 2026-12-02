"""Entrypoint for the remote headless download manager (Cloud Agent or Local Bot)."""

from __future__ import annotations

import os
import signal
import sys
from pathlib import Path

from agent.client import run_agent
from bot.app import run_bot
from config.settings import ConfigError, load_settings


def main() -> int:
    """Launch either the outbound Cloudflare DeviceAgent or the standalone local bot."""
    if hasattr(signal, "SIGHUP"):
        signal.signal(signal.SIGHUP, signal.SIG_IGN)
    try:
        settings = load_settings()
        if settings.is_cloud_agent_mode:
            rc = run_agent(settings)
            if rc == 42:
                # Re-exec in-place so PID stays alive under Android/Termux without dead-process gaps
                sys.stdout.flush()
                sys.stderr.flush()
                os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]])
            return rc
        return run_bot()
    except ConfigError as exc:
        print(f"[CONFIG ERROR] {exc}", file=sys.stderr)
        print(
            "Please configure .env (either CLOUDFLARE_HUB_WS_URL+DEVICE_AUTH_TOKEN or TELEGRAM_BOT_TOKEN+AUTHORIZED_USER_ID).",
            file=sys.stderr,
        )
        return 2
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())

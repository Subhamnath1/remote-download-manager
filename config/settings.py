"""Typed configuration loader and runtime path manager."""

from __future__ import annotations

import logging
import os
import platform
import re
from dataclasses import dataclass
from logging.handlers import RotatingFileHandler
from pathlib import Path

from dotenv import dotenv_values


PROJECT_ROOT = Path(__file__).resolve().parent.parent
_SAFE_DEVICE_ID_RE = re.compile(r"[^a-zA-Z0-9_-]+")


class ConfigError(ValueError):
    """Raised when required configuration values are missing or invalid."""


def _resolve_path(raw: str, base_dir: Path) -> Path:
    """Resolve a relative or user-home path into an absolute Path."""
    expanded = Path(os.path.expanduser(raw))
    if expanded.is_absolute():
        return expanded
    return (base_dir / expanded).resolve()


def _parse_int(name: str, raw: str | None, default: int | None = None, min_val: int = 1) -> int:
    """Parse and validate an integer environment variable."""
    value_str = raw if raw is not None and raw.strip() != "" else (str(default) if default is not None else "")
    if not value_str:
        raise ConfigError(f"Missing required integer environment variable: {name}")
    try:
        value = int(value_str)
    except ValueError as exc:
        raise ConfigError(f"Environment variable {name} must be an integer, got {value_str!r}") from exc
    if value < min_val:
        raise ConfigError(f"Environment variable {name} must be >= {min_val}, got {value}")
    return value


def _parse_float(name: str, raw: str | None, default: float, min_val: float = 0.5) -> float:
    """Parse and validate a float environment variable."""
    value_str = raw if raw is not None and raw.strip() != "" else str(default)
    try:
        value = float(value_str)
    except ValueError as exc:
        raise ConfigError(f"Environment variable {name} must be a float, got {value_str!r}") from exc
    if value < min_val:
        raise ConfigError(f"Environment variable {name} must be >= {min_val}, got {value}")
    return value


@dataclass(frozen=True, slots=True)
class Settings:
    """Immutable application settings loaded from environment variables."""

    telegram_bot_token: str
    authorized_user_id: int
    aria2_rpc_url: str
    aria2_rpc_port: int
    aria2_rpc_secret: str
    download_dir: Path
    session_file: Path
    state_db_path: Path
    log_dir: Path
    poll_interval_active: float
    poll_interval_idle: float
    stall_timeout_seconds: int
    telegram_edit_min_interval: float
    max_concurrent_downloads: int
    log_level: str
    cloudflare_hub_ws_url: str | None = None
    device_auth_token: str | None = None
    device_id: str = "device-1"
    device_name: str = "Remote Device"

    @property
    def is_cloud_agent_mode(self) -> bool:
        """Return True when configured to connect outbound to Cloudflare Hub."""
        return bool(self.cloudflare_hub_ws_url)

    def ensure_directories(self) -> None:
        """Create required runtime directories and touch the aria2 session file."""
        self.download_dir.mkdir(parents=True, exist_ok=True)
        self.session_file.parent.mkdir(parents=True, exist_ok=True)
        self.state_db_path.parent.mkdir(parents=True, exist_ok=True)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        if not self.session_file.exists():
            self.session_file.touch()


def _sanitize_device_id(raw: str) -> str:
    cleaned = _SAFE_DEVICE_ID_RE.sub("-", raw.strip()).strip("-")[:20]
    return cleaned or "device-1"


def load_settings(env_file: Path | None = None, base_dir: Path = PROJECT_ROOT) -> Settings:
    """Load and validate application settings from `.env` and process environment.

    Args:
        env_file: Optional explicit path to a `.env` file.
        base_dir: Base directory used to resolve relative paths.

    Returns:
        Validated immutable Settings instance.

    Raises:
        ConfigError: If required security or connection settings are invalid.
    """
    target_env = env_file or (base_dir / ".env")
    env_map: dict[str, str] = {}
    if target_env.exists():
        for k, v in dotenv_values(target_env).items():
            if v is not None:
                env_map[k] = v
    # Process environment takes precedence over .env values (same as override=False)
    for k, v in os.environ.items():
        env_map[k] = v

    cloud_ws_url = env_map.get("CLOUDFLARE_HUB_WS_URL", "").strip() or None
    device_auth_token = env_map.get("DEVICE_AUTH_TOKEN", "").strip() or None

    token = env_map.get("TELEGRAM_BOT_TOKEN", "").strip()
    raw_user_id = env_map.get("AUTHORIZED_USER_ID")

    if cloud_ws_url:
        if not device_auth_token or device_auth_token == "replace_with_shared_device_secret":
            raise ConfigError("DEVICE_AUTH_TOKEN is required when CLOUDFLARE_HUB_WS_URL is set")
        user_id = _parse_int("AUTHORIZED_USER_ID", raw_user_id or "1", min_val=0)
    else:
        if not token or token == "replace_with_botfather_token":
            raise ConfigError("TELEGRAM_BOT_TOKEN is not configured in .env")
        user_id = _parse_int("AUTHORIZED_USER_ID", raw_user_id, min_val=1)

    rpc_secret = env_map.get("ARIA2_RPC_SECRET", "").strip()
    if not rpc_secret or rpc_secret == "replace_with_strong_random_secret":
        raise ConfigError("ARIA2_RPC_SECRET must be set to a non-empty secret token")

    rpc_port = _parse_int("ARIA2_RPC_PORT", env_map.get("ARIA2_RPC_PORT"), default=6800, min_val=1024)
    rpc_url = env_map.get("ARIA2_RPC_URL", f"http://127.0.0.1:{rpc_port}/jsonrpc").strip()

    download_dir = _resolve_path(env_map.get("DOWNLOAD_DIR", "./downloads"), base_dir)
    session_file = _resolve_path(env_map.get("SESSION_FILE", "./data/aria2.session"), base_dir)
    state_db_path = _resolve_path(env_map.get("STATE_DB_PATH", "./data/bot_state.db"), base_dir)
    log_dir = _resolve_path(env_map.get("LOG_DIR", "./logs"), base_dir)

    default_node = platform.node() or "device-1"
    device_id = _sanitize_device_id(env_map.get("DEVICE_ID", "") or default_node)
    device_name = env_map.get("DEVICE_NAME", "").strip() or default_node

    return Settings(
        telegram_bot_token=token,
        authorized_user_id=user_id,
        aria2_rpc_url=rpc_url,
        aria2_rpc_port=rpc_port,
        aria2_rpc_secret=rpc_secret,
        download_dir=download_dir,
        session_file=session_file,
        state_db_path=state_db_path,
        log_dir=log_dir,
        poll_interval_active=_parse_float("POLL_INTERVAL_ACTIVE", env_map.get("POLL_INTERVAL_ACTIVE"), default=3.0),
        poll_interval_idle=_parse_float("POLL_INTERVAL_IDLE", env_map.get("POLL_INTERVAL_IDLE"), default=15.0),
        stall_timeout_seconds=_parse_int("STALL_TIMEOUT_SECONDS", env_map.get("STALL_TIMEOUT_SECONDS"), default=120, min_val=15),
        telegram_edit_min_interval=_parse_float("TELEGRAM_EDIT_MIN_INTERVAL", env_map.get("TELEGRAM_EDIT_MIN_INTERVAL"), default=3.0),
        max_concurrent_downloads=_parse_int("MAX_CONCURRENT_DOWNLOADS", env_map.get("MAX_CONCURRENT_DOWNLOADS"), default=3, min_val=1),
        log_level=env_map.get("LOG_LEVEL", "INFO").strip().upper(),
        cloudflare_hub_ws_url=cloud_ws_url,
        device_auth_token=device_auth_token,
        device_id=device_id,
        device_name=device_name,
    )


def configure_logging(log_dir: Path, level: str = "INFO") -> None:
    """Configure rotating file and console logging for headless operation."""
    log_dir.mkdir(parents=True, exist_ok=True)
    numeric_level = getattr(logging, level.upper(), logging.INFO)

    formatter = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    root_logger = logging.getLogger()
    root_logger.setLevel(numeric_level)
    root_logger.handlers.clear()

    file_handler = RotatingFileHandler(
        log_dir / "bot.log",
        maxBytes=10 * 1024 * 1024,
        backupCount=5,
        encoding="utf-8",
    )
    file_handler.setFormatter(formatter)

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)

    root_logger.addHandler(file_handler)
    root_logger.addHandler(stream_handler)

    # Silence noisy third-party HTTP polling logs unless warning/error
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

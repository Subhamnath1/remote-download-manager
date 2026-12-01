"""Core download engine package (UI-agnostic)."""

from core.download_service import DownloadService, UpdateLinkResult
from core.exceptions import (
    DownloadManagerError,
    DownloadNotFoundError,
    InvalidLinkError,
    RPCAuthError,
    RPCConnectionError,
    RPCMethodError,
    UrlUpdateError,
)
from core.link_resolver import LinkResolver
from core.models import DownloadTask, GlobalStats, ResolvedLink, TaskStatus
from core.rpc_client import Aria2RPCClient

__all__ = [
    "Aria2RPCClient",
    "DownloadManagerError",
    "DownloadNotFoundError",
    "DownloadService",
    "DownloadTask",
    "GlobalStats",
    "InvalidLinkError",
    "LinkResolver",
    "RPCAuthError",
    "RPCConnectionError",
    "RPCMethodError",
    "ResolvedLink",
    "TaskStatus",
    "UpdateLinkResult",
    "UrlUpdateError",
]

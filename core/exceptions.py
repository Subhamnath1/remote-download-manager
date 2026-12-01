"""Domain exceptions for the core download engine."""

from __future__ import annotations


class DownloadManagerError(Exception):
    """Base exception for all download manager errors."""


class RPCConnectionError(DownloadManagerError):
    """Raised when the aria2c RPC daemon cannot be reached."""


class RPCAuthError(DownloadManagerError):
    """Raised when the aria2c RPC secret token is rejected."""


class RPCMethodError(DownloadManagerError):
    """Raised when aria2c returns a JSON-RPC error response."""

    def __init__(self, code: int, message: str) -> None:
        self.code = code
        self.message = message
        super().__init__(f"aria2 RPC error {code}: {message}")


class DownloadNotFoundError(DownloadManagerError):
    """Raised when a requested GID does not exist in aria2."""


class InvalidLinkError(DownloadManagerError):
    """Raised when a user-supplied URL is invalid or unsupported."""


class UrlUpdateError(DownloadManagerError):
    """Raised when replacing a download's source URL fails."""

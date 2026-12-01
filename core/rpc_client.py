"""Async JSON-RPC 2.0 client for communicating with the local aria2c daemon."""

from __future__ import annotations

import itertools
from typing import Any

import httpx

from core.exceptions import (
    DownloadNotFoundError,
    RPCAuthError,
    RPCConnectionError,
    RPCMethodError,
)


_DEFAULT_STATUS_KEYS: list[str] = [
    "gid",
    "status",
    "totalLength",
    "completedLength",
    "downloadSpeed",
    "uploadSpeed",
    "connections",
    "numSeeders",
    "dir",
    "files",
    "errorCode",
    "errorMessage",
    "bittorrent",
]


class Aria2RPCClient:
    """Asynchronous JSON-RPC 2.0 client for aria2c."""

    def __init__(
        self,
        rpc_url: str,
        secret: str,
        timeout_seconds: float = 10.0,
    ) -> None:
        self._rpc_url = rpc_url
        self._secret_token = f"token:{secret}"
        self._id_counter = itertools.count(1)
        self._client = httpx.AsyncClient(timeout=timeout_seconds)

    async def __aenter__(self) -> Aria2RPCClient:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        """Close the underlying HTTP connection pool."""
        await self._client.aclose()

    async def call(self, method: str, *params: Any) -> Any:
        """Invoke an aria2 JSON-RPC method with automatic secret token injection."""
        rpc_params = [self._secret_token, *params]
        payload = {
            "jsonrpc": "2.0",
            "id": str(next(self._id_counter)),
            "method": method,
            "params": rpc_params,
        }

        try:
            response = await self._client.post(self._rpc_url, json=payload)
        except httpx.RequestError as exc:
            raise RPCConnectionError(
                f"Cannot reach aria2 RPC at {self._rpc_url}: {exc}"
            ) from exc

        if response.status_code == 401:
            raise RPCAuthError("aria2 RPC rejected the secret token")

        try:
            body = response.json()
        except ValueError as exc:
            raise RPCConnectionError(
                f"Invalid JSON response from aria2 RPC (HTTP {response.status_code})"
            ) from exc

        if "error" in body and body["error"] is not None:
            err = body["error"]
            code = int(err.get("code", -1))
            message = str(err.get("message", "Unknown RPC error"))
            lowered = message.lower()
            if "unauthorized" in lowered:
                raise RPCAuthError(message)
            if "is not found" in lowered or "gid" in lowered and "not found" in lowered:
                raise DownloadNotFoundError(message)
            raise RPCMethodError(code=code, message=message)

        return body.get("result")

    async def get_version(self) -> dict[str, Any]:
        """Return aria2 version and enabled features."""
        return await self.call("aria2.getVersion")

    async def add_uri(
        self,
        uris: list[str],
        options: dict[str, Any] | None = None,
        position: int | None = None,
    ) -> str:
        """Queue one or more mirror URIs for a single download and return its GID."""
        args: list[Any] = [uris, options or {}]
        if position is not None:
            args.append(position)
        return str(await self.call("aria2.addUri", *args))

    async def pause(self, gid: str) -> str:
        """Pause an active or waiting download."""
        return str(await self.call("aria2.pause", gid))

    async def force_pause(self, gid: str) -> str:
        """Force-pause an active download without waiting for tracker/cleanup."""
        return str(await self.call("aria2.forcePause", gid))

    async def unpause(self, gid: str) -> str:
        """Resume a paused download."""
        return str(await self.call("aria2.unpause", gid))

    async def pause_all(self) -> str:
        """Pause all active and waiting downloads."""
        return str(await self.call("aria2.pauseAll"))

    async def unpause_all(self) -> str:
        """Resume all paused downloads."""
        return str(await self.call("aria2.unpauseAll"))

    async def remove(self, gid: str) -> str:
        """Remove an active, waiting, or paused download."""
        return str(await self.call("aria2.remove", gid))

    async def force_remove(self, gid: str) -> str:
        """Force-remove a download immediately."""
        return str(await self.call("aria2.forceRemove", gid))

    async def remove_download_result(self, gid: str) -> str:
        """Remove a completed/errored/removed entry from aria2 memory."""
        return str(await self.call("aria2.removeDownloadResult", gid))

    async def purge_download_result(self) -> str:
        """Clear all completed/errored/removed entries from aria2 memory."""
        return str(await self.call("aria2.purgeDownloadResult"))

    async def change_uri(
        self,
        gid: str,
        file_index: int,
        del_uris: list[str],
        add_uris: list[str],
        position: int | None = None,
    ) -> list[int]:
        """Replace URIs on an existing GID without losing partial download data."""
        args: list[Any] = [gid, file_index, del_uris, add_uris]
        if position is not None:
            args.append(position)
        return list(await self.call("aria2.changeUri", *args))

    async def tell_status(self, gid: str, keys: list[str] | None = None) -> dict[str, Any]:
        """Fetch full status metadata for a single GID."""
        return dict(await self.call("aria2.tellStatus", gid, keys or _DEFAULT_STATUS_KEYS))

    async def tell_active(self, keys: list[str] | None = None) -> list[dict[str, Any]]:
        """List currently active downloads."""
        return list(await self.call("aria2.tellActive", keys or _DEFAULT_STATUS_KEYS))

    async def tell_waiting(
        self,
        offset: int = 0,
        num: int = 100,
        keys: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        """List waiting/paused downloads."""
        return list(await self.call("aria2.tellWaiting", offset, num, keys or _DEFAULT_STATUS_KEYS))

    async def tell_stopped(
        self,
        offset: int = 0,
        num: int = 100,
        keys: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        """List recently completed, errored, or removed downloads."""
        return list(await self.call("aria2.tellStopped", offset, num, keys or _DEFAULT_STATUS_KEYS))

    async def get_global_stat(self) -> dict[str, Any]:
        """Return global speed and queue counts."""
        return dict(await self.call("aria2.getGlobalStat"))

    async def save_session(self) -> str:
        """Persist current active/waiting/paused tasks to the aria2 session file."""
        return str(await self.call("aria2.saveSession"))

    async def shutdown(self) -> str:
        """Gracefully shut down the aria2 daemon (saving session first)."""
        return str(await self.call("aria2.shutdown"))

    async def change_option(self, gid: str, options: dict[str, Any]) -> str:
        """Update per-download options dynamically (e.g., max-download-limit)."""
        return str(await self.call("aria2.changeOption", gid, options))

    async def change_global_option(self, options: dict[str, Any]) -> str:
        """Update global aria2 options dynamically (limits, concurrent count)."""
        return str(await self.call("aria2.changeGlobalOption", options))

    async def get_global_option(self) -> dict[str, Any]:
        """Fetch current global aria2 options."""
        return dict(await self.call("aria2.getGlobalOption"))

    async def change_position(self, gid: str, pos: int, how: str = "POS_SET") -> int:
        """Move a waiting download in the queue (`POS_SET`, `POS_CUR`, `POS_END`)."""
        return int(await self.call("aria2.changePosition", gid, pos, how))

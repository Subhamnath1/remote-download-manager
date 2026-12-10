"""High-level download orchestration service built on top of Aria2RPCClient."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

from core.exceptions import DownloadNotFoundError, InvalidLinkError, RPCMethodError, UrlUpdateError
from core.gdrive_runner import GDownRunner
from core.link_resolver import LinkResolver
from core.models import DownloadTask, GlobalStats, TaskStatus
from core.rpc_client import Aria2RPCClient


logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class UpdateLinkResult:
    """Result returned after replacing a task's source URL."""

    task: DownloadTask
    previous_gid: str
    replaced_in_place: bool


class DownloadService:
    """UI-agnostic business logic for managing aria2 downloads."""

    def __init__(
        self,
        rpc: Aria2RPCClient,
        download_dir: Path,
        link_resolver: LinkResolver | None = None,
        gdown_runner: GDownRunner | None = None,
    ) -> None:
        self._rpc = rpc
        self._download_dir = download_dir
        self._resolver = link_resolver or LinkResolver()
        self._gdown = gdown_runner or GDownRunner(download_dir=download_dir)

    @property
    def gdown_runner(self) -> GDownRunner:
        """Return the managed gdown runner instance."""
        return self._gdown

    async def check_health(self) -> str:
        """Verify aria2 RPC connectivity and return the aria2 version string."""
        info = await self._rpc.get_version()
        return str(info.get("version", "unknown"))

    async def queue_download(
        self,
        raw_url: str,
        custom_filename: str | None = None,
        target_dir: Path | None = None,
        engine: str | None = None,
    ) -> DownloadTask:
        """Resolve a URL, queue it in gdown or aria2, and return its DownloadTask."""
        engine_mode = (engine or "auto").strip().lower()
        candidate_url = raw_url.strip()
        if engine_mode == "gdown":
            candidate_url = LinkResolver.normalize_google_drive_input(candidate_url)
        else:
            # Also auto-normalize bare Drive IDs if someone pastes one directly
            try:
                LinkResolver.validate_url(candidate_url)
            except InvalidLinkError:
                normalized = LinkResolver.normalize_google_drive_input(candidate_url)
                if normalized != candidate_url:
                    candidate_url = normalized

        docs_export = LinkResolver.extract_google_drive_docs_export(candidate_url)
        folder_id = LinkResolver.extract_google_drive_folder_id(candidate_url)
        is_drive_file = False
        if not folder_id and not docs_export:
            is_drive_file = LinkResolver.extract_google_drive_id(candidate_url) is not None

        if engine_mode == "gdown" or (
            engine_mode != "aria2"
            and self._gdown.is_available()
            and folder_id is not None
        ):
            return await self._gdown.start_download(
                candidate_url,
                custom_filename=custom_filename,
                target_dir=target_dir,
                is_folder=folder_id is not None,
            )

        try:
            resolved = await self._resolver.resolve(candidate_url)
        except InvalidLinkError:
            if engine_mode != "aria2" and is_drive_file and self._gdown.is_available():
                return await self._gdown.start_download(
                    candidate_url,
                    custom_filename=custom_filename,
                    target_dir=target_dir,
                    is_folder=False,
                )
            raise

        options: dict[str, Any] = {
            "dir": str(target_dir or self._download_dir),
            "continue": "true",
            "auto-file-renaming": "false",
            "split": "16",
            "max-connection-per-server": "16",
            "min-split-size": "1M",
        }

        chosen_name = custom_filename or resolved.filename
        if chosen_name:
            options["out"] = chosen_name

        if resolved.headers:
            options["header"] = [f"{k}: {v}" for k, v in resolved.headers.items()]

        gid = await self._rpc.add_uri([resolved.url], options=options)
        await self.safe_save_session()
        raw_status = await self._rpc.tell_status(gid)
        return self.parse_task(raw_status)

    async def pause(self, gid: str) -> DownloadTask:
        """Pause an active or waiting download."""
        if self._gdown.owns_gid(gid):
            return await self._gdown.pause(gid)
        try:
            await self._rpc.pause(gid)
        except RPCMethodError:
            await self._rpc.force_pause(gid)
        await self.safe_save_session()
        return await self.get_task(gid)

    async def resume(self, gid: str) -> DownloadTask:
        """Resume a paused download, or retry if it is in an error state."""
        if self._gdown.owns_gid(gid):
            return await self._gdown.resume(gid)
        current = await self.get_task(gid)
        if current.status == TaskStatus.ERROR:
            return await self.retry(gid)
        await self._rpc.unpause(gid)
        await self.safe_save_session()
        return await self.get_task(gid)

    async def retry(self, gid: str) -> DownloadTask:
        """Retry an errored download using its existing URL, directory, and filename."""
        if self._gdown.owns_gid(gid):
            return await self._gdown.resume(gid)
        current = await self.get_task(gid)
        if current.status != TaskStatus.ERROR:
            if current.status == TaskStatus.PAUSED:
                await self._rpc.unpause(gid)
                await self.safe_save_session()
                return await self.get_task(gid)
            return current
        if not current.uris:
            raise UrlUpdateError(f"Task {gid} has no source URL to retry; use Fix Link instead.")

        preserved_dir = Path(current.dir_path) if current.dir_path else self._download_dir
        preserved_name = current.filename or None
        raw_url = current.uris[0]
        try:
            await self._rpc.remove_download_result(gid)
        except (DownloadNotFoundError, RPCMethodError):
            pass

        return await self.queue_download(
            raw_url=raw_url,
            custom_filename=preserved_name,
            target_dir=preserved_dir,
        )

    async def cancel(self, gid: str, delete_partial: bool = False) -> None:
        """Cancel/remove a download and optionally remove partial files."""
        if self._gdown.owns_gid(gid):
            await self._gdown.cancel(gid, delete_partial=delete_partial)
            return
        task: DownloadTask | None = None
        try:
            task = await self.get_task(gid)
        except DownloadNotFoundError:
            return

        if task.is_terminal:
            await self._rpc.remove_download_result(gid)
        else:
            try:
                await self._rpc.force_remove(gid)
            except RPCMethodError:
                await self._rpc.remove(gid)
            try:
                await self._rpc.remove_download_result(gid)
            except (DownloadNotFoundError, RPCMethodError):
                pass

        if delete_partial and task.file_path and task.status != TaskStatus.COMPLETE:
            self._delete_task_files(Path(task.file_path))

        await self.safe_save_session()

    async def update_source_url(self, gid: str, new_raw_url: str) -> UpdateLinkResult:
        """Replace the source URL of an existing download without losing partial data.

        For active/paused/waiting tasks, uses `aria2.changeUri` in-place on the same GID.
        For stopped/errored tasks (where aria2 forbids `changeUri`), removes the stopped
        entry and re-queues the new URL pointing to the exact same `dir` and `out` file
        with `continue=true` so aria2 resumes from the existing `.aria2` control file.
        """
        current = await self.get_task(gid)
        resolved = await self._resolver.resolve(new_raw_url)

        if not current.is_terminal:
            was_active = current.status == TaskStatus.ACTIVE
            if was_active:
                await self.pause(gid)
                current = await self.get_task(gid)

            del_uris = list(current.uris)
            try:
                await self._rpc.change_uri(
                    gid=gid,
                    file_index=1,
                    del_uris=del_uris,
                    add_uris=[resolved.url],
                )
            except RPCMethodError as exc:
                raise UrlUpdateError(f"aria2 refused URI swap for {gid}: {exc.message}") from exc

            await self._rpc.unpause(gid)
            await self.safe_save_session()
            updated = await self.get_task(gid)
            return UpdateLinkResult(task=updated, previous_gid=gid, replaced_in_place=True)

        # Stopped/errored fallback: preserve exact dir + filename so aria2 resumes partial file
        if current.status == TaskStatus.COMPLETE:
            raise UrlUpdateError("Cannot replace URL on an already completed download.")

        preserved_dir = Path(current.dir_path) if current.dir_path else self._download_dir
        preserved_name = current.filename or resolved.filename
        try:
            await self._rpc.remove_download_result(gid)
        except (DownloadNotFoundError, RPCMethodError):
            pass

        requeued = await self.queue_download(
            raw_url=resolved.url,
            custom_filename=preserved_name,
            target_dir=preserved_dir,
        )
        return UpdateLinkResult(task=requeued, previous_gid=gid, replaced_in_place=False)

    async def pause_all(self) -> None:
        """Pause all active and waiting downloads."""
        await self._gdown.pause_all()
        await self._rpc.pause_all()
        await self.safe_save_session()

    async def resume_all(self) -> None:
        """Resume all paused downloads."""
        await self._gdown.resume_all()
        await self._rpc.unpause_all()
        await self.safe_save_session()

    async def purge_stopped(self) -> None:
        """Clear completed/errored entries from aria2 memory and gdown history."""
        self._gdown.purge_stopped()
        await self._rpc.purge_download_result()
        await self.safe_save_session()

    async def set_task_speed_limit(self, gid: str, limit: str) -> DownloadTask:
        """Set per-task max download speed (e.g., '2M', '500K', or '0' for unlimited)."""
        await self._rpc.change_option(gid, {"max-download-limit": limit})
        return await self.get_task(gid)

    async def set_global_limits(
        self,
        download_limit: str | None = None,
        upload_limit: str | None = None,
        max_concurrent: int | None = None,
    ) -> dict[str, Any]:
        """Adjust global aria2 bandwidth and concurrency limits on the fly."""
        opts: dict[str, Any] = {}
        if download_limit is not None:
            opts["max-overall-download-limit"] = download_limit
        if upload_limit is not None:
            opts["max-overall-upload-limit"] = upload_limit
        if max_concurrent is not None:
            opts["max-concurrent-downloads"] = str(max(1, min(16, max_concurrent)))
        if opts:
            await self._rpc.change_global_option(opts)
        return await self._rpc.get_global_option()

    async def move_to_front(self, gid: str) -> int:
        """Move a queued/waiting download to the front of the aria2 queue."""
        pos = await self._rpc.change_position(gid, 0, "POS_SET")
        await self.safe_save_session()
        return pos

    async def add_mirror_url(self, gid: str, mirror_raw_url: str) -> DownloadTask:
        """Append an additional mirror URI to an active/paused download."""
        resolved = await self._resolver.resolve(mirror_raw_url)
        await self._rpc.change_uri(gid=gid, file_index=1, del_uris=[], add_uris=[resolved.url])
        await self.safe_save_session()
        return await self.get_task(gid)

    async def get_task_raw(self, gid: str) -> dict[str, Any]:
        """Fetch raw aria2 or gdown status dictionary for detailed inspection."""
        if self._gdown.owns_gid(gid):
            return self._gdown.get_task_raw(gid)
        return await self._rpc.tell_status(gid)

    async def get_task(self, gid: str) -> DownloadTask:
        """Fetch and normalize a single task by GID."""
        if self._gdown.owns_gid(gid):
            return self._gdown.get_task(gid)
        raw = await self._rpc.tell_status(gid)
        return self.parse_task(raw)

    async def list_tasks(
        self,
        stopped_limit: int = 25,
    ) -> tuple[list[DownloadTask], GlobalStats]:
        """Return all active, waiting/paused, and recent stopped tasks plus global stats."""
        active_raw = await self._rpc.tell_active()
        waiting_raw = await self._rpc.tell_waiting(0, 1000)
        stopped_raw = await self._rpc.tell_stopped(0, stopped_limit)
        stats_raw = await self._rpc.get_global_stat()

        gdown_tasks = self._gdown.list_tasks(stopped_limit=stopped_limit)
        gd_speed, gd_active, gd_waiting, gd_stopped = self._gdown.active_speed_and_counts()

        tasks = [
            *gdown_tasks,
            *(self.parse_task(item) for item in active_raw),
            *(self.parse_task(item) for item in waiting_raw),
            *(self.parse_task(item) for item in stopped_raw),
        ]
        stats = GlobalStats(
            download_speed=int(stats_raw.get("downloadSpeed", 0)) + gd_speed,
            upload_speed=int(stats_raw.get("uploadSpeed", 0)),
            num_active=int(stats_raw.get("numActive", 0)) + gd_active,
            num_waiting=int(stats_raw.get("numWaiting", 0)) + gd_waiting,
            num_stopped=int(stats_raw.get("numStopped", 0)) + gd_stopped,
        )
        return tasks, stats

    async def safe_save_session(self) -> None:
        """Persist aria2 session to disk, logging but not raising on transient failure."""
        try:
            await self._rpc.save_session()
        except Exception as exc:
            logger.warning("Failed to persist aria2 session: %s", exc)

    async def shutdown_engine(self) -> None:
        """Save session and request graceful aria2c & gdown shutdown."""
        await self._gdown.shutdown()
        await self.safe_save_session()
        await self._rpc.shutdown()

    @staticmethod
    def parse_task(raw: dict[str, Any]) -> DownloadTask:
        """Convert raw aria2 JSON-RPC task metadata into a normalized DownloadTask."""
        files = raw.get("files") or []
        first_file = files[0] if files else {}
        file_path = str(first_file.get("path", "") or "")

        uris_raw = first_file.get("uris") or []
        uris: list[str] = []
        for entry in uris_raw:
            uri = entry.get("uri")
            if uri and uri not in uris:
                uris.append(str(uri))

        bt_name = ((raw.get("bittorrent") or {}).get("info") or {}).get("name")
        if bt_name:
            filename = str(bt_name)
        elif file_path:
            filename = Path(file_path).name
        elif uris:
            parsed_path = unquote(urlparse(uris[0]).path)
            filename = Path(parsed_path).name or f"download-{raw.get('gid', '')[:8]}"
        else:
            filename = f"download-{raw.get('gid', '')[:8]}"

        return DownloadTask(
            gid=str(raw.get("gid", "")),
            status=TaskStatus.from_raw(str(raw.get("status", "error"))),
            filename=filename,
            total_length=int(raw.get("totalLength", 0) or 0),
            completed_length=int(raw.get("completedLength", 0) or 0),
            download_speed=int(raw.get("downloadSpeed", 0) or 0),
            upload_speed=int(raw.get("uploadSpeed", 0) or 0),
            connections=int(raw.get("connections", 0) or 0),
            num_seeders=int(raw.get("numSeeders", 0) or 0),
            dir_path=str(raw.get("dir", "") or ""),
            file_path=file_path,
            uris=tuple(uris),
            error_code=str(raw["errorCode"]) if raw.get("errorCode") else None,
            error_message=str(raw["errorMessage"]) if raw.get("errorMessage") else None,
        )

    def _delete_task_files(self, file_path: Path) -> None:
        """Safely delete partial payload and its .aria2 control file inside download_dir."""
        try:
            resolved_target = file_path.resolve()
            resolved_root = self._download_dir.resolve()
            if resolved_root not in resolved_target.parents and resolved_target != resolved_root:
                logger.warning("Refused to delete file outside download_dir: %s", resolved_target)
                return

            if resolved_target.exists() and resolved_target.is_file():
                resolved_target.unlink()
            control_file = Path(f"{resolved_target}.aria2")
            if control_file.exists() and control_file.is_file():
                control_file.unlink()
        except OSError as exc:
            logger.warning("Failed to remove partial file %s: %s", file_path, exc)

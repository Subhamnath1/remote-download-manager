"""Managed Google Drive downloader powered by gdown with live progress tracking."""

from __future__ import annotations

import asyncio
import importlib.util
import logging
import os
import re
import shutil
import sys
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from core.exceptions import DownloadNotFoundError, InvalidLinkError
from core.models import DownloadTask, TaskStatus


logger = logging.getLogger(__name__)

_TQDM_RE = re.compile(
    r"(?P<pct>\d+(?:\.\d+)?)%\|[^|]*\|\s*"
    r"(?P<done>[0-9.]+(?:[kKmMgGtT]i?[bB]?)?)\s*/\s*"
    r"(?P<total>[0-9.]+(?:[kKmMgGtT]i?[bB]?)?)"
    r"(?:\s*\[[^\]]*?,\s*(?P<speed>[0-9.]+(?:[kKmMgGtT]i?[bB]?)/s))?"
)
_TQDM_UNKNOWN_TOTAL_RE = re.compile(
    r"(?P<done>[0-9.]+(?:[kKmMgGtT]i?[bB]?))\s*"
    r"\[[^\]]*?,\s*(?P<speed>[0-9.]+(?:[kKmMgGtT]i?[bB]?)/s)\]"
)
_TO_PATH_RE = re.compile(r"^To:\s*(?P<path>.+?)\s*$")
_SIZE_TOKEN_RE = re.compile(r"^(?P<num>[0-9.]+)\s*(?P<unit>[kKmMgGtT]?i?[bB]?)$")

_UNIT_MULTIPLIERS = {
    "": 1,
    "b": 1,
    "k": 1024,
    "kb": 1024,
    "kib": 1024,
    "m": 1024**2,
    "mb": 1024**2,
    "mib": 1024**2,
    "g": 1024**3,
    "gb": 1024**3,
    "gib": 1024**3,
    "t": 1024**4,
    "tb": 1024**4,
    "tib": 1024**4,
}


def find_gdown_command() -> list[str] | None:
    """Locate the gdown CLI binary or Python module if installed."""
    cli = shutil.which("gdown")
    if cli:
        return [cli]
    if importlib.util.find_spec("gdown") is not None:
        return [sys.executable, "-m", "gdown"]
    return None


def parse_size_token(token: str) -> int:
    """Convert a human-readable tqdm size token (e.g. '45.2M', '1.5GiB') to bytes."""
    cleaned = token.strip()
    match = _SIZE_TOKEN_RE.match(cleaned)
    if not match:
        return 0
    try:
        value = float(match.group("num"))
    except ValueError:
        return 0
    unit = match.group("unit").lower()
    mult = _UNIT_MULTIPLIERS.get(unit, 1)
    return max(0, int(value * mult))


def parse_tqdm_progress(line: str) -> tuple[int, int, int] | None:
    """Extract (completed_bytes, total_bytes, speed_bps) from a tqdm progress line."""
    match = _TQDM_RE.search(line)
    if match:
        done_bytes = parse_size_token(match.group("done"))
        total_bytes = parse_size_token(match.group("total"))
        speed_raw = match.group("speed") or ""
        speed_bps = parse_size_token(speed_raw[:-2]) if speed_raw.endswith("/s") else 0
        return done_bytes, total_bytes, speed_bps

    unknown_match = _TQDM_UNKNOWN_TOTAL_RE.search(line)
    if unknown_match:
        done_bytes = parse_size_token(unknown_match.group("done"))
        speed_raw = unknown_match.group("speed") or ""
        speed_bps = parse_size_token(speed_raw[:-2]) if speed_raw.endswith("/s") else 0
        return done_bytes, 0, speed_bps

    return None


def _sanitize_filename(name: str) -> str:
    cleaned = name.strip().replace("/", "_").replace("\\", "_")
    if cleaned in {"", ".", ".."}:
        raise InvalidLinkError("Invalid custom filename.")
    return cleaned


def _looks_like_html_error_file(path: Path) -> bool:
    """Check if a small downloaded file is actually a Google Drive HTML error/login page."""
    if not path.is_file():
        return False
    if path.suffix.lower() in {".html", ".htm"}:
        return False
    try:
        size = path.stat().st_size
        if size == 0 or size > 262_144:
            return False
        head = path.read_bytes()[:4096].decode("utf-8", errors="ignore").lower()
    except OSError:
        return False

    if "<html" not in head and "<!doctype html" not in head:
        return False
    return any(
        marker in head
        for marker in (
            "accounts.google.com/servicelogin",
            "you need access",
            "request access",
            "too many users have viewed or downloaded this file",
            "google drive - virus scan warning",
            "sorry, the file you have requested does not exist",
        )
    )


@dataclass(slots=True)
class _GDownJob:
    gid: str
    url: str
    dir_path: str
    is_folder: bool = False
    custom_filename: str | None = None
    filename: str = ""
    file_path: str = ""
    status: TaskStatus = TaskStatus.WAITING
    total_length: int = 0
    completed_length: int = 0
    download_speed: int = 0
    error_message: str | None = None
    logs: deque[str] = field(default_factory=lambda: deque(maxlen=80))
    process: asyncio.subprocess.Process | None = None
    runner_task: asyncio.Task[None] | None = None
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    paused_requested: bool = False
    cancel_requested: bool = False
    last_notify_at: float = 0.0

    def to_task(self) -> DownloadTask:
        display_name = self.filename or self.custom_filename or f"gdrive-{self.gid[3:11]}"
        return DownloadTask(
            gid=self.gid,
            status=self.status,
            filename=display_name,
            total_length=self.total_length,
            completed_length=self.completed_length,
            download_speed=self.download_speed if self.status == TaskStatus.ACTIVE else 0,
            upload_speed=0,
            connections=1 if self.status == TaskStatus.ACTIVE else 0,
            num_seeders=0,
            dir_path=self.dir_path,
            file_path=self.file_path,
            uris=(self.url,),
            error_code="GDOWN_ERROR" if self.status == TaskStatus.ERROR else None,
            error_message=self.error_message,
        )

    def to_raw_dict(self) -> dict[str, Any]:
        return {
            "gid": self.gid,
            "engine": "gdown",
            "isFolder": self.is_folder,
            "status": self.status.value,
            "dir": self.dir_path,
            "totalLength": str(self.total_length),
            "completedLength": str(self.completed_length),
            "downloadSpeed": str(self.download_speed if self.status == TaskStatus.ACTIVE else 0),
            "errorMessage": self.error_message or "",
            "files": [
                {
                    "path": self.file_path or self.dir_path,
                    "length": str(self.total_length),
                    "completedLength": str(self.completed_length),
                    "uris": [{"uri": self.url, "status": "used"}],
                }
            ],
            "logs": list(self.logs),
        }


class GDownRunner:
    """Manages gdown subprocesses so Google Drive downloads appear as native tasks."""

    def __init__(
        self,
        download_dir: Path,
        on_update: Callable[[], None] | None = None,
    ) -> None:
        self._download_dir = download_dir
        self._on_update = on_update
        self._jobs: dict[str, _GDownJob] = {}
        self._cached_version: str | None = None
        self._cached_caps: set[str] | None = None

    def reset_cache(self) -> None:
        """Clear cached gdown version and CLI flag capabilities."""
        self._cached_version = None
        self._cached_caps = None

    @staticmethod
    def is_available() -> bool:
        return find_gdown_command() is not None

    async def _probe_capabilities(self, cmd_prefix: list[str]) -> set[str]:
        """Inspect `gdown --help` so we only pass flags supported by the installed version."""
        if self._cached_caps is not None:
            return self._cached_caps
        caps: set[str] = set()
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd_prefix,
                "--help",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
            )
            out, _ = await asyncio.wait_for(proc.communicate(), timeout=5.0)
            help_text = out.decode("utf-8", errors="ignore")
            for flag in ("--fuzzy", "--remaining-ok", "--continue", "--retries", "--folder", "--format", "--speed", "--no-cookies"):
                if flag in help_text:
                    caps.add(flag)
        except Exception:
            # Conservative fallback compatible with both gdown 5.x and 6.x
            caps = {"--continue", "--folder"}
        self._cached_caps = caps
        return caps

    async def get_status(self) -> dict[str, Any]:
        cmd = find_gdown_command()
        if not cmd:
            return {"available": False, "command": None, "version": None}
        if self._cached_version is None:
            try:
                proc = await asyncio.create_subprocess_exec(
                    *cmd,
                    "--version",
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.STDOUT,
                )
                out, _ = await asyncio.wait_for(proc.communicate(), timeout=5.0)
                self._cached_version = out.decode("utf-8", errors="ignore").strip().splitlines()[0]
            except Exception:
                self._cached_version = "installed"
        return {
            "available": True,
            "command": cmd,
            "version": self._cached_version,
        }

    async def start_download(
        self,
        url: str,
        custom_filename: str | None = None,
        target_dir: Path | None = None,
        is_folder: bool = False,
    ) -> DownloadTask:
        """Spawn a managed gdown subprocess for a Google Drive file or folder."""
        cmd_prefix = find_gdown_command()
        if not cmd_prefix:
            raise InvalidLinkError(
                "gdown is not installed on this device. Install it with 'pip install gdown'."
            )

        dest_dir = (target_dir or self._download_dir).expanduser()
        dest_dir.mkdir(parents=True, exist_ok=True)

        safe_name = _sanitize_filename(custom_filename) if custom_filename else None
        gid = f"gd_{uuid.uuid4().hex[:12]}"
        initial_path = str(dest_dir / safe_name) if safe_name else str(dest_dir)

        job = _GDownJob(
            gid=gid,
            url=url,
            dir_path=str(dest_dir),
            is_folder=is_folder,
            custom_filename=safe_name,
            filename=safe_name or ("Google Drive Folder" if is_folder else f"gdrive-{gid[3:11]}"),
            file_path=initial_path,
            status=TaskStatus.ACTIVE,
        )
        self._jobs[gid] = job
        caps = await self._probe_capabilities(cmd_prefix)
        self._spawn_job(job, cmd_prefix, caps)
        return job.to_task()

    def _spawn_job(self, job: _GDownJob, cmd_prefix: list[str], caps: set[str] | None = None) -> None:
        supported = caps if caps is not None else (self._cached_caps or {"--continue", "--folder"})
        args: list[str] = [*cmd_prefix]
        if "--continue" in supported:
            args.append("--continue")
        if "--retries" in supported:
            args.extend(["--retries", "3"])
        if "--no-cookies" in supported and not self.has_auth_cookies():
            args.append("--no-cookies")

        if job.is_folder:
            if "--folder" in supported:
                args.append("--folder")
            if "--remaining-ok" in supported:
                args.append("--remaining-ok")
            args.append(job.url)
            if job.custom_filename:
                out_dir = Path(job.dir_path) / job.custom_filename
                out_dir.mkdir(parents=True, exist_ok=True)
                job.file_path = str(out_dir)
                args.extend(["-O", f"{str(out_dir).rstrip('/')}/"])
            else:
                args.extend(["-O", f"{job.dir_path.rstrip('/')}/"])
        else:
            if "--fuzzy" in supported:
                args.append("--fuzzy")
            args.append(job.url)
            if job.custom_filename:
                out_file = Path(job.dir_path) / job.custom_filename
                job.file_path = str(out_file)
                args.extend(["-O", str(out_file)])

        job.paused_requested = False
        job.cancel_requested = False
        job.error_message = None
        job.status = TaskStatus.ACTIVE
        job.runner_task = asyncio.create_task(self._run_job(job, args))

    async def _run_job(self, job: _GDownJob, args: list[str]) -> None:
        env = os.environ.copy()
        env.setdefault("PYTHONUNBUFFERED", "1")
        env.setdefault("TERM", "xterm-256color")

        try:
            proc = await asyncio.create_subprocess_exec(
                *args,
                cwd=job.dir_path,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                env=env,
            )
            job.process = proc

            if proc.stdout:
                buf = ""
                while True:
                    chunk = await proc.stdout.read(512)
                    if not chunk:
                        break
                    buf += chunk.decode("utf-8", errors="replace")
                    parts = re.split(r"[\r\n]+", buf)
                    buf = parts[-1]
                    for line in parts[:-1]:
                        self._handle_output_line(job, line)
                if buf.strip():
                    self._handle_output_line(job, buf)

            rc = await proc.wait()
            job.process = None

            if job.cancel_requested:
                job.status = TaskStatus.REMOVED
                job.download_speed = 0
                job.finished_at = time.time()
            elif job.paused_requested:
                job.status = TaskStatus.PAUSED
                job.download_speed = 0
            elif rc == 0:
                self._finalize_success(job)
            else:
                # Fallback: try direct drive.usercontent.google.com download if gdown failed on a single file
                recovered = False
                if not job.is_folder and not job.cancel_requested and not job.paused_requested:
                    recovered = await self._try_direct_usercontent_fallback(job)
                if recovered:
                    self._finalize_success(job)
                else:
                    job.status = TaskStatus.ERROR
                    job.download_speed = 0
                    job.finished_at = time.time()
                    if not job.error_message:
                        job.error_message = self._extract_error_from_logs(job.logs) or f"gdown exited with code {rc}"
        except asyncio.CancelledError:
            if job.process and job.process.returncode is None:
                job.process.kill()
            raise
        except Exception as exc:
            job.status = TaskStatus.ERROR
            job.download_speed = 0
            job.finished_at = time.time()
            job.error_message = f"{type(exc).__name__}: {exc}"
            logger.exception("gdown job %s failed", job.gid)
        finally:
            self._notify()

    def _handle_output_line(self, job: _GDownJob, raw_line: str) -> None:
        line = raw_line.strip()
        if not line:
            return

        to_match = _TO_PATH_RE.match(line)
        if to_match:
            dest = Path(to_match.group("path").strip())
            if not dest.is_absolute():
                dest = Path(job.dir_path) / dest
            job.file_path = str(dest)
            job.filename = dest.name
            job.logs.append(line)
            self._notify()
            return

        progress = parse_tqdm_progress(line)
        if progress:
            done_bytes, total_bytes, speed_bps = progress
            if total_bytes > 0:
                job.total_length = max(job.total_length, total_bytes)
            if done_bytes > 0:
                job.completed_length = max(job.completed_length, done_bytes)
            elif job.file_path and Path(job.file_path).is_file():
                try:
                    job.completed_length = max(job.completed_length, Path(job.file_path).stat().st_size)
                except OSError:
                    pass
            job.download_speed = speed_bps
            now = time.monotonic()
            if (now - job.last_notify_at) >= 1.0:
                job.last_notify_at = now
                self._notify()
            return

        # Keep non-progress diagnostic lines in log buffer
        if not job.logs or job.logs[-1] != line:
            job.logs.append(line)

    def _finalize_success(self, job: _GDownJob) -> None:
        target = Path(job.file_path) if job.file_path else None
        if target and target.is_file():
            if _looks_like_html_error_file(target):
                job.status = TaskStatus.ERROR
                job.download_speed = 0
                job.finished_at = time.time()
                job.error_message = (
                    "Google Drive returned an HTML warning/login page instead of the file. "
                    "Ensure sharing is 'Anyone with the link'."
                )
                return
            try:
                actual_size = target.stat().st_size
                if actual_size > 0:
                    job.total_length = max(job.total_length, actual_size)
                    job.completed_length = actual_size
            except OSError:
                pass
        elif target and target.is_dir():
            total_dir_bytes = 0
            try:
                for p in target.rglob("*"):
                    if p.is_file():
                        total_dir_bytes += p.stat().st_size
            except OSError:
                pass
            if total_dir_bytes > 0:
                job.total_length = max(job.total_length, total_dir_bytes)
                job.completed_length = total_dir_bytes

        job.status = TaskStatus.COMPLETE
        job.download_speed = 0
        job.finished_at = time.time()

    @staticmethod
    def cookies_path() -> Path:
        return Path.home() / ".cache" / "gdown" / "cookies.txt"

    @classmethod
    def has_auth_cookies(cls) -> bool:
        p = cls.cookies_path()
        if not p.is_file():
            return False
        try:
            txt = p.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            return False
        return any(f"\t{name}\t" in txt for name in ("SID", "HSID", "SSID", "SAPISID", "APISID", "__Secure-1PSID"))

    @classmethod
    def get_cookies_status(cls) -> dict[str, Any]:
        p = cls.cookies_path()
        exists = p.is_file()
        size = p.stat().st_size if exists else 0
        return {
            "ok": True,
            "exists": exists,
            "path": str(p),
            "size": size,
            "has_auth": cls.has_auth_cookies(),
        }

    @classmethod
    def save_cookies(cls, content: str) -> dict[str, Any]:
        cleaned = content.strip()
        if not cleaned:
            return {"ok": False, "error": "Cookies content cannot be empty."}
        p = cls.cookies_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(cleaned + "\n", encoding="utf-8")
        try:
            p.chmod(0o600)
        except OSError:
            pass
        return cls.get_cookies_status()

    @classmethod
    def clear_cookies(cls) -> dict[str, Any]:
        p = cls.cookies_path()
        try:
            p.unlink(missing_ok=True)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        return {"ok": True, "cleared": True, "path": str(p)}

    async def _try_direct_usercontent_fallback(self, job: _GDownJob) -> bool:
        """Attempt direct drive.usercontent.google.com download when gdown hits uc?id rate limits."""
        m = re.search(r"(?:/d/|id=)([A-Za-z0-9_-]{15,})", job.url)
        if not m:
            return False
        file_id = m.group(1)
        direct_url = f"https://drive.usercontent.google.com/download?id={file_id}&export=download&confirm=t"
        try:
            import httpx
        except ImportError:
            return False

        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            )
        }
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=httpx.Timeout(20.0, read=120.0)) as client:
                async with client.stream("GET", direct_url, headers=headers) as resp:
                    ctype = resp.headers.get("content-type", "").lower()
                    if resp.status_code >= 400 or "text/html" in ctype:
                        return False
                    total = int(resp.headers.get("content-length") or 0)
                    cd = resp.headers.get("content-disposition", "")
                    fn_match = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";]+)"?', cd, re.IGNORECASE)
                    fname = _sanitize_filename(fn_match.group(1)) if fn_match else (job.custom_filename or f"gdrive-{file_id[:8]}")
                    dest = Path(job.dir_path) / fname
                    job.filename = fname
                    job.file_path = str(dest)
                    if total > 0:
                        job.total_length = total
                    job.logs.append(f"Direct usercontent fallback -> {fname}")
                    self._notify()

                    done = 0
                    last_notify = time.monotonic()
                    last_bytes = 0
                    with dest.open("wb") as fh:
                        async for chunk in resp.aiter_bytes(65536):
                            if job.cancel_requested or job.paused_requested:
                                return False
                            fh.write(chunk)
                            done += len(chunk)
                            job.completed_length = done
                            now = time.monotonic()
                            dt = now - last_notify
                            if dt >= 1.0:
                                job.download_speed = int((done - last_bytes) / dt)
                                last_bytes = done
                                last_notify = now
                                self._notify()
                    return done > 0
        except Exception as exc:
            job.logs.append(f"Direct fallback failed: {exc}")
            return False

    @staticmethod
    def _extract_error_from_logs(logs: deque[str]) -> str | None:
        joined = " ".join(logs).lower()
        if "too many users have viewed or downloaded" in joined or "quota" in joined:
            return (
                "Google Drive 24h anonymous quota exceeded (Too many users downloaded recently). "
                "Paste your Google Drive cookies.txt in Drive Auth or retry later."
            )
        for line in reversed(logs):
            lower = line.lower()
            if any(k in lower for k in ("access denied", "cannot retrieve", "not found", "failed to retrieve")):
                return line[:220]
        for line in reversed(logs):
            lower = line.lower()
            if any(k in lower for k in ("permission", "error")):
                return line[:220]
        return logs[-1][:220] if logs else None

    def _notify(self) -> None:
        if self._on_update:
            try:
                self._on_update()
            except Exception:
                pass

    def owns_gid(self, gid: str) -> bool:
        return gid.startswith("gd_") and gid in self._jobs

    async def pause(self, gid: str) -> DownloadTask:
        job = self._jobs.get(gid)
        if not job:
            raise DownloadNotFoundError(f"gdown task {gid} not found")
        if job.status == TaskStatus.ACTIVE and job.process and job.process.returncode is None:
            job.paused_requested = True
            job.process.terminate()
            try:
                await asyncio.wait_for(job.process.wait(), timeout=4.0)
            except asyncio.TimeoutError:
                job.process.kill()
        job.status = TaskStatus.PAUSED
        job.download_speed = 0
        return job.to_task()

    async def resume(self, gid: str) -> DownloadTask:
        job = self._jobs.get(gid)
        if not job:
            raise DownloadNotFoundError(f"gdown task {gid} not found")
        cmd_prefix = find_gdown_command()
        if not cmd_prefix:
            raise InvalidLinkError("gdown is not installed on this device.")
        if job.status in {TaskStatus.PAUSED, TaskStatus.ERROR}:
            caps = await self._probe_capabilities(cmd_prefix)
            self._spawn_job(job, cmd_prefix, caps)
        return job.to_task()

    async def pause_all(self) -> int:
        count = 0
        for gid, job in list(self._jobs.items()):
            if job.status == TaskStatus.ACTIVE:
                await self.pause(gid)
                count += 1
        return count

    async def resume_all(self) -> int:
        count = 0
        for gid, job in list(self._jobs.items()):
            if job.status == TaskStatus.PAUSED:
                await self.resume(gid)
                count += 1
        return count

    async def cancel(self, gid: str, delete_partial: bool = False) -> None:
        job = self._jobs.get(gid)
        if not job:
            raise DownloadNotFoundError(f"gdown task {gid} not found")
        job.cancel_requested = True
        if job.process and job.process.returncode is None:
            job.process.terminate()
            try:
                await asyncio.wait_for(job.process.wait(), timeout=4.0)
            except asyncio.TimeoutError:
                job.process.kill()
        if delete_partial and job.file_path:
            target = Path(job.file_path)
            try:
                resolved_target = target.resolve()
                resolved_root = Path(job.dir_path).resolve()
                if resolved_root in resolved_target.parents and resolved_target.is_file():
                    resolved_target.unlink()
            except OSError:
                pass
        self._jobs.pop(gid, None)

    def purge_stopped(self) -> int:
        to_del = [
            gid
            for gid, job in self._jobs.items()
            if job.status in {TaskStatus.COMPLETE, TaskStatus.ERROR, TaskStatus.REMOVED}
        ]
        for gid in to_del:
            self._jobs.pop(gid, None)
        return len(to_del)

    def get_task(self, gid: str) -> DownloadTask:
        job = self._jobs.get(gid)
        if not job:
            raise DownloadNotFoundError(f"gdown task {gid} not found")
        return job.to_task()

    def get_task_raw(self, gid: str) -> dict[str, Any]:
        job = self._jobs.get(gid)
        if not job:
            raise DownloadNotFoundError(f"gdown task {gid} not found")
        return job.to_raw_dict()

    def list_tasks(self, stopped_limit: int = 25) -> list[DownloadTask]:
        active = [
            j.to_task()
            for j in self._jobs.values()
            if j.status in {TaskStatus.ACTIVE, TaskStatus.WAITING, TaskStatus.PAUSED}
        ]
        stopped = [
            j.to_task()
            for j in sorted(
                (
                    j
                    for j in self._jobs.values()
                    if j.status in {TaskStatus.COMPLETE, TaskStatus.ERROR, TaskStatus.REMOVED}
                ),
                key=lambda x: x.finished_at or x.created_at,
                reverse=True,
            )[:stopped_limit]
        ]
        return [*active, *stopped]

    def active_speed_and_counts(self) -> tuple[int, int, int, int]:
        speed = 0
        active = 0
        waiting = 0
        stopped = 0
        for job in self._jobs.values():
            if job.status == TaskStatus.ACTIVE:
                active += 1
                speed += job.download_speed
            elif job.status in {TaskStatus.WAITING, TaskStatus.PAUSED}:
                waiting += 1
            else:
                stopped += 1
        return speed, active, waiting, stopped

    async def shutdown(self) -> None:
        for job in list(self._jobs.values()):
            if job.process and job.process.returncode is None:
                job.process.terminate()
                try:
                    await asyncio.wait_for(job.process.wait(), timeout=2.0)
                except asyncio.TimeoutError:
                    job.process.kill()

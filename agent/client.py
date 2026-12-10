"""DeviceAgent: connects local aria2c and device tools to Cloudflare DeviceHub."""

from __future__ import annotations

import asyncio
import json
import logging
import platform
import shutil
import signal
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable
from urllib.parse import urlencode, urlparse, urlunparse

import httpx
from websockets.asyncio.client import connect as ws_connect
from websockets.exceptions import WebSocketException

from config.settings import PROJECT_ROOT, Settings, configure_logging, load_settings
from core.device_tools import DeviceTools
from core.download_service import DownloadService
from core.exceptions import DownloadManagerError, RPCConnectionError
from core.link_resolver import LinkResolver
from core.models import DownloadTask, TaskStatus
from core.rpc_client import Aria2RPCClient
from core.scheduler import ScheduleStore, parse_schedule_time


logger = logging.getLogger(__name__)


@dataclass
class _TrackedState:
    status: TaskStatus
    completed_bytes: int
    last_progress_ts: float
    stall_notified: bool = False
    terminal_notified: bool = False


def task_to_dto(task: DownloadTask) -> dict[str, Any]:
    """Serialize a DownloadTask into the Cloudflare Hub JSON protocol."""
    return {
        "gid": task.gid,
        "status": task.status.value,
        "filename": task.short_name,
        "total_length": task.total_length,
        "completed_length": task.completed_length,
        "download_speed": task.download_speed,
        "upload_speed": task.upload_speed,
        "connections": task.connections,
        "dir_path": task.dir_path,
        "file_path": task.file_path,
        "error_code": task.error_code,
        "error_message": task.error_message,
    }


def build_ws_url(base_ws_url: str, device_id: str) -> str:
    """Append `device_id` query parameter cleanly to the Worker WebSocket URL."""
    parsed = urlparse(base_ws_url)
    sep = "&" if parsed.query else "?"
    query = (
        f"{parsed.query}{sep}{urlencode({'device_id': device_id})}"
        if parsed.query
        else urlencode({"device_id": device_id})
    )
    return urlunparse(parsed._replace(query=query))


def build_photo_upload_url(base_ws_url: str) -> str:
    """Derive the HTTPS photo-upload endpoint from `CLOUDFLARE_HUB_WS_URL`."""
    parsed = urlparse(base_ws_url)
    scheme = "https" if parsed.scheme == "wss" else "http"
    return urlunparse((scheme, parsed.netloc, "/api/device/upload-photo", "", "", ""))


def build_file_upload_url(base_ws_url: str) -> str:
    """Derive the HTTPS file-upload endpoint from `CLOUDFLARE_HUB_WS_URL`."""
    parsed = urlparse(base_ws_url)
    scheme = "https" if parsed.scheme == "wss" else "http"
    return urlunparse((scheme, parsed.netloc, "/api/device/upload-file", "", "", ""))


class DeviceAgent:
    """Persistent outbound WebSocket worker bridging local aria2c & OS tools to Cloudflare Hub."""

    def __init__(
        self,
        settings: Settings,
        service: DownloadService,
        tools: DeviceTools | None = None,
        scheduler: ScheduleStore | None = None,
    ) -> None:
        self._settings = settings
        self._service = service
        self._tools = tools or DeviceTools(settings)
        self._scheduler = scheduler or ScheduleStore(settings.state_db_path)
        self._tracked: dict[str, _TrackedState] = {}
        self._wake_event = asyncio.Event()
        self._last_low_disk_alert = 0.0
        self._last_low_bat_alert = 0.0
        self._last_bat_check = 0.0
        self._live_until = 0.0
        self._stop_event: asyncio.Event | None = None
        self.restart_requested = False
        self._git_commit: str | None = None
        self._send_lock: asyncio.Lock | None = None
        self._last_hub_rx = 0.0
        self._awaiting_ack_since: float | None = None
        self._aria2_fail_count = 0
        self._last_aria2_ver = ""
        self._last_tasks: list[DownloadTask] = []
        self._last_stats: Any = None
        self._last_aria2_revive_at = 0.0
        self._active_ws: Any = None
        if hasattr(self._service, "gdown_runner"):
            self._service.gdown_runner._on_update = self.wake

    async def _safe_ws_send(self, ws: Any, payload: dict[str, Any], timeout: float = 10.0) -> None:
        """Serialize and bound WebSocket sends so half-open sockets fail fast."""
        if self._send_lock is None:
            self._send_lock = asyncio.Lock()
        encoded = json.dumps(payload)
        async with self._send_lock:
            await asyncio.wait_for(ws.send(encoded), timeout=timeout)

    @property
    def _update_marker_path(self) -> Path:
        return self._settings.state_db_path.parent / "just_updated.json"

    async def _run_local_cmd(self, *args: str, timeout: float = 90.0) -> tuple[int, str]:
        proc = await asyncio.create_subprocess_exec(
            *args,
            cwd=str(PROJECT_ROOT),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        try:
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout)
            return int(proc.returncode or 0), stdout.decode("utf-8", errors="replace").strip()
        except asyncio.TimeoutError:
            try:
                proc.kill()
                await proc.wait()
            except ProcessLookupError:
                pass
            return 124, f"Timed out running {' '.join(args)}"

    async def _get_git_commit(self) -> str:
        if self._git_commit:
            return self._git_commit
        if not (PROJECT_ROOT / ".git").exists():
            return "nogit"
        rc, out = await self._run_local_cmd("git", "rev-parse", "--short", "HEAD", timeout=5.0)
        if rc == 0 and out:
            self._git_commit = out.splitlines()[0].strip()
            return self._git_commit
        return "unknown"

    def wake(self) -> None:
        """Trigger an immediate local poll & heartbeat."""
        self._wake_event.set()

    async def _maybe_revive_aria2(self) -> None:
        """Auto-restart aria2c daemon if it died while the agent is still online."""
        now = time.monotonic()
        if (now - self._last_aria2_revive_at) < 20.0:
            return
        conf_path = PROJECT_ROOT / "config" / "aria2.runtime.conf"
        aria2_bin = shutil.which("aria2c")
        if not aria2_bin or not conf_path.is_file():
            return
        self._last_aria2_revive_at = now
        try:
            proc = await asyncio.create_subprocess_exec(
                aria2_bin,
                f"--conf-path={conf_path}",
                "--daemon=true",
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
            await asyncio.wait_for(proc.wait(), timeout=5.0)
            logger.warning("Auto-revived aria2c daemon using %s", conf_path)
        except Exception as exc:
            logger.debug("aria2c auto-revive failed: %s", exc)

    async def collect_snapshot(self) -> tuple[dict[str, Any], list[DownloadTask]]:
        """Collect device storage/aria2 metrics and current tasks."""
        aria2_ver = "offline"
        tasks: list[DownloadTask] = []
        stats: Any = None
        last_exc: Exception | None = None

        for attempt in range(2):
            try:
                aria2_ver = await self._service.check_health()
                tasks, stats = await self._service.list_tasks(stopped_limit=25)
                self._aria2_fail_count = 0
                self._last_aria2_ver = aria2_ver
                self._last_tasks = tasks
                self._last_stats = stats
                last_exc = None
                break
            except RPCConnectionError as exc:
                last_exc = exc
                if attempt == 0:
                    await asyncio.sleep(0.35)

        if last_exc is not None:
            self._aria2_fail_count += 1
            if self._aria2_fail_count == 1 and self._last_aria2_ver:
                aria2_ver = self._last_aria2_ver
                tasks = self._last_tasks
                stats = self._last_stats
            else:
                aria2_ver = "offline"
                if hasattr(self._service, "gdown_runner"):
                    tasks = self._service.gdown_runner.list_tasks(stopped_limit=25)
                else:
                    tasks = []
                stats = None
                await self._maybe_revive_aria2()

        try:
            usage = shutil.disk_usage(self._settings.download_dir)
            free_bytes, total_bytes = usage.free, usage.total
        except OSError:
            free_bytes, total_bytes = 0, 0

        device_dto = {
            "device_id": self._settings.device_id,
            "name": self._settings.device_name,
            "platform": f"{platform.system()} {platform.machine()}".strip(),
            "aria2_version": aria2_ver,
            "free_bytes": free_bytes,
            "total_bytes": total_bytes,
            "download_speed": stats.download_speed if stats else 0,
            "num_active": stats.num_active if stats else 0,
            "num_waiting": stats.num_waiting if stats else 0,
            "num_stopped": stats.num_stopped if stats else 0,
            "gdown_available": self._service.gdown_runner.is_available() if hasattr(self._service, "gdown_runner") else False,
            "git_commit": await self._get_git_commit(),
        }
        return device_dto, tasks

    async def _queue_one_payload(self, payload: dict[str, Any]) -> DownloadTask:
        """Queue a single download payload and register it in local tracking."""
        raw_dir = str(payload.get("dir") or "").strip()
        queue_kwargs: dict[str, Any] = {
            "custom_filename": payload.get("filename"),
        }
        if raw_dir:
            candidate_dir = Path(raw_dir).expanduser()
            queue_kwargs["target_dir"] = (
                candidate_dir
                if candidate_dir.is_absolute()
                else self._settings.download_dir / candidate_dir
            )
        if payload.get("engine"):
            queue_kwargs["engine"] = payload.get("engine")
        task = await self._service.queue_download(
            str(payload["url"]),
            **queue_kwargs,
        )
        self._tracked[task.gid] = _TrackedState(
            status=task.status,
            completed_bytes=task.completed_length,
            last_progress_ts=time.time(),
        )
        return task

    async def handle_rpc_command(self, cmd: dict[str, Any]) -> dict[str, Any]:
        """Execute a remote RPC or tool command received from the Cloudflare Hub."""
        req_id = str(cmd.get("request_id", ""))
        action = str(cmd.get("action", ""))
        payload = cmd.get("payload") or {}

        base_resp: dict[str, Any] = {
            "type": "rpc_result",
            "request_id": req_id,
            "device_id": self._settings.device_id,
            "ok": True,
        }

        try:
            if action == "queue_download":
                task = await self._queue_one_payload(payload)
                self.wake()
                base_resp["task"] = task_to_dto(task)

            elif action == "batch_queue_download":
                items = list(payload.get("items") or [])
                queued_tasks: list[dict[str, Any]] = []
                errors: list[dict[str, str]] = []
                sem = asyncio.Semaphore(6)

                async def _run_item(item: dict[str, Any]) -> None:
                    async with sem:
                        try:
                            t = await self._queue_one_payload(item)
                            queued_tasks.append(task_to_dto(t))
                        except Exception as exc:
                            errors.append({"url": str(item.get("url", "")), "error": str(exc)})

                await asyncio.gather(*(_run_item(it) for it in items))
                self.wake()
                base_resp["queued"] = len(queued_tasks)
                base_resp["failed"] = len(errors)
                base_resp["tasks"] = queued_tasks
                base_resp["errors"] = errors[:20]

            elif action == "batch_task_action":
                op = str(payload.get("op", ""))
                gids = [str(g) for g in (payload.get("gids") or []) if g]
                delete_partial = bool(payload.get("delete_partial", False))
                ok_count = 0
                fail_count = 0
                sem = asyncio.Semaphore(8)

                async def _run_op(gid: str) -> None:
                    nonlocal ok_count, fail_count
                    async with sem:
                        try:
                            if op == "pause":
                                await self._service.pause(gid)
                            elif op == "resume":
                                await self._service.resume(gid)
                            elif op == "retry":
                                await self._service.retry(gid)
                                self._tracked.pop(gid, None)
                            elif op in ("cancel", "delete"):
                                await self._service.cancel(gid, delete_partial=(op == "delete" or delete_partial))
                                self._tracked.pop(gid, None)
                            else:
                                raise ValueError(f"Unsupported batch op: {op}")
                            ok_count += 1
                        except Exception:
                            fail_count += 1

                await asyncio.gather(*(_run_op(g) for g in gids))
                self.wake()
                base_resp["succeeded"] = ok_count
                base_resp["failed"] = fail_count

            elif action == "pause":
                task = await self._service.pause(str(payload["gid"]))
                self.wake()
                base_resp["task"] = task_to_dto(task)

            elif action == "resume":
                task = await self._service.resume(str(payload["gid"]))
                self.wake()
                base_resp["task"] = task_to_dto(task)

            elif action == "retry":
                old_gid = str(payload["gid"])
                task = await self._service.retry(old_gid)
                if task.gid != old_gid:
                    self._tracked.pop(old_gid, None)
                self._tracked[task.gid] = _TrackedState(
                    status=task.status,
                    completed_bytes=task.completed_length,
                    last_progress_ts=time.time(),
                )
                self.wake()
                base_resp["task"] = task_to_dto(task)

            elif action == "cancel":
                gid = str(payload["gid"])
                await self._service.cancel(
                    gid,
                    delete_partial=bool(payload.get("delete_partial", False)),
                )
                self._tracked.pop(gid, None)
                self.wake()

            elif action == "update_url":
                res = await self._service.update_source_url(
                    str(payload["gid"]),
                    str(payload["url"]),
                )
                if not res.replaced_in_place:
                    self._tracked.pop(res.previous_gid, None)
                self._tracked[res.task.gid] = _TrackedState(
                    status=res.task.status,
                    completed_bytes=res.task.completed_length,
                    last_progress_ts=time.time(),
                )
                self.wake()
                base_resp["task"] = task_to_dto(res.task)
                base_resp["previous_gid"] = res.previous_gid
                base_resp["replaced_in_place"] = res.replaced_in_place

            elif action == "pause_all":
                await self._service.pause_all()
                self.wake()

            elif action == "resume_all":
                await self._service.resume_all()
                self.wake()

            elif action == "purge_stopped":
                await self._service.purge_stopped()
                self.wake()

            elif action == "list_tasks":
                device_dto, tasks = await self.collect_snapshot()
                base_resp["device"] = device_dto
                base_resp["tasks"] = [task_to_dto(t) for t in tasks]

            elif action == "get_status":
                gid = payload.get("gid")
                if gid:
                    task = await self._service.get_task(str(gid))
                    base_resp["task"] = task_to_dto(task)
                else:
                    device_dto, _ = await self.collect_snapshot()
                    base_resp["device"] = device_dto

            elif action == "exec_tool":
                tool_name = str(payload.get("tool", ""))
                tool_args = payload.get("args") or {}
                base_resp["data"] = await self.execute_tool(tool_name, tool_args)

            else:
                base_resp["ok"] = False
                base_resp["error"] = f"Unknown action: {action}"

        except (DownloadManagerError, KeyError, ValueError) as exc:
            base_resp["ok"] = False
            base_resp["error"] = str(exc)
        except Exception as exc:
            logger.exception("Unhandled error in RPC action '%s'", action)
            base_resp["ok"] = False
            base_resp["error"] = f"{type(exc).__name__}: {exc}"

        return base_resp

    async def execute_tool(self, tool_name: str, args: dict[str, Any]) -> dict[str, Any]:
        """Dispatch extended Wi-Fi, network, storage, aria2, and device tools uniformly."""
        handlers: dict[str, Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]] = {
            "wifi_info": lambda _: self._tools.get_wifi_info(),
            "wifi_scan": lambda _: self._tools.scan_wifi(),
            "wifi_connect": lambda a: self._tools.connect_wifi(str(a.get("ssid", "")), a.get("password")),
            "wifi_toggle": lambda a: self._tools.set_wifi_enabled(bool(a.get("enabled", True))),
            "speedtest": lambda _: self._tools.run_speedtest(),
            "ping": lambda a: self._tools.ping_host(str(a.get("host", "1.1.1.1"))),
            "ip_info": lambda _: self._tools.get_ip_info(),
            "dns_lookup": lambda a: self._tools.dns_lookup(str(a.get("domain", ""))),
            "probe_url": lambda a: self._tools.probe_url(str(a.get("url", ""))),
            "net_stats": lambda _: asyncio.sleep(0, result=self._tools.get_net_stats()),
            "storage_summary": lambda _: asyncio.sleep(0, result=self._tools.get_storage_summary()),
            "files_list": lambda a: asyncio.sleep(
                0,
                result=self._tools.list_files(
                    sort_by=str(a.get("sort_by", "size")),
                    page=int(a.get("page", 0)),
                    page_size=int(a.get("page_size", 8)),
                    subdir=str(a.get("subdir", "")),
                    files_only=bool(a.get("files_only", False)),
                ),
            ),
            "files_largest": lambda a: asyncio.sleep(0, result=self._tools.find_largest_files(int(a.get("limit", 12)))),
            "files_old": lambda a: asyncio.sleep(0, result=self._tools.find_old_files(int(a.get("days", 7)))),
            "files_orphans": self._tool_orphans,
            "files_search": lambda a: asyncio.sleep(0, result=self._tools.search_files(str(a.get("query", "")))),
            "file_delete": lambda a: asyncio.sleep(0, result=self._tools.delete_file(str(a.get("path", "")))),
            "file_rename": lambda a: asyncio.sleep(0, result=self._tools.rename_file(str(a.get("path", "")), str(a.get("new_name", "")))),
            "file_mkdir": lambda a: asyncio.sleep(0, result=self._tools.mkdir_rel(str(a.get("path", "")))),
            "file_move": lambda a: asyncio.sleep(0, result=self._tools.move_file(str(a.get("src", "")), str(a.get("dest", "")))),
            "file_hash": lambda a: asyncio.sleep(0, result=self._tools.compute_hashes(str(a.get("path", "")))),
            "sysinfo": lambda _: asyncio.sleep(0, result=self._tools.get_sysinfo()),
            "battery": lambda _: self._tools.get_battery_status(),
            "clip_get": lambda _: self._tools.get_clipboard(),
            "clip_set": lambda a: self._tools.set_clipboard(str(a.get("text", ""))),
            "wakelock": lambda a: self._tools.set_wakelock(bool(a.get("enabled", True))),
            "locate": lambda _: self._tools.locate_device(),
            "procs": lambda _: self._tools.get_processes(),
            "logs_tail": lambda a: asyncio.sleep(0, result=self._tools.tail_log(str(a.get("kind", "bot")), int(a.get("lines", 30)))),
            "ssh_ctrl": lambda a: self._tools.control_ssh(str(a.get("action", "status"))),
            "screenshot": self._tool_screenshot,
            "aria2_task_limit": self._tool_task_limit,
            "aria2_global_limits": self._tool_global_limits,
            "aria2_top": self._tool_top,
            "aria2_mirror": self._tool_mirror,
            "aria2_info": self._tool_info,
            "aria2_save": self._tool_save_session,
            "schedule_add": self._tool_schedule_add,
            "schedule_list": lambda _: asyncio.sleep(
                0,
                result={"ok": True, "jobs": [{"job_id": j.job_id, "url": j.url, "run_at": j.run_at} for j in self._scheduler.list_jobs()]},
            ),
            "schedule_delete": lambda a: asyncio.sleep(
                0,
                result={"ok": self._scheduler.delete_job(str(a.get("job_id", ""))), "job_id": str(a.get("job_id", ""))},
            ),
            "shell_exec": self._tool_shell_exec,
            "shell_reset": lambda _: asyncio.sleep(0, result=self._tools.reset_shell_cwd()),
            "shell_bg": lambda a: self._tools.start_shell_job(
                str(a.get("command", "")),
                cwd=str(a["cwd"]) if a.get("cwd") else None,
            ),
            "shell_jobs": lambda _: asyncio.sleep(0, result=self._tools.list_shell_jobs()),
            "shell_job": lambda a: asyncio.sleep(0, result=self._tools.get_shell_job(str(a.get("job_id", "")))),
            "shell_kill": lambda a: self._tools.kill_shell_job(str(a.get("job_id", ""))),
            "pty_open": self._tool_pty_open,
            "pty_input": lambda a: asyncio.sleep(
                0,
                result=self._tools.write_pty_input(str(a.get("session_id", "")), str(a.get("data_b64", ""))),
            ),
            "pty_resize": lambda a: asyncio.sleep(
                0,
                result=self._tools.resize_pty(str(a.get("session_id", "")), int(a.get("cols", 100)), int(a.get("rows", 30))),
            ),
            "pty_close": lambda a: self._tools.close_pty(str(a.get("session_id", ""))),
            "get_file": self._tool_get_file,
            "self_update": self._tool_self_update,
            "gdown_status": self._tool_gdown_status,
            "gdown_install": self._tool_gdown_install,
            "gdown_cookies": self._tool_gdown_cookies,
        }

        fn = handlers.get(tool_name)
        if fn is None:
            return {"ok": False, "error": f"Unknown tool: {tool_name}"}
        return await fn(args)

    async def _send_pty_event(self, payload: dict[str, Any]) -> None:
        ws = self._active_ws
        if ws is None:
            return
        try:
            await self._safe_ws_send(ws, payload, timeout=5.0)
        except Exception:
            pass

    async def _tool_pty_open(self, args: dict[str, Any]) -> dict[str, Any]:
        loop = asyncio.get_running_loop()

        def _on_output(sid: str, data_b64: str) -> None:
            loop.create_task(
                self._send_pty_event({
                    "type": "pty_output",
                    "device_id": self._settings.device_id,
                    "session_id": sid,
                    "data_b64": data_b64,
                })
            )

        def _on_exit(sid: str, rc: int) -> None:
            loop.create_task(
                self._send_pty_event({
                    "type": "pty_exit",
                    "device_id": self._settings.device_id,
                    "session_id": sid,
                    "exit_code": rc,
                })
            )

        return await self._tools.start_pty_session(
            on_output=_on_output,
            on_exit=_on_exit,
            session_id=str(args["session_id"]) if args.get("session_id") else None,
            cwd=str(args["cwd"]) if args.get("cwd") else None,
            cols=int(args.get("cols", 100)),
            rows=int(args.get("rows", 30)),
        )

    async def _tool_orphans(self, _: dict[str, Any]) -> dict[str, Any]:
        tasks, _ = await self._service.list_tasks(stopped_limit=50)
        active_paths = {t.file_path for t in tasks if not t.is_terminal and t.file_path}
        return self._tools.find_orphans(active_paths)

    async def _tool_task_limit(self, args: dict[str, Any]) -> dict[str, Any]:
        task = await self._service.set_task_speed_limit(str(args["gid"]), str(args.get("limit", "0")))
        return {"ok": True, "task": task_to_dto(task)}

    async def _tool_global_limits(self, args: dict[str, Any]) -> dict[str, Any]:
        opts = await self._service.set_global_limits(
            download_limit=args.get("download_limit"),
            upload_limit=args.get("upload_limit"),
            max_concurrent=int(args["max_concurrent"]) if args.get("max_concurrent") is not None else None,
        )
        return {"ok": True, "options": opts}

    async def _tool_top(self, args: dict[str, Any]) -> dict[str, Any]:
        pos = await self._service.move_to_front(str(args["gid"]))
        return {"ok": True, "position": pos}

    async def _tool_mirror(self, args: dict[str, Any]) -> dict[str, Any]:
        task = await self._service.add_mirror_url(str(args["gid"]), str(args["url"]))
        return {"ok": True, "task": task_to_dto(task)}

    async def _tool_info(self, args: dict[str, Any]) -> dict[str, Any]:
        raw = await self._service.get_task_raw(str(args["gid"]))
        return {"ok": True, "raw": raw}

    async def _tool_save_session(self, _: dict[str, Any]) -> dict[str, Any]:
        await self._service.safe_save_session()
        return {"ok": True, "message": "aria2 session saved."}

    async def _tool_gdown_status(self, _: dict[str, Any]) -> dict[str, Any]:
        status = await self._service.gdown_runner.get_status()
        cookies = self._service.gdown_runner.get_cookies_status()
        return {"ok": True, **status, "cookies": cookies}

    async def _tool_gdown_cookies(self, args: dict[str, Any]) -> dict[str, Any]:
        act = str(args.get("action", "status")).lower().strip()
        if act == "set":
            return self._service.gdown_runner.save_cookies(str(args.get("content", "")))
        if act == "clear":
            return self._service.gdown_runner.clear_cookies()
        return self._service.gdown_runner.get_cookies_status()

    async def _tool_gdown_install(self, _: dict[str, Any]) -> dict[str, Any]:
        rc, out = await self._run_local_cmd(
            sys.executable,
            "-m",
            "pip",
            "install",
            "--upgrade",
            "gdown",
            timeout=120.0,
        )
        self._service.gdown_runner.reset_cache()
        status = await self._service.gdown_runner.get_status()
        return {
            "ok": rc == 0 and bool(status.get("available")),
            "exit_code": rc,
            "output": out[-1200:],
            **status,
        }

    async def _tool_screenshot(self, args: dict[str, Any]) -> dict[str, Any]:
        res = await self._tools.capture_screenshot()
        if not res.get("ok"):
            return res

        img_path = Path(str(res["path"]))
        try:
            if not self._settings.cloudflare_hub_ws_url or not self._settings.device_auth_token:
                return {"ok": False, "error": "Cloudflare upload URL not configured."}

            upload_url = build_photo_upload_url(self._settings.cloudflare_hub_ws_url)
            chat_id = str(args.get("chat_id", ""))
            caption = f"📸 {self._settings.device_name} ({self._settings.device_id}) [{res.get('backend')}]"
            image_bytes = img_path.read_bytes()

            try:
                async with httpx.AsyncClient(timeout=30.0) as client:
                    resp = await client.post(
                        upload_url,
                        headers={"Authorization": f"Bearer {self._settings.device_auth_token}"},
                        data={"chat_id": chat_id, "caption": caption},
                        files={"photo": (img_path.name, image_bytes, "image/png")},
                    )
            except (httpx.HTTPError, OSError) as exc:
                return {"ok": False, "error": f"Upload failed: {exc}"}
            if resp.status_code >= 400:
                return {"ok": False, "error": f"Upload failed HTTP {resp.status_code}: {resp.text[:200]}"}
            return {"ok": True, "uploaded": True, "backend": res.get("backend"), "size": len(image_bytes)}
        finally:
            try:
                img_path.unlink(missing_ok=True)
            except OSError:
                pass

    async def _tool_schedule_add(self, args: dict[str, Any]) -> dict[str, Any]:
        run_at = parse_schedule_time(str(args.get("when", "")))
        job = self._scheduler.add_job(str(args["url"]), run_at)
        return {"ok": True, "job": {"job_id": job.job_id, "url": job.url, "run_at": job.run_at}}

    async def _tool_shell_exec(self, args: dict[str, Any]) -> dict[str, Any]:
        return await self._tools.run_shell(
            command=str(args.get("command", "")),
            cwd=str(args["cwd"]) if args.get("cwd") else None,
            timeout=float(args.get("timeout", 30.0)),
        )

    async def _tool_get_file(self, args: dict[str, Any]) -> dict[str, Any]:
        if not self._settings.cloudflare_hub_ws_url or not self._settings.device_auth_token:
            return {"ok": False, "error": "Cloudflare upload URL not configured."}
        try:
            target = self._tools.resolve_any_file(str(args.get("path", "")))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if not target.exists() or not target.is_file():
            return {"ok": False, "error": f"File not found: {target}"}
        size = target.stat().st_size
        if size > 20 * 1024 * 1024:
            return {"ok": False, "error": f"File too large for Telegram relay ({size // (1024*1024)} MB > 20 MB limit)."}

        upload_url = build_file_upload_url(self._settings.cloudflare_hub_ws_url)
        chat_id = str(args.get("chat_id", ""))
        caption = f"📄 {target.name} ({self._settings.device_id})"
        try:
            file_bytes = target.read_bytes()
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(
                    upload_url,
                    headers={"Authorization": f"Bearer {self._settings.device_auth_token}"},
                    data={"chat_id": chat_id, "caption": caption},
                    files={"file": (target.name, file_bytes, "application/octet-stream")},
                )
            if resp.status_code >= 400:
                return {"ok": False, "error": f"Upload failed HTTP {resp.status_code}: {resp.text[:200]}"}
            return {"ok": True, "filename": target.name, "size": size}
        except (httpx.HTTPError, OSError) as exc:
            return {"ok": False, "error": f"Upload failed: {exc}"}

    async def _tool_self_update(self, args: dict[str, Any]) -> dict[str, Any]:
        if not (PROJECT_ROOT / ".git").exists():
            return {"ok": False, "error": "Installation is not a git repository."}

        _, from_commit = await self._run_local_cmd("git", "rev-parse", "--short", "HEAD", timeout=5.0)
        rc, pull_out = await self._run_local_cmd("git", "pull", "--ff-only", timeout=45.0)
        if rc != 0:
            return {"ok": False, "error": f"git pull failed: {pull_out[-800:]}"}

        if "already up to date" in pull_out.lower() and not args.get("force"):
            return {
                "ok": True,
                "updated": False,
                "commit": from_commit or "unknown",
                "message": "Already up to date.",
            }

        scripts_dir = PROJECT_ROOT / "scripts"
        if scripts_dir.is_dir():
            for sh in scripts_dir.glob("*.sh"):
                try:
                    sh.chmod(sh.stat().st_mode | 0o111)
                except OSError:
                    pass

        _, changed = await self._run_local_cmd(
            "git", "diff", "--name-only", from_commit or "HEAD~1", "HEAD", timeout=10.0
        )
        if "pyproject.toml" in changed or args.get("deps"):
            pip_rc, pip_out = await self._run_local_cmd(
                sys.executable, "-m", "pip", "install", "--upgrade", "-e", str(PROJECT_ROOT),
                timeout=120.0,
            )
            if pip_rc != 0:
                return {"ok": False, "error": f"pip upgrade failed: {pip_out[-800:]}"}

        _, to_commit = await self._run_local_cmd("git", "rev-parse", "--short", "HEAD", timeout=5.0)
        self._git_commit = to_commit or self._git_commit
        try:
            self._update_marker_path.parent.mkdir(parents=True, exist_ok=True)
            self._update_marker_path.write_text(
                json.dumps({"from_commit": from_commit, "to_commit": to_commit}),
                encoding="utf-8",
            )
        except OSError:
            pass

        if shutil.which("termux-wake-lock"):
            try:
                await self._run_local_cmd("termux-wake-lock", timeout=8.0)
            except Exception:
                pass

        self.restart_requested = True
        if self._stop_event is not None:
            loop = asyncio.get_running_loop()
            loop.call_later(0.4, self._stop_event.set)
            loop.call_later(0.4, self.wake)

        return {
            "ok": True,
            "updated": True,
            "restarting": True,
            "from_commit": from_commit,
            "to_commit": to_commit,
            "summary": pull_out[-500:],
        }

    def detect_task_events(self, tasks: list[DownloadTask], now: float | None = None) -> list[dict[str, Any]]:
        """Detect newly completed, failed, or stalled downloads since the last poll."""
        ts = now if now is not None else time.time()
        events: list[dict[str, Any]] = []

        for task in tasks:
            prev = self._tracked.get(task.gid)
            if prev is None:
                self._tracked[task.gid] = _TrackedState(
                    status=task.status,
                    completed_bytes=task.completed_length,
                    last_progress_ts=ts,
                    terminal_notified=task.is_terminal,
                )
                continue

            if task.completed_length > prev.completed_bytes:
                prev.last_progress_ts = ts
                prev.stall_notified = False
            elif task.status != TaskStatus.ACTIVE and prev.status == TaskStatus.PAUSED:
                prev.last_progress_ts = ts
                prev.stall_notified = False

            if (
                task.status == TaskStatus.ACTIVE
                and task.download_speed == 0
                and not prev.stall_notified
                and (ts - prev.last_progress_ts) >= self._settings.stall_timeout_seconds
            ):
                events.append(
                    {
                        "type": "task_event",
                        "device_id": self._settings.device_id,
                        "event": "stalled",
                        "task": task_to_dto(task),
                        "stalled_seconds": int(ts - prev.last_progress_ts),
                    }
                )
                prev.stall_notified = True

            if task.is_terminal and not prev.terminal_notified:
                if task.status == TaskStatus.COMPLETE:
                    events.append(
                        {
                            "type": "task_event",
                            "device_id": self._settings.device_id,
                            "event": "completed",
                            "task": task_to_dto(task),
                        }
                    )
                elif task.status == TaskStatus.ERROR:
                    events.append(
                        {
                            "type": "task_event",
                            "device_id": self._settings.device_id,
                            "event": "failed",
                            "task": task_to_dto(task),
                        }
                    )
                prev.terminal_notified = True

            prev.status = task.status
            prev.completed_bytes = task.completed_length

        return events

    async def _process_due_schedules(self, ws: Any) -> None:
        """Start any due scheduled downloads and notify the hub."""
        for job in self._scheduler.pop_due_jobs():
            try:
                task = await self._service.queue_download(job.url)
                await self._safe_ws_send(
                    ws,
                    {
                        "type": "device_alert",
                        "device_id": self._settings.device_id,
                        "level": "info",
                        "message": f"⏰ Scheduled download started: {task.short_name} (GID {task.gid})",
                        "task": task_to_dto(task),
                    },
                )
            except Exception as exc:
                await self._safe_ws_send(
                    ws,
                    {
                        "type": "device_alert",
                        "device_id": self._settings.device_id,
                        "level": "error",
                        "message": f"⏰ Scheduled download failed ({job.url}): {exc}",
                    },
                )

    async def _check_health_alerts(self, ws: Any, device_dto: dict[str, Any]) -> None:
        """Emit throttled low-disk or low-battery warnings."""
        now = time.time()
        free_bytes = int(device_dto.get("free_bytes", 0))
        if 0 < free_bytes < 1_500_000_000 and (now - self._last_low_disk_alert) > 3600:
            self._last_low_disk_alert = now
            await self._safe_ws_send(
                ws,
                {
                    "type": "device_alert",
                    "device_id": self._settings.device_id,
                    "level": "warning",
                    "message": f"💾 Low storage warning: only {free_bytes / (1024**3):.2f} GB free! Use /largest to clear space.",
                },
            )

        if (now - self._last_bat_check) >= 300:
            self._last_bat_check = now
            bat = await self._tools.get_battery_status(allow_termux_api=False)
            if bat.get("ok") and "percentage" in bat:
                pct = int(bat["percentage"])
                status = str(bat.get("status", "")).upper()
                if pct <= 15 and status != "CHARGING" and (now - self._last_low_bat_alert) > 1800:
                    self._last_low_bat_alert = now
                    await self._safe_ws_send(
                        ws,
                        {
                            "type": "device_alert",
                            "device_id": self._settings.device_id,
                            "level": "warning",
                            "message": f"🔋 Low battery warning: {pct}% ({bat.get('status')})",
                        },
                    )
            elif not bat.get("ok"):
                # Back off 30m if sysfs battery check is unavailable
                self._last_bat_check = now + 1500

    async def _sleep_or_stop(self, stop_event: asyncio.Event, delay: float) -> None:
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=delay)
        except asyncio.TimeoutError:
            pass

    async def run_forever(self, stop_event: asyncio.Event) -> None:
        """Maintain a persistent outbound WebSocket connection with auto-reconnect."""
        if not self._settings.cloudflare_hub_ws_url or not self._settings.device_auth_token:
            raise ValueError("CLOUDFLARE_HUB_WS_URL and DEVICE_AUTH_TOKEN must be configured")

        self._stop_event = stop_event
        ws_url = build_ws_url(
            self._settings.cloudflare_hub_ws_url,
            self._settings.device_id,
        )
        headers = {"Authorization": f"Bearer {self._settings.device_auth_token}"}

        backoff = 2
        while not stop_event.is_set():
            try:
                logger.info("Connecting device '%s' to %s", self._settings.device_id, ws_url)
                async with ws_connect(
                    ws_url,
                    additional_headers=headers,
                    ping_interval=15,
                    ping_timeout=10,
                    open_timeout=15,
                    close_timeout=5,
                    happy_eyeballs_delay=0.25,
                    compression=None,
                ) as ws:
                    self._active_ws = ws
                    try:
                        import socket as _sock
                        raw_sock = ws.transport.get_extra_info("socket") if getattr(ws, "transport", None) else None
                        if raw_sock is not None:
                            raw_sock.setsockopt(_sock.IPPROTO_TCP, _sock.TCP_NODELAY, 1)
                    except Exception:
                        pass
                    backoff = 2
                    self._last_hub_rx = time.monotonic()
                    self._awaiting_ack_since = None
                    device_dto, tasks = await self.collect_snapshot()
                    hello_payload: dict[str, Any] = {
                        "type": "hello",
                        "device": device_dto,
                        "tasks": [task_to_dto(t) for t in tasks],
                    }
                    if self._update_marker_path.exists():
                        try:
                            hello_payload["just_updated"] = json.loads(
                                self._update_marker_path.read_text(encoding="utf-8")
                            )
                        except (OSError, json.JSONDecodeError):
                            pass
                        finally:
                            self._update_marker_path.unlink(missing_ok=True)
                    await self._safe_ws_send(ws, hello_payload)
                    logger.info("Connected to Cloudflare Hub as '%s'", self._settings.device_id)

                    recv_task = asyncio.create_task(self._recv_loop(ws, stop_event))
                    hb_task = asyncio.create_task(self._heartbeat_loop(ws, stop_event))
                    done, pending = await asyncio.wait(
                        {recv_task, hb_task},
                        return_when=asyncio.FIRST_COMPLETED,
                    )
                    for task in pending:
                        task.cancel()
                    if pending:
                        await asyncio.gather(*pending, return_exceptions=True)
                    for task in done:
                        exc = task.exception()
                        if exc and not isinstance(exc, asyncio.CancelledError):
                            raise exc
            except (WebSocketException, OSError, TimeoutError) as exc:
                if stop_event.is_set():
                    break
                logger.warning("Hub connection dropped (%s). Reconnecting in %ds...", exc, backoff)
                await self._sleep_or_stop(stop_event, backoff)
                backoff = min(15, backoff * 2)
            except Exception:
                if stop_event.is_set():
                    break
                logger.exception("Unexpected agent error; reconnecting in %ds", backoff)
                await self._sleep_or_stop(stop_event, backoff)
                backoff = min(15, backoff * 2)

    async def _run_and_reply_rpc(self, ws: Any, msg: dict[str, Any]) -> None:
        try:
            resp = await self.handle_rpc_command(msg)
            await self._safe_ws_send(ws, resp)
        except asyncio.CancelledError:
            raise
        except (WebSocketException, OSError, TimeoutError) as exc:
            logger.warning("Failed sending RPC result (%s); closing socket to reconnect.", exc)
            try:
                await ws.close()
            except Exception:
                pass
        except Exception:
            logger.exception("Unexpected error dispatching RPC response")

    async def _recv_loop(self, ws: Any, stop_event: asyncio.Event) -> None:
        rpc_tasks: set[asyncio.Task[None]] = set()
        try:
            while not stop_event.is_set():
                raw = await ws.recv()
                self._last_hub_rx = time.monotonic()
                self._awaiting_ack_since = None
                msg = json.loads(raw)
                msg_type = msg.get("type")
                if msg_type == "rpc":
                    task = asyncio.create_task(self._run_and_reply_rpc(ws, msg))
                    rpc_tasks.add(task)
                    task.add_done_callback(rpc_tasks.discard)
                elif msg_type == "pty_input":
                    self._tools.write_pty_input(str(msg.get("session_id", "")), str(msg.get("data_b64", "")))
                elif msg_type == "pty_resize":
                    self._tools.resize_pty(str(msg.get("session_id", "")), int(msg.get("cols", 100)), int(msg.get("rows", 30)))
                elif msg_type == "set_live_mode":
                    if msg.get("enabled"):
                        ttl = float(msg.get("ttl_seconds", 45))
                        self._live_until = time.monotonic() + max(5.0, min(120.0, ttl))
                        self.wake()
                    else:
                        self._live_until = 0.0
        finally:
            for task in list(rpc_tasks):
                task.cancel()
            if rpc_tasks:
                await asyncio.gather(*rpc_tasks, return_exceptions=True)

    def _next_poll_interval(self, has_active: bool) -> float:
        if time.monotonic() < self._live_until:
            return 1.0
        return self._settings.poll_interval_active if has_active else self._settings.poll_interval_idle

    async def _verify_completed_file(self, ws: Any, task_dto: dict[str, Any]) -> None:
        """Verify completed file exists on disk and trigger Android MediaScanner if available."""
        fpath = str(task_dto.get("file_path") or "").strip()
        if not fpath:
            return
        target = Path(fpath)
        if not target.exists():
            await self._safe_ws_send(
                ws,
                {
                    "type": "device_alert",
                    "device_id": self._settings.device_id,
                    "level": "warning",
                    "message": (
                        f"WARNING: aria2 reported complete for '{task_dto.get('filename', target.name)}', "
                        f"but file is missing on disk ({fpath})."
                    ),
                },
            )
            return
        if shutil.which("termux-media-scan"):
            try:
                await self._run_local_cmd("termux-media-scan", str(target), timeout=10.0)
            except Exception:
                pass

    async def _heartbeat_loop(self, ws: Any, stop_event: asyncio.Event) -> None:
        while not stop_event.is_set():
            if self._awaiting_ack_since is not None and (time.monotonic() - self._awaiting_ack_since) > 20.0:
                raise ConnectionError("Hub heartbeat ack timed out (stale network connection)")

            await self._process_due_schedules(ws)
            device_dto, tasks = await self.collect_snapshot()
            for evt in self.detect_task_events(tasks):
                await self._safe_ws_send(ws, evt)
                if evt.get("event") == "completed" and isinstance(evt.get("task"), dict):
                    await self._verify_completed_file(ws, evt["task"])
            await self._check_health_alerts(ws, device_dto)

            await self._safe_ws_send(
                ws,
                {
                    "type": "heartbeat",
                    "device": device_dto,
                    "tasks": [task_to_dto(t) for t in tasks],
                },
            )
            if self._awaiting_ack_since is None:
                self._awaiting_ack_since = time.monotonic()
            has_active = any(t.status in {TaskStatus.ACTIVE, TaskStatus.WAITING} for t in tasks)
            interval = self._next_poll_interval(has_active)
            await self._wait_next(stop_event, interval)

    async def _wait_next(self, stop_event: asyncio.Event, timeout: float) -> None:
        self._wake_event.clear()
        stop_t = asyncio.create_task(stop_event.wait())
        wake_t = asyncio.create_task(self._wake_event.wait())
        try:
            await asyncio.wait({stop_t, wake_t}, timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
        finally:
            pending = [t for t in (stop_t, wake_t) if not t.done()]
            for t in pending:
                t.cancel()
            if pending:
                await asyncio.gather(*pending, return_exceptions=True)


async def _run_agent_async(settings: Settings) -> int:
    settings.ensure_directories()
    rpc = Aria2RPCClient(settings.aria2_rpc_url, settings.aria2_rpc_secret)
    service = DownloadService(rpc=rpc, download_dir=settings.download_dir, link_resolver=LinkResolver())
    tools = DeviceTools(settings)
    scheduler = ScheduleStore(settings.state_db_path)
    agent = DeviceAgent(settings=settings, service=service, tools=tools, scheduler=scheduler)
    stop_event = asyncio.Event()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    try:
        await agent.run_forever(stop_event)
    finally:
        await service.safe_save_session()
        await rpc.aclose()
        scheduler.close()
    return 42 if agent.restart_requested else 0


def run_agent(settings: Settings | None = None) -> int:
    """Entrypoint for running the outbound multi-device agent."""
    cfg = settings or load_settings()
    configure_logging(cfg.log_dir, level=cfg.log_level)
    logger.info(
        "Starting DeviceAgent '%s' (%s) -> %s",
        cfg.device_id,
        cfg.device_name,
        cfg.cloudflare_hub_ws_url,
    )
    return asyncio.run(_run_agent_async(cfg))

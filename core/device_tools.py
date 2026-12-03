"""Cross-platform Wi-Fi, network diagnostics, shallow storage sorter, and Termux device tools."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import platform
import re
import shutil
import signal
import socket
import struct
import time
import uuid
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from config.settings import Settings


_ANSI_RE = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")


@dataclass
class _ShellJob:
    """Tracks a background shell process launched from Telegram or Web UI."""

    job_id: str
    command: str
    cwd: str
    started_at: float
    proc: asyncio.subprocess.Process
    output_buf: bytearray = field(default_factory=bytearray)
    finished_at: float | None = None
    returncode: int | None = None
    reader_tasks: list[asyncio.Task[None]] = field(default_factory=list)


@dataclass
class _PtySession:
    """Tracks an interactive PTY shell session for full nano/vim/htop/server support."""

    session_id: str
    master_fd: int
    proc: asyncio.subprocess.Process
    cwd: str
    started_at: float
    closed: bool = False
    wait_task: asyncio.Task[None] | None = None


@dataclass(frozen=True, slots=True)
class FileEntry:
    """Shallow filesystem item inside the sandboxed download directory."""

    rel_path: str
    name: str
    size: int
    mtime: float
    is_dir: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class DeviceTools:
    """Modular, safely sandboxed device/network/storage utilities."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._root = settings.download_dir.resolve()
        home = Path.home()
        self._shell_cwd = home if home.is_dir() else self._root
        self._shell_jobs: dict[str, _ShellJob] = {}
        self._pty_sessions: dict[str, _PtySession] = {}

    def _safe_path(self, rel_path: str) -> Path:
        """Resolve a relative path strictly inside `download_dir`."""
        cleaned = rel_path.strip().lstrip("/\\")
        if not cleaned or cleaned == ".":
            return self._root
        target = (self._root / cleaned).resolve()
        if target != self._root and self._root not in target.parents:
            raise ValueError(f"Path escapes download directory: {rel_path}")
        return target

    @staticmethod
    async def _run_proc(*args: str, timeout: float = 10.0) -> tuple[int, str, str]:
        """Execute a subprocess safely with timeout and return (rc, stdout, stderr)."""
        try:
            proc = await asyncio.create_subprocess_exec(
                *args,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout)
            return (
                int(proc.returncode or 0),
                stdout_b.decode("utf-8", errors="replace").strip(),
                stderr_b.decode("utf-8", errors="replace").strip(),
            )
        except FileNotFoundError:
            return 127, "", f"Command not found: {args[0]}"
        except asyncio.TimeoutError:
            try:
                proc.kill()
                await proc.wait()
            except ProcessLookupError:
                pass
            return 124, "", f"Timed out running {args[0]}"

    # ------------------------------------------------------------------
    # 1. Wi-Fi Management (Termux / Linux nmcli / Windows netsh)
    # ------------------------------------------------------------------
    async def get_wifi_info(self) -> dict[str, Any]:
        """Fetch active Wi-Fi interface details (SSID, signal, speed, local IP)."""
        system = platform.system().lower()
        termux_err = ""
        if shutil.which("termux-wifi-connectioninfo"):
            rc, out, err = await self._run_proc("termux-wifi-connectioninfo", timeout=25.0)
            if rc == 0 and out:
                try:
                    data = json.loads(out)
                    return {"ok": True, "backend": "termux-api", **data}
                except json.JSONDecodeError:
                    pass
            termux_err = err or out or "Termux:API timed out (install Termux:API app & grant Location)"

        # Android / Linux fallback without Termux:API
        if shutil.which("ip"):
            rc, out, _ = await self._run_proc("ip", "-4", "-o", "addr", "show", "wlan0", timeout=3.0)
            if rc != 0 or not out:
                rc, out, _ = await self._run_proc("ip", "-4", "-o", "addr", "show", "up", "scope", "global", timeout=3.0)
            if rc == 0 and out:
                first_line = out.splitlines()[0]
                iface_match = re.match(r"\d+:\s+([^\s:]+)", first_line)
                iface_name = iface_match.group(1) if iface_match else "wlan0"
                ip_match = re.search(r"inet\s+(\d+\.\d+\.\d+\.\d+)/", first_line)
                info: dict[str, Any] = {
                    "ok": True,
                    "backend": "ip+proc",
                    "ssid": (
                        f"Connected ({iface_name}; install Termux:API + Location for SSID)"
                        if termux_err and iface_name != "wlan0"
                        else (
                            "Connected (install Termux:API app + Location for SSID)"
                            if termux_err
                            else f"{iface_name} active"
                        )
                    ),
                    "ip": ip_match.group(1) if ip_match else "unknown",
                }
                wireless = Path("/proc/net/wireless")
                if wireless.exists():
                    for line in wireless.read_text(encoding="utf-8", errors="ignore").splitlines()[2:]:
                        if iface_name in line or "wlan0" in line:
                            cols = line.split()
                            if len(cols) >= 4:
                                info["rssi"] = cols[3].rstrip(".")
                return info

        if termux_err:
            return {"ok": False, "backend": "termux-api", "error": termux_err}

        if system == "windows":
            rc, out, err = await self._run_proc("netsh", "wlan", "show", "interfaces", timeout=6.0)
            if rc == 0:
                info: dict[str, Any] = {"ok": True, "backend": "netsh"}
                for line in out.splitlines():
                    if ":" in line:
                        k, v = line.split(":", 1)
                        key = k.strip().lower().replace(" ", "_")
                        if key in {"ssid", "bssid", "state", "signal", "radio_type", "receive_rate_(mbps)", "transmit_rate_(mbps)"}:
                            info[key] = v.strip()
                return info
            return {"ok": False, "backend": "netsh", "error": err or out}

        if shutil.which("nmcli"):
            rc, out, err = await self._run_proc(
                "nmcli", "-t", "-f", "ACTIVE,SSID,SIGNAL,RATE,FREQ", "dev", "wifi",
                timeout=6.0,
            )
            if rc == 0:
                for line in out.splitlines():
                    if line.startswith("yes:"):
                        _, ssid, sig, rate, freq = (line.split(":") + ["", "", "", "", ""])[:5]
                        return {
                            "ok": True,
                            "backend": "nmcli",
                            "ssid": ssid,
                            "signal": sig,
                            "link_speed_mbps": rate,
                            "frequency_mhz": freq,
                        }
                return {"ok": True, "backend": "nmcli", "ssid": "disconnected"}
            return {"ok": False, "backend": "nmcli", "error": err or out}

        return {"ok": False, "error": "No supported Wi-Fi backend found (install Termux:API on Android)."}

    async def scan_wifi(self) -> dict[str, Any]:
        """Scan nearby Wi-Fi networks sorted by signal strength."""
        system = platform.system().lower()
        if shutil.which("termux-wifi-scaninfo"):
            rc, out, err = await self._run_proc("termux-wifi-scaninfo", timeout=25.0)
            if rc == 0 and out:
                try:
                    raw = json.loads(out)
                    if isinstance(raw, list):
                        networks = [
                            {
                                "ssid": item.get("ssid") or "<hidden>",
                                "rssi": item.get("rssi", -100),
                                "freq": item.get("frequency_mhz", 0),
                                "security": item.get("capabilities", ""),
                            }
                            for item in raw
                        ]
                        networks.sort(key=lambda x: int(x["rssi"]), reverse=True)
                        return {"ok": True, "backend": "termux-api", "networks": networks[:15]}
                except json.JSONDecodeError:
                    pass
            return {"ok": False, "error": err or out or "Scan failed (ensure Location is enabled on Android)."}

        if system == "windows":
            rc, out, err = await self._run_proc("netsh", "wlan", "show", "networks", "mode=bssid", timeout=8.0)
            if rc == 0:
                networks = []
                cur: dict[str, Any] = {}
                for line in out.splitlines():
                    line = line.strip()
                    if line.startswith("SSID ") and ":" in line:
                        if cur.get("ssid"):
                            networks.append(cur)
                        cur = {"ssid": line.split(":", 1)[1].strip() or "<hidden>", "rssi": 0}
                    elif line.startswith("Signal") and ":" in line:
                        cur["signal"] = line.split(":", 1)[1].strip()
                if cur.get("ssid"):
                    networks.append(cur)
                return {"ok": True, "backend": "netsh", "networks": networks[:15]}
            return {"ok": False, "error": err or out}

        if shutil.which("nmcli"):
            rc, out, err = await self._run_proc(
                "nmcli", "-t", "-f", "SSID,SIGNAL,SECURITY", "dev", "wifi", "list",
                timeout=10.0,
            )
            if rc == 0:
                nets = []
                for line in out.splitlines():
                    parts = line.split(":", 2)
                    if parts[0]:
                        nets.append({"ssid": parts[0], "signal": parts[1] if len(parts) > 1 else "", "security": parts[2] if len(parts) > 2 else ""})
                return {"ok": True, "backend": "nmcli", "networks": nets[:15]}
            return {"ok": False, "error": err or out}

        return {"ok": False, "error": "No Wi-Fi scanner backend available."}

    async def connect_wifi(self, ssid: str, password: str | None = None) -> dict[str, Any]:
        """Attempt to connect the device to a specified Wi-Fi SSID."""
        ssid_clean = ssid.strip()
        if not ssid_clean:
            return {"ok": False, "error": "SSID cannot be empty."}

        system = platform.system().lower()
        if system == "windows":
            rc, out, err = await self._run_proc("netsh", "wlan", "connect", f"name={ssid_clean}", timeout=10.0)
            return {"ok": rc == 0, "message": out or err}

        if shutil.which("nmcli"):
            args = ["nmcli", "dev", "wifi", "connect", ssid_clean]
            if password:
                args.extend(["password", password])
            rc, out, err = await self._run_proc(*args, timeout=15.0)
            return {"ok": rc == 0, "message": out or err}

        # Android / Termux: `cmd wifi connect-network` (requires shell/root privileges on Android 11+)
        if shutil.which("cmd"):
            sec_args = ["wpa2", password] if password else ["open"]
            rc, out, err = await self._run_proc("cmd", "wifi", "connect-network", ssid_clean, *sec_args, timeout=12.0)
            if rc == 0:
                return {"ok": True, "message": out or f"Connect request sent for {ssid_clean}"}
            if shutil.which("su"):
                cmd_str = " ".join(["cmd", "wifi", "connect-network", f"'{ssid_clean}'", *(f"'{a}'" for a in sec_args)])
                rc2, out2, err2 = await self._run_proc("su", "-c", cmd_str, timeout=12.0)
                if rc2 == 0:
                    return {"ok": True, "message": out2 or f"Connected to {ssid_clean} (root)"}
                return {"ok": False, "error": err2 or out2 or err}
            return {
                "ok": False,
                "error": (
                    "Android restricts unprivileged Wi-Fi switching without root/ADB permissions "
                    f"({err or out})."
                ),
            }

        return {"ok": False, "error": "No Wi-Fi connect backend supported on this OS."}

    async def set_wifi_enabled(self, enabled: bool) -> dict[str, Any]:
        """Enable or disable Wi-Fi adapter where OS permits."""
        if shutil.which("termux-wifi-enable"):
            rc, out, err = await self._run_proc("termux-wifi-enable", "true" if enabled else "false", timeout=12.0)
            if rc == 0:
                return {"ok": True, "enabled": enabled, "message": out or f"Wi-Fi {'enabled' if enabled else 'disabled'}"}
            return {"ok": False, "error": err or out}

        if shutil.which("nmcli"):
            rc, out, err = await self._run_proc("nmcli", "radio", "wifi", "on" if enabled else "off", timeout=6.0)
            return {"ok": rc == 0, "enabled": enabled, "message": out or err}

        if shutil.which("su"):
            rc, out, err = await self._run_proc("su", "-c", f"svc wifi {'enable' if enabled else 'disable'}", timeout=6.0)
            return {"ok": rc == 0, "enabled": enabled, "message": out or err}

        return {"ok": False, "error": "Wi-Fi toggle not permitted without Termux:API or root."}

    # ------------------------------------------------------------------
    # 2. Network Speedtest & Diagnostics
    # ------------------------------------------------------------------
    async def run_speedtest(self, download_bytes: int = 8_000_000, upload_bytes: int = 1_500_000) -> dict[str, Any]:
        """Measure latency, jitter, download Mbps, and upload Mbps via Cloudflare edge."""
        latencies: list[float] = []
        colo = "unknown"
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(25.0, connect=8.0)) as client:
                for _ in range(3):
                    t0 = time.perf_counter()
                    r = await client.get("https://speed.cloudflare.com/__down?bytes=0")
                    latencies.append((time.perf_counter() - t0) * 1000.0)
                    if "cf-ray" in r.headers:
                        colo = r.headers["cf-ray"].split("-")[-1]

                t_dl_start = time.perf_counter()
                received = 0
                async with client.stream("GET", f"https://speed.cloudflare.com/__down?bytes={download_bytes}") as resp:
                    async for chunk in resp.aiter_bytes(65536):
                        received += len(chunk)
                dl_elapsed = max(0.05, time.perf_counter() - t_dl_start)
                dl_mbps = (received * 8.0) / (dl_elapsed * 1_000_000.0)

                payload = b"0" * upload_bytes
                t_ul_start = time.perf_counter()
                await client.post("https://speed.cloudflare.com/__up", content=payload)
                ul_elapsed = max(0.05, time.perf_counter() - t_ul_start)
                ul_mbps = (upload_bytes * 8.0) / (ul_elapsed * 1_000_000.0)
        except (httpx.HTTPError, OSError, ValueError) as exc:
            return {"ok": False, "error": f"Speedtest failed: {exc}"}

        avg_ping = sum(latencies) / len(latencies)
        jitter = max(latencies) - min(latencies)
        return {
            "ok": True,
            "ping_ms": round(avg_ping, 1),
            "jitter_ms": round(jitter, 1),
            "download_mbps": round(dl_mbps, 2),
            "upload_mbps": round(ul_mbps, 2),
            "bytes_tested": received,
            "colo": colo,
        }

    async def ping_host(self, host: str = "1.1.1.1") -> dict[str, Any]:
        """Measure TCP connect RTT to a host on port 443/80."""
        target = host.strip()
        if target.startswith("http"):
            target = urlparse(target).hostname or "1.1.1.1"
        if not target:
            return {"ok": False, "host": host, "error": "Invalid host."}
        times: list[float] = []
        for port in (443, 80):
            try:
                for _ in range(3):
                    t0 = time.perf_counter()
                    _, writer = await asyncio.wait_for(asyncio.open_connection(target, port), timeout=4.0)
                    times.append((time.perf_counter() - t0) * 1000.0)
                    writer.close()
                    await writer.wait_closed()
                break
            except (OSError, ValueError):
                continue
        if not times:
            return {"ok": False, "host": target, "error": "Host unreachable on ports 443/80."}
        return {
            "ok": True,
            "host": target,
            "avg_ms": round(sum(times) / len(times), 1),
            "min_ms": round(min(times), 1),
            "max_ms": round(max(times), 1),
        }

    async def get_ip_info(self) -> dict[str, Any]:
        """Fetch local LAN/Tailscale IPs, public IP, and SSH daemon status."""
        local_ips: list[str] = []
        try:
            hostname = socket.gethostname()
            for res in socket.getaddrinfo(hostname, None, socket.AF_INET):
                ip = str(res[4][0])
                if not ip.startswith("127.") and ip not in local_ips:
                    local_ips.append(ip)
        except OSError:
            pass

        if shutil.which("ip"):
            rc, out, _ = await self._run_proc("ip", "-4", "-o", "addr", "show", timeout=3.0)
            if rc == 0:
                for match in re.finditer(r"inet\s+(\d+\.\d+\.\d+\.\d+)/", out):
                    ip = match.group(1)
                    if not ip.startswith("127.") and ip not in local_ips:
                        local_ips.append(ip)

        public_ip = "unknown"
        colo = ""
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                r = await client.get("https://1.1.1.1/cdn-cgi/trace")
                for line in r.text.splitlines():
                    if line.startswith("ip="):
                        public_ip = line.split("=", 1)[1].strip()
                    elif line.startswith("colo="):
                        colo = line.split("=", 1)[1].strip()
        except httpx.HTTPError:
            pass

        sshd_running = False
        if shutil.which("pgrep"):
            rc, _, _ = await self._run_proc("pgrep", "-x", "sshd", timeout=2.0)
            sshd_running = rc == 0

        return {
            "ok": True,
            "public_ip": public_ip,
            "colo": colo,
            "local_ips": local_ips,
            "sshd_running": sshd_running,
        }

    async def dns_lookup(self, domain: str) -> dict[str, Any]:
        """Resolve IPv4/IPv6 DNS records for a domain."""
        clean = urlparse(domain).hostname if "://" in domain else domain.strip()
        if not clean:
            return {"ok": False, "error": "Invalid domain"}
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(clean, None)
            addrs = sorted({str(item[4][0]) for item in infos})
            return {"ok": True, "domain": clean, "addresses": addrs[:12]}
        except OSError as exc:
            return {"ok": False, "domain": clean, "error": str(exc)}

    async def probe_url(self, url: str) -> dict[str, Any]:
        """Inspect URL headers (final URL, size, filename, resume support) without downloading."""
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=12.0) as client:
                resp = await client.head(url)
                if resp.status_code >= 400:
                    async with client.stream("GET", url) as g_resp:
                        return self._extract_probe(g_resp)
                return self._extract_probe(resp)
        except (httpx.HTTPError, OSError, ValueError) as exc:
            return {"ok": False, "error": str(exc)}

    @staticmethod
    def _extract_probe(resp: httpx.Response) -> dict[str, Any]:
        size_hdr = resp.headers.get("content-length")
        return {
            "ok": resp.status_code < 400,
            "status_code": resp.status_code,
            "final_url": str(resp.url),
            "content_type": resp.headers.get("content-type", "unknown"),
            "content_length": int(size_hdr) if size_hdr and size_hdr.isdigit() else 0,
            "accept_ranges": resp.headers.get("accept-ranges", "none"),
            "content_disposition": resp.headers.get("content-disposition", ""),
        }

    def get_net_stats(self) -> dict[str, Any]:
        """Read cumulative RX/TX interface counters from /proc/net/dev (Linux/Termux)."""
        proc_path = Path("/proc/net/dev")
        if not proc_path.exists():
            return {"ok": False, "error": "/proc/net/dev not available on this OS."}
        interfaces: list[dict[str, Any]] = []
        for line in proc_path.read_text(encoding="utf-8", errors="ignore").splitlines()[2:]:
            if ":" not in line:
                continue
            iface, stats = line.split(":", 1)
            iface = iface.strip()
            if iface == "lo":
                continue
            cols = stats.split()
            if len(cols) >= 10:
                interfaces.append(
                    {
                        "iface": iface,
                        "rx_bytes": int(cols[0]),
                        "tx_bytes": int(cols[8]),
                    }
                )
        return {"ok": True, "interfaces": interfaces}

    # ------------------------------------------------------------------
    # 3. Shallow Storage Explorer & Cleanup Sorter
    # ------------------------------------------------------------------
    def get_storage_summary(self) -> dict[str, Any]:
        """Return disk space summary and shallow directory breakdown."""
        self._root.mkdir(parents=True, exist_ok=True)
        usage = shutil.disk_usage(self._root)
        entries = self._scan_shallow(max_depth=2)
        files_only = [e for e in entries if not e.is_dir]
        total_dl_bytes = sum(e.size for e in files_only)
        return {
            "ok": True,
            "root": str(self._root),
            "free_bytes": usage.free,
            "used_bytes": usage.used,
            "total_bytes": usage.total,
            "managed_files": len(files_only),
            "managed_bytes": total_dl_bytes,
        }

    def _scan_shallow(self, max_depth: int = 2, subdir: str = "") -> list[FileEntry]:
        """Scan up to `max_depth` levels deep inside `download_dir`."""
        base = self._safe_path(subdir)
        if not base.exists() or not base.is_dir():
            return []

        results: list[FileEntry] = []

        def _walk(current: Path, depth: int) -> None:
            try:
                with os.scandir(current) as it:
                    for entry in it:
                        try:
                            st = entry.stat(follow_symlinks=False)
                        except OSError:
                            continue
                        p = Path(entry.path)
                        rel = p.relative_to(self._root).as_posix()
                        is_dir = entry.is_dir(follow_symlinks=False)
                        results.append(
                            FileEntry(
                                rel_path=rel,
                                name=entry.name,
                                size=0 if is_dir else int(st.st_size),
                                mtime=float(st.st_mtime),
                                is_dir=is_dir,
                            )
                        )
                        if is_dir and depth < max_depth:
                            _walk(p, depth + 1)
            except OSError:
                return

        _walk(base, 1)
        return results

    def list_files(
        self,
        sort_by: str = "size",
        page: int = 0,
        page_size: int = 8,
        subdir: str = "",
        files_only: bool = False,
    ) -> dict[str, Any]:
        """List shallow files/folders sorted by size, date, or name with pagination."""
        entries = self._scan_shallow(max_depth=2, subdir=subdir)
        if files_only:
            entries = [e for e in entries if not e.is_dir]

        if sort_by == "date":
            entries.sort(key=lambda e: e.mtime, reverse=True)
        elif sort_by == "name":
            entries.sort(key=lambda e: (not e.is_dir, e.name.lower()))
        else:
            entries.sort(key=lambda e: e.size, reverse=True)

        total = len(entries)
        total_pages = max(1, (total + page_size - 1) // page_size)
        safe_page = max(0, min(page, total_pages - 1))
        start = safe_page * page_size
        slice_items = [e.to_dict() for e in entries[start : start + page_size]]
        return {
            "ok": True,
            "sort_by": sort_by,
            "page": safe_page,
            "total_pages": total_pages,
            "total_items": total,
            "items": slice_items,
        }

    def find_largest_files(self, limit: int = 12) -> dict[str, Any]:
        """Return the top N largest files (shallow scan <= 2 levels)."""
        entries = [e for e in self._scan_shallow(max_depth=2) if not e.is_dir]
        entries.sort(key=lambda e: e.size, reverse=True)
        return {"ok": True, "items": [e.to_dict() for e in entries[:limit]]}

    def find_old_files(self, days: int = 7, limit: int = 15) -> dict[str, Any]:
        """Return files older than `days` days for cleanup."""
        cutoff = time.time() - (max(1, days) * 86400)
        entries = [e for e in self._scan_shallow(max_depth=2) if not e.is_dir and e.mtime < cutoff]
        entries.sort(key=lambda e: e.size, reverse=True)
        return {"ok": True, "days": days, "items": [e.to_dict() for e in entries[:limit]]}

    def find_orphans(self, active_file_paths: set[str]) -> dict[str, Any]:
        """Find stale `.aria2` control files or orphan partial files not in active/paused queue."""
        resolved_active = {str(Path(p).resolve()) for p in active_file_paths if p}
        orphans: list[dict[str, Any]] = []
        for entry in self._scan_shallow(max_depth=2):
            if entry.is_dir:
                continue
            full = self._safe_path(entry.rel_path)
            if entry.name.endswith(".aria2"):
                payload = Path(str(full)[:-6])
                if str(payload.resolve()) not in resolved_active:
                    orphans.append(entry.to_dict())
            elif (Path(f"{full}.aria2")).exists() and str(full.resolve()) not in resolved_active:
                orphans.append(entry.to_dict())
        return {"ok": True, "items": orphans[:20]}

    def search_files(self, query: str, limit: int = 15) -> dict[str, Any]:
        """Case-insensitive shallow filename search."""
        needle = query.strip().lower()
        if not needle:
            return {"ok": False, "error": "Search query cannot be empty."}
        matches = [
            e.to_dict()
            for e in self._scan_shallow(max_depth=2)
            if needle in e.name.lower()
        ]
        return {"ok": True, "query": query, "items": matches[:limit]}

    def delete_file(self, rel_path: str) -> dict[str, Any]:
        """Safely delete a file or empty directory inside `download_dir`."""
        target = self._safe_path(rel_path)
        if target == self._root:
            raise ValueError("Refusing to delete root download directory.")
        if not target.exists():
            return {"ok": False, "error": f"Not found: {rel_path}"}
        size = 0
        if target.is_dir():
            shutil.rmtree(target)
        else:
            size = target.stat().st_size
            target.unlink()
            ctrl = Path(f"{target}.aria2")
            if ctrl.exists() and ctrl.is_file():
                ctrl.unlink()
        return {"ok": True, "deleted": rel_path, "freed_bytes": size}

    def rename_file(self, rel_path: str, new_name: str) -> dict[str, Any]:
        """Rename a file inside `download_dir` safely."""
        src = self._safe_path(rel_path)
        if not src.exists():
            return {"ok": False, "error": f"Not found: {rel_path}"}
        clean_name = Path(new_name.strip()).name
        if not clean_name or clean_name in {".", ".."}:
            return {"ok": False, "error": "Invalid target filename."}
        dest = (src.parent / clean_name).resolve()
        if self._root not in dest.parents:
            raise ValueError("Target escapes download directory.")
        src.rename(dest)
        return {"ok": True, "old": rel_path, "new": dest.relative_to(self._root).as_posix()}

    def mkdir_rel(self, rel_path: str) -> dict[str, Any]:
        """Create a subdirectory inside `download_dir`."""
        target = self._safe_path(rel_path)
        target.mkdir(parents=True, exist_ok=True)
        return {"ok": True, "created": target.relative_to(self._root).as_posix()}

    def move_file(self, src_rel: str, dest_dir_rel: str) -> dict[str, Any]:
        """Move a file into a subdirectory inside `download_dir`."""
        src = self._safe_path(src_rel)
        dest_dir = self._safe_path(dest_dir_rel)
        if not src.exists():
            return {"ok": False, "error": f"Source not found: {src_rel}"}
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / src.name
        shutil.move(str(src), str(dest))
        return {"ok": True, "moved_to": dest.relative_to(self._root).as_posix()}

    def compute_hashes(self, rel_path: str) -> dict[str, Any]:
        """Compute MD5 and SHA-256 digests of a file inside `download_dir`."""
        target = self._safe_path(rel_path)
        if not target.exists() or not target.is_file():
            return {"ok": False, "error": f"File not found: {rel_path}"}
        md5 = hashlib.md5()
        sha256 = hashlib.sha256()
        with target.open("rb") as fh:
            while chunk := fh.read(1024 * 1024):
                md5.update(chunk)
                sha256.update(chunk)
        return {
            "ok": True,
            "file": rel_path,
            "size": target.stat().st_size,
            "md5": md5.hexdigest(),
            "sha256": sha256.hexdigest(),
        }

    # ------------------------------------------------------------------
    # 4. Device Health, Battery, Power, Clipboard & Logs
    # ------------------------------------------------------------------
    def get_sysinfo(self) -> dict[str, Any]:
        """Gather CPU load, RAM stats, uptime, and runtime metadata."""
        mem_total = 0
        mem_avail = 0
        meminfo = Path("/proc/meminfo")
        if meminfo.exists():
            for line in meminfo.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.startswith("MemTotal:"):
                    mem_total = int(line.split()[1]) * 1024
                elif line.startswith("MemAvailable:"):
                    mem_avail = int(line.split()[1]) * 1024

        uptime_sec = 0
        uptime_file = Path("/proc/uptime")
        if uptime_file.exists():
            uptime_sec = int(float(uptime_file.read_text(encoding="utf-8").split()[0]))

        load_avg = os.getloadavg() if hasattr(os, "getloadavg") else (0.0, 0.0, 0.0)
        return {
            "ok": True,
            "os": f"{platform.system()} {platform.release()}",
            "machine": platform.machine(),
            "python": platform.python_version(),
            "mem_total": mem_total,
            "mem_available": mem_avail,
            "uptime_seconds": uptime_sec,
            "load_avg": [round(x, 2) for x in load_avg],
        }

    @staticmethod
    def _read_sysfs_battery() -> dict[str, Any] | None:
        cap_file = Path("/sys/class/power_supply/battery/capacity")
        if cap_file.exists():
            try:
                pct = int(cap_file.read_text(encoding="utf-8").strip())
                status_file = Path("/sys/class/power_supply/battery/status")
                status = status_file.read_text(encoding="utf-8").strip() if status_file.exists() else "Unknown"
                return {"ok": True, "backend": "sysfs", "percentage": pct, "status": status}
            except OSError:
                pass
        return None

    async def get_battery_status(self, allow_termux_api: bool = True) -> dict[str, Any]:
        """Read battery level, temperature, and charging state without triggering background Termux:API crashes."""
        sysfs_data = self._read_sysfs_battery()
        if sysfs_data is not None:
            return sysfs_data

        if not allow_termux_api:
            return {"ok": False, "error": "Battery sysfs unavailable in background mode."}

        # Try root/ADB dumpsys battery before Termux:API (avoids LocalSocket IPC entirely)
        for runner in ("su", "adb"):
            if shutil.which(runner):
                args = (runner, "-c", "dumpsys battery") if runner == "su" else (runner, "shell", "dumpsys", "battery")
                rc, out, _ = await self._run_proc(*args, timeout=6.0)
                if rc == 0 and "level:" in out:
                    level_m = re.search(r"level:\s*(\d+)", out)
                    temp_m = re.search(r"temperature:\s*(\d+)", out)
                    status_m = re.search(r"status:\s*(\d+)", out)
                    if level_m:
                        st_map = {"2": "CHARGING", "3": "DISCHARGING", "4": "NOT_CHARGING", "5": "FULL"}
                        res: dict[str, Any] = {
                            "ok": True,
                            "backend": f"{runner}-dumpsys",
                            "percentage": int(level_m.group(1)),
                            "status": st_map.get(status_m.group(1), "Unknown") if status_m else "Unknown",
                        }
                        if temp_m:
                            res["temperature"] = round(int(temp_m.group(1)) / 10.0, 1)
                        return res

        if shutil.which("termux-battery-status"):
            rc, out, err = await self._run_proc("termux-battery-status", timeout=25.0)
            if rc == 0 and out:
                try:
                    data = json.loads(out)
                    return {"ok": True, "backend": "termux-api", **data}
                except json.JSONDecodeError:
                    pass

        return {"ok": False, "error": "Battery telemetry unavailable (install Termux:API companion app on Android)."}

    async def get_clipboard(self) -> dict[str, Any]:
        """Read remote device clipboard via Termux:API."""
        if shutil.which("termux-clipboard-get"):
            rc, out, err = await self._run_proc("termux-clipboard-get", timeout=12.0)
            return {"ok": rc == 0, "text": out[:3500], "error": err}
        return {"ok": False, "error": "termux-clipboard-get not available."}

    async def set_clipboard(self, text: str) -> dict[str, Any]:
        """Write text to remote device clipboard via Termux:API."""
        if shutil.which("termux-clipboard-set"):
            proc = None
            try:
                proc = await asyncio.create_subprocess_exec(
                    "termux-clipboard-set",
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                _, err_b = await asyncio.wait_for(proc.communicate(input=text.encode("utf-8")), timeout=12.0)
                return {"ok": proc.returncode == 0, "error": err_b.decode("utf-8", errors="replace")}
            except asyncio.TimeoutError:
                if proc is not None:
                    try:
                        proc.kill()
                        await proc.wait()
                    except ProcessLookupError:
                        pass
                return {"ok": False, "error": "Timed out running termux-clipboard-set"}
            except OSError as exc:
                return {"ok": False, "error": str(exc)}
        return {"ok": False, "error": "termux-clipboard-set not available."}

    async def set_wakelock(self, enabled: bool) -> dict[str, Any]:
        """Acquire or release Termux wake-lock."""
        cmd = "termux-wake-lock" if enabled else "termux-wake-unlock"
        if not shutil.which(cmd):
            return {"ok": False, "error": f"{cmd} not found."}
        rc, out, err = await self._run_proc(cmd, timeout=12.0)
        return {"ok": rc == 0, "enabled": enabled, "message": out or err or cmd}

    async def locate_device(self) -> dict[str, Any]:
        """Vibrate and show a toast notification to help locate the secondary phone."""
        actions: list[str] = []
        if shutil.which("termux-vibrate"):
            await self._run_proc("termux-vibrate", "-d", "1000", timeout=12.0)
            actions.append("vibrated")
        if shutil.which("termux-toast"):
            await self._run_proc("termux-toast", "Remote Download Manager Ping!", timeout=12.0)
            actions.append("toast")
        if shutil.which("termux-torch"):
            await self._run_proc("termux-torch", "on", timeout=10.0)
            await asyncio.sleep(0.7)
            await self._run_proc("termux-torch", "off", timeout=10.0)
            actions.append("torch-flash")
        if not actions:
            return {"ok": False, "error": "No Termux:API alert utilities found."}
        return {"ok": True, "actions": actions}

    async def get_processes(self) -> dict[str, Any]:
        """List active download-manager related processes (aria2c, main.py, sshd)."""
        if shutil.which("pgrep"):
            rc, out, _ = await self._run_proc("pgrep", "-af", "aria2c|main.py|sshd", timeout=4.0)
            lines = out.splitlines() if rc == 0 and out else []
            return {"ok": True, "processes": lines[:20]}
        return {"ok": False, "error": "pgrep unavailable on this OS."}

    def _redact_secrets(self, text: str) -> str:
        """Mask configured tokens/secrets from command or log output."""
        redacted = text
        for secret in (
            self._settings.telegram_bot_token,
            self._settings.aria2_rpc_secret,
            self._settings.device_auth_token or "",
        ):
            if secret and len(secret) > 4:
                redacted = redacted.replace(secret, "[REDACTED]")
        return redacted

    def tail_log(self, kind: str = "bot", lines: int = 30) -> dict[str, Any]:
        """Read the last N lines of a log file with secrets automatically redacted."""
        mapping = {
            "bot": self._settings.log_dir / "bot.log",
            "aria2": self._settings.log_dir / "aria2.log",
            "supervisor": self._settings.log_dir / "supervisor.log",
        }
        path = mapping.get(kind.lower())
        if not path or not path.exists():
            return {"ok": False, "error": f"Log file not found for '{kind}'."}
        raw_lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()[-max(5, min(100, lines)) :]
        joined = self._redact_secrets("\n".join(raw_lines))
        return {"ok": True, "kind": kind, "content": joined[-3500:]}

    async def run_shell(
        self,
        command: str,
        cwd: str | None = None,
        timeout: float = 30.0,
    ) -> dict[str, Any]:
        """Execute a shell command on the host/Termux device with bounded output & timeout."""
        cmd_clean = command.strip()
        if not cmd_clean:
            return {"ok": False, "error": "Command cannot be empty."}

        bounded_timeout = max(1.0, min(300.0, float(timeout or 30.0)))

        if cwd:
            candidate = Path(os.path.expanduser(cwd)).resolve()
            if not candidate.exists() or not candidate.is_dir():
                return {"ok": False, "error": f"Working directory not found: {cwd}"}
            work_dir = candidate
        else:
            work_dir = self._shell_cwd if self._shell_cwd.is_dir() else self._root

        system = platform.system().lower()
        is_windows = system == "windows"
        if is_windows:
            if shutil.which("powershell"):
                argv = ["powershell", "-NoProfile", "-Command", cmd_clean]
            else:
                argv = ["cmd", "/c", cmd_clean]
        else:
            env_shell = os.environ.get("SHELL", "").strip()
            if env_shell and Path(env_shell).is_file() and os.access(env_shell, os.X_OK):
                shell_exe = env_shell
            else:
                shell_exe = shutil.which("bash") or shutil.which("sh") or "/bin/sh"
            wrapped = (
                "{\n"
                f"{cmd_clean}\n"
                "}\n"
                "__rdm_rc=$?\n"
                "printf '\\n__RDM_CWD__:%s\\n' \"$PWD\"\n"
                "exit $__rdm_rc\n"
            )
            argv = [shell_exe, "-c", wrapped]

        env = os.environ.copy()
        env.setdefault("PAGER", "cat")
        env.setdefault("GIT_TERMINAL_PROMPT", "0")
        env.setdefault("DEBIAN_FRONTEND", "noninteractive")
        env.setdefault("PYTHONUNBUFFERED", "1")
        env.setdefault("TERM", "xterm-256color")
        env.setdefault("FORCE_COLOR", "1")
        env.setdefault("CLICOLOR_FORCE", "1")

        started = time.monotonic()
        max_capture_bytes = 128 * 1024
        stdout_buf = bytearray()
        stderr_buf = bytearray()
        stdout_truncated = False
        stderr_truncated = False

        async def _drain(stream: asyncio.StreamReader | None, buf: bytearray, flag_setter: str) -> None:
            nonlocal stdout_truncated, stderr_truncated
            if stream is None:
                return
            while True:
                chunk = await stream.read(4096)
                if not chunk:
                    break
                if len(buf) < max_capture_bytes:
                    take = min(len(chunk), max_capture_bytes - len(buf))
                    buf.extend(chunk[:take])
                    if take < len(chunk):
                        if flag_setter == "out":
                            stdout_truncated = True
                        else:
                            stderr_truncated = True
                else:
                    if flag_setter == "out":
                        stdout_truncated = True
                    else:
                        stderr_truncated = True

        proc: asyncio.subprocess.Process | None = None
        try:
            proc = await asyncio.create_subprocess_exec(
                *argv,
                cwd=str(work_dir),
                env=env,
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                start_new_session=not is_windows,
            )
        except OSError as exc:
            return {"ok": False, "command": cmd_clean, "cwd": str(work_dir), "error": str(exc)}

        out_task = asyncio.create_task(_drain(proc.stdout, stdout_buf, "out"))
        err_task = asyncio.create_task(_drain(proc.stderr, stderr_buf, "err"))

        timed_out = False
        try:
            await asyncio.wait_for(asyncio.gather(proc.wait(), out_task, err_task), timeout=bounded_timeout)
        except asyncio.TimeoutError:
            timed_out = True
            if not is_windows:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except (ProcessLookupError, PermissionError, OSError):
                    try:
                        proc.kill()
                    except ProcessLookupError:
                        pass
            else:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass
            for task in (out_task, err_task):
                if not task.done():
                    task.cancel()
            await asyncio.gather(proc.wait(), out_task, err_task, return_exceptions=True)

        duration_ms = int((time.monotonic() - started) * 1000)
        rc = 124 if timed_out else int(proc.returncode or 0)

        raw_out = stdout_buf.decode("utf-8", errors="replace")
        raw_err = stderr_buf.decode("utf-8", errors="replace")

        if not is_windows:
            match = re.search(r"(?:^|\r?\n)__RDM_CWD__:([^\r\n]+)\r?\n?$", raw_out)
            if match:
                new_cwd_str = match.group(1).strip()
                raw_out = raw_out[: match.start()]
                new_cwd = Path(new_cwd_str)
                if new_cwd.is_dir():
                    self._shell_cwd = new_cwd
                    work_dir = new_cwd

        max_chars = 10000
        clean_out = self._redact_secrets(_ANSI_RE.sub("", raw_out).rstrip("\r\n"))
        clean_err = self._redact_secrets(_ANSI_RE.sub("", raw_err).rstrip("\r\n"))

        if stdout_truncated or len(clean_out) > max_chars:
            clean_out = "... (output truncated) ...\n" + clean_out[-max_chars:]
        if stderr_truncated or len(clean_err) > max_chars:
            clean_err = "... (stderr truncated) ...\n" + clean_err[-max_chars:]

        result: dict[str, Any] = {
            "ok": (not timed_out) and rc == 0,
            "returncode": rc,
            "command": cmd_clean,
            "cwd": str(work_dir),
            "stdout": clean_out,
            "stderr": clean_err,
            "duration_ms": duration_ms,
            "timed_out": timed_out,
        }
        if timed_out:
            result["error"] = f"Command timed out after {int(bounded_timeout)}s"
        elif rc != 0:
            result["error"] = f"Exited with code {rc}"
        return result

    def reset_shell_cwd(self) -> dict[str, Any]:
        """Reset persistent shell working directory back to $HOME."""
        home = Path.home()
        self._shell_cwd = home if home.is_dir() else self._root
        self._shell_jobs: dict[str, _ShellJob] = {}
        self._pty_sessions: dict[str, _PtySession] = {}
        return {"ok": True, "cwd": str(self._shell_cwd)}

    async def start_shell_job(self, command: str, cwd: str | None = None) -> dict[str, Any]:
        """Launch a long-running background shell job and stream its output into a bounded buffer."""
        cmd_clean = command.strip()
        if not cmd_clean:
            return {"ok": False, "error": "Command cannot be empty."}

        work_dir = Path(os.path.expanduser(cwd)).resolve() if cwd else (self._shell_cwd if self._shell_cwd.is_dir() else self._root)
        if not work_dir.is_dir():
            return {"ok": False, "error": f"Working directory not found: {work_dir}"}

        is_windows = platform.system().lower() == "windows"
        if is_windows:
            argv = ["powershell", "-NoProfile", "-Command", cmd_clean] if shutil.which("powershell") else ["cmd", "/c", cmd_clean]
        else:
            env_shell = os.environ.get("SHELL", "").strip()
            shell_exe = env_shell if (env_shell and Path(env_shell).is_file() and os.access(env_shell, os.X_OK)) else (shutil.which("bash") or shutil.which("sh") or "/bin/sh")
            argv = [shell_exe, "-c", cmd_clean]

        env = os.environ.copy()
        env.setdefault("PAGER", "cat")
        env.setdefault("GIT_TERMINAL_PROMPT", "0")
        env.setdefault("DEBIAN_FRONTEND", "noninteractive")
        env.setdefault("PYTHONUNBUFFERED", "1")
        env.setdefault("TERM", "xterm-256color")
        env.setdefault("FORCE_COLOR", "1")
        env.setdefault("CLICOLOR_FORCE", "1")

        try:
            proc = await asyncio.create_subprocess_exec(
                *argv,
                cwd=str(work_dir),
                env=env,
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                start_new_session=not is_windows,
            )
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

        job_id = uuid.uuid4().hex[:8]
        job = _ShellJob(
            job_id=job_id,
            command=cmd_clean,
            cwd=str(work_dir),
            started_at=time.time(),
            proc=proc,
        )

        async def _pump() -> None:
            max_buf = 65536
            try:
                while proc.stdout is not None:
                    chunk = await proc.stdout.read(4096)
                    if not chunk:
                        break
                    job.output_buf.extend(chunk)
                    if len(job.output_buf) > max_buf:
                        del job.output_buf[: len(job.output_buf) - max_buf]
                rc = await proc.wait()
                job.returncode = int(rc)
            finally:
                job.finished_at = time.time()

        job.reader_tasks.append(asyncio.create_task(_pump()))
        self._shell_jobs[job_id] = job
        # Prune oldest finished jobs if > 10
        finished = sorted([j for j in self._shell_jobs.values() if j.finished_at is not None], key=lambda j: j.finished_at or 0)
        for old in finished[:-10]:
            self._shell_jobs.pop(old.job_id, None)

        return {"ok": True, "job_id": job_id, "command": cmd_clean, "cwd": str(work_dir), "pid": proc.pid}

    def _serialize_job(self, job: _ShellJob) -> dict[str, Any]:
        raw = job.output_buf.decode("utf-8", errors="replace")
        clean = self._redact_secrets(_ANSI_RE.sub("", raw).rstrip("\r\n"))[-8000:]
        running = job.finished_at is None and job.proc.returncode is None
        return {
            "job_id": job.job_id,
            "command": job.command,
            "cwd": job.cwd,
            "pid": job.proc.pid,
            "running": running,
            "returncode": job.returncode,
            "started_at": job.started_at,
            "finished_at": job.finished_at,
            "output": clean,
        }

    def list_shell_jobs(self) -> dict[str, Any]:
        """List active and recent background shell jobs."""
        jobs = sorted(self._shell_jobs.values(), key=lambda j: j.started_at, reverse=True)
        return {"ok": True, "jobs": [self._serialize_job(j) for j in jobs[:12]]}

    def get_shell_job(self, job_id: str) -> dict[str, Any]:
        """Fetch live status and output tail for a background shell job."""
        job = self._shell_jobs.get(job_id.strip())
        if not job:
            return {"ok": False, "error": f"Shell job '{job_id}' not found."}
        return {"ok": True, "job": self._serialize_job(job)}

    async def kill_shell_job(self, job_id: str) -> dict[str, Any]:
        """Terminate a running background shell job."""
        job = self._shell_jobs.get(job_id.strip())
        if not job:
            return {"ok": False, "error": f"Shell job '{job_id}' not found."}
        if job.finished_at is not None:
            return {"ok": True, "message": f"Job {job_id} already finished (rc={job.returncode})."}
        if platform.system().lower() != "windows":
            try:
                os.killpg(job.proc.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError, OSError):
                job.proc.kill()
        else:
            job.proc.kill()
        await job.proc.wait()
        job.returncode = int(job.proc.returncode or -9)
        job.finished_at = time.time()
        return {"ok": True, "job_id": job_id, "message": f"Killed job {job_id}."}

    def resolve_any_file(self, path_str: str) -> Path:
        """Resolve an absolute or cwd-relative file path for /getfile."""
        raw = path_str.strip()
        if not raw:
            raise ValueError("File path cannot be empty.")
        p = Path(os.path.expanduser(raw))
        if not p.is_absolute():
            p = self._shell_cwd / p
        return p.resolve()

    async def control_ssh(self, action: str) -> dict[str, Any]:
        """Start, stop, or inspect Termux `sshd`."""
        act = action.lower().strip()
        if act == "status":
            if shutil.which("pgrep"):
                rc, out, _ = await self._run_proc("pgrep", "-af", "sshd", timeout=3.0)
                return {"ok": True, "running": rc == 0, "details": out}
            return {"ok": False, "error": "pgrep unavailable."}
        if act == "start":
            if not shutil.which("sshd"):
                return {"ok": False, "error": "openssh (`sshd`) is not installed."}
            rc, out, err = await self._run_proc("sshd", timeout=5.0)
            return {"ok": rc == 0, "message": out or err or "sshd started (port 8022)"}
        if act == "stop":
            if shutil.which("pkill"):
                await self._run_proc("pkill", "-x", "sshd", timeout=4.0)
                return {"ok": True, "message": "sshd stopped."}
            return {"ok": False, "error": "pkill unavailable."}
        return {"ok": False, "error": f"Unknown ssh action: {action}"}

    async def capture_screenshot(self, output_path: Path | None = None) -> dict[str, Any]:
        """Capture the current device screen to a PNG file across Android/Linux/Windows."""
        target = output_path or (self._settings.log_dir / f"screen_{int(time.time())}.png")
        target.parent.mkdir(parents=True, exist_ok=True)
        system = platform.system().lower()

        if system == "windows":
            ps_script = (
                "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
                "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
                "$bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height); "
                "$g=[System.Drawing.Graphics]::FromImage($bmp); "
                "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); "
                f"$bmp.Save('{str(target).replace(chr(39), chr(39)*2)}',[System.Drawing.Imaging.ImageFormat]::Png); "
                "$g.Dispose(); $bmp.Dispose()"
            )
            rc, _, err = await self._run_proc("powershell", "-NoProfile", "-Command", ps_script, timeout=12.0)
            if rc == 0 and target.exists() and target.stat().st_size > 0:
                return {"ok": True, "path": str(target), "size": target.stat().st_size, "backend": "windows-dotnet"}
            return {"ok": False, "error": err or "Windows screenshot failed."}

        # Android / Termux: direct screencap, su screencap, or local ADB Wireless Debugging
        errors: list[str] = []
        if shutil.which("screencap"):
            rc, _, err = await self._run_proc("screencap", "-p", str(target), timeout=10.0)
            if rc == 0 and target.exists() and target.stat().st_size > 0:
                return {"ok": True, "path": str(target), "size": target.stat().st_size, "backend": "screencap"}
            if err:
                errors.append(f"screencap: {err}")

        if shutil.which("su"):
            rc, _, err = await self._run_proc("su", "-c", f"screencap -p '{target}'", timeout=10.0)
            if rc == 0 and target.exists() and target.stat().st_size > 0:
                return {"ok": True, "path": str(target), "size": target.stat().st_size, "backend": "su-screencap"}
            if err:
                errors.append(f"su: {err}")

        if shutil.which("adb"):
            proc = None
            try:
                proc = await asyncio.create_subprocess_exec(
                    "adb",
                    "exec-out",
                    "screencap",
                    "-p",
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=12.0)
                if proc.returncode == 0 and stdout_b.startswith(b"\x89PNG"):
                    target.write_bytes(stdout_b)
                    return {"ok": True, "path": str(target), "size": len(stdout_b), "backend": "adb"}
                err_txt = stderr_b.decode("utf-8", errors="replace").strip()
                if err_txt:
                    errors.append(f"adb: {err_txt}")
            except asyncio.TimeoutError:
                if proc is not None:
                    try:
                        proc.kill()
                        await proc.wait()
                    except ProcessLookupError:
                        pass
                errors.append("adb: Timed out running adb exec-out screencap")
            except FileNotFoundError as exc:
                errors.append(f"adb: {exc}")

        # Linux desktop fallbacks
        for tool_args in (
            ("grim", str(target)),
            ("scrot", str(target)),
            ("import", "-window", "root", str(target)),
        ):
            if shutil.which(tool_args[0]):
                rc, _, err = await self._run_proc(*tool_args, timeout=10.0)
                if rc == 0 and target.exists() and target.stat().st_size > 0:
                    return {"ok": True, "path": str(target), "size": target.stat().st_size, "backend": tool_args[0]}
                if err:
                    errors.append(f"{tool_args[0]}: {err}")

        detail = " | ".join(errors) if errors else "No screenshot backend available."
        return {
            "ok": False,
            "error": (
                f"{detail}\n"
                "On unrooted Android, install `pkg install android-tools` and pair Wireless Debugging once "
                "(`adb pair localhost:<port>` then `adb connect localhost:<port>`), or grant root `su`."
            ),
        }

    # --- Interactive PTY Shell (nano / vim / htop / interactive servers) ---

    async def start_pty_session(
        self,
        on_output: Callable[[str, str], None],
        on_exit: Callable[[str, int], None],
        session_id: str | None = None,
        cwd: str | None = None,
        cols: int = 100,
        rows: int = 30,
    ) -> dict[str, Any]:
        """Spawn a real interactive POSIX PTY shell (Termux bash/sh) with full VT100/ANSI support."""
        if platform.system().lower() == "windows":
            return {"ok": False, "error": "POSIX PTY is only supported on Termux/Linux/macOS."}

        import fcntl
        import pty
        import termios

        sid = (session_id or uuid.uuid4().hex[:8]).strip()
        if sid in self._pty_sessions and not self._pty_sessions[sid].closed:
            await self.close_pty(sid)

        work_dir = (
            Path(os.path.expanduser(cwd)).resolve()
            if cwd
            else (self._shell_cwd if self._shell_cwd.is_dir() else self._root)
        )
        if not work_dir.is_dir():
            work_dir = Path.home() if Path.home().is_dir() else self._root

        env_shell = os.environ.get("SHELL", "").strip()
        shell_exe = (
            env_shell
            if (env_shell and Path(env_shell).is_file() and os.access(env_shell, os.X_OK))
            else (shutil.which("bash") or shutil.which("sh") or "/bin/sh")
        )

        env = os.environ.copy()
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        env["PYTHONUNBUFFERED"] = "1"
        env.setdefault("LANG", "C.UTF-8")
        env.setdefault("HOME", str(Path.home()))

        master_fd, slave_fd = pty.openpty()
        safe_cols = max(20, min(300, int(cols or 100)))
        safe_rows = max(8, min(120, int(rows or 30)))
        try:
            fcntl.ioctl(
                slave_fd,
                termios.TIOCSWINSZ,
                struct.pack("HHHH", safe_rows, safe_cols, 0, 0),
            )
        except OSError:
            pass

        def _setup_ctty() -> None:
            try:
                fcntl.ioctl(0, termios.TIOCSCTTY, 0)
            except OSError:
                pass

        try:
            proc = await asyncio.create_subprocess_exec(
                shell_exe,
                "-i",
                cwd=str(work_dir),
                env=env,
                stdin=slave_fd,
                stdout=slave_fd,
                stderr=slave_fd,
                start_new_session=True,
                preexec_fn=_setup_ctty,
            )
        except OSError as exc:
            os.close(slave_fd)
            os.close(master_fd)
            return {"ok": False, "error": f"Failed to start PTY shell: {exc}"}

        os.close(slave_fd)
        os.set_blocking(master_fd, False)

        sess = _PtySession(
            session_id=sid,
            master_fd=master_fd,
            proc=proc,
            cwd=str(work_dir),
            started_at=time.time(),
        )
        self._pty_sessions[sid] = sess
        loop = asyncio.get_running_loop()

        def _finish_pty(rc: int) -> None:
            if sess.closed:
                return
            sess.closed = True
            try:
                loop.remove_reader(sess.master_fd)
            except Exception:
                pass
            try:
                os.close(sess.master_fd)
            except OSError:
                pass
            on_exit(sid, rc)

        def _on_readable() -> None:
            if sess.closed:
                return
            buf = bytearray()
            eof = False
            while len(buf) < 16384:
                try:
                    chunk = os.read(sess.master_fd, 4096)
                except BlockingIOError:
                    break
                except OSError:
                    eof = True
                    break
                if not chunk:
                    eof = True
                    break
                buf.extend(chunk)
            if buf:
                on_output(sid, base64.b64encode(bytes(buf)).decode("ascii"))
            if eof:
                _finish_pty(int(proc.returncode or 0))

        loop.add_reader(master_fd, _on_readable)

        async def _waiter() -> None:
            rc = await proc.wait()
            _finish_pty(int(rc or 0))

        sess.wait_task = asyncio.create_task(_waiter())
        return {
            "ok": True,
            "session_id": sid,
            "pid": proc.pid,
            "cwd": str(work_dir),
            "cols": safe_cols,
            "rows": safe_rows,
            "shell": shell_exe,
        }

    def write_pty_input(self, session_id: str, data_b64: str) -> dict[str, Any]:
        """Write base64-encoded keystrokes/bytes to an active PTY session."""
        sess = self._pty_sessions.get(session_id.strip())
        if not sess or sess.closed:
            return {"ok": False, "error": f"PTY session '{session_id}' not active."}
        try:
            raw = base64.b64decode(data_b64.encode("ascii"))
            if raw:
                os.write(sess.master_fd, raw)
            return {"ok": True}
        except (ValueError, OSError) as exc:
            return {"ok": False, "error": str(exc)}

    def resize_pty(self, session_id: str, cols: int, rows: int) -> dict[str, Any]:
        """Update PTY terminal dimensions (sends SIGWINCH to foreground app)."""
        sess = self._pty_sessions.get(session_id.strip())
        if not sess or sess.closed:
            return {"ok": False, "error": f"PTY session '{session_id}' not active."}
        try:
            import fcntl
            import termios

            safe_cols = max(20, min(300, int(cols or 100)))
            safe_rows = max(8, min(120, int(rows or 30)))
            fcntl.ioctl(
                sess.master_fd,
                termios.TIOCSWINSZ,
                struct.pack("HHHH", safe_rows, safe_cols, 0, 0),
            )
            return {"ok": True, "cols": safe_cols, "rows": safe_rows}
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    async def close_pty(self, session_id: str) -> dict[str, Any]:
        """Terminate an active PTY session and clean up file descriptors."""
        sess = self._pty_sessions.pop(session_id.strip(), None)
        if not sess:
            return {"ok": True, "message": "Session already closed."}
        if not sess.closed:
            sess.closed = True
            try:
                asyncio.get_running_loop().remove_reader(sess.master_fd)
            except Exception:
                pass
            try:
                os.killpg(sess.proc.pid, signal.SIGHUP)
            except (ProcessLookupError, PermissionError, OSError):
                try:
                    sess.proc.kill()
                except ProcessLookupError:
                    pass
            try:
                os.close(sess.master_fd)
            except OSError:
                pass
        if sess.wait_task and not sess.wait_task.done():
            sess.wait_task.cancel()
        return {"ok": True, "session_id": sess.session_id}

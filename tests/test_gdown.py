"""Unit tests for GDownRunner, DownloadService gdown routing, and LinkResolver HTML guard."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest

from core.download_service import DownloadService
from core.exceptions import InvalidLinkError
from core.gdrive_runner import (
    GDownRunner,
    _looks_like_html_error_file,
    parse_size_token,
    parse_tqdm_progress,
)
from core.link_resolver import LinkResolver
from core.models import TaskStatus
from core.rpc_client import Aria2RPCClient


def test_parse_size_token_and_tqdm_progress() -> None:
    assert parse_size_token("512") == 512
    assert parse_size_token("10k") == 10 * 1024
    assert parse_size_token("2.5M") == int(2.5 * 1024 * 1024)
    assert parse_size_token("1.5GiB") == int(1.5 * 1024**3)

    line = " 45%|████▌     | 45.0M/100M [00:05<00:06, 8.50MB/s]"
    parsed = parse_tqdm_progress(line)
    assert parsed is not None
    done, total, speed = parsed
    assert done == 45 * 1024 * 1024
    assert total == 100 * 1024 * 1024
    assert speed == int(8.5 * 1024 * 1024)


def test_looks_like_html_error_file(tmp_path: Path) -> None:
    html_fake_zip = tmp_path / "archive.zip"
    html_fake_zip.write_text(
        "<!DOCTYPE html><html><body>Google Drive - Virus scan warning</body></html>",
        encoding="utf-8",
    )
    assert _looks_like_html_error_file(html_fake_zip) is True

    real_html = tmp_path / "page.html"
    real_html.write_text("<html><body>Google Drive - Virus scan warning</body></html>", encoding="utf-8")
    assert _looks_like_html_error_file(real_html) is False

    real_zip = tmp_path / "good.zip"
    real_zip.write_bytes(b"PK\x03\x04actual zip payload")
    assert _looks_like_html_error_file(real_zip) is False


class _FakeStdout:
    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = list(chunks)

    async def read(self, _: int = 512) -> bytes:
        await asyncio.sleep(0)
        if not self._chunks:
            return b""
        return self._chunks.pop(0)


class _FakeProc:
    def __init__(self, chunks: list[bytes], returncode: int = 0) -> None:
        self.stdout = _FakeStdout(chunks)
        self._rc = returncode
        self.returncode: int | None = None
        self.terminated = False

    async def wait(self) -> int:
        self.returncode = self._rc
        return self._rc

    def terminate(self) -> None:
        self.terminated = True
        self.returncode = -15

    def kill(self) -> None:
        self.terminated = True
        self.returncode = -9


async def test_gdown_runner_lifecycle_and_service_merge(tmp_path: Path) -> None:
    out_file = tmp_path / "movie.mkv"
    out_file.write_bytes(b"MKV_DATA_1234567890")

    chunks = [
        b"Downloading...\nFrom: https://drive.google.com/uc?id=123\n",
        f"To: {out_file}\r".encode("utf-8"),
        b" 50%|#####     | 10.0M/20.0M [00:01<00:01, 10.0MB/s]\r",
        b"100%|##########| 20.0M/20.0M [00:02<00:00, 10.0MB/s]\n",
    ]
    fake_proc = _FakeProc(chunks, returncode=0)

    def aria2_handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        method = body["method"]
        if method in {"aria2.tellActive", "aria2.tellWaiting", "aria2.tellStopped"}:
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": []})
        if method == "aria2.getGlobalStat":
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {"downloadSpeed": "0", "uploadSpeed": "0", "numActive": "0", "numWaiting": "0", "numStopped": "0"},
                },
            )
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": "ok"})

    rpc = Aria2RPCClient("http://127.0.0.1:6800/jsonrpc", secret="s")
    await rpc.aclose()
    rpc._client = httpx.AsyncClient(transport=httpx.MockTransport(aria2_handler))

    runner = GDownRunner(download_dir=tmp_path)
    service = DownloadService(rpc=rpc, download_dir=tmp_path, gdown_runner=runner)

    with (
        patch("core.gdrive_runner.find_gdown_command", return_value=["gdown"]),
        patch("asyncio.create_subprocess_exec", return_value=fake_proc),
    ):
        task = await service.queue_download("1AbCdEfGhIjKlMnOpQrStUv", engine="gdown")
        assert task.gid.startswith("gd_")

        # Let background reader finish
        await asyncio.sleep(0.05)

        done_task = await service.get_task(task.gid)
        assert done_task.status == TaskStatus.COMPLETE
        assert done_task.filename == "movie.mkv"

        tasks, stats = await service.list_tasks()
        assert any(t.gid == task.gid for t in tasks)
        assert stats.num_stopped == 1

        raw = await service.get_task_raw(task.gid)
        assert raw["engine"] == "gdown"

        await service.purge_stopped()
        tasks_after, _ = await service.list_tasks()
        assert not any(t.gid == task.gid for t in tasks_after)

    await rpc.aclose()


async def test_link_resolver_rejects_persistent_html_confirm_page() -> None:
    interstitial = (
        '<form action="https://drive.usercontent.google.com/download" method="get">'
        '<input type="hidden" name="id" value="FILE1234567890">'
        '<input type="hidden" name="confirm" value="t">'
        "</form>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if "drive.google.com" in str(request.url):
            return httpx.Response(
                200,
                headers={"content-type": "text/html; charset=utf-8", "set-cookie": "NID=abc123; Path=/"},
                text=interstitial,
            )
        return httpx.Response(
            200,
            headers={"content-type": "text/html; charset=utf-8"},
            text="<html><body>Still an HTML warning page</body></html>",
        )

    resolver = LinkResolver()
    orig_async_client = httpx.AsyncClient

    def patched_client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return orig_async_client(*args, **kwargs)

    with patch("core.link_resolver.httpx.AsyncClient", side_effect=patched_client):
        with pytest.raises(InvalidLinkError, match="HTML confirmation page"):
            await resolver.resolve("https://drive.google.com/file/d/FILE1234567890/view")

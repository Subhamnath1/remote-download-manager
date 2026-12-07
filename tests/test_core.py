"""Unit tests for LinkResolver, Aria2RPCClient, and DownloadService."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest

from core.download_service import DownloadService
from core.exceptions import (
    DownloadNotFoundError,
    InvalidLinkError,
    RPCAuthError,
    RPCConnectionError,
)
from core.link_resolver import LinkResolver
from core.models import TaskStatus
from core.rpc_client import Aria2RPCClient


def test_link_resolver_extracts_urls_and_gdrive_id() -> None:
    text = "First: https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing\nSecond: https://example.com/file.iso."
    urls = LinkResolver.extract_urls(text)
    assert len(urls) == 2
    assert urls[1] == "https://example.com/file.iso"
    assert (
        LinkResolver.extract_google_drive_id(urls[0])
        == "1AbCdEfGhIjKlMnOpQrStUvWxYz"
    )


def test_link_resolver_rejects_invalid_scheme() -> None:
    with pytest.raises(InvalidLinkError):
        LinkResolver.validate_url("file:///etc/passwd")


def test_gdrive_confirm_form_extraction() -> None:
    sample_html = (
        '<form id="download-form" action="https://drive.usercontent.google.com/download" method="get">'
        '<input type="hidden" name="id" value="FILE1234567890">'
        '<input name="export" value="download" type="hidden">'
        '<input value="t" name="confirm" type="hidden">'
        '<input type="hidden" name="uuid" value="abc-uuid-123">'
        "</form>"
        '<span class="uc-name-size"><a href="/open?id=FILE1234567890">archive_2026.zip</a> (2.1G)</span>'
    )
    resolved = LinkResolver._extract_gdrive_confirm_url(sample_html, "FILE1234567890")
    assert "drive.usercontent.google.com/download" in resolved
    assert "uuid=abc-uuid-123" in resolved
    assert "confirm=t" in resolved
    assert "export=download" in resolved
    assert LinkResolver._extract_gdrive_html_filename(sample_html) == "archive_2026.zip"


def test_gdrive_variants_folder_rejection_and_bare_id() -> None:
    assert (
        LinkResolver.extract_google_drive_id(
            "https://drive.google.com/file/u/0/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing"
        )
        == "1AbCdEfGhIjKlMnOpQrSt"
    )
    assert (
        LinkResolver.normalize_google_drive_input("1AbCdEfGhIjKlMnOpQrSt")
        == "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view"
    )
    assert LinkResolver.extract_google_drive_docs_export(
        "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrSt/edit"
    ) == ("document", "1AbCdEfGhIjKlMnOpQrSt")

    with pytest.raises(InvalidLinkError):
        LinkResolver.extract_google_drive_id(
            "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrSt"
        )

    assert LinkResolver._looks_like_gdrive_access_error("<html>You need access to view this file</html>") is True


async def test_rpc_client_injects_token_and_maps_errors() -> None:
    seen_payloads: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        seen_payloads.append(body)
        method = body["method"]
        if method == "aria2.getVersion":
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": {"version": "1.37.0"}})
        if method == "aria2.tellStatus":
            return httpx.Response(
                200,
                json={"jsonrpc": "2.0", "id": body["id"], "error": {"code": 1, "message": "GID 999 is not found"}},
            )
        return httpx.Response(401, json={"error": {"code": 1, "message": "Unauthorized"}})

    client = Aria2RPCClient("http://127.0.0.1:6800/jsonrpc", secret="topsecret")
    await client.aclose()
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    version = await client.get_version()
    assert version["version"] == "1.37.0"
    assert seen_payloads[0]["params"][0] == "token:topsecret"

    with pytest.raises(DownloadNotFoundError):
        await client.tell_status("999")

    with pytest.raises(RPCAuthError):
        await client.pause("999")

    await client.aclose()


async def test_rpc_client_connection_error() -> None:
    def fail_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    client = Aria2RPCClient("http://127.0.0.1:6800/jsonrpc", secret="s")
    await client.aclose()
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(fail_handler))

    with pytest.raises(RPCConnectionError):
        await client.get_version()
    await client.aclose()


async def test_update_source_url_in_place_and_fallback(tmp_path: Path) -> None:
    calls: list[tuple[str, list]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        method = body["method"]
        params = body["params"][1:]
        calls.append((method, params))

        if method == "aria2.tellStatus":
            gid = params[0]
            if gid == "gid_paused":
                return httpx.Response(
                    200,
                    json={
                        "jsonrpc": "2.0",
                        "id": body["id"],
                        "result": {
                            "gid": "gid_paused",
                            "status": "paused",
                            "totalLength": "1000",
                            "completedLength": "500",
                            "downloadSpeed": "0",
                            "uploadSpeed": "0",
                            "connections": "0",
                            "numSeeders": "0",
                            "dir": str(tmp_path),
                            "files": [
                                {
                                    "path": str(tmp_path / "movie.mkv"),
                                    "uris": [{"uri": "https://old.example.com/movie.mkv"}],
                                }
                            ],
                        },
                    },
                )
            if gid == "gid_err":
                return httpx.Response(
                    200,
                    json={
                        "jsonrpc": "2.0",
                        "id": body["id"],
                        "result": {
                            "gid": "gid_err",
                            "status": "error",
                            "totalLength": "1000",
                            "completedLength": "500",
                            "downloadSpeed": "0",
                            "uploadSpeed": "0",
                            "connections": "0",
                            "numSeeders": "0",
                            "dir": str(tmp_path),
                            "files": [
                                {
                                    "path": str(tmp_path / "archive.zip"),
                                    "uris": [{"uri": "https://old.example.com/archive.zip"}],
                                }
                            ],
                            "errorCode": "22",
                            "errorMessage": "HTTP 403",
                        },
                    },
                )
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {
                        "gid": "gid_new",
                        "status": "active",
                        "totalLength": "1000",
                        "completedLength": "500",
                        "downloadSpeed": "100",
                        "uploadSpeed": "0",
                        "connections": "4",
                        "numSeeders": "0",
                        "dir": str(tmp_path),
                        "files": [{"path": str(tmp_path / "archive.zip"), "uris": [{"uri": "https://new.example.com/archive.zip"}]}],
                    },
                },
            )
        if method == "aria2.changeUri":
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": [1, 1]})
        if method == "aria2.addUri":
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": "gid_new"})
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": "OK"})

    client = Aria2RPCClient("http://127.0.0.1:6800/jsonrpc", secret="sec")
    await client.aclose()
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    service = DownloadService(rpc=client, download_dir=tmp_path)

    res1 = await service.update_source_url("gid_paused", "https://new.example.com/movie.mkv")
    assert res1.replaced_in_place is True
    assert res1.task.gid == "gid_paused"
    assert any(m == "aria2.changeUri" for m, _ in calls)

    res2 = await service.update_source_url("gid_err", "https://new.example.com/archive.zip")
    assert res2.replaced_in_place is False
    assert res2.previous_gid == "gid_err"
    assert res2.task.gid == "gid_new"
    assert res2.task.status == TaskStatus.ACTIVE

    await client.aclose()


async def test_build_cookie_header_handles_duplicate_cookie_names() -> None:
    cookies = httpx.Cookies()
    cookies.set("COMPASS", "val_drive", domain=".google.com", path="/drive")
    cookies.set("COMPASS", "val_uc", domain="drive.google.com", path="/uc")
    cookies.set("SID", "sid_token", domain=".google.com", path="/")
    async with httpx.AsyncClient(cookies=cookies) as client:
        hdr = LinkResolver._build_cookie_header(client, "https://drive.google.com/uc?id=abc")
    assert "SID=sid_token" in hdr
    assert "COMPASS=" in hdr

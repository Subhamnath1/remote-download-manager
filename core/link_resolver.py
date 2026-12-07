"""URL validation and direct-link normalization (including Google Drive)."""

from __future__ import annotations

import html
import re
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlencode, urlparse

import httpx

from core.exceptions import InvalidLinkError
from core.models import ResolvedLink


_SUPPORTED_SCHEMES = {"http", "https", "ftp", "magnet"}
_URL_LINE_RE = re.compile(r"(?:https?://|ftp://|magnet:\?)[^\s<>\"']+", re.IGNORECASE)

_GDRIVE_FILE_RE = re.compile(
    r"^/(?:file(?:/u/\d+)?/d/|d/)(?P<file_id>[A-Za-z0-9_-]{10,})(?:/|$)",
    re.IGNORECASE,
)
_GDRIVE_DOCS_RE = re.compile(
    r"^/(?P<kind>document|spreadsheets|presentation)(?:/u/\d+)?/d/(?P<file_id>[A-Za-z0-9_-]{10,})(?:/|$)",
    re.IGNORECASE,
)
_GDRIVE_FOLDER_RE = re.compile(
    r"^/drive(?:/u/\d+)?/folders/(?P<folder_id>[A-Za-z0-9_-]{10,})(?:/|$)",
    re.IGNORECASE,
)
_GDRIVE_ACTION_RE = re.compile(
    r'action=["\'](?P<action>https://drive\.usercontent\.google\.com/download[^"\']*)["\']',
    re.IGNORECASE,
)
_INPUT_TAG_RE = re.compile(r"<input\b[^>]*>", re.IGNORECASE)
_ATTR_RE = re.compile(r"""([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')""")
_GDRIVE_HTML_NAME_RE = re.compile(
    r'class=["\']uc-name-size["\'][^>]*>\s*<a[^>]*>(?P<name>[^<]+)</a>',
    re.IGNORECASE,
)
_CONTENT_DISP_RE = re.compile(
    r'filename\*?=(?:UTF-8\'\')?"?([^";\r\n]+)"?',
    re.IGNORECASE,
)


class LinkResolver:
    """Validates download URLs and resolves direct links for hosts like Google Drive."""

    def __init__(self, timeout_seconds: float = 15.0) -> None:
        self._timeout = timeout_seconds

    @staticmethod
    def extract_urls(text: str) -> list[str]:
        """Extract all supported download URLs from a raw message string."""
        if not text:
            return []
        matches = _URL_LINE_RE.findall(text.strip())
        seen: set[str] = set()
        unique: list[str] = []
        for url in matches:
            cleaned = url.rstrip(".,;)")
            if cleaned not in seen:
                seen.add(cleaned)
                unique.append(cleaned)
        return unique

    @staticmethod
    def validate_url(raw_url: str) -> str:
        """Validate URL syntax and supported scheme."""
        candidate = raw_url.strip()
        if not candidate:
            raise InvalidLinkError("Empty URL provided.")

        parsed = urlparse(candidate)
        scheme = parsed.scheme.lower()
        if scheme not in _SUPPORTED_SCHEMES:
            raise InvalidLinkError(f"Unsupported URL scheme: {scheme or 'none'}")

        if scheme != "magnet" and not parsed.netloc:
            raise InvalidLinkError("URL is missing a valid host.")

        return candidate

    @staticmethod
    def normalize_google_drive_input(raw_input: str) -> str:
        """Accept either a Google Drive URL or a bare Drive file ID and return a URL."""
        cleaned = raw_input.strip()
        if not cleaned:
            raise InvalidLinkError("Empty Google Drive link or file ID.")
        if re.fullmatch(r"[A-Za-z0-9_-]{15,}", cleaned):
            return f"https://drive.google.com/file/d/{cleaned}/view"
        return cleaned

    @staticmethod
    def extract_google_drive_folder_id(url: str) -> str | None:
        """Extract a Google Drive folder ID if the URL points to a Drive folder."""
        parsed = urlparse(url)
        if parsed.netloc.lower() != "drive.google.com":
            return None
        match = _GDRIVE_FOLDER_RE.match(parsed.path)
        return match.group("folder_id") if match else None

    @staticmethod
    def is_google_drive_url(url: str) -> bool:
        """Return True if the URL points to a Google Drive file or folder host."""
        parsed = urlparse(url)
        return parsed.netloc.lower() in {
            "drive.google.com",
            "docs.google.com",
            "drive.usercontent.google.com",
        }

    @staticmethod
    def extract_google_drive_docs_export(url: str) -> tuple[str, str] | None:
        """Return (kind, file_id) for Google Docs/Sheets/Slides links."""
        parsed = urlparse(url)
        if parsed.netloc.lower() != "docs.google.com":
            return None
        match = _GDRIVE_DOCS_RE.match(parsed.path)
        if not match:
            return None
        return match.group("kind").lower(), match.group("file_id")

    @staticmethod
    def extract_google_drive_id(url: str) -> str | None:
        """Extract a Google Drive file ID from common share/download URL formats."""
        parsed = urlparse(url)
        host = parsed.netloc.lower()
        if host not in {"drive.google.com", "docs.google.com", "drive.usercontent.google.com"}:
            return None

        if _GDRIVE_FOLDER_RE.match(parsed.path):
            raise InvalidLinkError(
                "Google Drive folder links are not supported. Share a single file link instead."
            )

        match = _GDRIVE_FILE_RE.match(parsed.path)
        if match:
            return match.group("file_id")

        query = parse_qs(parsed.query)
        file_ids = query.get("id")
        if file_ids and file_ids[0]:
            return file_ids[0]
        return None

    async def resolve(self, raw_url: str) -> ResolvedLink:
        """Validate and normalize a URL before queuing it in aria2.

        For Google Drive share URLs, converts the link to a direct-download URL
        and inspects headers/interstitial confirmation forms so large files do
        not download an HTML virus-warning page instead of the actual payload.
        """
        validated = self.validate_url(raw_url)
        if validated.lower().startswith("magnet:"):
            return ResolvedLink(url=validated, original_url=raw_url)

        docs_export = self.extract_google_drive_docs_export(validated)
        if docs_export:
            kind, file_id = docs_export
            export_map = {
                "document": ("pdf", "google-doc"),
                "spreadsheets": ("xlsx", "google-sheet"),
                "presentation": ("pptx", "google-slides"),
            }
            default_fmt, name_prefix = export_map[kind]
            query_fmt = parse_qs(urlparse(validated).query).get("format", [""])[0].strip().lower()
            fmt = query_fmt if re.fullmatch(r"[a-z0-9]{2,8}", query_fmt) else default_fmt
            default_name = f"{name_prefix}-{file_id[:8]}.{fmt}"
            export_url = f"https://docs.google.com/{kind}/d/{file_id}/export?format={fmt}"
            return ResolvedLink(url=export_url, original_url=raw_url, filename=default_name)

        drive_id = self.extract_google_drive_id(validated)
        if drive_id:
            return await self._resolve_google_drive(drive_id, original_url=raw_url)

        return ResolvedLink(url=validated, original_url=raw_url)

    @staticmethod
    def _build_cookie_header(client: httpx.AsyncClient, target_url: str) -> str:
        """Build a Cookie header directly from the underlying CookieJar without triggering httpx CookieConflict."""
        host = (urlparse(target_url).hostname or "").lower()
        selected: dict[str, str] = {}
        for c in client.cookies.jar:
            dom = (c.domain or "").lstrip(".").lower()
            if dom and host and host != dom and not host.endswith("." + dom):
                continue
            if c.name and c.value is not None:
                selected[c.name] = c.value
        return "; ".join(f"{k}={v}" for k, v in selected.items())

    async def _resolve_google_drive(self, file_id: str, original_url: str) -> ResolvedLink:
        """Resolve a Google Drive file ID into a direct download URL."""
        candidate_url = f"https://drive.google.com/uc?export=download&id={file_id}&confirm=t"
        headers = {
            "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"
        }

        cookies_jar = None
        cookies_file = Path.home() / ".cache" / "gdown" / "cookies.txt"
        if cookies_file.is_file():
            try:
                import http.cookiejar
                jar = http.cookiejar.MozillaCookieJar(str(cookies_file))
                jar.load(ignore_discard=True, ignore_expires=True)
                cookies_jar = jar
            except Exception:
                cookies_jar = None

        try:
            async with httpx.AsyncClient(
                follow_redirects=True,
                timeout=self._timeout,
                headers=headers,
                cookies=cookies_jar,
            ) as client:
                async with client.stream("GET", candidate_url) as response:
                    if response.status_code == 404:
                        raise InvalidLinkError("Google Drive file not found (404).")
                    if response.status_code in {401, 403}:
                        raise InvalidLinkError(
                            "Google Drive file is private or access denied. Set sharing to 'Anyone with the link'."
                        )

                    content_type = response.headers.get("content-type", "").lower()
                    filename = self._parse_content_disposition(
                        response.headers.get("content-disposition", "")
                    )
                    cookie_header = self._build_cookie_header(client, str(response.url))
                    out_headers = {"Cookie": cookie_header, "User-Agent": headers["User-Agent"]} if cookie_header else {"User-Agent": headers["User-Agent"]}

                    if "text/html" not in content_type:
                        return ResolvedLink(
                            url=str(response.url),
                            original_url=original_url,
                            filename=filename,
                            headers=out_headers,
                        )

                    # Read small HTML interstitial page to extract confirm form fields
                    body_bytes = await response.aread()
                    body_text = body_bytes[:262_144].decode("utf-8", errors="ignore")
                    if self._looks_like_gdrive_access_error(body_text):
                        raise InvalidLinkError(
                            "Google Drive file is not public ('Anyone with the link' required)."
                        )
                    if not filename:
                        filename = self._extract_gdrive_html_filename(body_text)
                    resolved_url = self._extract_gdrive_confirm_url(body_text, file_id)

                    # Verify the confirmed URL actually serves a binary file rather than another HTML page
                    async with client.stream("GET", resolved_url) as confirm_resp:
                        confirm_ct = confirm_resp.headers.get("content-type", "").lower()
                        confirm_name = self._parse_content_disposition(
                            confirm_resp.headers.get("content-disposition", "")
                        )
                        cookie_header2 = self._build_cookie_header(client, str(confirm_resp.url))
                        out_headers2 = (
                            {"Cookie": cookie_header2, "User-Agent": headers["User-Agent"]}
                            if cookie_header2
                            else out_headers
                        )
                        if "text/html" in confirm_ct:
                            confirm_bytes = await confirm_resp.aread()
                            confirm_html = confirm_bytes[:262_144].decode("utf-8", errors="ignore")
                            if self._looks_like_gdrive_access_error(confirm_html):
                                raise InvalidLinkError(
                                    "Google Drive file is not public ('Anyone with the link' required)."
                                )
                            raise InvalidLinkError(
                                "Google Drive returned an HTML confirmation page instead of the file. "
                                "Install or use gdown for this Drive link."
                            )
                        return ResolvedLink(
                            url=str(confirm_resp.url),
                            original_url=original_url,
                            filename=confirm_name or filename,
                            headers=out_headers2,
                        )
        except httpx.HTTPError:
            # Fall back to standard direct-download URL if pre-flight probe fails
            return ResolvedLink(url=candidate_url, original_url=original_url)

    @staticmethod
    def _looks_like_gdrive_access_error(page_html: str) -> bool:
        """Detect Google Drive login/permission/missing-file HTML pages."""
        if _GDRIVE_ACTION_RE.search(page_html):
            return False
        lowered = page_html.lower()
        return any(
            marker in lowered
            for marker in (
                "you need access",
                "request access",
                "sorry, the file you have requested does not exist",
                "accounts.google.com/servicelogin",
            )
        )

    @staticmethod
    def _extract_gdrive_html_filename(page_html: str) -> str | None:
        """Extract filename from Google Drive's virus-scan warning HTML if present."""
        match = _GDRIVE_HTML_NAME_RE.search(page_html)
        if not match:
            return None
        name = html.unescape(match.group("name")).strip()
        return name.replace("/", "_").replace("\\", "_") or None

    @staticmethod
    def _extract_gdrive_confirm_url(page_html: str, file_id: str) -> str:
        """Parse Google Drive's large-file confirmation form when present."""
        action_match = _GDRIVE_ACTION_RE.search(page_html)
        base_action = (
            html.unescape(action_match.group("action"))
            if action_match
            else "https://drive.usercontent.google.com/download"
        )

        params: dict[str, str] = {}
        for tag_match in _INPUT_TAG_RE.finditer(page_html):
            attrs: dict[str, str] = {}
            for attr_match in _ATTR_RE.finditer(tag_match.group(0)):
                key = attr_match.group(1).lower()
                val = attr_match.group(2) if attr_match.group(2) is not None else (attr_match.group(3) or "")
                attrs[key] = html.unescape(val)
            if attrs.get("type", "").lower() == "hidden" and attrs.get("name"):
                params[attrs["name"]] = attrs.get("value", "")

        if "id" not in params:
            params["id"] = file_id
        if "export" not in params:
            params["export"] = "download"
        if "confirm" not in params:
            params["confirm"] = "t"

        separator = "&" if "?" in base_action else "?"
        return f"{base_action}{separator}{urlencode(params)}"

    @staticmethod
    def _parse_content_disposition(header_val: str) -> str | None:
        """Extract a clean filename from a Content-Disposition header."""
        if not header_val:
            return None
        match = _CONTENT_DISP_RE.search(header_val)
        if not match:
            return None
        decoded = unquote(match.group(1)).strip().strip('"')
        # Prevent path traversal in filenames returned by remote servers
        return decoded.replace("/", "_").replace("\\", "_") or None

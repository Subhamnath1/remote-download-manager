"""URL validation and direct-link normalization (including Google Drive)."""

from __future__ import annotations

import html
import re
from urllib.parse import parse_qs, unquote, urlencode, urlparse

import httpx

from core.exceptions import InvalidLinkError
from core.models import ResolvedLink


_SUPPORTED_SCHEMES = {"http", "https", "ftp", "magnet"}
_URL_LINE_RE = re.compile(r"(?:https?://|ftp://|magnet:\?)[^\s<>\"']+", re.IGNORECASE)

_GDRIVE_FILE_RE = re.compile(
    r"^/file/d/(?P<file_id>[A-Za-z0-9_-]{10,})(?:/|$)",
    re.IGNORECASE,
)
_GDRIVE_ACTION_RE = re.compile(
    r'action=["\'](?P<action>https://drive\.usercontent\.google\.com/download[^"\']*)["\']',
    re.IGNORECASE,
)
_GDRIVE_INPUT_RE = re.compile(
    r'<input[^>]+type=["\']hidden["\'][^>]+name=["\'](?P<name>[^"\']+)["\'][^>]+value=["\'](?P<value>[^"\']*)["\']',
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
    def extract_google_drive_id(url: str) -> str | None:
        """Extract a Google Drive file ID from common share/download URL formats."""
        parsed = urlparse(url)
        host = parsed.netloc.lower()
        if host not in {"drive.google.com", "docs.google.com", "drive.usercontent.google.com"}:
            return None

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

        drive_id = self.extract_google_drive_id(validated)
        if drive_id:
            return await self._resolve_google_drive(drive_id, original_url=raw_url)

        return ResolvedLink(url=validated, original_url=raw_url)

    async def _resolve_google_drive(self, file_id: str, original_url: str) -> ResolvedLink:
        """Resolve a Google Drive file ID into a direct download URL."""
        candidate_url = f"https://drive.google.com/uc?export=download&id={file_id}&confirm=t"
        headers = {
            "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"
        }

        try:
            async with httpx.AsyncClient(
                follow_redirects=True,
                timeout=self._timeout,
                headers=headers,
            ) as client:
                async with client.stream("GET", candidate_url) as response:
                    content_type = response.headers.get("content-type", "").lower()
                    filename = self._parse_content_disposition(
                        response.headers.get("content-disposition", "")
                    )

                    if "text/html" not in content_type:
                        return ResolvedLink(
                            url=str(response.url),
                            original_url=original_url,
                            filename=filename,
                        )

                    # Read small HTML interstitial page to extract confirm form fields
                    body_bytes = await response.aread()
                    body_text = body_bytes[:262_144].decode("utf-8", errors="ignore")
                    resolved_url = self._extract_gdrive_confirm_url(body_text, file_id)
                    return ResolvedLink(
                        url=resolved_url,
                        original_url=original_url,
                        filename=filename,
                    )
        except httpx.HTTPError:
            # Fall back to standard direct-download URL if pre-flight probe fails
            return ResolvedLink(url=candidate_url, original_url=original_url)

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
        for match in _GDRIVE_INPUT_RE.finditer(page_html):
            params[match.group("name")] = html.unescape(match.group("value"))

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

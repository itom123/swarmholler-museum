from __future__ import annotations

import hashlib
from pathlib import Path

from museum.pictures import original, put

MIME = {"flac": "audio/flac", "mp3": "audio/mpeg"}
MOST_BYTES = 200 * 1024 * 1024
TAG = 10


class Unreadable(Exception):
    pass


def after_tag(body: bytes) -> int:
    if body[:3] != b"ID3" or len(body) < TAG or max(body[6:TAG]) > 0x7F:
        return 0
    size = sum(part << shift for part, shift in zip(body[6:TAG], (21, 14, 7, 0)))
    return TAG + size + (TAG if body[5] & 0x10 else 0)


def ending(body: bytes) -> str | None:
    head = body[after_tag(body):][:4]
    if head == b"fLaC":
        return "flac"
    if len(head) < 4 or head[0] != 0xFF or head[1] & 0xE6 != 0xE2 or head[1] & 0x18 == 0x08:
        return None
    return "mp3" if head[2] >> 4 not in (0, 15) and head[2] & 0x0C != 0x0C else None


def add(data: Path, body: bytes) -> dict:
    found = ending(body)
    if not found:
        raise Unreadable
    sha256 = hashlib.sha256(body).hexdigest()
    put(original(data, sha256, found), body)
    return {"sha256": sha256, "ending": found}

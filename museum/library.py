from __future__ import annotations

import contextlib
import json
import os
import re
import sqlite3
import unicodedata
from pathlib import Path

ORIGIN = os.environ.get("MUSEUM_LIBRARY_ORIGIN", "https://library.a-v-a-n-t-g-a-r-d-e.com").rstrip("/")
WIDTHS = (160, 320, 640, 1200)
MOST = 60
HUE_STEP = 1.4
ITEMS = """
SELECT i.id, i.kind, i.title, i.subtitle, i.authors, i.year, i.isbn, i.doi, i.language, i.subjects, i.keywords, i.extra, f.sha256,
       c.width, c.height, c.tint, c.recipe
FROM items i
LEFT JOIN item_files f ON f.item_id = i.id
LEFT JOIN covers c ON c.sha256 = f.sha256 AND c.width IS NOT NULL AND c.hidden = 0
WHERE i.visibility = 'public' AND i.deleted_at IS NULL AND i.moderated_at IS NULL
"""


def fold(text: str) -> str:
    return "".join(letter for letter in unicodedata.normalize("NFKD", text) if not unicodedata.combining(letter)).casefold()


def bare(code: str | None) -> str:
    return re.sub(r"[^0-9X]", "", (code or "").upper())


def isbn(code: str | None) -> str:
    digits = bare(code)
    if not re.fullmatch(r"\d{9}[0-9X]", digits):
        return digits
    body = f"978{digits[:9]}"
    return f"{body}{-weight(body) % 10}"


def weight(digits: str) -> int:
    return sum(int(digit) * (3 if at % 2 else 1) for at, digit in enumerate(digits))


def is_isbn(code: str) -> bool:
    digits = bare(code)
    if re.fullmatch(r"\d{9}[0-9X]", digits):
        return sum((10 - at) * (10 if digit == "X" else int(digit)) for at, digit in enumerate(digits)) % 11 == 0
    return bool(re.fullmatch(r"97[89]\d{10}", digits)) and weight(digits) % 10 == 0


def names(value: str | None) -> list[str]:
    with contextlib.suppress(ValueError, TypeError):
        found = json.loads(value or "[]")
        return [str(name) for name in found] if isinstance(found, list) else []
    return []


def hue(row: sqlite3.Row) -> float:
    with contextlib.suppress(ValueError, TypeError, AttributeError):
        kept = json.loads(row["extra"]).get("hue")
        if isinstance(kept, (int, float)) and not isinstance(kept, bool):
            return kept
    return int((row["sha256"] or "aa")[:2], 16) * HUE_STEP


def shown(row: sqlite3.Row) -> dict:
    cover = {"width": row["width"], "height": row["height"], "tint": row["tint"], "version": f"{row['sha256'][:10]}-{row['recipe']}"} if row["width"] else None
    return {
        "id": row["id"], "kind": row["kind"], "title": row["title"] or "Untitled", "authors": names(row["authors"]), "year": str(row["year"] or ""),
        "language": row["language"] or "", "subjects": names(row["subjects"]), "keywords": names(row["keywords"]), "coverHue": hue(row),
        "isbn": row["isbn"], "doi": row["doi"], "sha256": row["sha256"], "file": {"cover": cover}, "address": f"{ORIGIN}/item/{row['id']}",
    }


class Library:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.path = folder / "user-library.sqlite3"

    def rows(self, more: str = "", values: tuple = ()) -> list[sqlite3.Row]:
        if not self.path.is_file():
            return []
        conn = sqlite3.connect(f"{self.path.resolve().as_uri()}?mode=ro", uri=True, timeout=5)
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA query_only = 1")
            return conn.execute(ITEMS + more, values).fetchall()
        finally:
            conn.close()

    def address(self) -> str:
        return ORIGIN if self.path.is_file() else ""

    def search(self, asked: str) -> list[dict]:
        words = fold(asked).split()
        found = []
        for row in self.rows(" ORDER BY i.title") if words else []:
            text = fold(" ".join((row["title"] or "", row["subtitle"] or "", *names(row["authors"]), str(row["year"] or ""), bare(row["isbn"]), row["doi"] or "")))
            if all(word in text for word in words):
                found.append((not all(word in fold(row["title"] or "") for word in words), row))
        return [shown(row) for _, row in sorted(found, key=lambda pair: pair[0])[:MOST]]

    def find(self, citations: list[dict]) -> dict[str, dict]:
        if not citations:
            return {}
        by: dict[tuple[str, str], sqlite3.Row] = {}
        for row in self.rows():
            for key, value in (("doi", (row["doi"] or "").lower()), ("isbn", isbn(row["isbn"])), ("sha256", row["sha256"]), ("item", row["id"])):
                if value:
                    by.setdefault((key, value), row)
        found = {}
        for one in citations:
            keys = (("item", one["item_id"]), ("sha256", one["sha256"]), ("isbn", isbn(one["isbn"])), ("doi", (one["doi"] or "").lower()))
            row = next((by[key] for key in keys if key[1] and key in by), None)
            if row:
                found[one["id"]] = shown(row)
        return found

    def is_private(self, item_ids: list[str]) -> set[str]:
        if not item_ids or not self.path.is_file():
            return set()
        conn = sqlite3.connect(f"{self.path.resolve().as_uri()}?mode=ro", uri=True, timeout=5)
        try:
            marks = ",".join("?" * len(item_ids))
            return {row[0] for row in conn.execute(f"SELECT id FROM items WHERE id IN ({marks}) AND NOT (visibility = 'public' AND deleted_at IS NULL AND moderated_at IS NULL)", item_ids)}
        finally:
            conn.close()

    def item(self, item_id: str) -> dict | None:
        rows = self.rows(" AND i.id = ?", (item_id,))
        return shown(rows[0]) if rows else None

    def cover(self, item_id: str, width: int) -> bytes | None:
        item = self.item(item_id) if width in WIDTHS else None
        if not item or not item["file"]["cover"]:
            return None
        for one in sorted((one for one in WIDTHS if one <= width), reverse=True):
            with contextlib.suppress(OSError):
                return (self.folder / "covers" / f"{item['sha256']}-{one}.webp").read_bytes()
        return None

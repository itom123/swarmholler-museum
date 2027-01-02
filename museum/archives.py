from __future__ import annotations

import collections
import contextlib
import json
import re
import sqlite3
import subprocess
import sys
import threading
import unicodedata
from collections.abc import Iterator
from pathlib import Path

ATLAS = re.compile(r"[a-z0-9][a-z0-9-]{0,80}")
FILE = re.compile(r"[0-9A-Za-z][0-9A-Za-z.-]{0,40}")
PARTS = ("atlas.json", "text.json", "notes.json", "contents.json", "about.json")
TYPEFACE = re.compile(r"[a-z0-9-]{1,40}\.woff2?")
WIDTHS = (200, 900, 1600, 2400)
TONGUES = ("ja", "zh", "en", "ko")
PATIENCE = 30
KEPT_PAGES = 96
HELPERS = 2
FOUND = 5
MOST_TOKENS = 8
INDEX = "index.sqlite3"
SHOWN = "id, title, en, released, access, pages"
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def norm(text: str) -> str:
    return unicodedata.normalize("NFKC", text).lower()


def read(path: Path) -> dict:
    with contextlib.suppress(OSError, ValueError):
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    return {}


class Helper:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.process: subprocess.Popen | None = None

    def start(self) -> subprocess.Popen:
        if self.process is not None and self.process.poll() is not None:
            self.stop()
        if self.process is None:
            self.process = subprocess.Popen(
                [sys.executable, "-B", "-X", "utf8", str(Path(__file__).with_name("drawing.py"))],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=HIDDEN,
            )
        return self.process

    def stop(self) -> None:
        if self.process is not None:
            self.process.kill()
            self.process.communicate()
            self.process = None

    def draw(self, path: Path, page: int, width: int) -> bytes:
        with self.lock:
            process = self.start()
            clock = threading.Timer(PATIENCE, process.kill)
            clock.start()
            try:
                process.stdin.write(json.dumps([str(path), page, width]).encode("utf-8") + b"\n")
                process.stdin.flush()
                size = int.from_bytes(process.stdout.read(4), "big")
                body = process.stdout.read(size) if size else b""
                if len(body) == size:
                    return body
            except OSError:
                pass
            finally:
                clock.cancel()
            self.stop()
            return b""


class Pages:
    def __init__(self) -> None:
        self.helpers = [Helper() for _ in range(HELPERS)]
        self.lock = threading.Lock()
        self.kept: collections.OrderedDict[tuple, bytes] = collections.OrderedDict()

    def draw(self, path: Path, page: int, width: int) -> bytes:
        key = (str(path), page, width)
        with self.lock:
            if key in self.kept:
                self.kept.move_to_end(key)
                return self.kept[key]
        body = self.helpers[page % HELPERS].draw(path, page, width)
        if body:
            with self.lock:
                self.kept[key] = body
                while len(self.kept) > KEPT_PAGES:
                    self.kept.popitem(last=False)
        return body

    def stop(self) -> None:
        for helper in self.helpers:
            with helper.lock:
                helper.stop()


class Words:
    def __init__(self, atlas: dict, text: dict) -> None:
        self.lists = [(name, atlas.get(name) or []) for name in ("countries", "themes", "hidden")]
        self.alias = text.get("alias") or {}
        self.words = text.get("words") or {}

    def japanese(self, kind: str, one: dict) -> list[str]:
        if one["k"] in self.words:
            return self.words[one["k"]]
        return [] if kind == "themes" else [norm(part) for part in re.split("[・（）／]", one["ja"]) if len(part) > 1]

    def fits(self, one: dict, token: str) -> bool:
        latin = token.isascii()
        for tongue in TONGUES:
            label = norm(one[tongue]) + (f" {self.alias[one['k']]}" if tongue == "en" and one["k"] in self.alias and one.get("g") else "")
            if not latin:
                if len(token) > 1 and token in label:
                    return True
            elif label == token or any(word and (word == token or len(token) > 3 and word.startswith(token)) for word in re.split("[^a-z']+", label)):
                return True
        return False

    def spread(self, token: str) -> tuple[list[str], list[int], int, int]:
        words, hits = [token], {}
        for kind, entries in self.lists:
            hits[kind] = [at for at, one in enumerate(entries) if self.fits(one, token)]
            for at in hits[kind]:
                words += [word for word in self.japanese(kind, entries[at]) if word not in words]
        return words, hits["countries"], sum(1 << at for at in hits["themes"]), sum(1 << at for at in hits["hidden"])


def shown(row: sqlite3.Row) -> dict:
    return {"id": row["id"], "title": row["en"] or row["title"], "original": row["title"] if row["en"] else "", "released": row["released"], "access": row["access"], "pages": row["pages"]}


class Atlas:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.lock = threading.Lock()
        self.key: tuple = ()
        self.words = Words({}, {})

    @contextlib.contextmanager
    def open(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(f"{(self.folder / INDEX).resolve().as_uri()}?mode=ro", uri=True, timeout=5)
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA query_only = 1")
            yield conn
        finally:
            conn.close()

    def rows(self, query: str, values: tuple = ()) -> list[sqlite3.Row]:
        if not (self.folder / INDEX).is_file():
            return []
        with self.open() as conn:
            return conn.execute(query, values).fetchall()

    def ready(self) -> Words:
        key = tuple((self.folder / name).stat().st_mtime_ns for name in ("atlas.json", "text.json") if (self.folder / name).is_file())
        with self.lock:
            if key != self.key:
                self.words, self.key = Words(read(self.folder / "atlas.json"), read(self.folder / "text.json")), key
            return self.words

    def parts(self, file: str) -> list[dict]:
        return [{"bytes": row["bytes"], "shapes": json.loads(row["shapes"])} for row in self.rows("SELECT bytes, shapes FROM scans WHERE file = ? ORDER BY part", (file,))]

    def scan(self, file: str, part: int, page: int = 1) -> Path | None:
        found = self.rows("SELECT path, shapes FROM scans WHERE file = ? AND part = ?", (file, part))
        if not found or not 1 <= page <= len(json.loads(found[0]["shapes"])):
            return None
        root = (self.folder / "scans").resolve()
        path = (root / found[0]["path"]).resolve()
        return path if path.is_relative_to(root) and path.is_file() else None

    def files(self, names: list[str]) -> dict[str, dict]:
        marks = ",".join("?" * len(names))
        return {row["id"]: shown(row) for row in self.rows(f"SELECT {SHOWN} FROM files WHERE id IN ({marks})", tuple(names))} if names else {}

    def search(self, asked: str) -> tuple[int, list[dict]]:
        tokens = norm(asked).split()[:MOST_TOKENS]
        if not tokens:
            return 0, []
        where, values = [], []
        for token in tokens:
            words, countries, themes, hidden = self.ready().spread(token)
            parts = ["instr(said, ?) > 0"] * len(words) + ["instr(countries, ?) > 0"] * len(countries) + ["themes & ?", "hidden & ?"]
            where.append(f"({' OR '.join(parts)})")
            values += [*words, *(f" {at} " for at in countries), themes, hidden]
        named = " AND ".join(["instr(named, ?) > 0"] * len(tokens))
        found = self.rows(
            f"SELECT {SHOWN}, count(*) OVER () AS total FROM files WHERE {' AND '.join(where)} ORDER BY NOT ({named}), pages = 0, released DESC, id LIMIT {FOUND}", (*values, *tokens),
        )
        return (found[0]["total"] if found else 0), [shown(row) for row in found]


class Archives:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.lock = threading.Lock()
        self.known: dict[str, Atlas] = {}
        self.pages = Pages()

    def names(self) -> list[str]:
        if not self.folder.is_dir():
            return []
        return sorted(one.name for one in self.folder.iterdir() if ATLAS.fullmatch(one.name) and (one / "atlas.json").is_file())

    def atlas(self, name: str) -> Atlas | None:
        if not isinstance(name, str) or not ATLAS.fullmatch(name) or not (self.folder / name / "atlas.json").is_file():
            return None
        with self.lock:
            return self.known.setdefault(name, Atlas(self.folder / name))

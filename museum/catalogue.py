from __future__ import annotations

import contextlib
import json
import re
import sqlite3
import stat
import time
import uuid
from collections.abc import Iterator
from pathlib import Path

from museum import pictures, sounds
from museum.archives import ATLAS, FILE, Archives, Atlas
from museum.fields import KINDS, LINKS, Field
from museum.library import Library, bare, is_isbn

SCHEMA = Path(__file__).with_name("schema.sql")
DAY = re.compile(r"\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?")
NUMBER = re.compile(r"\d{1,6}(\.\d{1,3})?")
WEB = re.compile(r"https?://[^\s<>\"']+")
DOI = re.compile(r"10\.\d{4,9}/[^\s<>\"]+")
ROOM = re.compile(r"[a-z0-9][a-z0-9-]{0,80}")
MODELS = {"planned.glb": "Planned", "installed.glb": "Installed", "photoreal.ply": "Photo-real"}
LONG, SHORT = 40_000, 500
VERSION = 1


class Refused(Exception):
    def __init__(self, status: int, message: str, field: str = "") -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.field = field


def now() -> int:
    return time.time_ns() // 1_000_000


def text(value: object, most: int = SHORT) -> str:
    if value is None:
        return ""
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        raise Refused(400, "Expected text.")
    clean = str(value).replace("\r\n", "\n").replace("\0", "").strip()
    if len(clean) > most:
        raise Refused(400, f"Use at most {most} characters.")
    return clean


def listed(value: object) -> list:
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > 5000:
        raise Refused(400, "Expected a list.")
    return value


def checked(field: Field, value: object) -> str:
    clean = text(value, LONG if field.form == "long" else SHORT)
    if not clean:
        return ""
    if field.form == "number":
        clean = clean.replace(",", ".")
        if not NUMBER.fullmatch(clean) or not float(clean):
            raise Refused(400, "Enter a number in centimetres.", field.name)
    if field.form == "date" and not DAY.fullmatch(clean):
        raise Refused(400, "Enter a date as 2026-04-05, 2026-04 or 2026.", field.name)
    if field.form == "web" and not WEB.fullmatch(clean):
        raise Refused(400, "Enter an address that starts with https://.", field.name)
    if field.form == "room" and not ROOM.fullmatch(clean):
        raise Refused(400, "Enter the name of a folder in data/rooms.", field.name)
    if field.form == "atlas" and not ATLAS.fullmatch(clean):
        raise Refused(400, "Enter the name of a folder in data/archives.", field.name)
    if field.choices and clean not in field.choices:
        raise Refused(400, "Choose one from the list.", field.name)
    return clean


def keys(code: str) -> dict[str, str | None]:
    doi = DOI.search(code)
    if code and not doi and not is_isbn(code):
        raise Refused(400, "Enter an ISBN or a DOI.", "citations")
    return {"doi": doi[0] if doi else None, "isbn": bare(code) if code and not doi else None}


def prepare(conn: sqlite3.Connection) -> None:
    schema = SCHEMA.read_text(encoding="utf-8")
    is_old = conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'records'").fetchone()
    if is_old and conn.execute("PRAGMA user_version").fetchone()[0] < VERSION:
        renew(conn, schema)
    conn.executescript(schema)
    conn.execute(f"PRAGMA user_version = {VERSION}")


def renew(conn: sqlite3.Connection, schema: str) -> None:
    columns = "id, kind, title, details, created_at, updated_at, deleted_at"
    conn.execute("PRAGMA foreign_keys = 0")
    conn.execute("BEGIN IMMEDIATE")
    try:
        table = re.search(r"CREATE TABLE IF NOT EXISTS records (\(.*?\n\));", schema, re.DOTALL)[1]
        conn.execute(f"CREATE TABLE records_new {table}")
        conn.execute(f"INSERT INTO records_new({columns}) SELECT {columns} FROM records")
        conn.execute("DROP TABLE records")
        conn.execute("ALTER TABLE records_new RENAME TO records")
        for column in ("archive_id", "file"):
            conn.execute(f"ALTER TABLE citations ADD COLUMN {column} TEXT")
        if conn.execute("PRAGMA foreign_key_check").fetchone():
            raise sqlite3.IntegrityError("A link lost its record.")
        conn.execute(f"PRAGMA user_version = {VERSION}")
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    conn.execute("COMMIT")
    conn.execute("PRAGMA foreign_keys = 1")


def models(rooms: Path, room: str) -> list[dict]:
    if not isinstance(room, str) or not ROOM.fullmatch(room):
        return []
    found = []
    for name, label in MODELS.items():
        with contextlib.suppress(OSError):
            info = (rooms / room / name).stat()
            if stat.S_ISREG(info.st_mode):
                found.append({"label": label, "name": name, "size": info.st_size})
    return found


def rooms_in(details: dict, conn: sqlite3.Connection | None = None) -> list[dict]:
    raw = details.get("rooms")
    if raw is None or raw == "":
        return []
    try:
        entries = json.loads(raw) if isinstance(raw, str) else raw
    except (ValueError, RecursionError):
        entries = None
    if not isinstance(entries, list) or len(entries) > 5000:
        if conn is not None:
            raise Refused(400, "Enter a list of rooms.", "rooms")
        return []
    found = []
    seen = set()
    works = None
    for at, item in enumerate(entries, 1):
        one = item if isinstance(item, dict) else {}
        folder = one.get("folder")
        identifier = one.get("id", folder if conn is None else None)
        label = one.get("label", folder if conn is None else None)
        problem = ""
        if not isinstance(folder, str) or not ROOM.fullmatch(folder):
            problem = "Choose a folder in data/rooms."
        elif not isinstance(identifier, str) or not ROOM.fullmatch(identifier):
            problem = "Use a room ID with lower-case letters, digits and hyphens."
        elif identifier in seen:
            problem = "Use a different ID for each room."
        elif not isinstance(label, str) or not label.strip() or len(label) > SHORT:
            problem = f"Enter a name of up to {SHORT} characters."
        if problem:
            if conn is not None:
                raise Refused(400, f"Room {at}. {problem}", "rooms")
            continue
        seen.add(identifier)
        room = {"id": identifier, "label": label.strip(), "folder": folder}
        if "works" in one:
            ids = one["works"]
            if isinstance(ids, list) and len(ids) <= 5000 and all(isinstance(key, str) and key for key in ids):
                room["works"] = ids
            if conn is not None:
                if works is None:
                    works = {row[0] for row in conn.execute("SELECT id FROM records WHERE kind = 'work' AND deleted_at IS NULL")}
                if "works" not in room or not works.issuperset(ids):
                    raise Refused(400, f"Room {at}. Enter a list of work record IDs.", "rooms")
        found.append(room)
    return found


def room_entries(available: dict[str, list[dict]], details: dict) -> list[dict]:
    found = [{**one, "models": available[one["folder"]]} for one in details.get("rooms", []) if one["folder"] in available]
    if found:
        return found
    room = details.get("room", "")
    listed = available.get(room)
    return ([{"id": room, "label": room, "folder": room, "models": listed}] if listed else [])


class Catalogue:
    def __init__(self, data: Path, library: Library, rooms: Path, archives: Path | None = None) -> None:
        self.data = data
        self.library = library
        self.rooms = rooms
        self.archives = Archives(archives or data.parent / "archives")
        self.path = data / "museum.sqlite3"
        data.mkdir(parents=True, exist_ok=True)
        with self.open() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            prepare(conn)

    @contextlib.contextmanager
    def open(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = 1")
            yield conn
        finally:
            conn.close()

    @contextlib.contextmanager
    def change(self) -> Iterator[sqlite3.Connection]:
        with self.open() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                yield conn
            except BaseException:
                conn.execute("ROLLBACK")
                raise
            conn.execute("COMMIT")

    def state(self) -> dict:
        with self.open() as conn:
            conn.execute("BEGIN")
            records = conn.execute("SELECT * FROM records WHERE deleted_at IS NULL ORDER BY created_at DESC, id").fetchall()
            links = conn.execute("SELECT * FROM links ORDER BY from_id, place").fetchall()
            citations = [dict(row) for row in conn.execute("SELECT * FROM citations ORDER BY record_id, place")]
            shown = conn.execute("SELECT * FROM pictures ORDER BY record_id, place").fetchall()
            heard = {row["record_id"]: {"name": row["name"], "version": row["sha256"][:10]} for row in conn.execute("SELECT * FROM sounds")}
        here = {row["id"] for row in records}
        found = self.library.find(citations)
        private = self.library.is_private([one["item_id"] for one in citations if one["item_id"] and one["id"] not in found])
        pictures_of: dict[str, list] = {}
        for row in shown:
            pictures_of.setdefault(row["record_id"], []).append({key: row[key] for key in ("id", "name", "width", "height", "tint", "caption")} | {"version": row["sha256"][:10]})
        available = {}
        if self.rooms.is_dir():
            for folder in self.rooms.iterdir():
                if folder.is_dir() and (files := models(self.rooms, folder.name)):
                    available[folder.name] = files
        out = []
        atlases = set(self.archives.names())
        details_of = {row["id"]: json.loads(row["details"]) for row in records}
        cited: dict[str, set] = {}
        for one in citations:
            if one["archive_id"] in here:
                cited.setdefault(details_of[one["archive_id"]].get("atlas", ""), set()).add(one["file"])
        files = {name: atlas.files(sorted(names)) for name, names in cited.items() if (atlas := self.archives.atlas(name))}
        for row in records:
            details = details_of[row["id"]]
            if "rooms" in details:
                details["rooms"] = rooms_in(details)
            places = room_entries(available, details)
            out.append({
                "id": row["id"], "kind": row["kind"], "title": row["title"], "details": details,
                "createdAt": row["created_at"], "updatedAt": row["updated_at"], "pictures": pictures_of.get(row["id"], []), "sound": heard.get(row["id"]),
                "models": places[0]["models"] if places else [],
                "rooms": places,
                "atlas": details.get("atlas", "") if details.get("atlas") in atlases else "",
            })
        return {
            "fields": {kind: [field._asdict() for field in fields] for kind, fields in KINDS.items()},
            "records": out,
            "links": [{"from": row["from_id"], "to": row["to_id"], "number": row["number"]} for row in links if {row["from_id"], row["to_id"]} <= here],
            "citations": [
                self.citation(one, found.get(one["id"]), one["item_id"] in private, self.cited_file(one, details_of, files))
                for one in citations if one["record_id"] in here
            ],
            "library": self.library.address(),
            "rooms": sorted(available),
            "atlases": sorted(atlases),
        }

    @staticmethod
    def cited_file(one: dict, details: dict[str, dict], files: dict[str, dict]) -> dict | None:
        if not one["archive_id"]:
            return None
        atlas = details.get(one["archive_id"], {}).get("atlas", "")
        known = files.get(atlas, {}).get(one["file"])
        return {"archive": one["archive_id"], "id": one["file"], "atlas": atlas if known else "", **({"title": known["title"], "original": known["original"], "pages": known["pages"]} if known else {})}

    @staticmethod
    def citation(one: dict, item: dict | None, hidden: bool, file: dict | None = None) -> dict:
        said = {"title": "", "authors": [], "year": ""} if hidden else {"title": one["title"], "authors": json.loads(one["authors"]), "year": one["year"]}
        return {"id": one["id"], "code": "" if hidden else one["isbn"] or one["doi"] or "", "record": one["record_id"], "passage": one["passage"], "note": one["note"], "hidden": hidden, "item": item, "file": file, **said}

    def save(self, record_id: str | None, said: dict) -> str:
        with self.change() as conn:
            old = conn.execute("SELECT * FROM records WHERE id = ? AND deleted_at IS NULL", (record_id,)).fetchone() if record_id else None
            if record_id and not old:
                raise Refused(404, "This record does not exist.")
            if old and said.get("updatedAt") != old["updated_at"]:
                raise Refused(409, "This record was changed in another place. Open it again.")
            kind = old["kind"] if old else said.get("kind")
            if kind not in KINDS:
                raise Refused(400, "Unknown kind of record.")
            title = text(said.get("title"))
            if not title:
                raise Refused(400, "Enter a name." if kind in ("artist", "space") else "Enter a title.", "title")
            given = said.get("details") or {}
            if not isinstance(given, dict) or set(given) - {field.name for field in KINDS[kind]}:
                raise Refused(400, "Unknown field.")
            clean = {}
            for field in KINDS[kind]:
                value = rooms_in(given, conn) if field.form == "rooms" else checked(field, given.get(field.name))
                if value:
                    clean[field.name] = value
            details = json.dumps(clean, ensure_ascii=False)
            at = max(now(), old["updated_at"] + 1 if old else 0)
            if old:
                conn.execute("UPDATE records SET title = ?, details = ?, updated_at = ? WHERE id = ?", (title, details, at, record_id))
            else:
                record_id = str(uuid.uuid4())
                conn.execute("INSERT INTO records(id, kind, title, details, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", (record_id, kind, title, details, at, at))
            if "links" in said:
                self.put_links(conn, record_id, kind, listed(said["links"]))
            if "citations" in said:
                self.put_citations(conn, record_id, listed(said["citations"]))
            if "pictures" in said:
                self.put_pictures(conn, record_id, listed(said["pictures"]))
            if "sound" in said and said["sound"] is None:
                conn.execute("DELETE FROM sounds WHERE record_id = ?", (record_id,))
            return record_id

    @staticmethod
    def put_links(conn: sqlite3.Connection, record_id: str, kind: str, said: list) -> None:
        kinds = dict(conn.execute("SELECT id, kind FROM records").fetchall())
        rows: dict[str, tuple] = {}
        for link in said:
            to = link.get("to") if isinstance(link, dict) else None
            if (kind, kinds.get(to)) not in LINKS:
                raise Refused(400, "These two records cannot be linked.")
            rows.setdefault(to, (record_id, to, len(rows), text(link.get("number"), 40)))
        conn.execute("DELETE FROM links WHERE from_id = ? AND to_id IN (SELECT id FROM records WHERE deleted_at IS NULL)", (record_id,))
        conn.executemany("INSERT OR REPLACE INTO links(from_id, to_id, place, number) VALUES (?, ?, ?, ?)", rows.values())

    def put_citations(self, conn: sqlite3.Connection, record_id: str, said: list) -> None:
        old = {row["id"]: dict(row) for row in conn.execute("SELECT * FROM citations WHERE record_id = ?", (record_id,))}
        rows = []
        for place, one in enumerate(said):
            if not isinstance(one, dict):
                raise Refused(400, "Expected a reference.")
            known = old.get(one.get("id") or "", {})
            wanted = known.get("item_id") or one.get("itemId")
            row = {key: known.get(key) for key in ("isbn", "doi", "sha256")} | {
                "id": known.get("id") or str(uuid.uuid4()), "record_id": record_id, "place": place, "item_id": wanted,
                "title": known.get("title") or "", "authors": known.get("authors") or "[]", "year": known.get("year") or "",
                "passage": text(one.get("passage"), 200), "note": text(one.get("note"), 2000),
            }
            item = self.library.item(text(wanted, 80)) if wanted else None
            row |= {"archive_id": known.get("archive_id"), "file": known.get("file")}
            if one.get("archive") and not known:
                row |= self.file_of(conn, text(one["archive"], 80), text(one.get("file"), 60))
            elif item:
                row |= {"isbn": item["isbn"], "doi": item["doi"], "sha256": item["sha256"], "title": item["title"], "authors": json.dumps(item["authors"], ensure_ascii=False), "year": item["year"]}
            elif not wanted and not row["archive_id"]:
                row |= {"title": text(one.get("title")), "authors": json.dumps([name for name in map(text, listed(one.get("authors"))) if name], ensure_ascii=False), "year": text(one.get("year"), 40)} | keys(text(one.get("code")))
            if not row["title"]:
                raise Refused(400, "This book is not in the library." if wanted else "Enter the title of the reference.", "citations")
            rows.append(row)
        conn.execute("DELETE FROM citations WHERE record_id = ?", (record_id,))
        for row in rows:
            conn.execute(f"INSERT INTO citations({', '.join(row)}) VALUES ({', '.join('?' * len(row))})", tuple(row.values()))

    def file_of(self, conn: sqlite3.Connection, archive_id: str, file: str) -> dict:
        found = conn.execute("SELECT details FROM records WHERE id = ? AND kind = 'archive' AND deleted_at IS NULL", (archive_id,)).fetchone()
        atlas = self.archives.atlas(json.loads(found["details"]).get("atlas", "")) if found else None
        known = atlas.files([file]).get(file) if atlas and FILE.fullmatch(file) else None
        if not known:
            raise Refused(400, "This file is not in the archive.", "citations")
        return {"item_id": None, "archive_id": archive_id, "file": file, "title": known["title"], "year": known["released"][:4]}

    @staticmethod
    def put_pictures(conn: sqlite3.Connection, record_id: str, said: list) -> None:
        here = {row[0] for row in conn.execute("SELECT id FROM pictures WHERE record_id = ?", (record_id,))}
        kept = [one for one in said if isinstance(one, dict) and one.get("id") in here]
        for place, one in enumerate(kept):
            conn.execute("UPDATE pictures SET place = ?, caption = ? WHERE id = ?", (place, text(one.get("caption"), 2000), one["id"]))
        for gone in here - {one["id"] for one in kept}:
            conn.execute("DELETE FROM pictures WHERE id = ?", (gone,))

    def set_deleted(self, record_id: str, deleted: bool) -> None:
        with self.change() as conn:
            if not conn.execute("UPDATE records SET deleted_at = ? WHERE id = ?", (now() if deleted else None, record_id)).rowcount:
                raise Refused(404, "This record does not exist.")

    def add_picture(self, record_id: str, name: str, caption: str, body: bytes) -> None:
        with self.open() as conn:
            if not conn.execute("SELECT 1 FROM records WHERE id = ? AND deleted_at IS NULL", (record_id,)).fetchone():
                raise Refused(404, "This record does not exist.")
        try:
            made = pictures.add(self.data, body)
        except pictures.Unreadable:
            raise Refused(400, "Use a JPEG, PNG, WebP or TIFF picture.") from None
        with self.change() as conn:
            place = conn.execute("SELECT count(*) FROM pictures WHERE record_id = ?", (record_id,)).fetchone()[0]
            row = {"id": str(uuid.uuid4()), "record_id": record_id, "place": place, "name": text(name, 250) or "picture", "caption": text(caption, 2000), **made}
            conn.execute(f"INSERT INTO pictures({', '.join(row)}) VALUES ({', '.join('?' * len(row))})", tuple(row.values()))
            conn.execute("UPDATE records SET updated_at = max(?, updated_at + 1) WHERE id = ?", (now(), record_id))

    def picture(self, picture_id: str) -> sqlite3.Row | None:
        with self.open() as conn:
            return conn.execute("SELECT p.* FROM pictures p JOIN records r ON r.id = p.record_id WHERE p.id = ? AND r.deleted_at IS NULL", (picture_id,)).fetchone()

    def add_sound(self, record_id: str, name: str, body: bytes) -> None:
        with self.open() as conn:
            row = conn.execute("SELECT kind FROM records WHERE id = ? AND deleted_at IS NULL", (record_id,)).fetchone()
        if not row:
            raise Refused(404, "This record does not exist.")
        if row["kind"] != "work":
            raise Refused(400, "Only a work can have a sound.")
        try:
            made = sounds.add(self.data, body)
        except sounds.Unreadable:
            raise Refused(400, "Use an MP3 or FLAC sound.") from None
        with self.change() as conn:
            conn.execute("INSERT OR REPLACE INTO sounds(record_id, sha256, name, ending) VALUES (?, ?, ?, ?)", (record_id, made["sha256"], text(name, 250) or "sound", made["ending"]))
            conn.execute("UPDATE records SET updated_at = max(?, updated_at + 1) WHERE id = ?", (now(), record_id))

    def sound(self, record_id: str) -> sqlite3.Row | None:
        with self.open() as conn:
            return conn.execute("SELECT s.* FROM sounds s JOIN records r ON r.id = s.record_id WHERE s.record_id = ? AND r.deleted_at IS NULL", (record_id,)).fetchone()

    def shows_room(self, room: str) -> bool:
        with self.open() as conn:
            rows = conn.execute("SELECT details FROM records WHERE deleted_at IS NULL").fetchall()
        for row in rows:
            details = json.loads(row["details"])
            if room == details.get("room") or room in {place["folder"] for place in rooms_in(details)}:
                return True
        return False

    def shown_atlas(self, name: str) -> tuple[Atlas, sqlite3.Row, dict] | None:
        atlas = self.archives.atlas(name)
        if atlas:
            with self.open() as conn:
                for row in conn.execute("SELECT id, title, details FROM records WHERE kind = 'archive' AND deleted_at IS NULL ORDER BY created_at"):
                    details = json.loads(row["details"])
                    if details.get("atlas") == name:
                        return atlas, row, details
        return None

    def in_archives(self, asked: str) -> list[dict]:
        found = []
        for name in self.archives.names():
            if kept := self.shown_atlas(name):
                total, files = kept[0].search(asked)
                found.append({"archive": kept[1]["id"], "title": kept[1]["title"], "atlas": name, "total": total, "files": files})
        return found

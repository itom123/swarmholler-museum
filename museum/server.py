from __future__ import annotations

import contextlib
import hashlib
import ipaddress
import json
import logging
import os
import re
import sqlite3
import threading
import traceback
import urllib.parse
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from museum import home, pictures, sounds
from museum.archives import ATLAS, FILE, PARTS, TYPEFACE, WIDTHS, Atlas
from museum.catalogue import MODELS, ROOM, Catalogue, Refused
from museum.library import ORIGIN, Library
from museum.members import Members
from museum.served_page import ServedPage, pack

HOST, PORT = "127.0.0.1", int(os.environ.get("MUSEUM_PORT", "8760"))
ADDRESS = os.environ.get("MUSEUM_ADDRESS", "museum.a-v-a-n-t-g-a-r-d-e.com").lower()
API = "/api/v1"
SIGN_IN, SIGN_OUT = f"{API}/sign-in", f"{API}/sign-out"
SESSION, SESSION_SECONDS = "__Host-museum_session", 30 * 86400
KEPT_SESSION = re.compile(rf"(?:^|;)\s*{SESSION}=([\w-]+)", re.ASCII)
EDGE = ("CF-Connecting-IP", "CF-Ray", "X-Forwarded-For")
OUTSIDE = {"Strict-Transport-Security": "max-age=31536000", "Content-Security-Policy": "frame-ancestors 'none'", "X-Robots-Tag": "noindex, nofollow"}
MOST_JSON, MOST_SIGN_IN = 8 * 1024 * 1024, 16 * 1024
BLOCK = 1024 * 1024
ENTRY = "room.js"
KEPT = "private, max-age=31536000, immutable"
ICON = re.sub(rb"\s*\n\s*", b"", (Path(__file__).with_name("frontend") / "src" / "favicon.svg").read_bytes())
ID = r"([0-9a-f-]{36})"
IN_ATLAS = re.compile(rf"{API}/archives/({ATLAS.pattern})(?:/(.+))?")
SCAN = re.compile(rf"files/({FILE.pattern})(?:/(\d{{1,2}})(?:\.pdf|/(\d{{1,5}})/(\d{{1,4}})))?")
RANGE = re.compile(r"bytes=([0-9]{0,18})-([0-9]{0,18})")


class Museum(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"
    request_queue_size = 64

    def __init__(self, port: int, catalogue: Catalogue, page: Path, viewer: Path, members: Members | None = None, address: str = ADDRESS, atlas: Path | None = None) -> None:
        self.catalogue = catalogue
        super().__init__((HOST, port), Handler)
        self.members = members or Members()
        self.address = address
        self.page = page
        self.viewer = viewer
        self.atlas = atlas or home.atlas()
        self.parts: dict[str, ServedPage] = {}
        self.changing = 0
        self.counting = threading.Lock()

    def server_close(self) -> None:
        super().server_close()
        self.catalogue.archives.pages.stop()

    @contextlib.contextmanager
    def change(self) -> Iterator[None]:
        with self.counting:
            self.changing += 1
        try:
            yield
        finally:
            with self.counting:
                self.changing -= 1


class Handler(BaseHTTPRequestHandler):
    server: Museum
    server_version = "SwarmhollerMuseum"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    timeout = 120
    visitor = ""
    edits = False
    unread = False

    def log_message(self, *_: object) -> None:
        pass

    def end_headers(self) -> None:
        for name, value in OUTSIDE.items() if self.visitor else ():
            self.send_header(name, value)
        if self.unread:
            self.send_header("Connection", "close")
        super().end_headers()

    def reply(self, status: int, body: bytes = b"", mime: str = "application/json; charset=utf-8", **headers: str) -> None:
        self.send_response(status)
        if status != 304:
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        for name, value in {"Cache-Control": "no-store", **{key.replace("_", "-"): value for key, value in headers.items()}}.items():
            self.send_header(name, value)
        self.end_headers()
        if body and self.command != "HEAD":
            self.wfile.write(body)

    def say(self, value: object, status: int = 200) -> None:
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        mark = f'"{hashlib.sha256(body).hexdigest()[:24]}"'
        if self.command == "GET" and mark in (self.headers.get("If-None-Match") or ""):
            return self.reply(304, ETag=mark, Cache_Control="no-cache")
        body, encoding = pack(body, self.headers)
        self.reply(status, body, ETag=mark, Cache_Control="no-cache", **encoding)

    def body(self, most: int) -> bytes:
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if not 0 <= length <= most:
            self.close_connection = True
            raise Refused(413, "This is too large.")
        body = self.rfile.read(length)
        self.unread = False
        return body

    def asked(self, most: int = MOST_JSON) -> dict:
        try:
            value = json.loads(self.body(most) or b"{}")
        except ValueError:
            value = None
        if not isinstance(value, dict):
            raise Refused(400, "Expected a JSON object.")
        return value

    def comes_from(self) -> str:
        host, address = self.headers.get("Host", "").lower(), self.headers.get("CF-Connecting-IP")
        port = self.server.server_address[1]
        if host in (f"127.0.0.1:{port}", f"localhost:{port}") and not any(name in self.headers for name in EDGE):
            return ""
        if address and host == self.server.address:
            with contextlib.suppress(ValueError):
                return str(ipaddress.ip_address(address))
        raise Refused(403, "The museum is not open at this address.")

    def token(self) -> str:
        kept = KEPT_SESSION.search(self.headers.get("Cookie") or "")
        return kept[1] if kept else ""

    def keep(self, token: str) -> str:
        return f"{SESSION}={token}; Path=/; Max-Age={SESSION_SECONDS if token else 0}; Secure; HttpOnly; SameSite=Lax"

    def serve(self) -> None:
        self.unread = self.headers.get("Content-Length", "0") != "0" or "Transfer-Encoding" in self.headers
        self.visitor, self.edits = "", False
        try:
            if "Transfer-Encoding" in self.headers:
                raise Refused(411, "Say the length of the content.")
            self.visitor = self.comes_from()
            if self.visitor and self.headers.get("X-Forwarded-Proto", "").lower() == "http":
                return self.reply(308, Location=f"https://{self.server.address}/{self.path.lstrip('/')}")
            if self.command not in ("GET", "HEAD") and self.headers.get("X-Museum") != "1":
                raise Refused(403, "This change did not come from the page of the museum.")
            path, _, query = self.path.partition("?")
            self.route(path, dict(urllib.parse.parse_qsl(query)))
        except Refused as error:
            self.reply(error.status, json.dumps({"error": error.message, "field": error.field}).encode("utf-8"))
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception:
            logging.getLogger("museum").error("%s %s\n%s", self.command, self.path.partition("?")[0], traceback.format_exc())
            self.close_connection = True
            with contextlib.suppress(OSError):
                self.reply(500, b'{"error":"Something went wrong. Try again.","field":""}')

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = serve

    def route(self, path: str, query: dict) -> None:
        reads = self.command in ("GET", "HEAD")
        if self.visitor and path in (SIGN_IN, SIGN_OUT):
            return self.sign(path)
        if not self.visitor:
            self.edits = True
        elif not reads or path.startswith(("/api/", "/viewer/")):
            member = self.server.members.who(self.token(), self.visitor)
            if not member:
                raise Refused(401, "Sign in to continue.")
            self.edits = member.edits
        if reads:
            return self.show(path, query)
        if not self.edits:
            raise Refused(403, "Only the owner can change the catalogue.")
        with self.server.change():
            self.write(path, query)

    def sign(self, path: str) -> None:
        members = self.server.members
        if path == SIGN_IN and self.command == "GET":
            return self.reply(200, json.dumps({"check": members.site_key(self.visitor), "library": ORIGIN}).encode("utf-8"))
        if path == SIGN_IN and self.command == "POST":
            said = self.asked(MOST_SIGN_IN)
            token = members.enter(*(str(said.get(name) or "") for name in ("name", "password", "check")), self.visitor)
            return self.reply(200, b"{}", Set_Cookie=self.keep(token))
        if path == SIGN_OUT and self.command == "POST":
            members.leave(self.token(), self.visitor)
            return self.reply(200, b"{}", Set_Cookie=self.keep(""), Clear_Site_Data='"cache"')
        raise Refused(404, "Nothing here.")

    def state(self) -> dict:
        state = self.server.catalogue.state()
        return {**state, "rooms": state["rooms"] if self.edits else [], "atlases": state["atlases"] if self.edits else [], "edits": self.edits, "signedIn": bool(self.visitor)}

    def write(self, path: str, query: dict) -> None:
        catalogue, method = self.server.catalogue, self.command
        if method == "POST" and path == f"{API}/records":
            return self.saved(catalogue.save(None, self.asked()), 201)
        if one := re.fullmatch(f"{API}/records/{ID}(/restore|/pictures|/sound)?", path):
            record_id, what = one.groups()
            if method == "PUT" and not what:
                return self.saved(catalogue.save(record_id, self.asked()))
            if method == "DELETE" and not what:
                catalogue.set_deleted(record_id, True)
                return self.saved(record_id)
            if method == "POST" and what == "/restore":
                catalogue.set_deleted(record_id, False)
                return self.saved(record_id)
            if method == "POST" and what == "/pictures":
                catalogue.add_picture(record_id, query.get("name", ""), query.get("caption", ""), self.body(pictures.MOST_BYTES))
                return self.saved(record_id, 201)
            if method == "POST" and what == "/sound":
                catalogue.add_sound(record_id, query.get("name", ""), self.body(sounds.MOST_BYTES))
                return self.saved(record_id, 201)
        raise Refused(404, "Nothing here.")

    def saved(self, record_id: str, status: int = 200) -> None:
        self.say({"id": record_id, "state": self.state()}, status)

    def show(self, path: str, query: dict) -> None:
        catalogue = self.server.catalogue
        if path == f"{API}/health":
            return self.say({"ok": True, "changing": self.server.changing, "release": os.environ.get("MUSEUM_RELEASE", "")})
        if path == f"{API}/state":
            return self.say(self.state())
        if path == f"{API}/library":
            return self.say({"items": catalogue.library.search(query.get("q", "")[:200])})
        if one := re.fullmatch(rf"{API}/library/([\w-]{{1,80}})/cover/(\d{{1,4}})", path):
            cover = catalogue.library.cover(one[1], int(one[2]))
            return self.found(cover, "image/webp")
        if one := re.fullmatch(rf"{API}/pictures/{ID}(?:/(\d{{1,4}}))?", path):
            if not one[2] and not self.edits:
                raise Refused(403, "Only the owner can open the original file.")
            row = catalogue.picture(one[1])
            if row and one[2]:
                return self.found(pictures.read(catalogue.data, row["sha256"], int(one[2])), "image/webp")
            return self.send_file(pictures.original(catalogue.data, row["sha256"], row["ending"]), row["name"], pictures.MIME[row["ending"]]) if row else self.found(None, "")
        if one := re.fullmatch(f"{API}/sounds/{ID}", path):
            row = catalogue.sound(one[1])
            return self.send_file(pictures.original(catalogue.data, row["sha256"], row["ending"]), row["name"], sounds.MIME[row["ending"]], KEPT) if row else self.found(None, "")
        if one := re.fullmatch(rf"{API}/rooms/({ROOM.pattern})/([\w.-]+)", path):
            if one[2] in MODELS and catalogue.shows_room(one[1]):
                return self.send_file(catalogue.rooms / one[1] / one[2], f"{one[1]}-{one[2]}", "application/octet-stream")
        if path == f"{API}/files":
            return self.say({"archives": catalogue.in_archives(query.get("q", "")[:200])})
        if one := IN_ATLAS.fullmatch(path):
            if kept := catalogue.shown_atlas(one[1]):
                return self.in_atlas(*kept, one[2] or "")
        if path == "/favicon.svg":
            return self.reply(200, ICON, "image/svg+xml", Cache_Control="public, max-age=86400")
        if one := re.fullmatch(r"/viewer/([\w.-]+\.js)", path):
            return self.part(one[1])
        if path.startswith(("/api/", "/viewer/")) or path == "/favicon.ico":
            raise Refused(404, "Nothing here.")
        page = self.server.atlas if re.fullmatch(f"/atlas/{ATLAS.pattern}", path) else self.server.page
        if not page.is_file():
            raise Refused(503, "The page is not built yet.")
        self.whole(page, "text/html; charset=utf-8")

    def whole(self, file: Path, mime: str, cache: str = "no-cache") -> None:
        if not file.is_file():
            raise Refused(404, "Nothing here.")
        answer = self.server.parts.setdefault(str(file), ServedPage()).answer(file, self.headers)
        self.reply(answer.status, answer.body, mime, Cache_Control=cache, **answer.headers)

    def part(self, name: str) -> None:
        self.whole(self.server.viewer / name, "text/javascript; charset=utf-8", "no-cache" if name == ENTRY else KEPT)

    def in_atlas(self, atlas: Atlas, record: sqlite3.Row, details: dict, what: str) -> None:
        opens = self.edits or details.get("scans") == "Members"
        if not what:
            return self.say({"id": record["id"], "title": record["title"], "scans": opens})
        if what in PARTS:
            return self.whole(atlas.folder / what, "application/json; charset=utf-8", "private, no-cache")
        if (name := what.removeprefix("fonts/")) != what and TYPEFACE.fullmatch(name):
            return self.send_file(atlas.folder / "fonts" / name, name, f"font/{name.rpartition('.')[2]}", KEPT)
        if one := SCAN.fullmatch(what):
            file, part, page, width = one.groups()
            if not opens:
                raise Refused(403, "The scans are not open to members yet.")
            if not part:
                return self.say({"parts": atlas.parts(file)})
            path = atlas.scan(file, int(part), int(page or 1))
            if path and not page:
                return self.send_file(path, f"{file}-{part}.pdf", "application/pdf", KEPT, "inline")
            if path and int(width) in WIDTHS:
                body = self.server.catalogue.archives.pages.draw(path, int(page), int(width))
                if not body:
                    raise Refused(503, "This page could not be drawn. Try again.")
                return self.found(body, "image/webp")
        raise Refused(404, "Nothing here.")

    def found(self, body: bytes | None, mime: str) -> None:
        if body is None:
            raise Refused(404, "Nothing here.")
        self.reply(200, body, mime, Cache_Control=KEPT)

    def asked_part(self, size: int) -> tuple[int, int] | None:
        found = RANGE.fullmatch(self.headers.get("Range") or "")
        if self.command != "GET" or "If-Range" in self.headers or not found or not any(found.groups()):
            return None
        first, last = found.groups()
        if not first:
            return max(0, size - int(last)), size - 1
        if last and int(last) < int(first):
            return None
        return int(first), min(int(last or size), size - 1)

    def send_file(self, path: Path, name: str, mime: str, cache: str = "private, no-cache", shown: str = "attachment") -> None:
        try:
            stream = path.open("rb")
        except OSError:
            raise Refused(404, "Nothing here.") from None
        with stream:
            size = os.fstat(stream.fileno()).st_size
            part = self.asked_part(size)
            first, last = part or (0, size - 1)
            if part and first > last:
                return self.reply(416, Content_Range=f"bytes */{size}")
            self.send_response(206 if part else 200)
            if part:
                self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(last - first + 1))
            self.send_header("Content-Disposition", f"{shown}; filename*=UTF-8''{urllib.parse.quote(name)}")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", cache)
            self.end_headers()
            stream.seek(first)
            left = 0 if self.command == "HEAD" else last - first + 1
            while left > 0 and (block := stream.read(min(BLOCK, left))):
                self.wfile.write(block)
                left -= len(block)


def serve(port: int = PORT) -> None:
    folder = home.data()
    logs = home.root() / "data" / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=logs / "museum.log", level=logging.INFO, format="%(asctime)s %(message)s", encoding="utf-8")
    catalogue = Catalogue(folder, Library(home.library()), home.rooms(), home.archives())
    with Museum(port, catalogue, home.page(), home.viewer()) as server:
        logging.getLogger("museum").info("open on port %s, release %s", port, os.environ.get("MUSEUM_RELEASE", "")[:7] or "none")
        with contextlib.suppress(KeyboardInterrupt):
            server.serve_forever()

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
import os
import re
import threading
import traceback
import urllib.parse
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from museum import home, pictures, sounds
from museum.catalogue import MODELS, ROOM, Catalogue, Refused
from museum.library import Library
from museum.served_page import ServedPage, pack

HOST, PORT = "127.0.0.1", int(os.environ.get("MUSEUM_PORT", "8760"))
API = "/api/v1"
MOST_JSON = 8 * 1024 * 1024
BLOCK = 1024 * 1024
ENTRY = "room.js"
KEPT = "private, max-age=31536000, immutable"
ICON = re.sub(rb"\s*\n\s*", b"", (Path(__file__).with_name("frontend") / "src" / "favicon.svg").read_bytes())
ID = r"([0-9a-f-]{36})"
RANGE = re.compile(r"bytes=([0-9]{0,18})-([0-9]{0,18})")


class Museum(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"

    def __init__(self, port: int, catalogue: Catalogue, page: Path, viewer: Path) -> None:
        super().__init__((HOST, port), Handler)
        self.catalogue = catalogue
        self.page = page
        self.served = ServedPage()
        self.viewer = viewer
        self.parts: dict[str, ServedPage] = {}
        self.changing = 0
        self.counting = threading.Lock()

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
    timeout = 60

    def log_message(self, *_: object) -> None:
        pass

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

    def asked(self) -> dict:
        try:
            value = json.loads(self.body(MOST_JSON) or b"{}")
        except ValueError:
            value = None
        if not isinstance(value, dict):
            raise Refused(400, "Expected a JSON object.")
        return value

    def is_here(self) -> bool:
        port = self.server.server_address[1]
        return self.headers.get("Host", "") in (f"127.0.0.1:{port}", f"localhost:{port}") and not self.headers.get("CF-Connecting-IP")

    def serve(self) -> None:
        self.unread = bool(self.headers.get("Content-Length") or self.headers.get("Transfer-Encoding"))
        address = urllib.parse.urlsplit(self.path)
        query = dict(urllib.parse.parse_qsl(address.query))
        try:
            if not self.is_here():
                raise Refused(403, "The museum is open on this computer only.")
            if self.command not in ("GET", "HEAD") and self.headers.get("X-Museum") != "1":
                raise Refused(403, "This change did not come from the page of the museum.")
            self.route(address.path, query)
        except Refused as error:
            self.close_connection = self.close_connection or self.unread
            self.reply(error.status, json.dumps({"error": error.message, "field": error.field}).encode("utf-8"))
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception:
            logging.getLogger("museum").error("%s %s\n%s", self.command, address.path, traceback.format_exc())
            self.close_connection = True
            with contextlib.suppress(OSError):
                self.reply(500, b'{"error":"Something went wrong. Try again.","field":""}')

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = serve

    def route(self, path: str, query: dict) -> None:
        if self.command in ("GET", "HEAD"):
            return self.show(path, query)
        with self.server.change():
            self.write(path, query)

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
        self.say({"id": record_id, "state": self.server.catalogue.state()}, status)

    def show(self, path: str, query: dict) -> None:
        catalogue = self.server.catalogue
        if path == f"{API}/health":
            return self.say({"ok": True, "changing": self.server.changing, "release": os.environ.get("MUSEUM_RELEASE", "")})
        if path == f"{API}/state":
            return self.say(catalogue.state())
        if path == f"{API}/library":
            return self.say({"items": catalogue.library.search(query.get("q", "")[:200])})
        if one := re.fullmatch(rf"{API}/library/([\w-]{{1,80}})/cover/(\d{{1,4}})", path):
            cover = catalogue.library.cover(one[1], int(one[2]))
            return self.found(cover, "image/webp")
        if one := re.fullmatch(rf"{API}/pictures/{ID}(?:/(\d{{1,4}}))?", path):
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
        if path == "/favicon.svg":
            return self.reply(200, ICON, "image/svg+xml", Cache_Control="public, max-age=86400")
        if one := re.fullmatch(r"/viewer/([\w.-]+\.js)", path):
            return self.part(one[1])
        if path.startswith(("/api/", "/viewer/")) or path == "/favicon.ico":
            raise Refused(404, "Nothing here.")
        if not self.server.page.is_file():
            raise Refused(503, "The page is not built yet.")
        answer = self.server.served.answer(self.server.page, self.headers)
        self.reply(answer.status, answer.body, "text/html; charset=utf-8", Cache_Control="no-cache", **answer.headers)

    def part(self, name: str) -> None:
        file = self.server.viewer / name
        if not file.is_file():
            raise Refused(404, "Nothing here.")
        answer = self.server.parts.setdefault(name, ServedPage()).answer(file, self.headers)
        self.reply(answer.status, answer.body, "text/javascript; charset=utf-8", Cache_Control="no-cache" if name == ENTRY else KEPT, **answer.headers)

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

    def send_file(self, path: Path, name: str, mime: str, cache: str = "no-cache") -> None:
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
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{urllib.parse.quote(name)}")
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
    catalogue = Catalogue(folder, Library(home.library()), home.rooms())
    with Museum(port, catalogue, home.page(), home.viewer()) as server:
        logging.getLogger("museum").info("open on port %s, release %s", port, os.environ.get("MUSEUM_RELEASE", "")[:7] or "none")
        with contextlib.suppress(KeyboardInterrupt):
            server.serve_forever()

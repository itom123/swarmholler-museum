import contextlib
import hashlib
import http.client
import io
import json
import socket
import sqlite3
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

from museum import pictures, sounds
from museum.catalogue import Catalogue, Refused
from museum.fields import KINDS
from museum.library import Library
from museum.members import TRIES_OF_ADDRESS, TRIES_OF_NAME, TRUSTED_SECONDS, WINDOW_SECONDS, Members, network
from museum.server import Museum

COVER = "c" * 64
LIBRARY = """
CREATE TABLE items (id TEXT PRIMARY KEY, kind TEXT, title TEXT, subtitle TEXT, authors TEXT, language TEXT, year INTEGER, isbn TEXT, doi TEXT,
  subjects TEXT DEFAULT '[]', keywords TEXT DEFAULT '[]', extra TEXT DEFAULT '{}', visibility TEXT, deleted_at TEXT, moderated_at TEXT);
CREATE TABLE item_files (item_id TEXT, sha256 TEXT);
CREATE TABLE covers (sha256 TEXT, width INTEGER, height INTEGER, tint TEXT, recipe INTEGER, hidden INTEGER);
"""
BOOKS = (
    ("harbour", "Notes on the Harbour", '["Inès Varga"]', 1999, "978-1-000-00001-1", "public", COVER),
    ("rain", "A Ledger of Rain", '["Tobias Achterberg"]', 2004, None, "public", "d" * 64),
    ("secret", "A Private Diary", '["Mira Solberg"]', 2010, None, "private", "e" * 64),
)


def picture(width=600, height=400, form="PNG", colour="#336699"):
    made = io.BytesIO()
    Image.new("RGB", (width, height), colour).save(made, form)
    return made.getvalue()


FLAC = b"fLaC" + bytes(range(200))
MP3 = b"\xff\xfb\x90\x00" + bytes(413)


class Place(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.shelf = self.root / "library"
        (self.shelf / "covers").mkdir(parents=True)
        self.in_library(LIBRARY)
        for item, title, authors, year, isbn, visibility, sha256 in BOOKS:
            self.in_library(
                "INSERT INTO items(id, kind, title, authors, year, isbn, visibility) VALUES ('%s', 'book', '%s', '%s', %s, %s, '%s'); INSERT INTO item_files VALUES ('%s', '%s');"
                % (item, title, authors, year, f"'{isbn}'" if isbn else "NULL", visibility, item, sha256))
        self.in_library(f"INSERT INTO covers VALUES ('{COVER}', 300, 450, '336699', 1, 0)")
        (self.shelf / "covers" / f"{COVER}-160.webp").write_bytes(b"small cover")
        self.library = Library(self.shelf)
        self.museum = Catalogue(self.root / "museum", self.library, self.root / "rooms")

    def in_library(self, script):
        with contextlib.closing(sqlite3.connect(self.shelf / "user-library.sqlite3")) as conn:
            conn.executescript(script)

    def add(self, kind, title, **more):
        return self.museum.save(None, {"kind": kind, "title": title, **more})

    def record(self, record_id):
        return next(one for one in self.museum.state()["records"] if one["id"] == record_id)

    def refused(self, action, *args):
        with self.assertRaises(Refused) as caught:
            action(*args)
        return caught.exception


class Records(Place):
    def test_a_record_keeps_its_fields_and_leaves_out_empty_ones(self):
        work = self.add("work", "  Causeway ", details={"year": "1987", "height": "28,5", "medium": "", "duration": "17 min", "series": "Tides"})
        self.assertEqual(self.record(work)["title"], "Causeway")
        self.assertEqual(self.record(work)["details"], {"series": "Tides", "year": "1987", "height": "28.5", "duration": "17 min"})

    def test_wrong_values_name_their_field(self):
        for kind, details, field in (
            ("work", {"height": "tall"}, "height"), ("work", {"width": "0"}, "width"), ("exhibition", {"from": "10 April"}, "from"), ("exhibition", {"from": "2026-13"}, "from"),
            ("exhibition", {"form": "Party"}, "form"), ("artist", {"web": "javascript:alert(1)"}, "web"), ("space", {"room": "../secret"}, "room"),
        ):
            with self.subTest(details):
                self.assertEqual(self.refused(self.museum.save, None, {"kind": kind, "title": "A", "details": details}).field, field)
        self.assertEqual(self.refused(self.museum.save, None, {"kind": "work", "title": " "}).field, "title")
        self.assertEqual(self.refused(self.museum.save, None, {"kind": "work", "title": "A", "details": {"price": "9"}}).status, 400)
        self.assertEqual(self.refused(self.museum.save, None, {"kind": "book", "title": "A"}).status, 400)
        self.assertEqual(self.museum.state()["records"], [])

    def test_two_editors_do_not_overwrite_each_other(self):
        work = self.add("work", "Causeway")
        seen = self.record(work)["updatedAt"]
        self.museum.save(work, {"title": "Causeway II", "updatedAt": seen})
        self.assertEqual(self.refused(self.museum.save, work, {"title": "Old", "updatedAt": seen}).status, 409)
        self.assertEqual(self.record(work)["title"], "Causeway II")

    def test_links_join_the_right_kinds_in_order(self):
        artist, space = self.add("artist", "Ines Varga"), self.add("space", "The Quiet Quarry")
        works = [self.add("work", name, links=[{"to": artist}]) for name in ("One", "Two")]
        show = self.add("exhibition", "Meridian", links=[{"to": space}, {"to": works[1], "number": "1"}, {"to": works[0], "number": "2"}])
        found = [(link["to"], link["number"]) for link in self.museum.state()["links"] if link["from"] == show]
        self.assertEqual(found, [(space, ""), (works[1], "1"), (works[0], "2")])
        self.assertEqual(self.refused(self.museum.save, None, {"kind": "work", "title": "A", "links": [{"to": space}]}).status, 400)

    def test_a_deleted_record_disappears_with_its_links_and_comes_back_with_them(self):
        artist = self.add("artist", "Ines Varga")
        work = self.add("work", "Causeway", links=[{"to": artist}])
        self.museum.set_deleted(artist, True)
        self.assertEqual((len(self.museum.state()["records"]), self.museum.state()["links"]), (1, []))
        self.museum.save(work, {"title": "Causeway", "updatedAt": self.record(work)["updatedAt"], "links": []})
        self.museum.set_deleted(artist, False)
        self.assertEqual([link["to"] for link in self.museum.state()["links"]], [artist])

    def test_a_3d_room_shows_only_its_known_files(self):
        room = self.root / "rooms" / "quiet-quarry"
        room.mkdir(parents=True)
        for name in ("installed.glb", "room.json"):
            (room / name).write_bytes(b"12345")
        show = self.add("exhibition", "Meridian", details={"room": "quiet-quarry"})
        self.assertEqual(self.record(show)["models"], [{"label": "Installed", "name": "installed.glb", "size": 5}])
        self.assertEqual(self.record(show)["rooms"][0]["id"], "quiet-quarry")
        self.assertNotIn("rooms", self.record(show)["details"])
        self.assertEqual(self.museum.state()["rooms"], ["quiet-quarry"])

    def test_the_editor_can_choose_a_model_before_a_record_uses_it(self):
        for folder, name in (("a", "planned.glb"), ("b", "photoreal.ply"), ("c", "room.json"), ("bad name", "installed.glb")):
            room = self.root / "rooms" / folder
            room.mkdir(parents=True)
            (room / name).write_bytes(b"data")
        (self.root / "rooms" / "c" / "installed.glb").mkdir()
        self.assertEqual(self.museum.state()["rooms"], ["a", "b"])
        self.assertFalse(self.museum.shows_room("a"))

    def test_rooms_are_a_list_and_each_room_keeps_its_work_order(self):
        works = [self.add("work", title) for title in ("Dawn", "Noon", "Dusk")]
        rooms = [{"id": "first", "label": "East", "folder": "east", "works": works[::-1]}, {"id": "next", "label": "West", "folder": "west"}]
        for one in rooms:
            folder = self.root / "rooms" / one["folder"]
            folder.mkdir(parents=True)
            (folder / "installed.glb").write_bytes(b"model")
        show = self.add("exhibition", "Sun", details={"rooms": rooms})
        record = self.record(show)
        self.assertEqual(record["rooms"][0]["works"], works[::-1])
        self.assertNotIn("works", record["rooms"][1])
        rooms.reverse()
        rooms[1]["label"] = "Sunrise"
        self.museum.save(show, {**record, "details": {"rooms": rooms}})
        with self.museum.open() as conn:
            stored = conn.execute("SELECT details FROM records WHERE id = ?", (show,)).fetchone()[0]
        self.assertEqual(json.loads(stored)["rooms"], rooms)
        self.assertEqual(self.record(show)["rooms"][1]["works"], works[::-1])

    def test_old_room_text_does_not_break_the_catalogue(self):
        room = self.root / "rooms" / "hall"
        room.mkdir(parents=True)
        (room / "installed.glb").write_bytes(b"model")
        show = self.add("exhibition", "Stones")
        for old, expected in (("not a list", []), (json.dumps([None, {"folder": "hall"}]), [{"id": "hall", "label": "hall", "folder": "hall"}])):
            with self.museum.open() as conn:
                conn.execute("UPDATE records SET details = ? WHERE id = ?", (json.dumps({"room": "hall", "rooms": old}), show))
            record = self.record(show)
            self.assertEqual(record["details"]["rooms"], expected)
            self.assertEqual(record["rooms"][0]["folder"], "hall")

    def test_bad_room_data_is_refused_before_it_replaces_the_record(self):
        show = self.add("exhibition", "Tides")
        record = self.record(show)
        artist = self.add("artist", "A")
        work = self.add("work", "W")
        room = {"id": "south", "label": "South", "folder": "hall"}
        for bad in ("[", "{}", 42, [None], [{}], [room, room], [{**room, "id": "!"}], [{**room, "id": 3}],
                    [{**room, "folder": "../east"}], [{**room, "folder": None}], [{**room, "label": " "}],
                    *[[{**room, "works": value}] for value in (work, [artist], [show], [work, "missing"], [None], [{}], None)]):
            with self.subTest(bad=bad):
                refused = self.refused(self.museum.save, show, {**record, "details": {"rooms": bad}})
                self.assertEqual((refused.status, refused.field), (400, "rooms"))
                self.assertIn("room", refused.message.lower())
        self.assertEqual(self.record(show), record)

    def test_an_exhibition_can_switch_between_several_rooms(self):
        rooms = []
        for folder in ("main-gallery", "fire-gallery-1"):
            room = self.root / "rooms" / folder
            room.mkdir(parents=True)
            (room / "installed.glb").write_bytes(b"model")
            rooms.append({"id": folder, "label": folder.replace("-", " ").title(), "folder": folder})
        show = self.add("exhibition", "Five Rooms", details={"room": "main-gallery", "rooms": json.dumps(rooms)})
        record = self.record(show)
        self.assertEqual([one["folder"] for one in record["rooms"]], ["main-gallery", "fire-gallery-1"])
        self.assertEqual(record["models"], [{"label": "Installed", "name": "installed.glb", "size": 5}])
        self.assertEqual(self.museum.state()["rooms"], ["fire-gallery-1", "main-gallery"])

    def test_every_field_has_a_form_the_page_knows(self):
        self.assertLessEqual({field.form for fields in KINDS.values() for field in fields}, {"text", "long", "number", "date", "web", "choice", "room", "rooms", "atlas"})

    def test_room_lists_are_not_text_facts(self):
        fields = self.museum.state()["fields"]
        for kind in ("space", "exhibition"):
            forms = {field["name"]: field["form"] for field in fields[kind]}
            self.assertEqual((forms["room"], forms["rooms"]), ("room", "rooms"))


class References(Place):
    def cite(self, **reference):
        work = self.add("work", "Causeway", citations=[reference])
        return work, self.museum.state()["citations"][0]

    def test_a_library_book_brings_its_title_and_address(self):
        _, one = self.cite(itemId="harbour", passage="p. 12")
        self.assertEqual((one["title"], one["authors"], one["year"], one["passage"]), ("Notes on the Harbour", ["Inès Varga"], "1999", "p. 12"))
        self.assertTrue(one["item"]["address"].endswith("/item/harbour"))
        self.assertEqual(one["item"]["file"]["cover"], {"width": 300, "height": 450, "tint": "336699", "version": "cccccccccc-1"})

    def test_a_book_that_the_library_merged_is_found_by_its_other_keys(self):
        self.cite(itemId="harbour")
        self.in_library("UPDATE items SET id='merged', isbn='9781000000011' WHERE id='harbour'; DELETE FROM item_files WHERE item_id='harbour'")
        self.assertEqual(self.museum.state()["citations"][0]["item"]["id"], "merged")

    def test_a_book_that_left_the_library_keeps_its_title_here(self):
        self.cite(itemId="rain")
        self.in_library("DELETE FROM items WHERE id='rain'")
        one = self.museum.state()["citations"][0]
        self.assertEqual((one["title"], one["item"], one["hidden"]), ("A Ledger of Rain", None, False))

    def test_a_private_book_is_never_named(self):
        self.assertEqual(self.refused(self.museum.save, None, {"kind": "work", "title": "A", "citations": [{"itemId": "secret"}]}).field, "citations")
        self.assertEqual(self.library.search("diary"), [])
        work, _ = self.cite(itemId="rain", note="Kept")
        self.in_library("UPDATE items SET visibility='private' WHERE id='rain'")
        one = self.museum.state()["citations"][0]
        self.assertTrue(one["hidden"])
        self.assertNotIn("Ledger", json.dumps(self.museum.state()))
        self.museum.save(work, {"title": "Causeway", "updatedAt": self.record(work)["updatedAt"], "citations": [{"id": one["id"], "note": "Kept"}]})
        self.in_library("UPDATE items SET visibility='public' WHERE id='rain'")
        self.assertEqual(self.museum.state()["citations"][0]["title"], "A Ledger of Rain")

    def test_a_book_outside_the_library_can_be_typed(self):
        _, one = self.cite(title="A Made-up Guide", authors=["Priya Raman", ""], year="1999")
        self.assertEqual((one["title"], one["authors"], one["item"]), ("A Made-up Guide", ["Priya Raman"], None))

    def test_a_typed_book_is_found_when_the_library_gets_it(self):
        work, one = self.cite(title="A Made-up Guide", code="ISBN 0-306-40615-2")
        self.assertEqual((one["code"], one["item"]), ("0306406152", None))
        self.in_library("INSERT INTO items(id, kind, title, authors, isbn, visibility) VALUES ('new', 'book', 'A Made-up Guide', '[]', '978-0-306-40615-7', 'public')")
        self.assertEqual(self.museum.state()["citations"][0]["item"]["id"], "new")
        self.museum.save(work, {"title": "Causeway", "updatedAt": self.record(work)["updatedAt"], "citations": [{"title": "An Essay", "code": "https://doi.org/10.1000/made.up-1"}]})
        self.assertEqual(self.museum.state()["citations"][0]["code"], "10.1000/made.up-1")

    def test_a_wrong_isbn_is_refused(self):
        for code in ("0306406153", "9780306406158", "twelve", "10.1000"):
            with self.subTest(code):
                self.assertEqual(self.refused(self.museum.save, None, {"kind": "work", "title": "A", "citations": [{"title": "Typed", "code": code}]}).field, "citations")

    def test_search_ignores_accents_and_puts_titles_first(self):
        self.assertEqual([book["id"] for book in self.library.search("ines")], ["harbour"])
        self.in_library("INSERT INTO items(id, kind, title, authors, visibility) VALUES ('b', 'book', 'About', '[\"Harbour Press\"]', 'public')")
        self.assertEqual([book["id"] for book in self.library.search("harbour")], ["harbour", "b"])
        self.assertEqual(self.library.search(" "), [])

    def test_the_library_is_only_read(self):
        before = hashlib.sha256((self.shelf / "user-library.sqlite3").read_bytes()).hexdigest()
        self.cite(itemId="harbour")
        self.library.search("rain")
        self.assertEqual(hashlib.sha256((self.shelf / "user-library.sqlite3").read_bytes()).hexdigest(), before)

    def test_the_museum_works_without_the_library(self):
        museum = Catalogue(self.root / "alone", Library(self.root / "nothing"), self.root / "rooms")
        museum.save(None, {"kind": "work", "title": "A", "citations": [{"title": "Typed"}]})
        self.assertEqual((museum.state()["library"], len(museum.state()["citations"]), museum.library.search("a")), ("", 1, []))
        self.assertFalse((self.root / "nothing").exists())


class Pictures(Place):
    def test_a_picture_is_kept_whole_and_made_smaller(self):
        work, body = self.add("work", "Causeway"), picture(1000, 500)
        self.museum.add_picture(work, "causeway.png", "In the first room", body)
        shown = self.record(work)["pictures"][0]
        self.assertEqual((shown["width"], shown["height"], shown["tint"], shown["caption"]), (1000, 500, "336699", "In the first room"))
        row = self.museum.picture(shown["id"])
        self.assertEqual(pictures.original(self.museum.data, row["sha256"], "png").read_bytes(), body)
        sizes = [Image.open(io.BytesIO(pictures.read(self.museum.data, row["sha256"], width))).size for width in pictures.WIDTHS]
        self.assertEqual(sizes, [(160, 80), (320, 160), (640, 320), (1000, 500), (1000, 500)])

    def test_a_turned_photograph_stands_upright(self):
        made, exif = io.BytesIO(), Image.Exif()
        exif[0x0112] = 6
        Image.new("RGB", (400, 200)).save(made, "JPEG", exif=exif)
        self.assertEqual(pictures.add(self.museum.data, made.getvalue())["width"], 200)

    def test_other_files_are_refused(self):
        work = self.add("work", "Causeway")
        for body in (b"", b"<svg xmlns='http://www.w3.org/2000/svg'/>", picture()[:80]):
            with self.subTest(body[:5]):
                self.assertEqual(self.refused(self.museum.add_picture, work, "a.png", "", body).status, 400)

    def test_the_editor_orders_captions_and_removes_pictures(self):
        work = self.add("work", "Causeway")
        for colour in ("red", "green", "blue"):
            self.museum.add_picture(work, f"{colour}.png", "", picture(colour=colour))
        red, green, blue = (one["id"] for one in self.record(work)["pictures"])
        self.museum.save(work, {"title": "Causeway", "updatedAt": self.record(work)["updatedAt"], "pictures": [{"id": blue, "caption": "Last"}, {"id": red}]})
        self.assertEqual([(one["id"], one["caption"]) for one in self.record(work)["pictures"]], [(blue, "Last"), (red, "")])


class Sounds(Place):
    def test_a_work_has_one_sound_and_a_new_one_replaces_it(self):
        work = self.add("work", "Foghorn")
        self.assertIsNone(self.record(work)["sound"])
        self.museum.add_sound(work, "first.flac", FLAC)
        before = self.record(work)
        self.museum.add_sound(work, "second.mp3", MP3)
        after = self.record(work)
        self.assertEqual((before["sound"]["name"], after["sound"]["name"]), ("first.flac", "second.mp3"))
        self.assertNotEqual(before["sound"]["version"], after["sound"]["version"])
        self.assertGreater(after["updatedAt"], before["updatedAt"])
        row = self.museum.sound(work)
        self.assertEqual(pictures.original(self.museum.data, row["sha256"], "mp3").read_bytes(), MP3)

    def test_a_change_of_the_record_keeps_the_sound_until_it_is_taken_away(self):
        work = self.add("work", "Foghorn")
        self.museum.add_sound(work, "a.flac", FLAC)
        self.museum.save(work, {"title": "Foghorn II", "updatedAt": self.record(work)["updatedAt"]})
        self.assertEqual(self.record(work)["sound"]["name"], "a.flac")
        self.museum.save(work, {"title": "Foghorn II", "updatedAt": self.record(work)["updatedAt"], "sound": None})
        self.assertIsNone(self.record(work)["sound"])

    def test_only_mp3_and_flac_are_sounds(self):
        tag = b"ID3\x04\x00\x00\x00\x00\x01\x02" + bytes(130)
        for body, expected in ((FLAC, "flac"), (MP3, "mp3"), (tag + MP3, "mp3"), (tag + FLAC, "flac")):
            self.assertEqual(sounds.ending(body), expected)
        for body in (b"", b"ID3", tag, b"\xff\xfb", b"RIFF" + bytes(40), b"\xff\xd8\xff\xe0" + bytes(40), b"\xff\xfb\xf0\x00", b"\xff\xfb\x9c\x00", b"\xff\xf1\x50\x80", picture()):
            with self.subTest(body[:4]):
                self.assertIsNone(sounds.ending(body))
                self.assertEqual(self.refused(self.museum.add_sound, self.add("work", "A"), "a.mp3", body).status, 400)

    def test_only_a_work_that_exists_can_have_a_sound(self):
        self.assertEqual(self.refused(self.museum.add_sound, self.add("artist", "Ines Varga"), "a.flac", FLAC).status, 400)
        work = self.add("work", "Foghorn")
        self.museum.add_sound(work, "a.flac", FLAC)
        self.museum.set_deleted(work, True)
        self.assertIsNone(self.museum.sound(work))
        self.assertEqual(self.refused(self.museum.add_sound, work, "a.flac", FLAC).status, 404)


OUTSIDE = "museum.example.org"
PEOPLE = {"ines": ("reader", "granted"), "nadia": ("admin", "granted"), "omar": ("reader", "locked")}


class Accounts(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Identity)
        self.sessions, self.seen = {}, []
        threading.Thread(target=self.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()

    def close(self):
        self.shutdown()
        self.server_close()


class Identity(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def say(self, status, value, *cookies):
        body = json.dumps(value).encode()
        self.send_response(status)
        for cookie in cookies:
            self.send_header("Set-Cookie", f"{cookie}; Path=/; SameSite=Lax; HttpOnly")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.server.seen.append((self.path, self.headers.get("CF-Connecting-IP")))
        kept = dict(part.split("=", 1) for part in (self.headers.get("Cookie") or "").split("; ") if part)
        said = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        name = self.server.sessions.get(kept.get("babel_session"))
        role, access = PEOPLE.get(name, ("", ""))
        if self.path == "/api/v2/client-state":
            return self.say(200, {"state": {"turnstileSiteKey": "site-key", "viewerId": None}})
        if self.path == "/api/v2/auth/csrf":
            return self.say(200, {"csrf_token": "c" * 32}, f"babel_csrf={'c' * 32}")
        if self.path == "/api/v2/me":
            return self.say(200, {"user": {"role": role}}) if access == "granted" else self.say(401, {})
        if self.command != "POST" or kept.get("babel_csrf") != "c" * 32 or self.headers.get("X-CSRF-Token") != "c" * 32:
            return self.say(403, {})
        if self.path == "/api/v2/auth/logout":
            self.server.sessions.pop(kept.get("babel_session"), None)
            return self.say(200, {"ok": True})
        if said["turnstile_token"] != "a person":
            return self.say(400, {})
        if said["identifier"] not in PEOPLE or said["password"] != "right":
            return self.say(401, {})
        token = f"{said['identifier']}-{len(self.server.seen):040}"
        self.server.sessions[token] = said["identifier"]
        role, access = PEOPLE[said["identifier"]]
        return self.say(200, {"ok": True, "role": role, "libraryAccess": access}, f"babel_session={token}; Max-Age=2592000")

    do_POST = do_GET


class Site(Place):
    def setUp(self):
        super().setUp()
        self.page = self.root / "index.html"
        self.page.write_text("<!doctype html><title>Museum</title>" + " " * 2000, encoding="utf-8")
        self.viewer = self.root / "viewer"
        self.viewer.mkdir()
        self.accounts = Accounts()
        self.addCleanup(self.accounts.close)
        self.now = 1000.0
        self.site = Museum(0, self.museum, self.page, self.viewer, Members(f"127.0.0.1:{self.accounts.server_address[1]}", lambda: self.now), OUTSIDE)
        self.port = self.site.server_address[1]
        threading.Thread(target=self.site.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()
        self.addCleanup(self.site.server_close)
        self.addCleanup(self.site.shutdown)

    def ask(self, method, path, body=None, **headers):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            given = json.dumps(body).encode() if isinstance(body, dict) else body
            conn.request(method, path, given, {"X-Museum": "1", **{name.replace("_", "-"): value for name, value in headers.items()}})
            answer = conn.getresponse()
            return answer.status, answer.read(), answer.headers
        finally:
            conn.close()

    def outside(self, method, path, body=None, cookie="", address="203.0.113.9", **headers):
        return self.ask(method, path, body, Host=OUTSIDE, CF_Connecting_IP=address, X_Forwarded_Proto="https", Cookie=cookie, **headers)

    def sign_in(self, name, password="right", check="a person", **more):
        status, body, headers = self.outside("POST", "/api/v1/sign-in", {"name": name, "password": password, "check": check}, **more)
        return status, json.loads(body), headers["Set-Cookie"] or ""

    def cookie_of(self, name):
        status, _, cookie = self.sign_in(name)
        self.assertEqual(status, 200)
        return cookie.split(";")[0]


class Website(Site):
    def test_a_record_is_made_changed_deleted_and_restored(self):
        status, body, _ = self.ask("POST", "/api/v1/records", {"kind": "artist", "title": "Ines Varga"})
        made = json.loads(body)
        self.assertEqual((status, made["state"]["records"][0]["title"]), (201, "Ines Varga"))
        address = f"/api/v1/records/{made['id']}"
        changed = {"title": "Inès Varga", "updatedAt": made["state"]["records"][0]["updatedAt"]}
        self.assertEqual(json.loads(self.ask("PUT", address, changed)[1])["state"]["records"][0]["title"], "Inès Varga")
        self.assertEqual(json.loads(self.ask("DELETE", address)[1])["state"]["records"], [])
        self.assertEqual(len(json.loads(self.ask("POST", f"{address}/restore")[1])["state"]["records"]), 1)
        status, body, _ = self.ask("PUT", address, changed)
        self.assertEqual((status, json.loads(body)["field"]), (409, ""))

    def test_pictures_covers_and_rooms_are_served(self):
        work = self.add("work", "Causeway")
        self.assertEqual(self.ask("POST", f"/api/v1/records/{work}/pictures?name=a.png&caption=First", picture())[0], 201)
        shown = self.record(work)["pictures"][0]
        status, body, headers = self.ask("GET", f"/api/v1/pictures/{shown['id']}/320")
        self.assertEqual((status, headers["Content-Type"], body[8:12]), (200, "image/webp", b"WEBP"))
        self.assertEqual(self.ask("GET", f"/api/v1/pictures/{shown['id']}")[1], picture())
        self.assertEqual(self.ask("GET", "/api/v1/library/harbour/cover/640")[1], b"small cover")
        self.assertEqual(self.ask("GET", "/api/v1/library/secret/cover/160")[0], 404)
        room = self.root / "rooms" / "quarry"
        room.mkdir(parents=True)
        (room / "planned.glb").write_bytes(b"model")
        (room / "room.json").write_bytes(b"{}")
        self.assertEqual(self.ask("GET", "/api/v1/rooms/quarry/planned.glb")[0], 404)
        self.add("exhibition", "Meridian", details={"room": "quarry"})
        self.assertEqual(self.ask("GET", "/api/v1/rooms/quarry/planned.glb")[1], b"model")
        self.assertEqual(self.ask("GET", "/api/v1/rooms/quarry/room.json")[0], 404)

    def test_a_sound_is_served_whole_and_in_parts(self):
        work, size = self.add("work", "Foghorn"), len(FLAC)
        address = f"/api/v1/sounds/{work}"
        self.assertEqual(self.ask("GET", address)[0], 404)
        self.assertEqual(self.ask("POST", f"/api/v1/records/{work}/sound?name=a.flac", FLAC)[0], 201)
        status, body, headers = self.ask("GET", address)
        self.assertEqual((status, body, headers["Content-Type"], headers["Accept-Ranges"]), (200, FLAC, "audio/flac", "bytes"))
        for asked, first, last in (("bytes=0-", 0, size - 1), ("bytes=10-19", 10, 19), ("bytes=200-9999", 200, size - 1), ("bytes=-4", size - 4, size - 1), ("bytes=-9999", 0, size - 1)):
            with self.subTest(asked):
                status, body, headers = self.ask("GET", address, Range=asked)
                self.assertEqual((status, body, headers["Content-Range"]), (206, FLAC[first:last + 1], f"bytes {first}-{last}/{size}"))
        for asked in ("bytes=9999-", f"bytes={size}-", "bytes=-0"):
            with self.subTest(asked):
                status, body, headers = self.ask("GET", address, Range=asked)
                self.assertEqual((status, body, headers["Content-Range"]), (416, b"", f"bytes */{size}"))
        for more in ({"Range": "bytes=-"}, {"Range": "bytes=9-3"}, {"Range": "bytes=0-1,4-5"}, {"Range": "lines=0-1"}, {"Range": "bytes=0-1", "If_Range": '"old"'}):
            with self.subTest(more):
                self.assertEqual(self.ask("GET", address, **more)[:2], (200, FLAC))
        status, body, headers = self.ask("HEAD", address, Range="bytes=0-1")
        self.assertEqual((status, body, headers["Content-Length"]), (200, b"", str(size)))

    def test_several_room_folders_are_served_after_their_exhibition_is_added(self):
        for folder in ("main-gallery", "fire-gallery-1"):
            room = self.root / "rooms" / folder
            room.mkdir(parents=True)
            (room / "installed.glb").write_bytes(folder.encode())
        self.add("exhibition", "Five Rooms", details={"room": "main-gallery", "rooms": json.dumps([
            {"id": "main-gallery", "label": "Main Gallery", "folder": "main-gallery"},
            {"id": "fire-gallery-1", "label": "Gallery 1", "folder": "fire-gallery-1"},
        ])})
        self.assertEqual(self.ask("GET", "/api/v1/rooms/main-gallery/installed.glb")[1], b"main-gallery")
        self.assertEqual(self.ask("GET", "/api/v1/rooms/fire-gallery-1/installed.glb")[1], b"fire-gallery-1")

    def test_an_unknown_address_does_not_open_the_museum(self):
        here = f"127.0.0.1:{self.port}"
        for headers in (
            {"Host": "other.example.org"}, {"Host": OUTSIDE}, {"Host": f"127.0.0.1.example.org:{self.port}"}, {"Host": "other.example.org", "CF_Connecting_IP": "203.0.113.9"},
            {"CF_Connecting_IP": "203.0.113.9"}, {"Host": here, "CF_Connecting_IP": ""}, {"Host": here, "CF_Ray": "a"}, {"Host": here, "X_Forwarded_For": "127.0.0.1"},
            {"Host": OUTSIDE, "CF_Connecting_IP": ""}, {"Host": OUTSIDE, "CF_Connecting_IP": "somebody"},
        ):
            with self.subTest(headers):
                self.assertEqual(self.ask("GET", "/api/v1/state", **headers)[0], 403)
                self.assertEqual(self.ask("GET", "/", **headers)[0], 403)

    def test_a_stranger_gets_the_page_and_the_sign_in_only(self):
        work = self.add("work", "Causeway")
        self.museum.add_picture(work, "a.png", "", picture())
        self.museum.add_sound(work, "a.flac", FLAC)
        (self.viewer / "room.js").write_bytes(b"export {}")
        shown = self.record(work)["pictures"][0]["id"]
        record = f"/api/v1/records/{work}"
        private = (
            ("GET", "/api/v1/state"), ("GET", "/api/v1/health"), ("GET", "/api/v1/library?q=rain"), ("GET", "/api/v1/library/harbour/cover/160"), ("GET", f"/api/v1/pictures/{shown}/320"),
            ("GET", f"/api/v1/pictures/{shown}"), ("HEAD", f"/api/v1/sounds/{work}"), ("GET", f"/api/v1/sounds/{work}"), ("GET", "/api/v1/rooms/quarry/planned.glb"), ("GET", "/viewer/room.js"),
            ("POST", "/api/v1/records"), ("PUT", record), ("DELETE", record), ("POST", f"{record}/restore"), ("POST", f"{record}/pictures"), ("POST", f"{record}/sound"), ("POST", "/"),
        )
        for cookie in ("", "__Host-museum_session=", f"__Host-museum_session={'x' * 43}", "__Host-museum_session=a b", 'other="; __Host-museum_session'):
            for method, path in private:
                with self.subTest(method=method, path=path, cookie=cookie):
                    status, body, headers = self.outside(method, path, {} if method in ("POST", "PUT") else None, cookie)
                    self.assertEqual((status, headers["Cache-Control"]), (401, "no-store"))
                    self.assertNotIn(b"Causeway", body)
        self.assertEqual(len(self.museum.state()["records"]), 1)
        for path in ("/", f"/work/{work}", "/favicon.svg"):
            status, _, headers = self.outside("GET", path)
            self.assertEqual((status, headers["X-Robots-Tag"], headers["Content-Security-Policy"]), (200, "noindex, nofollow", "frame-ancestors 'none'"))
        self.assertEqual(json.loads(self.outside("GET", "/api/v1/sign-in")[1])["check"], "site-key")

    def test_a_member_looks_and_changes_nothing(self):
        work = self.add("work", "Causeway")
        self.museum.add_picture(work, "a.png", "", picture())
        self.museum.add_sound(work, "a.flac", FLAC)
        shown = self.record(work)["pictures"][0]["id"]
        (self.root / "rooms" / "quarry").mkdir(parents=True)
        (self.root / "rooms" / "quarry" / "planned.glb").write_bytes(b"model")
        status, _, cookie = self.sign_in("ines")
        self.assertEqual(status, 200)
        for part in ("__Host-museum_session=", "Secure", "HttpOnly", "SameSite=Lax", "Path=/"):
            self.assertIn(part, cookie)
        cookie = f"other=1; {cookie.split(';')[0]}"
        state = json.loads(self.outside("GET", "/api/v1/state", cookie=cookie)[1])
        self.assertEqual((state["edits"], state["signedIn"], state["rooms"], len(state["records"])), (False, True, [], 1))
        self.assertEqual(self.outside("GET", f"/api/v1/pictures/{shown}/320", cookie=cookie)[0], 200)
        self.assertEqual(self.outside("GET", f"/api/v1/pictures/{shown}", cookie=cookie)[0], 403)
        self.assertEqual(self.outside("GET", f"/api/v1/sounds/{work}", cookie=cookie, Range="bytes=0-3")[:2], (206, b"fLaC"))
        record = f"/api/v1/records/{work}"
        for method, path in (("POST", "/api/v1/records"), ("PUT", record), ("DELETE", record), ("POST", f"{record}/restore"), ("POST", f"{record}/pictures"), ("POST", f"{record}/sound")):
            with self.subTest(method=method, path=path):
                self.assertEqual(self.outside(method, path, {"kind": "work", "title": "B"}, cookie)[0], 403)
        self.assertEqual([one["title"] for one in self.museum.state()["records"]], ["Causeway"])

    def test_the_owner_edits_from_outside_and_at_home_without_an_account(self):
        cookie = self.cookie_of("nadia")
        status, body, _ = self.outside("POST", "/api/v1/records", {"kind": "artist", "title": "Ines Varga"}, cookie)
        self.assertEqual((status, json.loads(body)["state"]["edits"]), (201, True))
        self.assertEqual(self.outside("POST", "/api/v1/records", {"kind": "artist", "title": "A"}, cookie, X_Museum="")[0], 403)
        self.accounts.seen.clear()
        state = json.loads(self.ask("GET", "/api/v1/state")[1])
        self.assertEqual((state["edits"], state["signedIn"], len(state["records"]), self.accounts.seen), (True, False, 1, []))
        self.assertEqual(self.ask("GET", "/api/v1/sign-in")[0], 404)

    def test_an_account_without_the_library_does_not_open_the_museum(self):
        status, said, cookie = self.sign_in("omar")
        self.assertEqual((status, said["field"], cookie, self.accounts.sessions), (403, "password", "", {}))

    def test_the_library_checks_each_visitor_by_their_own_address(self):
        self.assertEqual(self.sign_in("ines", check="a machine")[0], 400)
        self.cookie_of("ines")
        self.assertEqual({address for _, address in self.accounts.seen}, {"203.0.113.9"})

    def test_a_password_cannot_be_guessed(self):
        for _ in range(TRIES_OF_ADDRESS):
            self.assertEqual(self.sign_in("ines", "wrong")[0], 403)
        self.assertEqual(self.sign_in("ines")[0], 429)
        self.assertEqual(self.sign_in("ines", "x" * 20000, address="203.0.113.11")[0], 413)
        self.assertEqual(self.sign_in("ines", address="203.0.113.10")[0], 200)
        self.now += WINDOW_SECONDS + 1
        self.assertEqual(self.sign_in("ines")[0], 200)
        for at in range(TRIES_OF_NAME):
            self.assertEqual(self.sign_in("Nadia" if at % 2 else "nadia ", "wrong", address=f"198.51.100.{at}")[0], 403)
        self.assertEqual(self.sign_in("nadia", address="192.0.2.1")[0], 429)
        self.assertEqual(network("2001:db8:1:2:3::4"), network("2001:db8:1:2::9"))

    def test_a_session_ends_at_the_sign_out_and_with_the_membership(self):
        first, second = self.cookie_of("ines"), self.cookie_of("nadia")
        status, _, headers = self.outside("POST", "/api/v1/sign-out", {}, first)
        self.assertEqual((status, "Max-Age=0" in headers["Set-Cookie"], list(self.accounts.sessions.values())), (200, True, ["nadia"]))
        self.assertEqual(self.outside("GET", "/api/v1/state", cookie=first)[0], 401)
        self.assertEqual(self.outside("GET", "/api/v1/state", cookie=second)[0], 200)
        self.accounts.sessions.clear()
        self.now += TRUSTED_SECONDS + 1
        self.assertEqual(self.outside("GET", "/api/v1/state", cookie=second)[0], 401)

    def test_without_the_library_nobody_gets_in_and_home_stays_open(self):
        cookie = self.cookie_of("ines")
        self.accounts.close()
        self.now += TRUSTED_SECONDS + 1
        self.assertEqual(self.outside("GET", "/api/v1/state", cookie=cookie)[0], 503)
        self.assertEqual(self.sign_in("ines")[0], 503)
        self.assertEqual(self.ask("GET", "/api/v1/state")[0], 200)

    def test_an_unsafe_address_becomes_a_safe_one(self):
        status, _, headers = self.ask("GET", "/work/a?b=c", Host=OUTSIDE, CF_Connecting_IP="203.0.113.9", X_Forwarded_Proto="http")
        self.assertEqual((status, headers["Location"]), (308, f"https://{OUTSIDE}/work/a?b=c"))

    def test_a_request_cannot_hide_a_second_one(self):
        hidden = f"GET /api/v1/state HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nX-Museum: 1\r\n\r\n"
        outside = f"Host: {OUTSIDE}\r\nCF-Connecting-IP: 203.0.113.9\r\nX-Museum: 1\r\n"
        chunk = f"{len(hidden):x}\r\n{hidden}\r\n0\r\n\r\n"
        for start, body in (
            ("GET / HTTP/1.1\r\n", hidden), ("GET /api/v1/sign-in HTTP/1.1\r\n", hidden), ("POST /api/v1/sign-out HTTP/1.1\r\n", hidden), ("POST /api/v1/records HTTP/1.1\r\n", hidden),
            ("GET / HTTP/1.1\r\nX-Forwarded-Proto: http\r\n", hidden), ("POST /api/v1/sign-in HTTP/1.1\r\nTransfer-Encoding: chunked\r\n", chunk), ("GET / HTTP/1.1\r\nTransfer-Encoding: chunked\r\n", hidden),
        ):
            with self.subTest(start), socket.create_connection(("127.0.0.1", self.port), timeout=10) as line:
                size = "" if "chunked" in start else f"Content-Length: {len(body)}\r\n"
                line.sendall(f"{start}{outside}{size}\r\n{body}".encode())
                said = b""
                with contextlib.suppress(ConnectionError):
                    while block := line.recv(65536):
                        said += block
                self.assertEqual((said.count(b"HTTP/1.1 "), b'"records"' in said), (1, False))

    def test_another_website_cannot_change_the_catalogue(self):
        self.assertEqual(self.ask("POST", "/api/v1/records", {"kind": "artist", "title": "A"}, X_Museum="")[0], 403)
        self.assertEqual(self.museum.state()["records"], [])

    def test_each_address_of_the_site_opens_the_page_and_unknown_data_does_not(self):
        for path in ("/", "/works", "/work/some-id"):
            status, _, headers = self.ask("GET", path)
            self.assertEqual((status, headers["Content-Type"]), (200, "text/html; charset=utf-8"))
        self.assertEqual(self.ask("GET", "/", If_None_Match=headers["ETag"])[0], 304)
        for path in ("/api/v1/nothing", "/api/v2/state", "/api/v1/pictures/../state"):
            self.assertEqual(self.ask("GET", path)[0], 404)
        self.page.unlink()
        self.assertEqual(self.ask("GET", "/")[0], 503)

    def test_the_viewer_is_served_in_parts(self):
        for name in ("room.js", "splats-abc123.js", "room.js.map", "notes.txt"):
            (self.viewer / name).write_bytes(b"export {}\n")
        status, body, headers = self.ask("GET", "/viewer/room.js")
        self.assertEqual((status, body, headers["Content-Type"], headers["Cache-Control"]), (200, b"export {}\n", "text/javascript; charset=utf-8", "no-cache"))
        self.assertEqual(self.ask("GET", "/viewer/room.js", If_None_Match=headers["ETag"])[0], 304)
        self.assertIn("immutable", self.ask("GET", "/viewer/splats-abc123.js")[2]["Cache-Control"])
        for path in ("/viewer/other.js", "/viewer/room.js.map", "/viewer/notes.txt", "/viewer/", "/viewer/../index.html", "/viewer/..%2findex.html"):
            with self.subTest(path):
                self.assertEqual(self.ask("GET", path)[0], 404)

    def test_a_same_state_is_not_sent_twice(self):
        _, _, headers = self.ask("GET", "/api/v1/state")
        self.assertEqual(self.ask("GET", "/api/v1/state", If_None_Match=headers["ETag"])[0], 304)
        self.add("artist", "Ines Varga")
        self.assertEqual(self.ask("GET", "/api/v1/state", If_None_Match=headers["ETag"])[0], 200)

    def test_bad_requests_get_an_answer(self):
        self.assertEqual(self.ask("POST", "/api/v1/records", b"not json")[0], 400)
        self.assertEqual(self.ask("POST", "/api/v1/records", b"[1]")[0], 400)
        self.assertEqual(self.ask("POST", "/api/v1/records", b"", Content_Length="99999999999")[0], 413)
        self.assertEqual(json.loads(self.ask("GET", "/api/v1/health")[1]), {"ok": True, "changing": 0, "release": ""})


if __name__ == "__main__":
    unittest.main()

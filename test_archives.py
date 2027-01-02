import contextlib
import json
import sqlite3
import unittest

from PIL import Image

import test_museum
from museum.catalogue import SCHEMA, VERSION, Catalogue, Refused

OLD_KINDS = "TEXT NOT NULL CHECK (kind IN ('work', 'exhibition', 'artist', 'space'))"
FILES = (
    ("7-1", "港湾会議", "Harbour conference", "2001-05-10", "Open", 3, " 0 ", 1, 0, "港湾会議 harbour conference 7-1", "港湾会議 harbour conference 7-1\n灯台"),
    ("7-2", "灯台の修理", "", "2002-05-10", "On request", 0, " 1 ", 0, 2, "灯台の修理 7-2", "灯台の修理 7-2"),
    ("7-3", "倉庫", "Warehouse", "2003-05-10", "Open", 2, "", 0, 0, "倉庫 warehouse 7-3", "倉庫 warehouse 7-3"),
)
ATLAS = {
    "countries": [{"k": "north", "ja": "北島", "zh": "北岛", "en": "North Isle", "ko": "북섬", "g": 1}, {"k": "south", "ja": "南島", "zh": "南岛", "en": "South Isle", "ko": "남섬", "g": 1}],
    "themes": [{"k": "sea", "ja": "海事", "zh": "海事", "en": "Shipping", "ko": "해사"}],
    "hidden": [{"k": "a", "ja": "甲甲", "zh": "甲甲", "en": "Alpha", "ko": "갑갑"}, {"k": "light", "ja": "灯火", "zh": "灯火", "en": "Beacons", "ko": "등불"}],
}


def make(archives, name="harbour-papers"):
    folder = archives / name
    (folder / "scans" / "7-1").mkdir(parents=True)
    (folder / "fonts").mkdir()
    sheets = [Image.new("RGB", size, "white") for size in ((210, 297), (297, 210), (210, 297))]
    path = folder / "scans" / "7-1" / "7-1.pdf"
    sheets[0].save(path, "PDF", save_all=True, append_images=sheets[1:])
    (archives / "secret.pdf").write_bytes(path.read_bytes())
    for part, value in (("atlas", ATLAS), ("text", {"alias": {"south": "southern"}, "words": {}}), ("notes", {}), ("contents", {}), ("about", {"counts": [["Files", 3]]})):
        (folder / f"{part}.json").write_text(json.dumps(value), encoding="utf-8")
    (folder / "fonts" / "sans.woff").write_bytes(b"wOFF")
    with contextlib.closing(sqlite3.connect(folder / "index.sqlite3")) as conn:
        conn.executescript("""
            CREATE TABLE files (id TEXT PRIMARY KEY, title TEXT, en TEXT, released TEXT, access TEXT, pages INTEGER, countries TEXT, themes INTEGER, hidden INTEGER, named TEXT, said TEXT);
            CREATE TABLE scans (file TEXT, part INTEGER, path TEXT, bytes INTEGER, shapes TEXT, PRIMARY KEY (file, part));
        """)
        conn.executemany(f"INSERT INTO files VALUES ({', '.join('?' * 11)})", FILES)
        conn.executemany("INSERT INTO scans VALUES (?, ?, ?, ?, ?)", (
            ("7-1", 1, "7-1/7-1.pdf", path.stat().st_size, "[707, 1414, 707]"), ("7-3", 1, "../../secret.pdf", 1, "[707]"), ("7-3", 2, "7-3/gone.pdf", 1, "[707]"),
        ))
        conn.commit()
    return folder


class Tables(test_museum.Place):
    def old(self, name="old"):
        folder = self.root / name
        folder.mkdir()
        schema = SCHEMA.read_text(encoding="utf-8").replace("  kind       TEXT NOT NULL,", f"  kind       {OLD_KINDS},").replace("  note      TEXT NOT NULL DEFAULT '',\n  archive_id TEXT,\n  file       TEXT\n", "  note      TEXT NOT NULL DEFAULT ''\n")
        self.assertIn(OLD_KINDS, schema)
        self.assertNotIn("archive_id", schema)
        with contextlib.closing(sqlite3.connect(folder / "museum.sqlite3")) as conn:
            conn.executescript(schema)
            conn.executemany("INSERT INTO records VALUES (?, ?, ?, '{}', 5, 6, ?)", (("w", "work", "Causeway", None), ("a", "artist", "Ines Varga", None), ("x", "exhibition", "Low Tide", 7)))
            conn.executemany("INSERT INTO links(from_id, to_id, place, number) VALUES (?, ?, 0, ?)", (("w", "a", ""), ("x", "w", "3")))
            conn.execute("INSERT INTO citations(id, record_id, place, item_id, title) VALUES ('c', 'w', 0, 'harbour', 'Notes on the Harbour')")
            conn.commit()
        return folder

    def told(self, folder):
        with contextlib.closing(sqlite3.connect(folder / "museum.sqlite3")) as conn:
            tables = {name: conn.execute(f"SELECT * FROM {name} ORDER BY 1, 2").fetchall() for name in ("records", "links", "pictures", "sounds")}
            cites = conn.execute("SELECT id, record_id, place, item_id, title FROM citations").fetchall()
            return tables, cites, conn.execute("PRAGMA user_version").fetchone()[0], conn.execute("PRAGMA foreign_key_check").fetchall()

    def test_old_tables_are_changed_once_and_keep_every_record(self):
        folder = self.old()
        tables, cites, _, _ = self.told(folder)
        museum = Catalogue(folder, self.library, self.root / "rooms")
        self.assertEqual(self.told(folder), (tables, cites, VERSION, []))
        self.assertEqual({one["title"] for one in museum.state()["records"]}, {"Causeway", "Ines Varga"})
        museum.save(None, {"kind": "archive", "title": "Harbour papers"})
        again = self.told(folder)
        Catalogue(folder, self.library, self.root / "rooms")
        self.assertEqual(self.told(folder), again)
        museum.set_deleted("x", False)
        self.assertEqual([(one["from"], one["to"], one["number"]) for one in museum.state()["links"]], [("w", "a", ""), ("x", "w", "3")])

    def test_a_link_to_nothing_leaves_the_old_tables_as_they_were(self):
        folder = self.old()
        with contextlib.closing(sqlite3.connect(folder / "museum.sqlite3")) as conn:
            conn.execute("INSERT INTO links(from_id, to_id, place, number) VALUES ('w', 'nobody', 1, '')")
            conn.commit()
        before = self.told(folder)
        with self.assertRaises(sqlite3.IntegrityError):
            Catalogue(folder, self.library, self.root / "rooms")
        self.assertEqual(self.told(folder), before)

    def test_new_tables_are_marked(self):
        self.assertEqual(self.told(self.root / "museum")[2], VERSION)


class Atlases(test_museum.Site):
    def setUp(self):
        super().setUp()
        self.folder = make(self.museum.archives.folder)
        self.page.with_name("atlas.html").write_text("<!doctype html><title>Atlas</title>", encoding="utf-8")
        self.site.atlas = self.page.with_name("atlas.html")
        self.base = "/api/v1/archives/harbour-papers"

    def enter(self, **details):
        return self.add("archive", "Harbour papers", details={"atlas": "harbour-papers", **details})

    def told(self, path, **more):
        return json.loads(self.ask("GET", path, **more)[1])

    def found(self, words):
        return [(one["total"], [file["id"] for file in one["files"]]) for one in self.museum.in_archives(words)]

    def test_an_archive_keeps_its_fields_and_shows_an_atlas_that_exists(self):
        archive = self.enter(keeper="Harbour Office", to="1987", scans="Members")
        self.assertEqual((self.record(archive)["atlas"], self.record(archive)["details"]["scans"]), ("harbour-papers", "Members"))
        self.assertEqual(self.museum.state()["atlases"], ["harbour-papers"])
        self.assertEqual(self.record(self.add("archive", "Other", details={"atlas": "nothing-here"}))["atlas"], "")
        for details, field in (({"atlas": "../rooms"}, "atlas"), ({"scans": "Everybody"}, "scans")):
            self.assertEqual(self.refused(self.museum.save, None, {"kind": "archive", "title": "A", "details": details}).field, field)

    def test_an_archive_links_to_works_exhibitions_and_spaces(self):
        others = [self.add(kind, kind) for kind in ("work", "exhibition", "space")]
        self.add("archive", "Harbour papers", links=[{"to": other} for other in others])
        self.assertEqual({one["to"] for one in self.museum.state()["links"]}, set(others))
        self.refused(self.museum.save, None, {"kind": "archive", "title": "B", "links": [{"to": self.add("artist", "Ines Varga")}]})

    def test_an_atlas_is_closed_until_a_record_names_it(self):
        for path in ("", "/atlas.json", "/fonts/sans.woff", "/files/7-1", "/files/7-1/1.pdf", "/files/7-1/1/1/200"):
            self.assertEqual(self.ask("GET", self.base + path)[0], 404)
        archive = self.enter()
        self.assertEqual(self.told(self.base), {"id": archive, "title": "Harbour papers", "scans": True})
        self.museum.set_deleted(archive, True)
        self.assertEqual(self.ask("GET", f"{self.base}/atlas.json")[0], 404)

    def test_the_parts_of_an_atlas_are_served_and_nothing_else_is(self):
        self.enter()
        status, body, headers = self.ask("GET", f"{self.base}/atlas.json")
        self.assertEqual((status, json.loads(body), headers["Content-Type"]), (200, ATLAS, "application/json; charset=utf-8"))
        self.assertEqual(self.ask("GET", f"{self.base}/atlas.json", If_None_Match=headers["ETag"])[0], 304)
        self.assertEqual(self.ask("GET", f"{self.base}/fonts/sans.woff")[1], b"wOFF")
        for path in ("/index.sqlite3", "/scans/7-1/7-1.pdf", "/fonts/../atlas.json", "/fonts/none.woff", "/other.json", "/files/7-9/1.pdf", "/files/7-1/2.pdf", "/files/7-1/1/0/200", "/files/7-1/1/4/200", "/files/7-1/1/1/201"):
            with self.subTest(path):
                self.assertEqual(self.ask("GET", self.base + path)[0], 404)

    def test_a_scan_opens_whole_in_parts_and_page_by_page(self):
        self.enter()
        whole = (self.folder / "scans" / "7-1" / "7-1.pdf").read_bytes()
        self.assertEqual(self.told(f"{self.base}/files/7-1"), {"parts": [{"bytes": len(whole), "shapes": [707, 1414, 707]}]})
        self.assertEqual(self.told(f"{self.base}/files/7-2"), {"parts": []})
        status, body, headers = self.ask("GET", f"{self.base}/files/7-1/1.pdf")
        self.assertEqual((status, body, headers["Content-Type"], headers["Content-Disposition"].split(";")[0]), (200, whole, "application/pdf", "inline"))
        status, body, headers = self.ask("GET", f"{self.base}/files/7-1/1.pdf", Range="bytes=0-4")
        self.assertEqual((status, body), (206, b"%PDF-"))
        for page, size in ((1, (200, 283)), (2, (200, 141))):
            status, body, headers = self.ask("GET", f"{self.base}/files/7-1/1/{page}/200")
            self.assertEqual((status, headers["Content-Type"]), (200, "image/webp"))
            shown = Image.open(test_museum.io.BytesIO(body)).size
            self.assertEqual(shown[0], size[0])
            self.assertAlmostEqual(shown[1], size[1], delta=1)

    def test_a_scan_outside_its_folder_or_lost_is_not_served(self):
        self.enter()
        for path in ("/files/7-3/1.pdf", "/files/7-3/1/1/200", "/files/7-3/2.pdf"):
            with self.subTest(path):
                self.assertEqual(self.ask("GET", self.base + path)[0], 404)

    def test_a_broken_scan_gets_an_answer_and_the_next_page_still_opens(self):
        self.enter()
        broken = self.folder / "scans" / "7-3"
        broken.mkdir()
        (broken / "gone.pdf").write_bytes(b"not a PDF")
        self.assertEqual(self.ask("GET", f"{self.base}/files/7-3/2/1/200")[0], 503)
        self.assertEqual(self.ask("GET", f"{self.base}/files/7-1/1/1/200")[0], 200)
        for helper in self.museum.archives.pages.helpers:
            if helper.process:
                helper.process.kill()
                helper.process.wait()
        self.ask("GET", f"{self.base}/files/7-1/1/3/200")
        self.assertEqual(self.ask("GET", f"{self.base}/files/7-1/1/3/200")[0], 200)

    def test_members_get_the_atlas_and_the_scans_only_when_these_are_open(self):
        archive = self.enter()
        scans = ("/files/7-1", "/files/7-1/1.pdf", "/files/7-1/1/1/200")
        for path in ("", "/atlas.json", "/about.json", "/fonts/sans.woff", *scans):
            self.assertEqual(self.outside("GET", self.base + path)[0], 401)
        self.assertEqual(self.outside("GET", "/api/v1/files?q=harbour")[0], 401)
        reader, owner = self.cookie_of("ines"), self.cookie_of("nadia")
        for cookie, opens in ((reader, 403), (owner, 200)):
            self.assertEqual(self.outside("GET", f"{self.base}/atlas.json", cookie=cookie)[0], 200)
            self.assertEqual(json.loads(self.outside("GET", self.base, cookie=cookie)[1])["scans"], opens == 200)
            self.assertEqual([self.outside("GET", self.base + path, cookie=cookie)[0] for path in scans], [opens] * 3)
        for choice, opens in (("Owner only", 403), ("Members", 200)):
            entry = self.record(archive)
            self.museum.save(archive, {"title": entry["title"], "details": {**entry["details"], "scans": choice}, "updatedAt": entry["updatedAt"]})
            self.assertEqual([self.outside("GET", self.base + path, cookie=reader)[0] for path in scans], [opens] * 3)
        self.assertEqual(json.loads(self.outside("GET", "/api/v1/state", cookie=reader)[1])["atlases"], [])

    def test_the_page_of_an_atlas_holds_no_data_and_opens_for_each_visitor(self):
        for answer in (self.ask("GET", "/atlas/harbour-papers"), self.outside("GET", "/atlas/harbour-papers")):
            self.assertEqual((answer[0], answer[1]), (200, b"<!doctype html><title>Atlas</title>"))
        self.assertIn(b"Museum", self.ask("GET", "/atlas/harbour-papers/more")[1])
        self.assertIn(b"Museum", self.ask("GET", "/atlas")[1])

    def test_files_are_found_in_four_languages(self):
        self.enter()
        for words, files in (
            ("harbour", ["7-1"]), ("HARBOUR conference", ["7-1"]), ("灯台", ["7-2", "7-1"]), ("north", ["7-1"]), ("북섬", ["7-1"]), ("南岛", ["7-2"]), ("southern", ["7-2"]), ("shipping", ["7-1"]),
            ("beacons", ["7-2"]), ("harbour beacons", []), ("7-3", ["7-3"]), ("100%", []), ("'", []), ("  ", []),
        ):
            with self.subTest(words):
                self.assertEqual(self.found(words), [(len(files), files)])
        self.assertEqual(self.told("/api/v1/files?q=warehouse")["archives"][0]["files"], [{"id": "7-3", "title": "Warehouse", "original": "倉庫", "released": "2003-05-10", "access": "Open", "pages": 2}])

    def test_search_names_only_the_archives_of_the_catalogue(self):
        self.assertEqual(self.found("harbour"), [])
        self.museum.set_deleted(self.enter(), True)
        self.assertEqual(self.found("harbour"), [])

    def test_a_work_cites_one_file_of_an_archive(self):
        archive = self.enter()
        work = self.add("work", "Causeway", citations=[{"archive": archive, "file": "7-1", "passage": "p. 2"}])
        cite = self.museum.state()["citations"][0]
        self.assertEqual((cite["title"], cite["year"], cite["passage"], cite["item"]), ("Harbour conference", "2001", "p. 2", None))
        self.assertEqual(cite["file"], {"archive": archive, "id": "7-1", "atlas": "harbour-papers", "title": "Harbour conference", "original": "港湾会議", "pages": 3})
        entry = self.record(work)
        self.museum.save(work, {"title": "Causeway", "updatedAt": entry["updatedAt"], "citations": [{"id": cite["id"], "note": "See the map"}]})
        again = self.museum.state()["citations"][0]
        self.assertEqual((again["id"], again["note"], again["file"]), (cite["id"], "See the map", cite["file"]))
        for wrong in ({"archive": archive, "file": "7-9"}, {"archive": archive, "file": "../x"}, {"archive": work, "file": "7-1"}, {"archive": archive}):
            self.assertEqual(self.refused(self.museum.save, None, {"kind": "work", "title": "B", "citations": [wrong]}).field, "citations")
        self.museum.set_deleted(archive, True)
        left = self.museum.state()["citations"][0]
        self.assertEqual((left["title"], left["file"]), ("Harbour conference", {"archive": archive, "id": "7-1", "atlas": ""}))

    def test_a_port_in_use_says_so(self):
        with self.assertRaises(OSError):
            test_museum.Museum(self.port, self.museum, self.page, self.viewer)


if __name__ == "__main__":
    unittest.main()

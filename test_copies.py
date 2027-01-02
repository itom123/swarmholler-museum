import _winapi
import contextlib
import csv
import io
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent / "tools"))
import auto_sync as sync
import copies
from museum.catalogue import Catalogue
from museum.library import Library
from museum.sample import picture

LONG_AGO = "2020-01-01T00:00:00Z"


class Copies(unittest.TestCase):
    def setUp(self):
        place = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(place.cleanup)
        self.root = Path(place.name).resolve()
        self.live, self.there = self.root / "live", self.root / "second disk" / "Copies"
        for owner, name, value in (
            (sync, "STATE", self.live / "data" / "automation"), (copies, "same_disk", lambda one, other: False),
            (copies, "close_to_others", lambda folder: None), (copies, "FREE_BYTES", 0),
        ):
            patch = mock.patch.object(owner, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.catalogue = self.museum(self.live)
        self.work = self.catalogue.save(None, {"kind": "work", "title": "窗 Window", "details": {"year": "2024"}})
        self.catalogue.add_picture(self.work, "window.jpg", "", picture(1, 300, 200))
        self.write("rooms/made-up/installed.glb", b"glTF" + bytes(500))
        self.write("exhibitions/made-up-2026/source/foto é.txt", "as it came")
        self.assertIn("The copies go to", self.say("--to", str(self.there)))

    def museum(self, root):
        return Catalogue(root / "data" / "museum", Library(self.root / "no library"), root / "data" / "rooms")

    def write(self, name, content):
        path = self.live / "data" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
        return path

    def say(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as said:
            copies.main(list(args))
        return said.getvalue()

    def state(self, **change):
        path = sync.STATE / "copies.json"
        if change:
            sync.write(path, sync.read(path) | change)
        return sync.read(path)

    def notices(self):
        return [json.loads(path.read_text(encoding="utf-8"))["text"] for path in (sync.STATE / "notices").glob("*.json")]

    def listed(self):
        with (self.there / copies.LIST).open(encoding="utf-8-sig", newline="") as stream:
            return {row["relative_path"]: row for row in csv.DictReader(stream)}

    def kept(self):
        return sorted(path.relative_to(self.there / "kept").as_posix().partition("/")[2] for path in (self.there / "kept").rglob("*") if path.is_file())

    def time_to_check(self):
        rows = self.listed()
        with (self.there / copies.LIST).open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, copies.COLUMNS)
            writer.writeheader()
            writer.writerows(row | {"checked_utc": LONG_AGO} for row in rows.values())

    def test_the_museum_starts_from_the_copy(self):
        self.say("--now")
        back = self.root / "a different computer"
        shutil.copytree(self.there / "data", back / "data")
        again = self.museum(back)
        self.assertEqual(again.state(), self.catalogue.state())
        shown = self.catalogue.state()["records"][0]["pictures"][0]["id"]
        original = f"{self.catalogue.picture(shown)['sha256']}.jpg"
        self.assertEqual((back / "data/museum/originals" / original).read_bytes(), (self.live / "data/museum/originals" / original).read_bytes())

    def test_the_list_and_the_text_of_the_catalogue_need_no_program(self):
        self.say("--now")
        rows = self.listed()
        for name, row in rows.items():
            self.assertEqual((copies.digest(self.there / name), (self.there / name).stat().st_size), (row["sha256"], int(row["bytes"])), name)
            self.assertTrue(row["checked_utc"])
        self.assertIn("data/exhibitions/made-up-2026/source/foto é.txt", rows)
        told = json.loads((self.there / copies.EXPORT).read_text(encoding="utf-8"))
        self.assertEqual([row["title"] for row in told["rows"]["records"]], ["窗 Window"])

    def test_only_what_can_be_made_again_is_left_out(self):
        for name in ("tools/brush.exe", "logs/a.log", "locks/gpu.lock", "rooms/made-up/work/a.db", "exhibitions/made-up-2026/work/b.txt", "exhibitions/made-up-2026/tools/__pycache__/c.pyc"):
            self.write(name, "x")
        self.write("exhibitions/made-up-2026/model/textures/work/front.png", "a picture that took work")
        self.write("archives/new-kind/a.json", "{}")
        self.say("--now")
        found = {name.removeprefix("data/") for name in self.listed() if not name.startswith("data/museum/")}
        self.assertEqual(found, {
            copies.EXPORT, "rooms/made-up/installed.glb", "exhibitions/made-up-2026/source/foto é.txt",
            "exhibitions/made-up-2026/model/textures/work/front.png", "archives/new-kind/a.json",
        })

    def test_an_old_version_is_kept_when_a_file_changes_or_goes(self):
        gone = self.write("exhibitions/made-up-2026/made/old.txt", "first")
        self.say("--now")
        self.write("rooms/made-up/installed.glb", "new model")
        gone.unlink()
        self.catalogue.save(None, {"kind": "artist", "title": "Made-up Person"})
        self.say("--now")
        self.assertEqual((self.there / "data/rooms/made-up/installed.glb").read_text(), "new model")
        self.assertEqual(self.kept(), [copies.EXPORT, "data/exhibitions/made-up-2026/made/old.txt", copies.DATABASE, "data/rooms/made-up/installed.glb"])
        self.assertNotIn("data/exhibitions/made-up-2026/made/old.txt", self.listed())

    def test_nothing_is_written_again_without_a_change(self):
        self.say("--now")
        before = {path: path.stat().st_mtime_ns for path in (self.there / "data").rglob("*") if path.is_file()}
        self.assertIn("Copied 0, kept 0 old, checked 0", self.say("--now"))
        self.assertEqual({path: path.stat().st_mtime_ns for path in (self.there / "data").rglob("*") if path.is_file()}, before)
        self.assertEqual(self.kept(), [])

    def test_it_copies_one_time_each_day(self):
        self.assertIn("files", self.say())
        self.assertEqual(self.say(), "not due\n")
        self.state(completeUTC=LONG_AGO)
        self.assertIn("files", self.say())

    def test_a_damaged_copy_is_made_again_and_told(self):
        self.say("--now")
        name = "data/rooms/made-up/installed.glb"
        for one in (name, copies.DATABASE):
            (self.there / one).write_bytes(b"?" * (self.there / one).stat().st_size)
        self.assertNotIn("Damaged", self.say("--now"))
        self.time_to_check()
        self.assertIn("Damaged copies, made again", self.say("--now"))
        self.assertEqual((self.there / name).read_bytes(), (self.live / name).read_bytes())
        with contextlib.closing(sqlite3.connect(self.there / copies.DATABASE)) as conn:
            self.assertEqual(conn.execute("SELECT title FROM records").fetchall(), [("窗 Window",)])
        self.assertEqual(self.kept(), [copies.DATABASE, name])
        self.assertIn(name, self.notices()[0])
        self.assertNotIn("Damaged", self.say("--check"))

    def test_damage_in_the_museum_does_not_reach_the_copy(self):
        self.say("--now")
        path = self.live / "data/rooms/made-up/installed.glb"
        good, at = path.read_bytes(), path.stat().st_mtime_ns
        path.write_bytes(b"?" * len(good))
        os.utime(path, ns=(at, at))
        self.assertIn("changed without a new date", self.say("--check"))
        self.assertEqual((self.there / "data/rooms/made-up/installed.glb").read_bytes(), good)
        (sync.STATE / "notices").rename(self.root / "shown")
        self.assertIn("changed without a new date", self.say("--check"))
        self.assertEqual(self.notices(), [])

    def test_a_damaged_catalogue_does_not_replace_the_good_copy(self):
        self.say("--now")
        good = (self.there / copies.DATABASE).read_bytes()
        (self.live / copies.DATABASE).write_bytes(b"not a database" * 999)
        self.write("rooms/made-up/room.json", "{}")
        self.state(completeUTC=LONG_AGO)
        self.assertIn("could not be copied", self.say())
        self.assertEqual((self.there / copies.DATABASE).read_bytes(), good)
        self.assertTrue((self.there / "data/rooms/made-up/room.json").is_file())
        self.assertEqual(self.state()["completeUTC"], LONG_AGO)

    def test_a_missing_catalogue_stops_everything(self):
        self.say("--now")
        for path in (self.live / "data" / "museum").glob("museum.sqlite3*"):
            path.unlink()
        shutil.rmtree(self.live / "data" / "rooms")
        self.assertIn("nothing was copied", self.say("--now"))
        self.assertTrue((self.there / "data/rooms/made-up/installed.glb").is_file())

    def test_it_waits_while_the_disk_is_away_and_tells_it_later(self):
        self.say("--now")
        self.there.rename(self.root / "away")
        self.assertIn("is away", self.say("--now"))
        self.assertEqual(self.notices(), [])
        self.assertFalse(self.there.exists())
        self.state(completeUTC=LONG_AGO)
        self.say()
        self.assertIn("no complete copy since 2020-01-01", self.notices()[0])

    def test_it_waits_if_the_disk_is_almost_full(self):
        with mock.patch.object(copies, "FREE_BYTES", 1 << 60):
            self.assertIn("less than 20 GB", self.say("--now"))
        self.assertFalse((self.there / "data").exists())

    def test_a_file_in_use_is_tried_again(self):
        ordinary, name = Path.open, "installed.glb"

        def busy(path, *args, **options):
            if path.name == name and "live" in path.parts:
                raise PermissionError
            return ordinary(path, *args, **options)

        with mock.patch.object(Path, "open", busy):
            self.assertIn("WAITS: 1 files were in use: data/rooms/made-up/installed.glb", self.say())
        self.assertNotIn("completeUTC", self.state())
        self.assertIn("Copied 1,", self.say())
        self.assertIn("completeUTC", self.state())

    def test_a_broken_run_continues_without_double_work(self):
        ordinary, count = copies.Copy.bring, []

        def breaks(copy, name):
            if len(count) == 2:
                raise OSError("the cable came out")
            count.append(name)
            ordinary(copy, name)

        with mock.patch.object(copies.Copy, "bring", breaks):
            self.assertIn("ERROR: OSError", self.say("--now"))
        self.assertEqual(self.notices(), [])
        (self.there / copies.LIST).unlink()
        self.say("--now")
        self.assertEqual(self.kept(), [])
        self.assertEqual({name for name in self.listed() if (self.there / name).is_file()}, set(self.listed()))

    def test_a_link_is_named_and_not_followed(self):
        outside = self.root / "outside"
        outside.mkdir()
        (outside / "private.txt").write_text("x", encoding="utf-8")
        _winapi.CreateJunction(str(outside), str(self.live / "data" / "archives"))
        self.assertIn("Links are not copied: data/archives", self.say("--now"))
        self.assertFalse((self.there / "data/archives").exists())

    def test_old_versions_of_an_approved_set_go_and_all_others_stay(self):
        trial = self.write("exhibitions/made-up-2026/trial/build.glb", "trial")
        other = self.write("exhibitions/made-up-2026-b/note.txt", "first")
        self.say("--now")
        trial.unlink()
        other.write_text("a second version", encoding="utf-8")
        self.say("--now")
        now = {path: path.read_bytes() for path in (self.there / "data").rglob("*") if path.is_file()}
        self.assertIn("Cleared 1 old files of exhibitions/made-up-2026,", self.say("--clear", "exhibitions/made-up-2026"))
        self.assertEqual(self.kept(), ["data/exhibitions/made-up-2026-b/note.txt"])
        self.assertEqual({path: path.read_bytes() for path in (self.there / "data").rglob("*") if path.is_file()}, now)
        self.say("--clear", "exhibitions/made-up-2026-b")
        self.assertEqual(list((self.there / "kept").iterdir()), [])

    def test_nothing_is_cleared_after_a_bad_copy_or_for_a_wrong_name(self):
        trial = self.write("exhibitions/made-up-2026/trial/build.glb", "trial")
        self.assertIn("Run --now first", self.say("--clear", "exhibitions/made-up-2026"))
        self.say("--now")
        trial.unlink()
        self.say("--now")
        for name in ("museum", "exhibitions", "exhibitions/..", "exhibitions/made-up-2026/../..", "../data/exhibitions/a"):
            self.assertIn("give exhibitions/<set>", self.say("--clear", name))
        self.state(told=["Damaged copies"])
        self.assertIn("Run --now first", self.say("--clear", "exhibitions/made-up-2026"))
        self.assertEqual(self.kept(), ["data/exhibitions/made-up-2026/trial/build.glb"])

    def test_a_wrong_folder_is_refused(self):
        full = self.root / "full"
        full.mkdir()
        (full / "letter.txt").write_text("x", encoding="utf-8")
        self.assertIn("is not empty", self.say("--to", str(full)))
        with mock.patch.object(copies, "same_disk", lambda one, other: True):
            self.assertIn("on the same disk", self.say("--to", str(self.root / "new")))
        sync.write(self.there / copies.MARK, {"of": "D:\\another museum"})
        self.assertIn("different museum", self.say("--to", str(self.there)))
        self.assertIn("different museum", self.say("--now"))
        self.assertFalse((self.there / "data").exists())


class Closed(unittest.TestCase):
    def test_only_the_owner_and_the_system_can_open_the_folder(self):
        with tempfile.TemporaryDirectory() as place:
            copies.close_to_others(Path(place))
            said = subprocess.run(["icacls", place], capture_output=True, text=True, check=True).stdout
            self.assertEqual(said.count("(OI)(CI)(F)"), 2)
            self.assertEqual(said.count(":("), 2)
            Path(place, "a.txt").write_text("x", encoding="utf-8")


if __name__ == "__main__":
    unittest.main()

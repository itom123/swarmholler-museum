import contextlib
import io
import json
import os
import sqlite3
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from test_auto_sync import Folders
import auto_sync as sync
import go_live
import launch_service

TOOLS = Path(__file__).resolve().parent / "tools"
PAGE, VIEWER = "museum/frontend/package.json", "museum/viewer/package.json"


class Site(Folders):
    def setUp(self):
        super().setUp()
        self.home = self.root / "release"
        self.running, self.calls, self.broken, self.reports = "", [], set(), []
        for owner, name, value in (
            (go_live, "HOME", self.home), (go_live, "npm", self.npm), (go_live, "task", self.task), (go_live, "fetch", self.fetch),
            (go_live, "install_packages", lambda commit: None), (go_live, "START_SECONDS", 0), (go_live, "STOP_SECONDS", 0),
            (go_live, "report", self.reports.append), (launch_service, "LIVE", self.root / "live"),
        ):
            patch = mock.patch.object(owner, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.one = self.merge("museum/server.py", "ONE = 1\n", {PAGE: "{}\n", "requirements.txt": "made-up==1\n"})

    def merge(self, path, content, more=None, ci="success"):
        for name, text in (more or {}).items():
            self.merged_on_github(name, text)
        return self.merged_on_github(path, content, ci)

    def npm(self, folder, *args):
        (folder / "node_modules").mkdir(exist_ok=True)
        if "run" in args:
            (folder / "dist-live").mkdir()
            (folder / "dist-live" / "index.html").write_text("page", encoding="utf-8")

    def task(self, verb):
        self.calls.append(verb)
        if verb == "/End":
            self.running = ""
        if verb == "/Run" and go_live.pin() not in self.broken:
            self.running = go_live.pin()
        return True

    def fetch(self, path):
        if not self.running:
            return None
        return b"<!doctype html>" if path == "/" else json.dumps({"release": self.running}).encode()

    def go(self):
        self.git("fetch", "-q", "origin")
        self.calls.clear()
        with contextlib.redirect_stdout(io.StringIO()):
            go_live.once()
        return sync.read(sync.STATE / "go-live.json")["result"]


class GoingLive(Site):
    def test_the_newest_tested_version_goes_live_without_its_build_tools(self):
        self.merge("museum/server.py", "TWO = 2\n", ci="pending")
        self.assertEqual(self.go(), f"Took {self.one[:7]} live")
        self.assertEqual(self.running, self.one)
        release = self.home / "releases" / self.one
        self.assertTrue((release / "museum/frontend/dist-live/index.html").is_file())
        self.assertFalse((release / "museum/frontend/node_modules").exists())
        self.assertFalse((release / "docs").exists())
        self.assertEqual(self.go(), f"Current: {self.one[:7]}")

    def test_each_part_with_its_own_packages_is_built(self):
        two = self.merge(VIEWER, "{}\n")
        self.assertEqual(self.go(), f"Took {two[:7]} live")
        viewer = self.home / "releases" / two / "museum/viewer"
        self.assertEqual((any((viewer / "dist-live").iterdir()), (viewer / "node_modules").exists()), (True, False))

    def test_a_change_outside_the_site_restarts_nothing(self):
        self.go()
        self.merge("docs/a.md", "new\n")
        self.assertEqual(self.go(), f"Current: {self.one[:7]}")
        self.assertEqual(self.calls, ["/Query"])

    def test_a_version_that_does_not_start_is_taken_back_once(self):
        self.go()
        two = self.merge("museum/server.py", "TWO = 2\n")
        self.broken.add(two)
        self.assertIn(f"The earlier release {self.one[:7]} runs again", self.go())
        self.assertEqual((self.running, go_live.pin(), len(self.reports)), (self.one, self.one, 1))
        self.assertEqual(self.go(), f"Current: {self.one[:7]}")
        three = self.merge("museum/server.py", "THREE = 3\n")
        self.assertEqual(self.go(), f"Took {three[:7]} live")
        self.assertNotIn("failed", sync.read(sync.STATE / "go-live.json"))

    def test_a_page_that_does_not_build_leaves_the_site_alone(self):
        self.go()
        self.merge("museum/server.py", "TWO = 2\n")
        with mock.patch.object(go_live, "npm", side_effect=go_live.Failure("npm run failed")):
            self.assertIn("npm run failed", self.go())
        self.assertEqual((self.running, self.calls), (self.one, ["/Query"]))

    def test_a_stopped_site_starts_again(self):
        self.go()
        self.running = ""
        self.assertEqual(self.go(), f"Started {self.one[:7]} again")
        self.assertEqual(self.running, self.one)

    def test_the_catalogue_is_copied_before_each_new_version(self):
        self.go()
        data = self.root / "live" / "data" / "museum"
        data.mkdir(parents=True)
        with contextlib.closing(sqlite3.connect(data / "museum.sqlite3")) as conn:
            conn.executescript("CREATE TABLE records(title); INSERT INTO records VALUES ('Causeway');")
        self.merge("museum/server.py", "TWO = 2\n")
        self.go()
        [copy] = (data / "backups").glob("*.sqlite3")
        with contextlib.closing(sqlite3.connect(copy)) as conn:
            self.assertEqual(conn.execute("SELECT title FROM records").fetchall(), [("Causeway",)])

    def test_only_the_last_releases_are_kept(self):
        for number in range(5):
            self.merge("museum/server.py", f"N = {number}\n")
            self.go()
        self.assertEqual(len(list((self.home / "releases").iterdir())), go_live.KEEP_RELEASES)
        self.assertTrue(go_live.is_ready(go_live.pin()))


class Launching(Site):
    def launch(self):
        environment = {**os.environ, "MUSEUM_RELEASES": str(self.home), "MUSEUM_GH_TOKEN": "made-up"}
        return subprocess.run([sys.executable, "-I", "-B", str(TOOLS / "launch_service.py")], env=environment, capture_output=True, timeout=60).returncode

    def test_the_pinned_release_runs_and_an_incomplete_one_does_not(self):
        said = self.root / "said.json"
        release = self.home / "releases" / "abc"
        (release / "museum").mkdir(parents=True)
        (release / "museum" / "__init__.py").write_text("", encoding="utf-8")
        (release / "museum" / "__main__.py").write_text(
            f"import json, os, sys\nopen({str(said)!r}, 'w').write(json.dumps([sys.argv[1:], os.environ['MUSEUM_RELEASE'], 'MUSEUM_GH_TOKEN' in os.environ, 'MUSEUM_DATA_ROOT' in os.environ]))\n",
            encoding="utf-8")
        sync.write(self.home / "pin.json", {"commit": "abc"})
        self.assertEqual(self.launch(), 1)
        self.assertFalse(said.exists())
        self.assertIn("no complete release", (self.home / "launch.log").read_text(encoding="utf-8"))
        sync.write(release / "RELEASE.json", {"commit": "abc"})
        self.assertEqual(self.launch(), 0)
        self.assertEqual(json.loads(said.read_text(encoding="utf-8")), [["serve"], "abc", False, True])


if __name__ == "__main__":
    unittest.main()

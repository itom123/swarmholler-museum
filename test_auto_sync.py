import contextlib
import io
import json
import unittest
from unittest import mock

from test_guard import KEY, PICTURE, Repository
import auto_sync as sync
import guard


class Folders(Repository):
    def setUp(self):
        super().setUp()
        self.origin = self.root / "origin.git"
        self.git("init", "-q", "--bare", "-b", "main", str(self.origin), at=self.root)
        self.git("remote", "add", "origin", str(self.origin))
        self.write("docs/a.md", "one\ntwo\nthree\n")
        self.write("rooms/a.py", "A = 1\n")
        self.first = self.commit()
        self.git("push", "-q", "origin", "main", "main:live")
        self.git("switch", "-q", "-c", "live")
        self.ci = {}
        state = self.root / "state"
        state.mkdir()
        for name, value in {
            "ROOT": self.repo, "STATE": state, "ORIGIN": str(self.origin), "QUIET_SECONDS": 0,
            "ci_state": lambda sha: self.ci.get(sha, "pending"), "gh": lambda *args, **options: sync.OWNER, "login": dict,
        }.items():
            patch = mock.patch.object(sync, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def run_once(self):
        with contextlib.redirect_stdout(io.StringIO()):
            sync.once()
        return json.loads((sync.STATE / "sync.json").read_text(encoding="utf-8"))["result"]

    def there(self, branch):
        return self.git("rev-parse", branch, at=self.origin)

    def merged_on_github(self, path, content, ci="success"):
        other = self.root / f"other{len(list(self.root.iterdir()))}"
        self.git("clone", "-q", "-c", "core.autocrlf=false", str(self.origin), str(other), at=self.root)
        for key, value in {"user.name": "Test", "user.email": "test@localhost"}.items():
            self.git("config", key, value, at=other)
        self.write(path, content, at=other)
        sha = self.commit("From a pull request", at=other)
        self.git("push", "-q", "origin", "main", at=other)
        self.ci[sha] = ci
        return sha


class Publishing(Folders):
    def test_an_edit_goes_to_live_and_to_main_when_ci_passes(self):
        self.write("docs/a.md", "one\ntwo\nfour\n")
        self.write("docs/b.md")
        self.assertIn("WAITS: CI has no result yet", self.run_once())
        sha = self.git("rev-parse", "HEAD")
        self.assertEqual((self.there("live"), self.there("main")), (sha, self.first))
        self.ci[sha] = "success"
        self.assertIn(f"main is now {sha[:7]}", self.run_once())
        self.assertEqual(self.there("main"), sha)
        self.assertEqual(self.run_once(), "Current")

    def test_main_does_not_move_when_ci_fails(self):
        self.write("rooms/a.py", "A = 2\n")
        self.run_once()
        self.ci[self.git("rev-parse", "HEAD")] = "failure"
        self.assertIn("NEEDS A LOOK: CI failed", self.run_once())
        self.assertEqual(self.there("main"), self.first)

    def test_private_files_stay_here_and_the_rest_goes_on(self):
        self.write("photo.png", PICTURE)
        self.write("docs/works.json", "{}")
        self.write("docs/picture.md", PICTURE)
        self.write("notes of the owner.txt")
        self.write("docs/b.md")
        result = self.run_once()
        for name in ("photo.png", "docs/works.json", "docs/picture.md", "notes of the owner.txt"):
            self.assertIn(name, result)
            self.assertTrue((self.repo / name).is_file())
        self.assertEqual(self.git("ls-tree", "-r", "--name-only", "live", at=self.origin).splitlines(), ["docs/a.md", "docs/b.md", "rooms/a.py"])

    def test_a_private_file_is_not_even_copied_into_git(self):
        self.write("photo.png", PICTURE)
        self.run_once()
        self.assertNotEqual(sync.run([sync.GIT, "cat-file", "-e", self.git("hash-object", "photo.png")], ok=(0, 1, 128)).returncode, 0)

    def test_a_secret_in_a_published_file_stops_everything(self):
        self.write("rooms/a.py", f"A = '{KEY}'\n")
        self.write("docs/b.md")
        result = self.run_once()
        self.assertIn("rooms/a.py (it contains: GitHub login)", result)
        self.assertNotIn(KEY, result)
        self.assertEqual(self.there("live"), self.first)

    def test_files_that_still_change_are_not_saved(self):
        self.write("docs/a.md", "first\n")
        with mock.patch.object(sync.time, "sleep", lambda _: self.write("docs/a.md", "second\n")):
            self.assertIn("WAITS: files are still being edited", self.run_once())
        self.assertEqual(self.git("rev-parse", "HEAD"), self.first)

    def test_a_deleted_file_is_deleted_there(self):
        (self.repo / "rooms/a.py").unlink()
        self.run_once()
        self.assertEqual(self.git("ls-tree", "-r", "--name-only", "live", at=self.origin), "docs/a.md")


class Taking(Folders):
    def test_a_merged_pull_request_comes_into_the_folder(self):
        sha = self.merged_on_github("docs/new.md", "new\n")
        self.assertIn(f"took main {sha[:7]}", self.run_once())
        self.assertEqual((self.repo / "docs/new.md").read_text(encoding="utf-8"), "new\n")
        self.assertEqual(self.there("live"), sha)
        self.assertEqual(self.run_once(), "Current")

    def test_it_waits_for_ci_and_stays_out_when_ci_fails(self):
        sha = self.merged_on_github("docs/new.md", "new\n", ci="pending")
        self.assertIn("WAITS: main", self.run_once())
        self.ci[sha] = "failure"
        self.assertIn("NEEDS A LOOK: CI failed on main", self.run_once())
        self.assertFalse((self.repo / "docs/new.md").exists())

    def test_edits_on_both_sides_are_joined(self):
        self.merged_on_github("docs/new.md", "new\n")
        self.write("rooms/a.py", "A = 3\n")
        self.run_once()
        self.assertTrue((self.repo / "docs/new.md").is_file())
        self.assertEqual((self.repo / "rooms/a.py").read_text(encoding="utf-8"), "A = 3\n")
        self.assertEqual(self.there("live"), self.git("rev-parse", "HEAD"))

    def test_a_conflict_leaves_the_folder_as_it_is(self):
        self.merged_on_github("docs/a.md", "one\nTHEIRS\nthree\n")
        self.write("docs/a.md", "one\nOURS\nthree\n")
        self.assertIn("conflicts with edits in this folder: docs/a.md", self.run_once())
        self.assertEqual((self.repo / "docs/a.md").read_text(encoding="utf-8"), "one\nOURS\nthree\n")

    def test_a_private_file_is_not_overwritten(self):
        self.write("docs/new.md", PICTURE)
        self.merged_on_github("docs/new.md", "new\n")
        self.assertIn("waits for unsaved edits", self.run_once())
        self.assertEqual((self.repo / "docs/new.md").read_bytes(), PICTURE)

    def test_unknown_commits_on_live_are_kept(self):
        sha = self.merged_on_github("docs/new.md", "new\n", ci="pending")
        self.git("update-ref", "refs/heads/live", sha, at=self.origin)
        self.git("update-ref", "refs/heads/main", self.first, at=self.origin)
        self.write("docs/b.md")
        self.assertIn("kept unknown commits", self.run_once())
        kept = self.git("for-each-ref", "--format=%(objectname)", "refs/heads/kept", at=self.origin)
        self.assertEqual(kept, sha)


class Care(Folders):
    def test_it_stops_on_a_different_branch_address_or_account(self):
        self.git("switch", "-q", "main")
        self.assertIn("not on live", self.run_once())
        self.git("switch", "-q", "live")
        with mock.patch.object(sync, "ORIGIN", "https://example.org/other.git"):
            self.assertIn("different address", self.run_once())
        with mock.patch.object(sync, "gh", lambda *args: "somebody"):
            self.assertIn("different GitHub account", self.run_once())

    def test_it_waits_for_a_merge_by_hand(self):
        (self.repo / ".git" / "MERGE_HEAD").write_text(self.first, encoding="utf-8")
        self.assertIn("WAITS: a git operation is active", self.run_once())

    def test_the_same_trouble_gives_one_notice(self):
        self.write("photo.png", PICTURE)
        found = []
        for _ in range(5):
            self.run_once()
            found.append(len(list((sync.STATE / "notices").glob("*.json"))))
        self.assertEqual(found, [0, 0, 1, 1, 1])
        self.assertIn("photo.png", next((sync.STATE / "notices").glob("*.json")).read_text(encoding="utf-8"))

    def test_an_error_is_written_down_and_never_shows_a_login(self):
        with mock.patch.object(sync, "fetch", side_effect=RuntimeError("no network")):
            self.assertEqual(self.run_once(), "ERROR: RuntimeError: no network")
        self.assertNotIn("GH_TOKEN", str({key for key in sync.clean_environment() if key != "GH_HOST"}))

    def test_only_one_run_works_at_a_time(self):
        with sync.only_one("sync") as mine:
            self.assertTrue(mine)
            with sync.only_one("sync") as other:
                self.assertFalse(other)


class Checks(unittest.TestCase):
    def test_the_answer_of_github_is_read(self):
        def answer(*rows):
            return json.dumps({"check_runs": [{"app": {"slug": app}, "status": status, "conclusion": conclusion} for app, status, conclusion in rows]})

        for rows, state in (
            ([], "pending"),
            ([("github-actions", "in_progress", None)], "pending"),
            ([("github-actions", "completed", "failure")], "failure"),
            ([("github-actions", "completed", "failure"), ("github-actions", "completed", "success")], "success"),
            ([("somebody", "completed", "success")], "pending"),
        ):
            with self.subTest(rows), mock.patch.object(sync, "gh", lambda *args: answer(*rows)):
                self.assertEqual(sync.ci_state("a" * 40), state)

    def test_the_place_of_the_state_is_private(self):
        self.assertIsNotNone(guard.path_reason(sync.STATE.relative_to(sync.ROOT).as_posix() + "/sync.json"))


if __name__ == "__main__":
    unittest.main()

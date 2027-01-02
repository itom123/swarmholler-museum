import contextlib
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "tools"))
import guard

PICTURE = b"\x89PNG\r\n\x1a\n" + bytes(range(256))
KEY = "gh" + "p_" + "a1" * 18


class Repository(unittest.TestCase):
    def setUp(self):
        place = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(place.cleanup)
        self.root = Path(place.name).resolve()
        self.repo = self.make(self.root / "repo")

    def make(self, folder):
        folder.mkdir()
        self.git("init", "-q", "-b", "main", at=folder)
        for key, value in {"user.name": "Test", "user.email": "test@localhost", "core.autocrlf": "false", "commit.gpgsign": "false"}.items():
            self.git("config", key, value, at=folder)
        return folder

    def git(self, *args, at=None):
        done = subprocess.run(["git", *args], cwd=at or self.repo, capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.strip()

    def write(self, path, content="text\n", at=None):
        file = (at or self.repo) / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
        return file

    def commit(self, message="A change", at=None):
        self.git("add", "-A", "-f", at=at)
        self.git("commit", "-q", "-m", message, at=at)
        return self.git("rev-parse", "HEAD", at=at)


class Paths(unittest.TestCase):
    def test_code_and_documents_in_their_place_are_public(self):
        for path in (
            "CLAUDE.md", ".gitignore", "requirements.txt", "test_rooms_measure.py", "rooms/measure.py", "docs/ROOMS.md", "tools/guard.py",
            "tools/hooks/pre-push", "museum/server.py", "museum/schema.sql", "museum/frontend/package.json", "museum/frontend/src/ui/Art.tsx",
            "museum/frontend/src/favicon.svg", "museum/viewer/package-lock.json", "museum/viewer/src/room.ts", "ops/windows/install.ps1", ".github/workflows/ci.yml", ".claude/skills/check-room/SKILL.md",
        ):
            with self.subTest(path):
                self.assertIsNone(guard.path_reason(path))

    def test_everything_else_is_private(self):
        for path in (
            "photo.jpg", "docs/photo.jpg", "docs/song.mp3", "museum/song.flac", "docs/room.glb", "docs/room.obj", "docs/room.gltf", "docs/room.ply", "docs/works.json", "docs/works.csv",
            "museum/works.json", "museum/works.sql.txt", "museum/frontend/works.json", "museum/frontend/loose.py", "museum/viewer/loose.py", "museum/viewer/src/room.json", "museum/frontend/src/works.json",
            "museum/frontend/src/photo.svg", "museum/frontend/dist-live/index.html", "museum/museum.sqlite3", "works.json", "notes.md", "work list.md", "catalogue.py", "data/rooms/one/room.json", "rooms/room.json", "rooms/__pycache__/a.pyc",
            "docs/plan.pdf", "docs/page.html", "museum.sqlite3", ".env", "tools/secrets.env", ".claude/settings.local.json", "photos/list.md",
            "docs/\u7a97.md", "docs/a\nb.md", "DATA/a.py", "docsy/a.md", "tools/hooks/other",
        ):
            with self.subTest(path):
                self.assertIsNotNone(guard.path_reason(path))


class Contents(unittest.TestCase):
    def test_ordinary_text_is_public(self):
        for text in ("print('hello')\n", "\u67f1 hung higher\n", "Co-Authored-By: A <noreply@anthropic.com>\n", "turn @ point.T\n", "C:/folder/window.tif\n"):
            with self.subTest(text):
                self.assertIsNone(guard.content_reason(text.encode("utf-8")))

    def test_a_picture_is_refused_under_each_name(self):
        packed = "data:image/png;base64," + "iVBORw0KGgo" * 400
        for blob in (PICTURE, b"\xff\xd8\xff\xe0" + bytes(100), packed.encode(), b"a" * (guard.MAX_BYTES + 1)):
            with self.subTest(blob[:12]):
                self.assertIsNotNone(guard.content_reason(blob))

    def test_logins_and_personal_details_are_refused(self):
        for text in (
            KEY, "sk-" + "ant-" + "b2" * 20, "-----BEGIN " + "RSA PRIVATE KEY-----", "Authorization: " + "Bearer " + "c3" * 12,
            "C:" + "\\Users\\somebody\\file", "c:" + "/users/somebody", "somebody" + "@" + "gallery.org",
        ):
            with self.subTest(text):
                self.assertIsNotNone(guard.content_reason(f"before {text} after".encode()))


class Commits(Repository):
    def test_this_repository_has_only_public_files(self):
        self.assertEqual(guard.problems(guard.tree("HEAD")), [])

    def test_each_file_of_a_commit_is_checked(self):
        self.write("rooms/good.py")
        self.write("docs/works.json", "{}")
        self.write("docs/picture.md", PICTURE)
        self.write("rooms/key.py", f"KEY = '{KEY}'\n")
        self.commit()
        found = guard.problems(guard.tree("HEAD", self.repo), self.repo)
        self.assertEqual([line.split(":")[0] for line in found], ["docs/picture.md", "docs/works.json", "rooms/key.py"])
        self.assertNotIn(KEY, "".join(found))

    def test_a_link_is_refused(self):
        self.write("docs/a.md")
        self.commit()
        blob = self.git("rev-parse", "HEAD:docs/a.md")
        self.git("update-index", "--add", "--cacheinfo", f"120000,{blob},docs/link.md")
        self.git("commit", "-q", "-m", "A link")
        self.assertEqual(guard.problems(guard.tree("HEAD", self.repo), self.repo), ["docs/link.md: a link or a repository, not a file"])

    def test_a_push_is_refused_for_a_picture_that_a_later_commit_removes(self):
        self.write("docs/a.md")
        first = self.commit()
        self.git("update-ref", "refs/remotes/origin/main", first)
        self.write("docs/photo.jpg", PICTURE)
        self.commit()
        (self.repo / "docs/photo.jpg").unlink()
        last = self.commit()
        self.assertEqual(guard.problems(guard.tree("HEAD", self.repo), self.repo), [])
        self.assertEqual(guard.pushed(f"refs/heads/a {last} refs/heads/a {guard.GONE}\n", self.repo), ["docs/photo.jpg: only .md files are public in docs"])
        self.assertEqual(guard.pushed(f"refs/heads/a {first} refs/heads/a {guard.GONE}\n(delete) {guard.GONE} refs/heads/b {last}\n", self.repo), [])

    def test_a_push_is_refused_for_a_private_commit_message(self):
        self.write("docs/a.md")
        sha = self.commit(f"Use {KEY}")
        self.assertEqual(guard.pushed(f"refs/heads/a {sha} refs/heads/a {guard.GONE}\n", self.repo), [f"message of {sha[:7]}: it contains: GitHub login"])

    def test_the_hook_stops_a_real_push(self):
        origin = self.root / "origin.git"
        self.git("init", "-q", "--bare", str(origin), at=self.root)
        self.git("remote", "add", "origin", str(origin))
        for path in ("tools/guard.py", "tools/hooks/pre-push"):
            self.write(path, (guard.ROOT / path).read_bytes())
        self.git("config", "core.hooksPath", "tools/hooks")
        self.commit()
        self.git("push", "-q", "origin", "main")
        self.write("docs/photo.jpg", PICTURE)
        self.commit()
        refused = subprocess.run(["git", "push", "-q", "origin", "main"], cwd=self.repo, capture_output=True, text=True)
        self.assertNotEqual(refused.returncode, 0)
        self.assertIn("docs/photo.jpg", refused.stderr)
        self.assertNotEqual(self.git("rev-parse", "main", at=origin), self.git("rev-parse", "HEAD"))


class Command(unittest.TestCase):
    def test_the_check_of_github_passes_on_this_commit(self):
        with contextlib.redirect_stdout(io.TextIOWrapper(io.BytesIO(), encoding="utf-8")):
            self.assertEqual(guard.main(["--tree", "HEAD"]), 0)


if __name__ == "__main__":
    unittest.main()

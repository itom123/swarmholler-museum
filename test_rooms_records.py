import json
import os
import re
import tempfile
import unittest
import zipfile
from hashlib import sha256
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image

from rooms import record, toolbox
from rooms.__main__ import commands
from rooms.home import CODE, Problem, write_json
from rooms.layout import layout
from rooms.walls import chain


def room(**changes):
    made = {
        "id": "made-up", "title": "Made up", "walls": [{"id": "A", "widthCm": 300, "heightCm": 280}, {"id": "B", "widthCm": 400, "heightCm": 280}],
        "works": [{"id": "one", "title": "One", "wall": "A", "widthCm": 60, "heightCm": 40, "planned": {"leftCm": 100, "bottomCm": 130}}],
    }
    return made | changes


class Folder(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.data = Path(folder.name) / "data"
        change = mock.patch.dict(os.environ, {"MUSEUM_DATA_ROOT": folder.name})
        change.start()
        self.addCleanup(change.stop)

    def save(self, made, name="made-up"):
        write_json(self.data / "rooms" / name / "room.json", made)


class Records(Folder):
    def refused(self, made, words):
        with self.assertRaisesRegex(Problem, words):
            record.check(json.loads(json.dumps(made)))

    def test_a_correct_record_is_accepted(self):
        self.save(room())
        self.assertEqual(record.load("made-up")["mainWall"], "A")

    def test_a_room_name_cannot_leave_the_data_folder(self):
        for name in ("../other", "a/b", "C:", "", "Big Room"):
            with self.subTest(name), self.assertRaisesRegex(Problem, "not a room name"):
                record.folder(name)

    def test_errors_name_the_entry(self):
        work = room()["works"][0]
        self.refused(room(walls=[]), "at least one wall")
        self.refused(room(works=[work, work]), "work one")
        self.refused(room(works=[work | {"wall": "Z"}]), "wall Z is not in walls")
        self.refused(room(works=[work | {"widthCm": 0}]), "widthCm")
        self.refused(room(works=[work | {"widthCm": True}]), "widthCm")
        self.refused(room(works=[work | {"planned": {"leftCm": 3}}]), "bottomCm")
        self.refused(room(marks=[{"photo": "a", "wall": "A", "kind": "door", "id": "d", "points": [[1, 2]]}]), "4 corners")
        self.refused(room(marks=[{"photo": "a", "wall": "A", "kind": "roof", "points": [[1, 2]]}]), "kind must be")

    def test_a_missing_picture_is_named(self):
        with self.assertRaisesRegex(Problem, "gone.tif does not exist"):
            record.picture("made-up", {"id": "one", "image": "gone.tif"})


class Walls(unittest.TestCase):
    entries = [{"id": name, "widthCm": width, "heightCm": 300} for name, width in (("A", 300), ("B", 400), ("C", 300), ("D", 400))]

    def test_four_walls_close_and_look_inward(self):
        for main in "ABCD":
            with self.subTest(main):
                walls = chain(self.entries, main)
                np.testing.assert_allclose(walls[main].start, 0)
                np.testing.assert_allclose(walls["D"].end, walls["A"].start, atol=1e-9)
                middle = np.mean([wall.start for wall in walls.values()], 0)
                for wall in walls.values():
                    self.assertGreater((middle - wall.point(wall.width / 2, 0)) @ wall.inward, 0)

    def test_a_work_is_placed_from_the_left_as_seen_from_the_room(self):
        walls = chain(self.entries, "A")
        np.testing.assert_allclose(walls["A"].corners(10, 100, 50, 20), [[10, 120, 0], [60, 120, 0], [60, 100, 0], [10, 100, 0]], atol=1e-9)
        np.testing.assert_allclose(walls["B"].corners(10, 100, 50, 20)[0], [300, 120, 10], atol=1e-9)


class Layouts(Folder):
    def test_a_work_without_a_plan_is_left_out_and_named(self):
        made = room()
        made["works"].append({"id": "two", "wall": "B", "widthCm": 30, "heightCm": 30})
        self.save(made)
        placed = layout("made-up", "planned")
        self.assertEqual([work["id"] for work in placed["works"]], ["one"])
        self.assertEqual(placed["leftOut"], ["two"])

    def test_the_front_of_a_work_stands_off_the_wall(self):
        self.save(room())
        work = layout("made-up", "planned")["works"][0]
        np.testing.assert_allclose(np.array(work["corners"])[:, 2], 0.3)
        np.testing.assert_allclose(np.array(work["back"])[:, 2], 0, atol=1e-9)

    def test_a_projection_can_show_a_still(self):
        film = {"id": "film", "title": "Film", "kind": "projection", "wall": "B", "widthCm": 160, "heightCm": 90, "planned": {"leftCm": 20, "bottomCm": 30}}
        self.save(room(fittings=[film, film | {"id": "plain"}, film | {"id": "still", "image": "still.png"}]))
        Image.new("RGB", (32, 18), "teal").save(self.data / "rooms" / "made-up" / "still.png")
        shown = {fitting["id"]: fitting["image"] for fitting in layout("made-up", "planned")["fittings"]}
        self.assertEqual((shown["film"], shown["plain"], Path(shown["still"]).name), (None, None, "still.jpg"))
        self.assertTrue(Path(shown["still"]).is_file())

    def test_an_incomplete_measurement_is_not_built(self):
        self.save(room())
        write_json(self.data / "rooms" / "made-up" / "measured.json", {"needs": ["the floor"]})
        with self.assertRaisesRegex(Problem, "Add marks for the floor"):
            layout("made-up", "installed")


class Tools(Folder):
    def tool(self, checksum=None):
        archive = self.data.parent / "tool.zip"
        with zipfile.ZipFile(archive, "w") as content:
            content.writestr("bin/tool.exe", "made up")
        return toolbox.Tool("1.0", archive.as_uri(), checksum or sha256(archive.read_bytes()).hexdigest(), "bin/tool.exe")

    def test_a_tool_is_installed_once(self):
        self.assertIn("installed now", toolbox.install("tool", self.tool()))
        with mock.patch("urllib.request.urlopen", side_effect=AssertionError("a second download")):
            self.assertEqual(toolbox.install("tool", self.tool()), "tool 1.0: installed")
        self.assertEqual([path.name for path in (self.data / "tools").iterdir()], ["tool-1.0"])

    def test_a_wrong_checksum_installs_nothing(self):
        with self.assertRaisesRegex(Problem, "wrong checksum"):
            toolbox.install("tool", self.tool("0" * 64))
        self.assertEqual(list((self.data / "tools").iterdir()), [])

    def test_blender_is_the_installed_one_and_never_a_download(self):
        self.assertNotIn("blender", toolbox.TOOLS)
        self.assertEqual(toolbox.blender(lambda: [((5, 3), Path("new")), ((5, 1, 2), Path("old"))])[1], Path("new"))
        for found in ([], [((4, 5), Path("too-old"))]):
            with self.assertRaisesRegex(Problem, "Ask the owner"):
                toolbox.blender(lambda: found)


class Skills(unittest.TestCase):
    skills = sorted((CODE / ".claude" / "skills").glob("*/SKILL.md"))

    def test_each_skill_has_the_name_of_its_folder_and_a_description(self):
        self.assertGreaterEqual(len(self.skills), 4)
        for path in self.skills:
            with self.subTest(path.parent.name):
                head = re.match(r"---\nname: (\S+)\ndescription: (.+)\n---\n", path.read_text(encoding="utf-8"))
                self.assertEqual(head[1], path.parent.name)
                self.assertLess(len(head[2]), 1024)

    def test_each_command_in_the_skills_and_docs_exists(self):
        given = {"<room>": "a-room", "<photo>": "a-photo", "<command>": "place"}
        found = 0
        for path in [*self.skills, CODE / "docs" / "ROOMS.md"]:
            for line in re.findall(r"`python -m rooms ([^`]+)`", path.read_text(encoding="utf-8")):
                words = [given.get(word, word) for word in line.split() if word != "-h"]
                if len(words) == 1 and words != ["install"]:
                    words.append("a-room")
                with self.subTest(line):
                    self.assertTrue(callable(commands().parse_args(words).function))
                    found += 1
        self.assertGreaterEqual(found, 8)

    def test_each_link_leads_to_a_file(self):
        for path in [*self.skills, *(CODE / "docs").glob("*.md")]:
            for link in re.findall(r"\]\((?!https?:)([^)#]+)", path.read_text(encoding="utf-8")):
                with self.subTest(f"{path.name}: {link}"):
                    self.assertTrue((path.parent / link).exists())


if __name__ == "__main__":
    unittest.main()

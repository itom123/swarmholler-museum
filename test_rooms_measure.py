import contextlib
import io
import unittest
from unittest import mock

import cv2
import numpy as np

from rooms import quiet, sight, toolbox
from rooms.__main__ import main
from rooms.build import build, parts
from rooms.check import check
from rooms.home import Problem, read_json, write_json
from rooms.measure import measure
from rooms.photoreal import cloud, off_wall, quaternion
from rooms.photos import View, rotation_of, save, views
from rooms.walls import chain
from test_rooms_records import Folder

WIDE, HIGH, FOCAL, BEND = 1500, 1000, 1300.0, 0.04
SCALE, SHIFT = 0.013, np.array([3.0, -2.0, 7.0])
TURN = rotation_of(*(np.array([0.8, 0.3, -0.4, 0.2]) / np.linalg.norm([0.8, 0.3, -0.4, 0.2])))
ROOM = [{"id": "A", "widthCm": 320, "heightCm": 290}, {"id": "B", "widthCm": 400, "heightCm": 290}]
HANG = {
    "one": ("A", 40, 120, 60, 60, 0), "two": ("A", 120, 125, 70, 50, 1.5), "three": ("A", 215, 140, 50, 75, 0), "four": ("B", 60, 110, 90, 60, 0),
}
EYES = [(60, 160, 330), (130, 150, 380), (20, 170, 420), (90, 140, 460), (160, 175, 420), (40, 155, 280), (110, 165, 300), (-20, 150, 380)]


def art(seed):
    chance = np.random.default_rng(seed)
    image = np.full((500, 500, 3), 200, np.uint8)
    for _ in range(260):
        centre, size = chance.integers(0, 500, 2).tolist(), chance.integers(5, 45, 2).tolist()
        cv2.ellipse(image, centre, size, float(chance.integers(0, 180)), 0, 360, chance.integers(0, 255, 3).tolist(), -1)
    return image


def aim(eye, target):
    ahead = np.subtract(target, eye) / np.linalg.norm(np.subtract(target, eye))
    right = np.cross(ahead, [0, 1, 0])
    right /= np.linalg.norm(right)
    return np.array([right, np.cross(ahead, right), ahead])


def seen(rotation, eye, point):
    x, y, z = rotation @ (np.asarray(point, float) - eye)
    return np.array([x / z * FOCAL + WIDE / 2, y / z * FOCAL + HIGH / 2])


class MadeUpRoom(Folder):
    def setUp(self):
        super().setUp()
        self.folder = self.data / "rooms" / "made-up"
        self.walls = chain(ROOM, "A")
        self.pictures = {key: art(index) for index, key in enumerate(HANG)}
        works = []
        for key, (wall, left, bottom, width, height, _) in HANG.items():
            shape = (500, round(500 * height / width)) if width >= height else (round(500 * width / height), 500)
            self.pictures[key] = cv2.resize(self.pictures[key], shape)
            save(self.folder / "art" / f"{key}.png", self.pictures[key])
            works.append({"id": key, "wall": wall, "image": f"art/{key}.png", "widthCm": width, "heightCm": height, "planned": {"leftCm": left - 5, "bottomCm": bottom}})
        self.eyes = {}
        images, listed = [], {}
        straight = cv2.undistortPoints(
            np.stack(np.meshgrid(np.arange(WIDE), np.arange(HIGH)), -1).reshape(-1, 1, 2).astype(float),
            np.array([[FOCAL, 0, WIDE / 2], [0, FOCAL, HIGH / 2], [0, 0, 1]]), np.array([BEND, 0, 0, 0]),
        ).reshape(HIGH, WIDE, 2) * FOCAL + [WIDE / 2, HIGH / 2]
        for index, eye in enumerate(EYES):
            rotation = aim(eye, (230, 140, 30))
            turned = index == 1
            if turned:
                rotation = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]]) @ rotation
            image = np.full((HIGH, WIDE, 3), 225, np.uint8)
            for key, (wall, *place) in HANG.items():
                down, across = self.pictures[key].shape[:2]
                corners = np.float32([seen(rotation, eye, corner) for corner in self.walls[wall].corners(*place)])
                change = cv2.getPerspectiveTransform(np.float32([[0, 0], [across, 0], [across, down], [0, down]]), corners)
                cv2.warpPerspective(self.pictures[key], change, (WIDE, HIGH), image, cv2.INTER_AREA, cv2.BORDER_TRANSPARENT)
            image = cv2.remap(image, straight.astype(np.float32), None, cv2.INTER_LINEAR, borderValue=(225, 225, 225))
            name = f"camera/p{index}.jpg"
            save(self.folder / "work" / "photos" / name, image)
            listed[name] = {"photo": f"p{index}.jpg", "turn": 6 if turned else 1}
            self.eyes[f"p{index}"] = (rotation, np.array(eye, float), turned)
            spun = rotation @ TURN.T
            shift = -spun @ (SCALE * TURN @ np.array(eye, float) + SHIFT)
            images.append(" ".join(map(repr, map(float, [*quaternion(spun), *shift]))))
        model = self.folder / "work" / "model"
        model.mkdir(parents=True)
        (model / "cameras.txt").write_text(f"# made up\n1 SIMPLE_RADIAL {WIDE} {HIGH} {FOCAL} {WIDE / 2} {HIGH / 2} {BEND}\n", encoding="utf-8")
        (model / "images.txt").write_text("# made up\n" + "".join(f"{index + 1} {line} 1 camera/p{index}.jpg\n\n" for index, line in enumerate(images)), encoding="utf-8")
        write_json(self.folder / "work" / "place.json", {"photos": listed})
        self.made = {"walls": ROOM, "works": works, "marks": [
            self.mark("p0", "A", "floor", (10, 0), (300, 0)), self.mark("p1", "A", "floor", (100, 0), (310, 0)),
            self.mark("p2", "A", "left", (0, 60)), self.mark("p4", "A", "ceiling", (200, 290)),
            self.mark("p3", "B", "door", (170, 200), (250, 200), (250, 0), (170, 0), id="door"),
        ]}

    def mark(self, photo, wall, kind, *points, **more):
        rotation, eye, turned = self.eyes[photo]
        pixels = [seen(rotation, eye, self.walls[wall].point(*point)) for point in points]
        pixels = [(HIGH - 1 - y, x) if turned else (x, y) for x, y in pixels]
        return {"photo": photo, "wall": wall, "kind": kind, "points": [[float(x), float(y)] for x, y in pixels], **more}

    def measured(self, **changes):
        write_json(self.folder / "room.json", self.made | changes)
        return measure("made-up")


class Measuring(MadeUpRoom):
    def test_works_walls_and_marks_are_found_at_their_place(self):
        found = self.measured()
        self.assertEqual((found["needs"], found["notFound"]), ([], []))
        for key, (wall, left, bottom, width, height, turn) in HANG.items():
            with self.subTest(key):
                work = found["works"][key]
                self.assertEqual(work["wall"], wall)
                np.testing.assert_allclose([work["leftCm"], work["bottomCm"]], [left, bottom], atol=0.6)
                np.testing.assert_allclose([work["measuredWidthCm"], work["measuredHeightCm"]], [width, height], atol=0.5)
                self.assertAlmostEqual(work["turnDeg"], turn, delta=0.3)
        one, two = found["walls"]
        np.testing.assert_allclose([one["widthCm"], one["heightCm"], one["headingDeg"], two["headingDeg"]], [320, 290, 0, 90], atol=0.8)
        door = found["fittings"]["door"]
        np.testing.assert_allclose([door["leftCm"], door["bottomCm"], door["widthCm"], door["heightCm"]], [170, 0, 80, 200], atol=1.5)

    def test_the_plan_is_compared_with_the_hang(self):
        rows = {row["id"]: row for row in self.measured()["comparison"]}
        for key in HANG:
            np.testing.assert_allclose([rows[key]["moved"]["leftCm"], rows[key]["moved"]["bottomCm"]], [5, 0], atol=0.6)

    def test_a_missing_floor_or_edge_is_asked_for_and_nothing_is_called_moved(self):
        found = self.measured(marks=[])
        self.assertIn("the floor", found["needs"])
        self.assertFalse(any("moved" in row for row in found["comparison"]))
        self.assertAlmostEqual(found["gaps"][0]["gapCm"], 20, delta=0.6)

    def test_a_wrong_size_in_the_record_is_reported_and_does_not_change_the_scale(self):
        works = [work | {"widthCm": 77, "heightCm": 77} if work["id"] == "one" else work for work in self.made["works"]]
        found = self.measured(works=works)["works"]
        self.assertFalse(found["one"]["sizeAgrees"])
        self.assertAlmostEqual(found["one"]["measuredWidthCm"], 60, delta=0.6)
        self.assertTrue(found["two"]["sizeAgrees"])

    def test_a_work_that_is_in_no_photograph_is_named(self):
        save(self.folder / "art" / "other.png", art(99))
        extra = {"id": "other", "wall": "A", "image": "art/other.png", "widthCm": 50, "heightCm": 50}
        self.assertEqual(self.measured(works=[*self.made["works"], extra])["notFound"], ["other"])

    def test_a_mark_on_a_wall_that_the_photograph_does_not_face_is_refused(self):
        mark = self.made["marks"][0] | {"points": [[WIDE * 3, 500]]}
        with self.assertRaisesRegex(Problem, "does not look at wall"):
            self.measured(marks=[mark])

    @unittest.skipUnless(toolbox.installed_blenders(), "Blender is not installed")
    def test_the_model_agrees_with_a_photograph_and_a_moved_work_does_not(self):
        found = self.measured()
        model, _ = build("made-up", "installed")
        self.assertEqual({part["extras"].get("catalogueId") for part in parts(model).values()} - {None}, set(HANG))
        self.assertTrue(check("made-up", "p3")["agrees"])
        found["works"]["two"]["leftCm"] += 8
        write_json(self.folder / "measured.json", found)
        wrong = check("made-up", "p3")
        self.assertFalse(wrong["agrees"])
        self.assertGreater(wrong["awayPx"]["two"], 5 * wrong["awayPx"]["one"])


class Parts(Folder):
    def test_moving_a_view_keeps_what_it_sees(self):
        view = View("a", 1, [WIDE, HIGH, FOCAL, WIDE / 2, HIGH / 2, 0], aim((10, 150, 300), (0, 100, 0)), np.array([1.0, 2.0, 3.0]))
        moved, point = view.moved(SCALE, TURN, SHIFT), np.array([20.0, 90.0, 5.0])
        one, two = view.projection @ [*point, 1], moved.projection @ [*(SCALE * TURN @ point + SHIFT), 1]
        np.testing.assert_allclose(one[:2] / one[2], two[:2] / two[2])

    def test_upright_points_go_back_to_the_stored_picture(self):
        image = np.zeros((40, 60), np.uint8)
        image[7, 12] = 255
        for turn in (1, 3, 6, 8):
            with self.subTest(turn):
                view = View("a", turn, [60, 40, 50, 30, 20, 0], np.eye(3), np.zeros(3))
                down, across = np.argwhere(view.upright(image) == 255)[0]
                self.assertEqual(view.from_upright(across, down), (12, 7))

    def test_only_a_jpeg_is_saved_with_a_jpeg_quality(self):
        image, quality = art(1), [cv2.IMWRITE_JPEG_QUALITY, 90]
        for ending, settings in ((".jpg", quality), (".jpeg", quality), (".JPG", quality), (".JPEG", quality), (".png", []), (".PNG", [])):
            with self.subTest(ending), mock.patch.object(cv2, "imencode", wraps=cv2.imencode) as encode:
                path = save(self.data / f"picture{ending}", image)
                self.assertEqual(encode.call_args.args[2], settings)
                self.assertEqual(cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR).shape, image.shape)

    def test_an_unseen_corner_gives_no_answer(self):
        self.assertIsNone(sight.meet([]))

    def test_a_point_cloud_is_read_in_centimetres_and_compared_with_a_work(self):
        path = self.data.parent / "cloud.ply"
        points = np.array([(x / 50, 1 + y / 50, 0.02, 9.0) for x in range(10) for y in range(10)], "<f4")
        header = "ply\nformat binary_little_endian 1.0\nelement vertex 100\n" + "".join(f"property float {name}\n" for name in "xyzo") + "end_header\n"
        path.write_bytes(header.encode() + points.tobytes())
        read = cloud(path)
        self.assertEqual(read.shape, (100, 3))
        self.assertAlmostEqual(off_wall(read, [[-1, 120, 0], [20, 120, 0], [20, 99, 0], [-1, 99, 0]]), 2.0)
        self.assertIsNone(off_wall(read, [[500, 120, 0], [520, 120, 0], [520, 99, 0], [500, 99, 0]]))

    def test_the_graphics_card_is_used_by_one_room_at_a_time_and_only_with_free_memory(self):
        with quiet.gpu_turn(0, free=lambda: 9000):
            with self.assertRaisesRegex(Problem, "another room"), quiet.gpu_turn(0, free=lambda: 9000):
                self.fail("two rooms at the same time")
        for spare, words in ((200, "only 200 MB"), (None, "does not answer")):
            with self.assertRaisesRegex(Problem, words), quiet.gpu_turn(0, free=lambda: spare):
                self.fail("no memory")
        answers = iter([100, 9000])
        with quiet.gpu_turn(1, free=lambda: next(answers), pause=0):
            pass

    def test_a_problem_is_one_message_and_not_a_traceback(self):
        errors = io.StringIO()
        with contextlib.redirect_stderr(errors), mock.patch("sys.stdout", mock.Mock()):
            self.assertEqual(main(["measure", "not-there"]), 2)
        self.assertIn("does not exist", errors.getvalue())
        self.assertNotIn("Traceback", errors.getvalue())


if __name__ == "__main__":
    unittest.main()

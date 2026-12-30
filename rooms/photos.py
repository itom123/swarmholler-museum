from __future__ import annotations

import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from rooms import quiet, record, toolbox
from rooms.home import Problem, read_json, write_json

READABLE = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"}
LONG_SIDE = 2000
ORIENTATION, MODEL, EXIF_PART, FOCAL_LENGTH = 0x0112, 0x0110, 0x8769, 0x920A


def reduce(source: Path, target: Path) -> tuple[str, dict]:
    with Image.open(source) as image:
        exif = image.getexif()
        camera = f"{exif.get(MODEL, '')}{exif.get_ifd(EXIF_PART).get(FOCAL_LENGTH, '')}"
        turn = exif.get(ORIENTATION, 1)
        image.draft("RGB", (LONG_SIDE, LONG_SIDE))
        small = image.convert("RGB")
        small.thumbnail((LONG_SIDE, LONG_SIDE), Image.LANCZOS)
    group = "c" + "".join(c for c in f"{camera}-{small.width}x{small.height}".lower() if c.isalnum() or c == "-")
    path = target / group / (source.stem + ".jpg")
    path.parent.mkdir(parents=True, exist_ok=True)
    small.save(path, quality=93, exif=exif.tobytes())
    return f"{group}/{path.name}", {"photo": source.name, "turn": turn if turn in (3, 6, 8) else 1}


def place(name: str) -> dict:
    room = record.load(name)
    folder = record.folder(name)
    source = folder / room.get("photos", "photos")
    if not source.is_dir():
        raise Problem(f"The folder of photographs {source} does not exist")
    files = sorted(path for path in source.iterdir() if path.suffix.lower() in READABLE)
    skipped = sorted(path.name for path in source.iterdir() if path.is_file() and path.suffix.lower() not in READABLE)
    if len(files) < 3:
        raise Problem(f"{source} has {len(files)} readable photographs. At least 3 are necessary, 20 or more are better.")
    if len({path.stem for path in files}) != len(files):
        raise Problem(f"Two photographs in {source} have the same name with different endings. Remove one of them.")
    work = folder / "work"
    shutil.rmtree(work, ignore_errors=True)
    images, sparse, text = work / "photos", work / "sparse", work / "model"
    for path in (images, sparse, text):
        path.mkdir(parents=True)
    with ThreadPoolExecutor(4) as pool:
        listed = dict(pool.map(lambda path: reduce(path, images), files))
    colmap, database = toolbox.program("colmap"), work / "colmap.db"
    quiet.run([
        colmap, "feature_extractor", "--image_path", images, "--database_path", database, "--ImageReader.single_camera_per_folder", 1,
        "--FeatureExtraction.use_gpu", 0, "--FeatureExtraction.num_threads", quiet.THREADS,
    ], work / "logs" / "features.log")
    quiet.run([
        colmap, "exhaustive_matcher", "--database_path", database, "--FeatureMatching.use_gpu", 0,
        "--FeatureMatching.num_threads", quiet.THREADS,
    ], work / "logs" / "matches.log")
    quiet.run([
        colmap, "mapper", "--image_path", images, "--database_path", database, "--output_path", sparse,
        "--Mapper.num_threads", quiet.THREADS,
    ], work / "logs" / "positions.log")
    parts = sorted(path for path in sparse.iterdir() if (path / "images.bin").is_file())
    if not parts:
        raise Problem("COLMAP found no positions. The photographs overlap too little, or the room has too little to recognise.")
    best = max(parts, key=lambda path: (path / "images.bin").stat().st_size)
    quiet.run([colmap, "model_converter", "--input_path", best, "--output_path", text, "--output_type", "TXT"], work / "logs" / "text.log")
    found = {view.name for view in views(name, listed)}
    result = {
        "photos": listed, "best": best.name, "placed": len(found), "parts": len(parts), "skipped": skipped,
        "missing": sorted(entry["photo"] for key, entry in listed.items() if key not in found),
    }
    write_json(work / "place.json", result)
    return result


class View:
    def __init__(self, name: str, turn: int, camera: list[float], rotation: np.ndarray, shift: np.ndarray):
        self.name, self.turn = name, turn
        self.width, self.height = int(camera[0]), int(camera[1])
        self.focal, self.cx, self.cy, self.bend = camera[2:]
        self.rotation, self.shift = rotation, shift

    @property
    def matrix(self) -> np.ndarray:
        return np.array([[self.focal, 0, self.cx], [0, self.focal, self.cy], [0, 0, 1]])

    @property
    def projection(self) -> np.ndarray:
        return np.c_[self.rotation, self.shift]

    @property
    def centre(self) -> np.ndarray:
        return -self.rotation.T @ self.shift

    def rays(self, pixels: np.ndarray) -> np.ndarray:
        flat = cv2.undistortPoints(np.asarray(pixels, float).reshape(-1, 1, 2), self.matrix, np.array([self.bend, 0, 0, 0]))
        return flat.reshape(-1, 2)

    def straight_rays(self, pixels: np.ndarray) -> np.ndarray:
        return (np.asarray(pixels, float).reshape(-1, 2) - [self.cx, self.cy]) / self.focal

    def straight(self, image: np.ndarray) -> np.ndarray:
        return cv2.undistort(image, self.matrix, np.array([self.bend, 0, 0, 0]))

    def upright(self, image: np.ndarray) -> np.ndarray:
        turns = {3: cv2.ROTATE_180, 6: cv2.ROTATE_90_CLOCKWISE, 8: cv2.ROTATE_90_COUNTERCLOCKWISE}
        return cv2.rotate(image, turns[self.turn]) if self.turn in turns else image

    def from_upright(self, across: float, down: float) -> tuple[float, float]:
        if self.turn == 3:
            return self.width - 1 - across, self.height - 1 - down
        if self.turn == 6:
            return down, self.height - 1 - across
        if self.turn == 8:
            return self.width - 1 - down, across
        return across, down

    def moved(self, scale: float, turn: np.ndarray, shift: np.ndarray) -> View:
        rotation = self.rotation @ turn.T
        camera = [self.width, self.height, self.focal, self.cx, self.cy, self.bend]
        return View(self.name, self.turn, camera, rotation, scale * self.shift - rotation @ shift)


def rotation_of(w: float, x: float, y: float, z: float) -> np.ndarray:
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def views(name: str, listed: dict | None = None) -> list[View]:
    work = record.folder(name) / "work"
    listed = listed if listed is not None else read_json(work / "place.json")["photos"]
    cameras = {}
    for line in (work / "model" / "cameras.txt").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            number, model, *values = line.split()
            if model != "SIMPLE_RADIAL":
                raise Problem(f"The camera model {model} is not supported")
            cameras[number] = [float(value) for value in values]
    lines = [line for line in (work / "model" / "images.txt").read_text(encoding="utf-8").splitlines() if not line.startswith("#")]
    found = []
    for line in lines[::2]:
        parts = line.split(maxsplit=9)
        values = [float(value) for value in parts[1:8]]
        found.append(View(parts[9], listed[parts[9]]["turn"], cameras[parts[8]], rotation_of(*values[:4]), np.array(values[4:])))
    return sorted(found, key=lambda view: view.name)


def named(name: str, photo: str) -> View:
    for view in views(name):
        if Path(view.name).stem == Path(photo).stem:
            return view
    raise Problem(f"{photo} is not one of the photographs that have a position")


def pixels(name: str, view: View) -> np.ndarray:
    path = record.folder(name) / "work" / "photos" / view.name
    return cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)


def save(path: Path, image: np.ndarray) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    settings = [cv2.IMWRITE_JPEG_QUALITY, 90] if path.suffix.lower() in (".jpg", ".jpeg") else []
    cv2.imencode(path.suffix, image, settings)[1].tofile(path)
    return path


def grid(name: str, photo: str, area: tuple[int, int, int, int] | None = None) -> Path:
    view = named(name, photo)
    image = view.upright(view.straight(pixels(name, view)))
    image = (255 * (image / 255.0) ** 0.6).astype(np.uint8)
    left, top, right, bottom = area or (0, 0, image.shape[1], image.shape[0])
    left, top, right, bottom = max(0, left), max(0, top), min(image.shape[1], right), min(image.shape[0], bottom)
    if right - left < 20 or bottom - top < 20:
        raise Problem("The area is too small or outside the photograph. Give left top right bottom.")
    zoom = 1600 / max(right - left, bottom - top)
    step = next(value for value in (10, 20, 50, 100, 200) if (right - left) / value <= 12 or value == 200)
    image = cv2.resize(image[top:bottom, left:right], None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC)
    for across in range(-(-left // step) * step, right, step):
        at = int((across - left) * zoom)
        cv2.line(image, (at, 0), (at, image.shape[0]), (0, 0, 255), 1)
        cv2.putText(image, str(across), (at + 3, 20), 0, 0.6, (0, 0, 255), 2)
    for down in range(-(-top // step) * step, bottom, step):
        at = int((down - top) * zoom)
        cv2.line(image, (0, at), (image.shape[1], at), (0, 0, 255), 1)
        cv2.putText(image, str(down), (3, at + 20), 0, 0.6, (0, 0, 255), 2)
    return save(record.folder(name) / "work" / "grid" / (Path(view.name).stem + ("-part" if area else "") + ".jpg"), image)

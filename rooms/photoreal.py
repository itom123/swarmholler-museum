from __future__ import annotations

import shutil
from pathlib import Path

import cv2
import numpy as np

from rooms import quiet, record, toolbox
from rooms.check import placed
from rooms.home import Problem, read_json, write_json
from rooms.photos import rotation_of

HOLD_BACK = 8


def quaternion(turn: np.ndarray) -> list[float]:
    values, vectors = np.linalg.eigh(np.array([
        [turn[0, 0] - turn[1, 1] - turn[2, 2], 0, 0, 0],
        [turn[1, 0] + turn[0, 1], turn[1, 1] - turn[0, 0] - turn[2, 2], 0, 0],
        [turn[2, 0] + turn[0, 2], turn[2, 1] + turn[1, 2], turn[2, 2] - turn[0, 0] - turn[1, 1], 0],
        [turn[2, 1] - turn[1, 2], turn[0, 2] - turn[2, 0], turn[1, 0] - turn[0, 1], turn.trace()],
    ]) / 3)
    x, y, z, w = vectors[:, values.argmax()]
    assert np.allclose(rotation_of(w, x, y, z), turn, atol=1e-6)
    return [w, x, y, z]


def quality(made: Path, real: Path) -> dict[str, float]:
    found = {}
    for path in sorted(made.glob("*.png")):
        source = next(real.rglob(path.stem + ".jpg"), None)
        if source is None:
            continue
        ours = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
        theirs = cv2.imdecode(np.fromfile(source, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
        found[path.stem] = round(float(cv2.PSNR(ours, cv2.resize(theirs, ours.shape[1::-1], interpolation=cv2.INTER_AREA))), 1)
    return found


def cloud(path: Path) -> np.ndarray:
    with path.open("rb") as stream:
        header = b""
        while not header.endswith(b"end_header\n"):
            line = stream.readline()
            if not line:
                raise Problem(f"{path.name} is not a PLY file")
            header += line
        lines = header.decode("ascii").split("\n")
        count = next(int(line.split()[2]) for line in lines if line.startswith("element vertex"))
        kinds = {"float": "<f4", "double": "<f8", "uchar": "u1", "int": "<i4", "uint": "<u4", "ushort": "<u2", "short": "<i2", "char": "i1"}
        fields = [(line.split()[2], kinds[line.split()[1]]) for line in lines if line.startswith("property")]
        points = np.frombuffer(stream.read(count * np.dtype(fields).itemsize), np.dtype(fields), count)
    return np.stack([points[axis] for axis in "xyz"], 1).astype(float) * 100


def off_wall(points: np.ndarray, corners: list[list[float]]) -> float | None:
    top_left, top_right, _, bottom_left = np.array(corners, float)
    across, down = top_right - top_left, bottom_left - top_left
    facing = np.cross(down, across) / (np.linalg.norm(down) * np.linalg.norm(across))
    away = points - top_left
    inside = (abs(away @ across / (across @ across) - 0.5) < 0.5) & (abs(away @ down / (down @ down) - 0.5) < 0.5)
    near = (away @ facing)[inside]
    near = near[abs(near) < 30]
    return round(float(np.median(abs(near))), 1) if len(near) >= 20 else None


def photoreal(name: str, steps: int, wait_minutes: float) -> dict:
    folder, change = record.folder(name), placed(name)
    works = read_json(folder / "measured.json")["works"]
    work = folder / "work" / "photoreal"
    shutil.rmtree(work, ignore_errors=True)
    moved, straight, made = work / "moved", work / "straight", work / "made"
    for path in (moved, straight, made):
        path.mkdir(parents=True)
    metres = [change["scale"] / 100, *quaternion(np.array(change["turn"])), *(value / 100 for value in change["shift"])]
    (work / "move.txt").write_text(" ".join(repr(float(value)) for value in metres) + "\n", encoding="utf-8")
    colmap, logs = toolbox.program("colmap"), folder / "work" / "logs"
    source = folder / "work" / "sparse" / read_json(folder / "work" / "place.json")["best"]
    quiet.run([colmap, "model_transformer", "--input_path", source, "--output_path", moved, "--transform_path", work / "move.txt"], logs / "move.log")
    quiet.run([
        colmap, "image_undistorter", "--image_path", folder / "work" / "photos", "--input_path", moved, "--output_path", straight,
        "--output_type", "COLMAP", "--max_image_size", 1600,
    ], logs / "straight.log")
    brush = toolbox.program("brush")
    with quiet.gpu_turn(wait_minutes):
        quiet.run([
            brush, straight, "--total-steps", steps, "--max-splats", 1_000_000, "--max-resolution", 1200, "--sh-degree", 2,
            "--eval-split-every", HOLD_BACK, "--eval-every", steps, "--eval-save-to-disk", "--export-every", steps,
            "--export-path", made, "--export-name", "room.ply",
        ], logs / "photoreal.log", cwd=brush.parent)
    if not (made / "room.ply").is_file():
        raise Problem(f"Brush ended without a result. See {logs / 'photoreal.log'}")
    points = cloud(made / "room.ply")
    target = folder / "photoreal.ply"
    (made / "room.ply").replace(target)
    result = {
        "file": str(target), "steps": steps, "megabytes": round(target.stat().st_size / 1e6, 1), "splats": len(points),
        "heldBackPsnr": quality(made / f"eval_{steps}", straight / "images"),
        "fromCleanModelCm": {key: off_wall(points, work["cornersCm"]) for key, work in works.items()},
    }
    write_json(folder / "photoreal.json", result)
    return result

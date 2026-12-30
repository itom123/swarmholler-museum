from __future__ import annotations

from pathlib import Path
from typing import NamedTuple

import cv2
import numpy as np
from PIL import Image

from rooms import record
from rooms.photos import View, pixels

SIDE = 1000
MATCHES, SHARE, OFF_BY = 25, 0.75, 2.0
VIEWS, WORST = 3, 3.0


class Sighting(NamedTuple):
    view: View
    corners: np.ndarray


class Work(NamedTuple):
    points: tuple
    marks: np.ndarray
    corners: np.ndarray


def finder() -> cv2.SIFT:
    return cv2.SIFT_create(12000, contrastThreshold=0.01)


def known(path: Path, width: float, height: float) -> Work:
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(path) as image:
        shape = (SIDE, max(50, round(SIDE * height / width))) if width >= height else (max(50, round(SIDE * width / height)), SIDE)
        grey = np.asarray(image.convert("RGB").convert("L").resize(shape, Image.LANCZOS))
    points, marks = finder().detectAndCompute(grey, None)
    across, down = shape
    return Work(points, marks, np.array([[0, 0], [across, 0], [across, down], [0, down]], float))


def find(work: Work, points: tuple, marks: np.ndarray, flat: np.ndarray, focal: float) -> np.ndarray | None:
    if work.marks is None or marks is None or len(marks) < MATCHES:
        return None
    pairs = [
        best for best, *second in cv2.BFMatcher().knnMatch(work.marks, marks, k=2)
        if second and best.distance < SHARE * second[0].distance
    ]
    if len(pairs) < MATCHES:
        return None
    source = np.array([work.points[pair.queryIdx].pt for pair in pairs])
    change, inside = cv2.findHomography(source, flat[[pair.trainIdx for pair in pairs]], cv2.RANSAC, OFF_BY / focal)
    if change is None or int(inside.sum()) < MATCHES:
        return None
    corners = cv2.perspectiveTransform(work.corners.reshape(-1, 1, 2), change).reshape(4, 2)
    ahead, behind = np.roll(corners, -1, 0) - corners, corners - np.roll(corners, 1, 0)
    turns = behind[:, 0] * ahead[:, 1] - behind[:, 1] * ahead[:, 0]
    return corners if (turns > 0).all() and turns.sum() * focal * focal > 800 else None


def works(name: str, room: dict) -> dict[str, Work]:
    pictures = {entry["id"]: (record.picture(name, entry), entry) for entry in room["works"]}
    return {key: known(path, entry["widthCm"], entry["heightCm"]) for key, (path, entry) in pictures.items() if path}


def look(name: str, wanted: dict[str, Work], seen: list[View]) -> dict[str, list[Sighting]]:
    found: dict[str, list[Sighting]] = {key: [] for key in wanted}
    for view in seen:
        points, marks = finder().detectAndCompute(cv2.cvtColor(pixels(name, view), cv2.COLOR_BGR2GRAY), None)
        if marks is None:
            continue
        flat = view.rays(np.array([point.pt for point in points]))
        for key, work in wanted.items():
            corners = find(work, points, marks, flat, view.focal)
            if corners is not None:
                found[key].append(Sighting(view, corners))
    return found


def meet(rays: list[tuple[View, np.ndarray]]) -> tuple[np.ndarray, float, int] | None:
    rays = list(rays)
    while len(rays) >= VIEWS:
        rows = [row for view, (across, down) in rays for row in (
            across * view.projection[2] - view.projection[0], down * view.projection[2] - view.projection[1])]
        point = np.linalg.svd(np.array(rows))[2][-1]
        point = point / point[3]
        errors = []
        for view, corner in rays:
            seen = view.projection @ point
            errors.append(np.hypot(*(seen[:2] / seen[2] - corner)) * view.focal)
        if max(errors) < WORST:
            return point[:3], float(np.mean(errors)), len(rays)
        rays.pop(int(np.argmax(errors)))
    return None


def corners(sightings: list[Sighting]) -> tuple[np.ndarray, float, int] | None:
    solved = [meet([(sighting.view, sighting.corners[index]) for sighting in sightings]) for index in range(4)]
    if any(answer is None for answer in solved):
        return None
    return np.array([answer[0] for answer in solved]), max(answer[1] for answer in solved), min(answer[2] for answer in solved)

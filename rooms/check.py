from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from rooms import quiet, record, sight
from rooms.build import blender, confirm
from rooms.home import Problem, read_json, write_json
from rooms.layout import layout
from rooms.photos import View, named, pixels, save, views

LIMIT = 0.005


def placed(name: str) -> dict:
    return read_json(record.folder(name) / "measured.json")["fromModel"]


def in_room(view: View, change: dict) -> View:
    return view.moved(change["scale"], np.array(change["turn"]), np.array(change["shift"]))


def spots(image: np.ndarray, wanted: dict[str, sight.Work], view: View) -> dict[str, np.ndarray]:
    points, marks = sight.finder().detectAndCompute(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), None)
    flat = view.straight_rays([point.pt for point in points])
    found = {key: sight.find(work, points, marks, flat, view.focal) for key, work in wanted.items()}
    return {key: corners * view.focal + [view.cx, view.cy] for key, corners in found.items() if corners is not None}


def best(name: str, wanted: dict[str, sight.Work]) -> View:
    seen = views(name)
    counts = {view.name: 0 for view in seen}
    for sightings in sight.look(name, wanted, seen).values():
        for sighting in sightings:
            counts[sighting.view.name] += 1
    return max(seen, key=lambda view: counts[view.name])


def check(name: str, photo: str | None = None) -> dict:
    room, folder = record.load(name), record.folder(name)
    wanted = sight.works(name, room)
    view = named(name, photo) if photo else best(name, wanted)
    here = in_room(view, placed(name))
    stem = Path(view.name).stem
    work = folder / "work" / "check" / stem
    scene = layout(name, "installed")
    source = write_json(work / "room.json", scene)
    camera = write_json(work / "camera.json", {
        "width": view.width, "height": view.height, "focal": view.focal, "rotation": here.rotation.tolist(), "centre": here.centre.tolist(),
        "threads": quiet.THREADS,
    })
    rendered = work / "model.png"
    rendered.unlink(missing_ok=True)
    blender(source, work / "room.glb", work / "blender.log", camera, rendered)
    confirm(work / "room.glb", scene)
    photograph = view.straight(pixels(name, view))
    model = cv2.imdecode(np.fromfile(rendered, np.uint8), cv2.IMREAD_COLOR)
    real, made = spots(photograph, wanted, view), spots(model, wanted, view)
    both = sorted(real.keys() & made.keys())
    if not both:
        raise Problem(f"No work was recognised in both {stem} and the model. Choose a photograph that shows more works.")
    away = {key: round(float(np.linalg.norm(real[key] - made[key], axis=1).max()), 1) for key in both}
    limit = round(view.width * LIMIT, 1)
    for image, found in ((photograph, real), (model, made)):
        for key in found:
            cv2.polylines(image, [np.round(real.get(key, found[key])).astype(np.int32)], True, (0, 0, 255), 2)
    pair = np.concatenate([view.upright(photograph), view.upright(model)], 1 if view.turn in (6, 8) else 0)
    picture = save(folder / "check" / f"{stem}.jpg", pair)
    result = {
        "photo": stem, "limitPx": limit, "awayPx": away, "agrees": max(away.values()) <= limit,
        "notCompared": sorted(wanted.keys() - set(both)), "picture": str(picture),
    }
    write_json(folder / "check" / f"{stem}.json", result)
    return result

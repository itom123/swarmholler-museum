from __future__ import annotations

import io
from pathlib import Path

import numpy as np
from PIL import Image, ImageCms

from rooms import record
from rooms.home import Problem, read_json
from rooms.walls import Wall, chain

POSITIONS = ("planned", "installed")
OUT = {"door": 0.2, "paper": 0.1, "projection": 0.1, "socket": 0.6, "object": 3.0}
TEXTURE = 2048


def texture(source: Path, target: Path) -> Path:
    Image.MAX_IMAGE_PIXELS = None
    if target.is_file() and target.stat().st_mtime > source.stat().st_mtime:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        profile = image.info.get("icc_profile")
        image.draft("RGB", (TEXTURE, TEXTURE))
        image.thumbnail((TEXTURE, TEXTURE), Image.LANCZOS)
        if profile and image.mode in ("RGB", "CMYK", "L"):
            image = ImageCms.profileToProfile(image, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile("sRGB"), outputMode="RGB")
        image.convert("RGB").save(target, quality=90)
    return target


def ground(walls: list[Wall], main: Wall, depth: float) -> list[list[float]]:
    if len(walls) >= 3 and np.linalg.norm(walls[-1].end - walls[0].start) < 5:
        return [[float(wall.start[0]), float(wall.start[2])] for wall in walls]
    points = np.array([point for wall in walls for point in (wall.start, wall.end)] + [main.point(0, 0, depth), main.point(main.width, 0, depth)])
    (left, _, near), (right, _, far) = points.min(0), points.max(0)
    return [[float(x), float(z)] for x, z in ((left, near), (right, near), (right, far), (left, far))]


def installed(name: str, room: dict) -> tuple[dict[str, Wall], list[dict], list[dict], list[str]]:
    measured = read_json(record.folder(name) / "measured.json")
    if measured["needs"]:
        raise Problem("The measured room is not complete. Add marks for " + " and ".join(measured["needs"]) + ", then measure again.")
    walls = {
        wall["id"]: Wall(wall["id"], np.array(wall["startCm"], float), wall["headingDeg"], wall["widthCm"], wall["heightCm"])
        for wall in measured["walls"]
    }
    works, left_out = [], [*measured["notFound"], *(f"wall {wall}" for wall in measured["unknownWalls"])]
    for work in room["works"]:
        place = measured["works"].get(work["id"])
        if not place:
            continue
        if place["wall"]:
            corners = walls[place["wall"]].corners(place["leftCm"], place["bottomCm"], work["widthCm"], work["heightCm"], place["turnDeg"])
        else:
            corners = np.array(place["cornersCm"])
        works.append({**work, "corners": corners})
    listed = {fitting["id"]: fitting for fitting in room["fittings"]}
    fittings = [{**listed.get(key, {}), **place, "id": key} for key, place in measured["fittings"].items()]
    left_out += [key for key in listed if key not in measured["fittings"]]
    for fitting in fittings:
        fitting["corners"] = walls[fitting["wall"]].corners(*(fitting[side] for side in ("leftCm", "bottomCm", "widthCm", "heightCm")))
    return walls, works, fittings, left_out


def planned(room: dict) -> tuple[dict[str, Wall], list[dict], list[dict], list[str]]:
    walls = chain(room["walls"], room["mainWall"])
    placed: dict[str, list[dict]] = {"works": [], "fittings": []}
    left_out = []
    for kind, entries in placed.items():
        for entry in room[kind]:
            if not entry.get("planned"):
                left_out.append(entry["id"])
                continue
            place = entry["planned"]
            corners = walls[entry["wall"]].corners(place["leftCm"], place["bottomCm"], entry["widthCm"], entry["heightCm"], place.get("turnDeg", 0))
            entries.append({**entry, "corners": corners})
    return walls, placed["works"], placed["fittings"], left_out


def layout(name: str, position: str) -> dict:
    if position not in POSITIONS:
        raise Problem(f"position must be one of {', '.join(POSITIONS)}")
    room = record.load(name)
    walls, works, fittings, left_out = installed(name, room) if position == "installed" else planned(room)
    if not works:
        raise Problem(f"No work has an {position} position" if position == "installed" else "No work has a planned position")
    folder = record.folder(name)

    def panel(entry: dict, kind: str, out: float) -> dict:
        corners = np.array(entry["corners"], float)
        facing = np.cross(corners[1] - corners[0], corners[0] - corners[3])
        facing = facing / np.linalg.norm(facing)
        source = record.picture(name, entry)
        return {
            "id": entry["id"], "kind": kind, "title": entry.get("title", ""), "widthCm": entry["widthCm"], "heightCm": entry["heightCm"],
            "corners": (corners + facing * out).tolist(), "back": corners.tolist(),
            "image": str(texture(source, folder / "work" / "textures" / (entry["id"] + ".jpg"))) if source else None,
        }

    return {
        "room": room.get("id", name), "title": room.get("title", name), "position": position, "leftOut": left_out,
        "walls": [
            {"id": wall.id, "corners": wall.corners(0, 0, wall.width, wall.height).tolist(),
             "skirting": wall.corners(0, 0, wall.width, room["skirtingCm"], out=0.8).tolist() if room.get("skirtingCm") else None}
            for wall in walls.values()
        ],
        "floor": ground(list(walls.values()), walls[room["mainWall"]], room.get("depthCm", 400)),
        "ceilingCm": max(wall.height for wall in walls.values()) if room.get("ceiling") else None,
        "works": [panel(work, "work", work.get("depthCm", 0.3)) for work in works],
        "fittings": [panel(fitting, fitting["kind"], fitting.get("depthCm", OUT[fitting["kind"]])) for fitting in fittings],
    }

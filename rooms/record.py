from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from rooms.home import Problem, data, read_json

NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
SURFACES = ("door", "paper", "projection", "object", "socket")
EDGES = ("floor", "ceiling", "left", "right")


def folder(name: str) -> Path:
    if not NAME.fullmatch(name):
        raise Problem(f"{name!r} is not a room name. Use small letters, digits and hyphens.")
    return data() / "rooms" / name


def size(entry: dict, field: str, where: str) -> float:
    value = entry.get(field)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value < 100_000:
        raise Problem(f"{where}: {field} must be a size in centimetres")
    return float(value)


def number(entry: dict, field: str, where: str) -> float:
    value = entry.get(field)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise Problem(f"{where}: {field} must be a number of centimetres")
    return float(value)


def check(record: Any) -> dict:
    if not isinstance(record, dict):
        raise Problem("room.json must hold one object")
    walls = record.get("walls") or []
    if not walls:
        raise Problem("room.json needs at least one wall")
    names = [wall.get("id") for wall in walls]
    if None in names or len(set(names)) != len(names):
        raise Problem("Each wall needs an id of its own")
    for wall in walls:
        size(wall, "widthCm", f"wall {wall['id']}")
        size(wall, "heightCm", f"wall {wall['id']}")
    record.setdefault("mainWall", names[0])
    if record["mainWall"] not in names:
        raise Problem(f"mainWall {record['mainWall']} is not in walls")
    seen = set()
    for kind in ("works", "fittings"):
        for entry in record.setdefault(kind, []):
            where = f"{kind[:-1]} {entry.get('id')}"
            if not entry.get("id") or entry["id"] in seen:
                raise Problem(f"{where}: each work and fitting needs an id of its own")
            seen.add(entry["id"])
            if entry.get("wall") not in names:
                raise Problem(f"{where}: wall {entry.get('wall')} is not in walls")
            size(entry, "widthCm", where)
            size(entry, "heightCm", where)
            if kind == "fittings" and entry.get("kind") not in SURFACES:
                raise Problem(f"{where}: kind must be one of {', '.join(SURFACES)}")
            if entry.get("planned"):
                number(entry["planned"], "leftCm", where)
                number(entry["planned"], "bottomCm", where)
    for mark in record.setdefault("marks", []):
        where = f"mark on {mark.get('photo')}"
        if mark.get("wall") not in names:
            raise Problem(f"{where}: wall {mark.get('wall')} is not in walls")
        if mark.get("kind") not in EDGES + SURFACES:
            raise Problem(f"{where}: kind must be one of {', '.join(EDGES + SURFACES)}")
        points = mark.get("points") or []
        if not points or any(len(point) != 2 for point in points):
            raise Problem(f"{where}: points must be a list of [across, down]")
        if mark["kind"] in SURFACES and (len(points) != 4 or not mark.get("id")):
            raise Problem(f"{where}: a {mark['kind']} needs an id and its 4 corners, clockwise from the top left")
    return record


def load(name: str) -> dict:
    return check(read_json(folder(name) / "room.json"))


def picture(name: str, work: dict) -> Path | None:
    if not work.get("image"):
        return None
    path = folder(name) / work["image"]
    if not path.is_file():
        raise Problem(f"work {work['id']}: {path} does not exist")
    return path

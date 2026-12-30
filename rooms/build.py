from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np

from rooms import quiet, record, toolbox
from rooms.home import Problem, write_json
from rooms.layout import layout

SCRIPT = Path(__file__).with_name("blender_room.py")


def parts(model: Path) -> dict[str, dict]:
    content = model.read_bytes()
    if content[:4] != b"glTF":
        raise Problem(f"{model} is not a GLB file")
    length = struct.unpack("<I", content[12:16])[0]
    scene = json.loads(content[20:20 + length])
    found = {}
    for node in scene["nodes"]:
        if "mesh" not in node:
            continue
        ranges = [scene["accessors"][piece["attributes"]["POSITION"]] for piece in scene["meshes"][node["mesh"]]["primitives"]]
        found[node["name"]] = {
            "extras": node.get("extras", {}), "low": np.min([item["min"] for item in ranges], 0), "high": np.max([item["max"] for item in ranges], 0),
        }
    return found


def confirm(model: Path, room: dict) -> None:
    found = parts(model)
    for work in room["works"]:
        part = found.get(f"work-{work['id']}")
        if not part or part["extras"].get("catalogueId") != work["id"]:
            raise Problem(f"work {work['id']} or its catalogue number is not in {model.name}")
        corners = np.array(work["corners"] + work["back"]) / 100
        if max(abs(corners.min(0) - part["low"]).max(), abs(corners.max(0) - part["high"]).max()) > 0.001:
            raise Problem(f"work {work['id']} is not at its place in {model.name}")


def blender(source: Path, model: Path, log: Path, *more: Path) -> None:
    quiet.run([
        toolbox.program("blender"), "--background", "--factory-startup", "--python-exit-code", 3, "--python", SCRIPT, "--", source, model, *more,
    ], log)


def build(name: str, position: str) -> tuple[Path, dict]:
    folder = record.folder(name)
    room = layout(name, position)
    model, staged = folder / f"{position}.glb", folder / "work" / f"{position}.glb"
    source = write_json(folder / "work" / f"{position}.json", room)
    staged.unlink(missing_ok=True)
    blender(source, staged, folder / "work" / "logs" / f"build-{position}.log")
    confirm(staged, room)
    staged.replace(model)
    return model, room

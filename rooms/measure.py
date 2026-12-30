from __future__ import annotations

from collections import Counter, defaultdict

import numpy as np

from rooms import record, sight
from rooms.home import Problem, write_json
from rooms.photos import View, named, views
from rooms.walls import Wall

SAME_WALL_CM, SAME_WALL_DEG = 6.0, 8.0
DOUBTFUL_SIZE = 0.03


class Face:
    def __init__(self, identity: str, anchor: np.ndarray, heading: float):
        self.id, self.anchor, self.heading = identity, anchor, heading
        self.low: list[float] = []
        self.high: list[float] = []

    def wall(self) -> Wall:
        return Wall(self.id, self.anchor, self.heading, 0, 0)


def edges(corners: np.ndarray) -> np.ndarray:
    return np.linalg.norm(np.roll(corners, -1, 0) - corners, axis=1)


def unit(vector: np.ndarray) -> np.ndarray:
    return vector / np.linalg.norm(vector)


def plane(points: np.ndarray, towards: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    middle = points.mean(0)
    normal = np.linalg.svd(points - middle)[2][2]
    return middle, normal * np.sign(normal @ (towards - middle))


def groups(solved: dict[str, np.ndarray], eye: np.ndarray) -> list[list[str]]:
    found: list[list[str]] = []
    for key in sorted(solved, key=lambda key: -edges(solved[key]).prod()):
        normal = plane(solved[key], eye)[1]
        for members in found:
            middle, shared = plane(np.concatenate([solved[member] for member in members]), eye)
            near = abs((solved[key].mean(0) - middle) @ shared) < SAME_WALL_CM
            if near and normal @ shared > np.cos(np.radians(SAME_WALL_DEG)):
                members.append(key)
                break
        else:
            found.append([key])
    return found


def owners(found: list[list[str]], room: dict) -> dict[str, list[str]]:
    planned = {work["id"]: work["wall"] for work in room["works"]}
    owned: dict[str, list[str]] = {}
    for members in sorted(found, key=len, reverse=True):
        wall = Counter(planned[member] for member in members).most_common(1)[0][0]
        if wall not in owned:
            owned[wall] = members
    return owned


def on_wall(view: View, face: Face, points: list[list[float]], where: str) -> np.ndarray:
    wall = face.wall()
    rays = view.straight_rays([view.from_upright(*point) for point in points])
    placed = []
    for ray in rays:
        direction = view.rotation.T @ np.array([*ray, 1.0])
        facing = direction @ wall.inward
        if facing > -1e-3:
            raise Problem(f"{where}: this photograph does not look at wall {face.id} at that point")
        spot = view.centre + direction * (((wall.start - view.centre) @ wall.inward) / facing)
        placed.append([(spot - wall.start) @ wall.along, spot[1]])
    return np.array(placed)


def crossing(first: Face, second: Face) -> tuple[float, float] | None:
    one, two = first.wall(), second.wall()
    system = np.array([[one.along[0], -two.along[0]], [one.along[2], -two.along[2]]])
    if abs(np.linalg.det(system)) < 0.2:
        return None
    gap = two.start - one.start
    along_one, along_two = np.linalg.solve(system, [gap[0], gap[2]])
    return float(along_one), float(along_two)


def mean(values: list[float]) -> float | None:
    return float(np.mean(values)) if values else None


def ends(face: Face, width: float) -> tuple[float, float] | None:
    low, high = mean(face.low), mean(face.high)
    if low is None and high is None:
        return None
    return (high - width if low is None else low), (low + width if high is None else high)


def level(works: list[np.ndarray], normal: np.ndarray) -> np.ndarray:
    up = sum(corners[0] + corners[1] - corners[2] - corners[3] for corners in works)
    up = unit(up - normal * (up @ normal))
    right = np.cross(up, normal)
    across = [corners[1] + corners[2] - corners[0] - corners[3] for corners in works]
    tilt = np.median([np.arctan2(side @ up, side @ right) for side in across])
    return unit(up * np.cos(tilt) - right * np.sin(tilt))


def rounded(value, digits: int = 1):
    return np.round(np.asarray(value, float), digits).tolist()


def solve(room: dict, sightings: dict[str, list[sight.Sighting]], view_of) -> dict:
    entries = {work["id"]: work for work in room["works"]}
    answers = {key: sight.corners(seen) for key, seen in sightings.items()}
    raw = {key: answer[0] for key, answer in answers.items() if answer}
    if not raw:
        raise Problem("No work was recognised in three photographs or more, so nothing can be measured.")
    nominal = {key: np.array([entries[key]["widthCm"], entries[key]["heightCm"]] * 2, float) for key in raw}
    own = {key: float(np.median(nominal[key] / edges(raw[key]))) for key in raw}
    usual = float(np.median(list(own.values())))
    trusted = [key for key in raw if abs(own[key] / usual - 1) < DOUBTFUL_SIZE]
    lengths, sizes = np.concatenate([edges(raw[key]) for key in trusted]), np.concatenate([nominal[key] for key in trusted])
    scale = float(lengths @ sizes / (lengths @ lengths))
    solved = {key: corners * scale for key, corners in raw.items()}

    eye = np.mean([seen.view.centre for seens in sightings.values() for seen in seens], 0) * scale
    owned = owners(groups(solved, eye), room)
    main = room["mainWall"]
    if main not in owned:
        raise Problem(f"No work was measured on the main wall {main}. Set mainWall to a wall with works: {', '.join(owned)}")
    middle, normal = plane(np.concatenate([solved[key] for key in owned[main]]), eye)
    up = level([solved[key] for key in owned[main]], normal)
    turn = np.array([np.cross(up, normal), up, normal])
    solved = {key: (corners - middle) @ turn.T for key, corners in solved.items()}
    eye = turn @ (eye - middle)

    walls = room["walls"]
    order = [wall["id"] for wall in walls]
    faces: dict[str, Face] = {}
    for wall, members in owned.items():
        spot, facing = plane(np.concatenate([solved[key] for key in members]), eye)
        faces[wall] = Face(wall, np.array([spot[0], 0, spot[2]]), 0.0 if wall == main else float(np.degrees(np.arctan2(-facing[0], facing[2]))))
    for one, two in zip(order, order[1:]):
        if one in faces and two in faces:
            corner = crossing(faces[one], faces[two])
            if corner:
                faces[one].high.append(corner[0])
                faces[two].low.append(corner[1])

    def moved(view: View) -> View:
        return view.moved(scale, turn, -turn @ middle)

    floors: list[float] = []
    ceilings: dict[str, list[float]] = defaultdict(list)
    drawn: dict[str, list[tuple[str, str, np.ndarray]]] = defaultdict(list)

    def read(wall: str) -> None:
        for mark in room["marks"]:
            if mark["wall"] != wall:
                continue
            points = on_wall(moved(view_of(mark["photo"])), faces[wall], mark["points"], f"mark {mark['kind']} on {mark['photo']}")
            if mark["kind"] == "floor":
                floors.extend(points[:, 1])
            elif mark["kind"] == "ceiling":
                ceilings[wall].extend(points[:, 1])
            elif mark["kind"] == "left":
                faces[wall].low.extend(points[:, 0])
            elif mark["kind"] == "right":
                faces[wall].high.extend(points[:, 0])
            else:
                drawn[mark["id"]].append((wall, mark["kind"], points))

    for wall in list(faces):
        read(wall)
    start = order.index(main)
    steps = [(index, index - 1, 1) for index in range(start + 1, len(order))] + [(index, index + 1, -1) for index in range(start - 1, -1, -1)]
    unplaced = []
    for index, beside, way in steps:
        wall, neighbour = order[index], order[beside]
        if wall in faces:
            continue
        limit = ends(faces[neighbour], walls[beside]["widthCm"]) if neighbour in faces else None
        if limit is None:
            unplaced.append(wall)
            if any(mark["wall"] == wall for mark in room["marks"]):
                raise Problem(f"Mark the {'right' if way == 1 else 'left'} edge of wall {neighbour} first: wall {wall} starts there")
            continue
        near = faces[neighbour].wall()
        change = walls[index if way == 1 else beside].get("turnDeg", 90)
        faces[wall] = Face(wall, near.start + near.along * limit[0 if way == -1 else 1], near.heading + way * change)
        (faces[wall].low if way == 1 else faces[wall].high).append(0.0)
        read(wall)

    needs = []
    if ends(faces[main], walls[start]["widthCm"]) is None:
        needs.append(f"the left or the right edge of wall {main}")
        faces[main].low.append(float(min(solved[key][:, 0].min() for key in owned[main])))
    limit = ends(faces[main], walls[start]["widthCm"])
    ground = mean(floors)
    if ground is None:
        needs.append("the floor")
        ground = float(min(corners[:, 1].min() for corners in solved.values()))
    origin = np.array([limit[0], ground, 0.0])

    built, unknown = {}, []
    for index, wall in enumerate(order):
        if wall not in faces:
            unknown.append(wall)
            continue
        entry, face = walls[index], faces[wall]
        limit = ends(face, entry["widthCm"])
        if limit is None:
            unknown.append(wall)
            needs.append(f"the left or the right edge of wall {wall}")
            continue
        top = mean(ceilings[wall])
        built[wall] = Wall(wall, face.anchor + face.wall().along * limit[0] - [origin[0], 0, 0], face.heading, limit[1] - limit[0], entry["heightCm"] if top is None else top - ground)

    holder = {key: wall for wall, members in owned.items() for key in members}
    installed = {}
    for key, corners in solved.items():
        corners = corners - origin
        entry, wall = entries[key], built.get(holder.get(key, ""))
        size = edges(corners)
        result = {
            "wall": wall.id if wall else None, "cornersCm": rounded(corners, 2), "photos": answers[key][2], "errorPx": round(answers[key][1], 2),
            "measuredWidthCm": round(float(size[[0, 2]].mean()), 2), "measuredHeightCm": round(float(size[[1, 3]].mean()), 2), "sizeAgrees": key in trusted,
        }
        if wall:
            flat = np.array([[(corner - wall.start) @ wall.along, corner[1]] for corner in corners])
            across = flat[1] + flat[2] - flat[0] - flat[3]
            centre = flat.mean(0)
            result |= {
                "leftCm": round(float(centre[0] - entry["widthCm"] / 2), 1), "bottomCm": round(float(centre[1] - entry["heightCm"] / 2), 1),
                "turnDeg": round(float(np.degrees(np.arctan2(across[1], across[0]))), 2),
            }
        installed[key] = result

    fittings = {}
    for key, seen in drawn.items():
        wall, kind, _ = seen[0]
        if wall not in built:
            continue
        shift = (faces[wall].anchor - [origin[0], 0, 0] - built[wall].start) @ built[wall].along
        corners = np.array([points for _, _, points in seen]) + [shift, -ground]
        flat = corners.mean(0)
        left, right = flat[[0, 3], 0].mean(), flat[[1, 2], 0].mean()
        top, bottom = flat[[0, 1], 1].mean(), flat[[2, 3], 1].mean()
        fittings[key] = {
            "wall": wall, "kind": kind, "leftCm": rounded(left), "bottomCm": rounded(bottom), "widthCm": rounded(right - left),
            "heightCm": rounded(top - bottom), "spreadCm": rounded(np.ptp(corners, 0).max()),
        }
    wrong = np.concatenate([edges(solved[key]) - nominal[key] for key in trusted])
    shift = -turn @ middle - origin
    return {
        "needs": needs, "unknownWalls": unknown,
        "walls": [
            {"id": wall.id, "startCm": rounded(wall.start), "headingDeg": round(wall.heading, 2), "widthCm": rounded(wall.width), "heightCm": rounded(wall.height)}
            for wall in built.values()
        ],
        "works": installed, "notFound": [key for key in entries if key not in raw], "fittings": fittings,
        "accuracy": {
            "sizeTypicalCm": round(float(np.sqrt((wrong ** 2).mean())), 2), "sizeWorstCm": round(float(abs(wrong).max()), 2),
            "floorSpreadCm": rounded(np.ptp(floors)) if len(floors) > 1 else None,
        },
        "fromModel": {"scale": scale, "turn": turn.tolist(), "shift": shift.tolist()},
    }


def compare(room: dict, measured: dict) -> list[dict]:
    rows = []
    for work in room["works"]:
        found, planned = measured["works"].get(work["id"]), work.get("planned")
        row = {"id": work["id"], "title": work.get("title", ""), "wall": found and found["wall"], "planned": planned, "installed": None}
        if found and found["wall"]:
            row["installed"] = {"leftCm": found["leftCm"], "bottomCm": found["bottomCm"]}
            if planned and found["wall"] == work["wall"] and not measured["needs"]:
                row["moved"] = {side: round(found[side] - planned[side], 1) for side in ("leftCm", "bottomCm")}
        rows.append(row)
    return rows


def gaps(room: dict, places: dict[str, dict]) -> list[dict]:
    sizes = {work["id"]: work for work in room["works"]}
    rows = []
    for wall in dict.fromkeys(place["wall"] for place in places.values()):
        here = sorted((key for key, place in places.items() if place["wall"] == wall), key=lambda key: places[key]["leftCm"])
        for index, one in enumerate(here):
            for two in here[index + 1:]:
                low = max(places[one]["bottomCm"], places[two]["bottomCm"])
                high = min(places[key]["bottomCm"] + sizes[key]["heightCm"] for key in (one, two))
                if high > low:
                    rows.append({"between": [one, two], "gapCm": round(places[two]["leftCm"] - places[one]["leftCm"] - sizes[one]["widthCm"], 1)})
                    break
    return rows


def measure(name: str) -> dict:
    room = record.load(name)
    wanted = sight.works(name, room)
    if not wanted:
        raise Problem("No work in room.json has an image, so nothing can be recognised in the photographs.")
    measured = solve(room, sight.look(name, wanted, views(name)), lambda photo: named(name, photo))
    measured["comparison"] = compare(room, measured)
    measured["gaps"] = gaps(room, {key: work for key, work in measured["works"].items() if work["wall"]})
    write_json(record.folder(name) / "measured.json", measured)
    return measured

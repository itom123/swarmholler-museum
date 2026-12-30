from __future__ import annotations

import argparse
import sys

from rooms import quiet, record, toolbox
from rooms.home import Problem


def install(_: argparse.Namespace) -> int:
    version, place = toolbox.blender()
    print(f"blender {'.'.join(map(str, version))}: the installed one, {place}")
    for name in toolbox.TOOLS:
        print(toolbox.install(name))
    return 0


def place(options: argparse.Namespace) -> int:
    from rooms.photos import place

    result = place(options.room)
    print(f"{result['placed']} of {len(result['photos'])} photographs have a position")
    for label, names in (("No position", result["missing"]), ("Not readable", result["skipped"])):
        if names:
            print(f"{label}: {', '.join(names)}")
    if result["parts"] > 1:
        print(f"COLMAP made {result['parts']} separate groups. The largest one is used.")
    return 0


def grid(options: argparse.Namespace) -> int:
    from rooms.photos import grid

    print(grid(options.room, options.photo, tuple(options.area) if options.area else None))
    return 0


def pair(place: dict | None) -> str:
    return f"{place['leftCm']:7.1f} {place['bottomCm']:7.1f}" if place else f"{'-':>7} {'-':>7}"


def measure(options: argparse.Namespace) -> int:
    from rooms.measure import measure

    result = measure(options.room)
    print(f"{'work':20} {'wall':4} {'planned left, bottom':>20} {'installed':>18} {'moved':>18}   cm")
    for row in result["comparison"]:
        moved = row.get("moved")
        print(f"{row['id'][:20]:20} {row['wall'] or '-':4} {pair(row['planned']):>20} {pair(row['installed']):>18} {pair(moved):>18}")
    for wall in result["walls"]:
        print(f"wall {wall['id']}: {wall['widthCm']} cm wide, {wall['heightCm']} cm high")
    for gap in result["gaps"]:
        print(f"gap {gap['between'][0]} to {gap['between'][1]}: {gap['gapCm']} cm")
    for key, fitting in result["fittings"].items():
        print(f"{fitting['kind']} {key}: wall {fitting['wall']}, left {fitting['leftCm']}, bottom {fitting['bottomCm']}, {fitting['widthCm']} x {fitting['heightCm']} cm")
    accuracy = result["accuracy"]
    print(f"Size of the works: typical error {accuracy['sizeTypicalCm']} cm, largest {accuracy['sizeWorstCm']} cm")
    if accuracy["floorSpreadCm"] is not None:
        print(f"The floor marks differ by {accuracy['floorSpreadCm']} cm")
    for key, work in result["works"].items():
        if not work["sizeAgrees"]:
            print(f"CHECK {key}: the photographs show {work['measuredWidthCm']} x {work['measuredHeightCm']} cm")
    if result["notFound"]:
        print("Not recognised: " + ", ".join(result["notFound"]))
    if result["needs"]:
        print("Not complete. Add marks for " + " and ".join(result["needs"]) + ". Until then, only the gaps are correct.")
    return 0


def build(options: argparse.Namespace) -> int:
    from rooms.build import build

    model, room = build(options.room, options.position)
    print(f"{model} ({model.stat().st_size / 1e6:.1f} MB, {len(room['works'])} works, each at its place)")
    if room["leftOut"]:
        print("Left out, no position: " + ", ".join(room["leftOut"]))
    return 0


def photoreal(options: argparse.Namespace) -> int:
    from rooms.photoreal import photoreal

    result = photoreal(options.room, options.steps, options.wait)
    print(f"{result['file']} ({result['megabytes']} MB)")
    print("Photographs that it did not learn from, PSNR in dB: " + ", ".join(f"{key} {value}" for key, value in result["heldBackPsnr"].items()))
    known = [f"{key} {away} cm" for key, away in result["fromCleanModelCm"].items() if away is not None]
    print("Distance from the clean model at each work: " + (", ".join(known) or "not known"))
    return 0


def check(options: argparse.Namespace) -> int:
    from rooms.check import check

    result = check(options.room, options.photo)
    for key, away in result["awayPx"].items():
        print(f"{key}: {away} px away")
    print(f"{'AGREES' if result['agrees'] else 'DOES NOT AGREE'}: limit {result['limitPx']} px in {result['photo']}. {result['picture']}")
    if result["notCompared"]:
        print("Not visible in both: " + ", ".join(result["notCompared"]))
    return 0 if result["agrees"] else 1


def commands() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m rooms", description="Exhibition rooms from photographs and records")
    added_to = parser.add_subparsers(required=True, metavar="command")

    def command(function, text: str, room: bool = True) -> argparse.ArgumentParser:
        added = added_to.add_parser(function.__name__, help=text)
        added.set_defaults(function=function)
        if room:
            added.add_argument("room", help="folder name in data/rooms")
        return added

    command(install, "install COLMAP and Brush, and find Blender", room=False)
    command(place, "find the position of each photograph")
    added = command(grid, "draw a photograph with a grid, to read the points for marks")
    added.add_argument("photo")
    added.add_argument("--area", type=int, nargs=4, metavar=("LEFT", "TOP", "RIGHT", "BOTTOM"), help="enlarge one part")
    command(measure, "measure the works and compare them with the plan")
    command(build, "make the clean model").add_argument("position", choices=("planned", "installed"))
    added = command(photoreal, "make the photo-real model")
    added.add_argument("--steps", type=int, default=7500)
    added.add_argument("--wait", type=float, default=30, help="minutes to wait for the graphics card")
    command(check, "compare the clean model with a photograph").add_argument("photo", nargs="?")
    return parser


def main(arguments: list[str] | None = None) -> int:
    options = commands().parse_args(arguments)
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    quiet.settle()
    try:
        if options.function is not install:
            record.folder(options.room)
        return options.function(options)
    except Problem as problem:
        print(problem, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())

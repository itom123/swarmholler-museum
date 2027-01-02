from __future__ import annotations

import argparse
import functools
import hashlib
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NEIGHBOUR = "swarmholler-AA"
COMMIT = "origin/main"
SOURCE, TARGET = "babel/frontend/", "museum/frontend/"
RECORD = TARGET + "library-design.json"
KIT = "src/components/liquid-glass"
SAME = (
    "tsconfig.json", "src/app.css", "src/finder.css", "src/fonts.css", "src/rail.css", "src/results.css",
    "src/app/keys.ts", "src/app/router.tsx", "src/app/shell.css", "src/app/toast.ts",
    "src/library/clipboard.ts", "src/library/cloth.ts", "src/library/jacket.ts", "src/library/lettering.ts",
    "src/library/page-size.ts", "src/library/paging.ts", "src/library/time.ts", "src/library/useSections.ts",
    "src/ui/ActionButton.tsx", "src/ui/ConfirmDialog.tsx", "src/ui/Cover.tsx", "src/ui/GlassField.tsx", "src/ui/GlassStart.tsx", "src/ui/GlassStrip.tsx",
    "src/ui/Hit.tsx", "src/ui/LensTabs.tsx", "src/ui/MoreMenu.tsx", "src/ui/SectionFilter.tsx", "src/ui/SectionHead.tsx",
    "src/ui/SectionRail.tsx", "src/ui/cover.css", "src/ui/glass-line.ts", "src/ui/glass-start.ts",
    "src/ui/icons.tsx", "src/ui/once-seen.ts", "src/ui/parts.css", "src/ui/tones.ts", "src/ui/use-wide.ts",
    "src/views/member/member.css",
)
CHANGED = {
    "package.json": (
        ("babel-library-pages", "swarmholler-museum-pages"),
        ("The Library of Babel: the member and admin pages. Builds dist-live/index.html.", "Swarmholler Museum: the pages. Builds dist-live/index.html."),
    ),
    "package-lock.json": (("babel-library-pages", "swarmholler-museum-pages"),),
    "src/library/section-filter.ts": (("'swarmholler.sections'", "'museum.sections'"), ("['sec-github']", "[]")),
    "src/library/section-spy.ts": (
        ("'sec-library' | 'sec-notes' | 'sec-github' | 'sec-zlib' | 'sec-copies' | 'sec-index'", "'sec-works' | 'sec-exhibitions' | 'sec-artists' | 'sec-spaces' | 'sec-archives' | 'sec-library'"),
    ),
    "src/ui/ListPager.tsx": (("'./Results'", "'./Pager'"),),
    "src/ui/SourceOrb.tsx": (("index: ['#9a9aa1', '#6b6b72', '#4c4c52']", "index: ['#5f8fd6', '#0b346e', '#062247']"),),
    "src/ui/kit.tsx": (("'@/proto/store'", "'@/library/names'"),),
    "src/ui/parts.tsx": (("'The Library of Babel'", "'Swarmholler Museum'"),),
}


class Moved(Exception):
    pass


def git(*args: str, cwd: Path | None = None) -> bytes:
    return subprocess.run(
        ["git", *args], cwd=cwd or library(), check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ).stdout


@functools.cache
def library() -> Path:
    configured = os.environ.get("MUSEUM_LIBRARY_ROOT")
    shared = git("rev-parse", "--path-format=absolute", "--git-common-dir", cwd=ROOT).decode().strip()
    return Path(configured) if configured else Path(shared).parent.parent / NEIGHBOUR


def plain(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


def with_changes(name: str, data: bytes) -> bytes:
    text = plain(data).decode("utf-8")
    for old, new in CHANGED.get(name, ()):
        if old not in text:
            raise Moved(f"{name} no longer has {old}. Correct CHANGED in tools/library_design.py.")
        text = text.replace(old, new)
    return text.encode("utf-8")


def names() -> list[str]:
    kit = git("ls-tree", "-r", "--name-only", COMMIT, "--", SOURCE + KIT, SOURCE + KIT + ".LICENSE").decode().splitlines()
    return sorted({*SAME, *CHANGED, *(name.removeprefix(SOURCE) for name in kit)})


def wanted() -> dict[str, bytes]:
    return {name: with_changes(name, git("show", f"{COMMIT}:{SOURCE}{name}")) for name in names()}


def digest(data: bytes) -> str:
    return hashlib.sha256(plain(data)).hexdigest()


def recorded(root: Path = ROOT) -> dict:
    return json.loads((root / RECORD).read_text(encoding="utf-8"))


def edited(root: Path = ROOT) -> list[str]:
    files = recorded(root)["files"]
    return [name for name, mark in files.items() if not (path := root / TARGET / name).is_file() or digest(path.read_bytes()) != mark]


def take() -> list[str]:
    new = wanted()
    old = recorded()["files"] if (ROOT / RECORD).is_file() else {}
    changed = [name for name, data in new.items() if old.get(name) != digest(data)]
    for name, data in new.items():
        path = ROOT / TARGET / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    gone = [name for name in old if name not in new]
    for name in gone:
        (ROOT / TARGET / name).unlink(missing_ok=True)
    record = {"commit": git("rev-parse", COMMIT).decode().strip(), "files": {name: digest(data) for name, data in new.items()}}
    (ROOT / RECORD).write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8", newline="\n")
    return changed + gone


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Keep the design of the museum the same as that of The Library of Babel")
    parser.add_argument("--take", action="store_true", help="copy the design files from the library, in a worktree only")
    options = parser.parse_args(arguments)
    if options.take:
        print("\n".join(take()) or "already the same")
        return 0
    here = recorded()["files"]
    new = {name: digest(data) for name, data in wanted().items()}
    different = sorted({name for name in {**here, **new} if here.get(name) != new.get(name)})
    mine = edited()
    print("\n".join([f"changed in the library: {name}" for name in different] + [f"edited here: {name}" for name in mine]) or "the same as the library")
    return int(bool(different or mine))


if __name__ == "__main__":
    raise SystemExit(main())

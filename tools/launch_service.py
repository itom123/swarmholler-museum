from __future__ import annotations

import json
import os
import runpy
import sys
import time
import traceback
from pathlib import Path

LIVE = Path(__file__).resolve().parent.parent
HOME = Path(os.environ.get("MUSEUM_RELEASES") or LIVE.parent / "swarmholler-museum-release")
MARKER = "RELEASE.json"
LOG_BYTES = 512 * 1024


def commit_in(path: Path) -> str:
    try:
        return str(json.loads(path.read_text(encoding="utf-8"))["commit"])
    except (OSError, ValueError, KeyError, TypeError):
        return ""


def pinned(home: Path) -> tuple[str, Path]:
    commit = commit_in(home / "pin.json")
    release = home / "releases" / commit
    if not commit or commit_in(release / MARKER) != commit:
        raise SystemExit(f"no complete release for {commit[:7] or 'an empty pin'}")
    return commit, release


def note(home: Path, text: str) -> None:
    path = home / "launch.log"
    home.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.stat().st_size > LOG_BYTES:
        os.replace(path, home / "launch.old.log")
    with path.open("a", encoding="utf-8") as stream:
        stream.write(f"{time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} {text}\n")


def launch(home: Path = HOME, live: Path = LIVE) -> int:
    try:
        commit, release = pinned(home)
        os.environ.update(MUSEUM_DATA_ROOT=str(live), MUSEUM_RELEASE=commit)
        os.environ.pop("MUSEUM_GH_TOKEN", None)
        sys.dont_write_bytecode = True
        sys.path.insert(0, str(release))
        sys.argv = ["museum", "serve"]
        note(home, f"starts {commit[:7]}")
        runpy.run_module("museum", run_name="__main__", alter_sys=True)
        return 0
    except SystemExit as end:
        if end.code:
            note(home, f"ended: {end.code}")
        return end.code if isinstance(end.code, int) else int(bool(end.code))
    except BaseException:
        note(home, f"failed: {traceback.format_exc()}")
        return 1


if __name__ == "__main__":
    raise SystemExit(launch())

from __future__ import annotations

import os
from pathlib import Path

CODE = Path(__file__).resolve().parent.parent
LIBRARY_DATA = Path("babel") / "data"


def root() -> Path:
    configured = os.environ.get("MUSEUM_DATA_ROOT")
    if not configured and (CODE / "RELEASE.json").exists():
        raise RuntimeError("This is a release copy without data. Start it through tools/launch_service.py.")
    return Path(configured or CODE).resolve()


def data() -> Path:
    return root() / "data" / "museum"


def rooms() -> Path:
    return root() / "data" / "rooms"


def archives() -> Path:
    return root() / "data" / "archives"


def library() -> Path:
    return Path(os.environ.get("MUSEUM_LIBRARY_DATA") or root().parent / "swarmholler-AA" / LIBRARY_DATA)


def page() -> Path:
    return Path(os.environ.get("MUSEUM_PAGE") or CODE / "museum" / "frontend" / "dist-live" / "index.html")


def atlas() -> Path:
    return Path(os.environ.get("MUSEUM_ATLAS") or CODE / "museum" / "atlas" / "dist-live" / "index.html")


def viewer() -> Path:
    return Path(os.environ.get("MUSEUM_VIEWER") or CODE / "museum" / "viewer" / "dist-live")

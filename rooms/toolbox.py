from __future__ import annotations

import hashlib
import os
import re
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path
from typing import NamedTuple

from rooms.home import Problem, data


class Tool(NamedTuple):
    version: str
    address: str
    sha256: str
    program: str


TOOLS = {
    "colmap": Tool(
        "4.2.1",
        "https://github.com/colmap/colmap/releases/download/4.2.1/colmap-x64-windows-nocuda.zip",
        "c493d88cb4a43f21afba42cb55bf786e5434a0420e73db0ba1454c5d8b3686ae",
        "bin/colmap.exe",
    ),
    "brush": Tool(
        "0.3.0",
        "https://github.com/ArthurBrussee/brush/releases/download/v0.3.0/brush-app-x86_64-pc-windows-msvc.zip",
        "b68e3e9cf052d51bf3ee30776fa5a364de7f2ba13b58443128ff797bb7bcfcd6",
        "brush_app.exe",
    ),
}


OLDEST_BLENDER = (5, 1)
INSTALLED_PROGRAMS = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"


def installed_blenders() -> list[tuple[tuple[int, ...], Path]]:
    if sys.platform != "win32":
        return []
    import winreg

    found = set()
    for root in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        try:
            programs = winreg.OpenKey(root, INSTALLED_PROGRAMS)
        except OSError:
            continue
        with programs:
            for index in range(winreg.QueryInfoKey(programs)[0]):
                try:
                    with winreg.OpenKey(programs, winreg.EnumKey(programs, index)) as entry:
                        if winreg.QueryValueEx(entry, "DisplayName")[0].lower() != "blender":
                            continue
                        version = winreg.QueryValueEx(entry, "DisplayVersion")[0]
                        place = Path(winreg.QueryValueEx(entry, "InstallLocation")[0]) / "blender.exe"
                except OSError:
                    continue
                if place.is_file():
                    found.add((tuple(int(part) for part in re.findall(r"\d+", version)), place))
    return sorted(found, reverse=True)


def blender(find=installed_blenders) -> tuple[tuple[int, ...], Path]:
    for version, place in find():
        if version >= OLDEST_BLENDER:
            return version, place
    raise Problem("Blender 5.1 or newer is not installed on this PC. Ask the owner: this project does not install a copy of its own.")


def folder(name: str) -> Path:
    return data() / "tools" / f"{name}-{TOOLS[name].version}"


def program(name: str) -> Path:
    if name == "blender":
        return blender()[1]
    path = folder(name) / TOOLS[name].program
    if not path.is_file():
        raise Problem(f"{name} {TOOLS[name].version} is not installed. Run: python -m rooms install")
    return path


def install(name: str, tool: Tool | None = None) -> str:
    tool = tool or TOOLS[name]
    target = data() / "tools" / f"{name}-{tool.version}"
    if (target / tool.program).is_file():
        return f"{name} {tool.version}: installed"
    target.parent.mkdir(parents=True, exist_ok=True)
    archive, staged = target.with_name(target.name + ".zip"), target.with_name(target.name + ".new")
    try:
        with urllib.request.urlopen(tool.address, timeout=60) as source, archive.open("wb") as stream:
            shutil.copyfileobj(source, stream, 1 << 20)
        with archive.open("rb") as stream:
            found = hashlib.file_digest(stream, "sha256").hexdigest()
        if found != tool.sha256:
            raise Problem(f"The download of {name} {tool.version} has the wrong checksum. Nothing was installed.")
        shutil.rmtree(staged, ignore_errors=True)
        with zipfile.ZipFile(archive) as content:
            content.extractall(staged)
        if not (staged / tool.program).is_file():
            raise Problem(f"{tool.program} is not in the download of {name} {tool.version}.")
        os.replace(staged, target)
    except OSError as error:
        raise Problem(f"{name} {tool.version} could not be installed: {error}") from None
    finally:
        archive.unlink(missing_ok=True)
        shutil.rmtree(staged, ignore_errors=True)
    return f"{name} {tool.version}: installed now"

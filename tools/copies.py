from __future__ import annotations

import argparse
import contextlib
import csv
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as sync

NOT_COPIED = {"automation", "locks", "logs", "tools"}
MADE_AGAIN = {"__pycache__", "node_modules"}
WITH_WORK = re.compile(r"data/(?:rooms|exhibitions)/[^/]+")
SET = re.compile(r"(?:rooms|exhibitions)/[a-z0-9][a-z0-9-]{0,80}")
DATABASE, EXPORT, LIST, MARK, READ_ME = "data/museum/museum.sqlite3", "catalogue.json", "MANIFEST.csv", "MUSEUM-COPY.json", "READ-ME.txt"
BESIDE_DATABASE = {DATABASE + end for end in ("", "-wal", "-shm", "-journal")}
COLUMNS = ("relative_path", "bytes", "sha256", "mtime_ns", "copied_utc", "checked_utc")
DUE_SECONDS, LATE_SECONDS, CHECK_SECONDS, SAVE_SECONDS = 23 * 3600, 2 * 86400, 7 * 86400, 60
FREE_BYTES = 20 * 1024 ** 3
BLOCK = 4 * 1024 * 1024
NAMED = 5
HOW = """This folder is a copy of the data of Swarmholler Museum.

data\\            the files as they are in the museum, with the same folders and names
catalogue.json   all records of the catalogue as text
MANIFEST.csv     the size and the SHA-256 of each file
kept\\<time>\\     files that changed or were deleted in the museum, as they were before that time
                 (not for a set that is approved: its old versions are cleared)

To get a file back, copy it. To get the full museum back, copy data\\ into the
folder of the museum while the site does not run. Do not start the museum in
this folder: it would change the copy.

tools\\copies.py in the museum writes here. Do not change files here by hand.
"""


def since(text: str) -> float:
    try:
        return time.time() - datetime.fromisoformat(text).timestamp()
    except (TypeError, ValueError):
        return float("inf")


def some(names: list[str]) -> str:
    return ", ".join(names[:NAMED]) + (f" and {len(names) - NAMED} more" if len(names) > NAMED else "")


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def same_disk(one: Path, other: Path) -> bool:
    return one.stat().st_dev == other.stat().st_dev


def close_to_others(folder: Path) -> None:
    person = sync.run(["whoami.exe", "/user", "/fo", "csv", "/nh"]).stdout.decode("ascii", "replace").strip().rsplit(",", 1)[1].strip('"')
    for rights in (["/reset"], ["/inheritance:r", "/grant:r", f"*{person}:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F"]):
        sync.run(["icacls.exe", str(folder), *rights])


def files_in(home: Path) -> tuple[dict[str, os.stat_result], list[str]]:
    def unreadable(problem: OSError) -> None:
        if not isinstance(problem, FileNotFoundError):
            raise problem

    found, links, data = {}, [], home / "data"
    for base, folders, names in os.walk(data, onerror=unreadable):
        here = Path(base)
        left_out = MADE_AGAIN | (NOT_COPIED if here == data else {"work"} if WITH_WORK.fullmatch(here.relative_to(home).as_posix()) else set())
        for name in [name for name in folders if name not in left_out] + names:
            path = here / name
            if path.is_symlink() or path.is_junction():
                links.append(path.relative_to(home).as_posix())
        folders[:] = [name for name in folders if name not in left_out and (here / name).relative_to(home).as_posix() not in links]
        for name in names:
            known = (here / name).relative_to(home).as_posix()
            if known not in BESIDE_DATABASE and known not in links:
                with contextlib.suppress(FileNotFoundError):
                    found[known] = (here / name).stat()
    return found, links


class Copy:
    def __init__(self, home: Path, folder: Path) -> None:
        self.home, self.folder = home, folder
        self.stamp = f"{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}"
        self.staged = folder / "incoming"
        self.copied = self.kept = self.checked = 0
        self.waiting: list[str] = []
        self.troubles: list[str] = []
        self.saved = time.monotonic()
        self.entries: dict[str, dict[str, str]] = {}
        with contextlib.suppress(FileNotFoundError), (folder / LIST).open(encoding="utf-8-sig", newline="") as stream:
            self.entries = {row["relative_path"]: row for row in csv.DictReader(stream)}

    def save(self) -> None:
        staged = self.folder / (LIST + ".new")
        with staged.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, COLUMNS)
            writer.writeheader()
            writer.writerows(self.entries[name] for name in sorted(self.entries))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(staged, self.folder / LIST)
        self.saved = time.monotonic()

    def set_aside(self, name: str) -> None:
        target = self.folder / "kept" / self.stamp / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(FileNotFoundError):
            os.rename(self.folder / name, target)
            self.kept += 1

    def put(self, name: str, sha256: str, mtime_ns: int) -> None:
        target, entry = self.folder / name, self.entries.get(name)
        size = self.staged.stat().st_size
        there = target.is_file() and (entry["sha256"] if entry and target.stat().st_size == int(entry["bytes"]) else digest(target))
        if there == sha256:
            self.staged.unlink()
            os.utime(target, ns=(mtime_ns, mtime_ns))
        else:
            if there:
                self.set_aside(name)
            target.parent.mkdir(parents=True, exist_ok=True)
            os.utime(self.staged, ns=(mtime_ns, mtime_ns))
            os.replace(self.staged, target)
            self.copied += 1
        self.entries[name] = dict(zip(COLUMNS, (name, str(size), sha256, str(mtime_ns), sync.now(), "")))
        if time.monotonic() - self.saved > SAVE_SECONDS:
            self.save()

    def bring(self, name: str) -> None:
        source, found = self.home / name, hashlib.sha256()
        try:
            before = source.stat()
            with source.open("rb") as here, self.staged.open("wb") as there:
                while block := here.read(BLOCK):
                    found.update(block)
                    there.write(block)
                there.flush()
                os.fsync(there.fileno())
            after = source.stat()
        except FileNotFoundError:
            return
        except PermissionError:
            self.waiting.append(name)
            return
        if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
            self.waiting.append(name)
            return
        self.put(name, found.hexdigest(), after.st_mtime_ns)

    def bring_catalogue(self) -> None:
        self.staged.unlink(missing_ok=True)
        with contextlib.closing(sqlite3.connect(self.home / DATABASE)) as here, contextlib.closing(sqlite3.connect(self.staged)) as there:
            here.backup(there)
            there.execute("PRAGMA journal_mode = DELETE")
            if there.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise sqlite3.DatabaseError("the integrity check failed")
            there.row_factory = sqlite3.Row
            tables = there.execute("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()
            value = {
                "version": there.execute("PRAGMA user_version").fetchone()[0],
                "tables": {row["name"]: row["sql"] for row in tables},
                "rows": {row["name"]: [dict(one) for one in there.execute(f'SELECT * FROM "{row["name"]}"')] for row in tables},
            }
        text = (json.dumps(value, indent=1, ensure_ascii=False, default=bytes.hex) + "\n").encode("utf-8")
        found, at = hashlib.sha256(text).hexdigest(), time.time_ns()
        if {DATABASE, EXPORT} <= self.entries.keys() and self.entries[EXPORT]["sha256"] == found and (self.folder / DATABASE).is_file():
            self.staged.unlink()
            return
        self.put(DATABASE, digest(self.staged), at)
        self.staged.write_bytes(text)
        self.put(EXPORT, found, at)

    def is_same(self, name: str, here: os.stat_result) -> bool:
        entry = self.entries.get(name)
        if not entry or (int(entry["bytes"]), int(entry["mtime_ns"])) != (here.st_size, here.st_mtime_ns):
            return False
        try:
            return (self.folder / name).stat().st_size == here.st_size
        except FileNotFoundError:
            return False

    def take_catalogue(self) -> None:
        try:
            self.bring_catalogue()
        except sqlite3.DatabaseError as problem:
            self.waiting.append(DATABASE)
            self.troubles.append(f"The catalogue could not be copied: {problem}. The last good copy stays")

    def source_of(self, name: str, entry: dict[str, str]) -> str | None:
        try:
            here = (self.home / name).stat()
            if (here.st_size, here.st_mtime_ns) != (int(entry["bytes"]), int(entry["mtime_ns"])):
                return None
            return digest(self.home / name)
        except (FileNotFoundError, PermissionError):
            return None

    def check(self) -> None:
        again, lost = [], []
        for name, entry in list(self.entries.items()):
            first, own = not entry["checked_utc"], name in (DATABASE, EXPORT)
            if since(entry["checked_utc"]) < CHECK_SECONDS:
                continue
            try:
                good = digest(self.folder / name) == entry["sha256"]
            except OSError:
                good = False
            here = None if own or good and first else self.source_of(name, entry)
            if here and here != entry["sha256"]:
                lost.append(name)
            elif good:
                entry["checked_utc"] = sync.now()
                self.checked += 1
            if not good:
                again.append(name)
                self.set_aside(name)
                self.entries.pop(name, None)
                if not own:
                    self.bring(name)
            if time.monotonic() - self.saved > SAVE_SECONDS:
                self.save()
        if {DATABASE, EXPORT} & set(again):
            self.take_catalogue()
        if again:
            self.troubles.append(f"Damaged copies, made again: {some(again)}. The disk of the copies can be faulty")
        if lost:
            self.troubles.append(f"Files of the museum that changed without a new date, so they can be damaged: {some(lost)}. The earlier version is in the folder of the copies")

    def run(self) -> str:
        if not (self.home / DATABASE).is_file():
            raise sync.Trouble("the catalogue is not in its place, so nothing was copied")
        files, links = files_in(self.home)
        new = [name for name, here in files.items() if not self.is_same(name, here)]
        if shutil.disk_usage(self.folder).free - sum(files[name].st_size for name in new) < FREE_BYTES:
            raise sync.Wait("the disk of the copies has less than 20 GB free")
        try:
            self.take_catalogue()
            for name in new:
                self.bring(name)
            for name in self.entries.keys() - files.keys() - {DATABASE, EXPORT}:
                self.set_aside(name)
                del self.entries[name]
            self.check()
        finally:
            self.staged.unlink(missing_ok=True)
            self.save()
        size = sum(int(entry["bytes"]) for entry in self.entries.values())
        said = f"{len(self.entries)} files, {size / 1e9:.1f} GB. Copied {self.copied}, kept {self.kept} old, checked {self.checked}"
        return said + (f". Links are not copied: {some(links)}" if links else "")


def start(folder: Path) -> str:
    home = sync.STATE.parent.parent
    mark = sync.read(folder / MARK)
    if mark and mark.get("of") != str(home):
        raise sync.Trouble(f"{folder} has the copy of a different museum. To go on with it, delete {MARK} there")
    if not mark and folder.exists() and any(folder.iterdir()) and not (folder / LIST).is_file():
        raise sync.Trouble(f"{folder} is not empty")
    folder.mkdir(parents=True, exist_ok=True)
    if same_disk(folder, home / "data"):
        raise sync.Trouble(f"{folder} is on the same disk as the museum")
    close_to_others(folder)
    (folder / READ_ME).write_text(HOW, encoding="utf-8")
    sync.write(folder / MARK, {"of": str(home), "sinceUTC": sync.now()})
    sync.write(sync.STATE / "copies.json", {"folder": str(folder), "sinceUTC": sync.now()})
    return f"The copies go to {folder}"


def clear(name: str) -> str:
    if not SET.fullmatch(name):
        raise sync.Trouble("give exhibitions/<set> or rooms/<room>")
    state = sync.read(sync.STATE / "copies.json")
    folder = Path(state.get("folder") or "")
    if not state.get("folder") or sync.read(folder / MARK).get("of") != str(sync.STATE.parent.parent):
        raise sync.Trouble("the disk or the folder of the copies is away")
    if state.get("told") or str(state.get("result", "")).startswith(("WAITS", "ERROR", "NEEDS")) or not state.get("completeUTC"):
        raise sync.Trouble("the last copy is not complete and good. Run --now first")
    size = files = 0
    for stamp in sorted((folder / "kept").glob("*")):
        old = stamp / "data" / name
        found = [path for path in old.rglob("*") if path.is_file()]
        size, files = size + sum(path.stat().st_size for path in found), files + len(found)
        if old.is_dir():
            shutil.rmtree(old)
        for place in (old.parent, stamp / "data", stamp):
            with contextlib.suppress(OSError):
                place.rmdir()
    said = f"Cleared {files} old files of {name}, {size / 1e9:.1f} GB"
    sync.log(f"Copies: {said}")
    return said


def step(state: dict, copy: list[Copy], all_again: bool) -> str:
    if not state.get("folder"):
        raise sync.Wait("no folder is set. Run tools\\copies.py --to <folder>")
    home, folder = sync.STATE.parent.parent, Path(state["folder"])
    mark = sync.read(folder / MARK)
    if not mark:
        raise sync.Wait("the disk or the folder of the copies is away")
    if mark.get("of") != str(home):
        raise sync.Trouble("the folder has the copy of a different museum")
    copy.append(Copy(home, folder))
    if all_again:
        for entry in copy[0].entries.values():
            entry["checked_utc"] = entry["checked_utc"] and "1970-01-01T00:00:00Z"
    return copy[0].run()


def once(asked: bool = False, all_again: bool = False) -> int:
    with sync.only_one("copies") as mine:
        if not mine:
            print("another run is active")
            return 0
        path, code, copy = sync.STATE / "copies.json", 0, []
        state = sync.read(path)
        if not asked and since(state.get("completeUTC")) < DUE_SECONDS:
            print("not due")
            return 0
        troubles = []
        try:
            result = step(state, copy, all_again)
            troubles = copy[0].troubles
            if copy[0].waiting:
                result = f"WAITS: {len(copy[0].waiting)} files were in use: {some(copy[0].waiting)}. {result}"
            else:
                state["completeUTC"] = sync.now()
        except sync.Wait as reason:
            result = f"WAITS: {reason}"
        except sync.Trouble as reason:
            result, troubles, code = f"NEEDS A LOOK: {reason}", [str(reason)], 1
        except Exception as problem:
            result, code = f"ERROR: {type(problem).__name__}: {str(problem)[:300]}", 1
            troubles = [result] if result == state.get("result") else []
        last = state.get("completeUTC") or state.setdefault("sinceUTC", sync.now())
        if since(last) > LATE_SECONDS:
            troubles.append(f"There is no complete copy since {last[:10]}. Run tools\\copies.py --status")
        new = [text for text in troubles if text not in state.get("told", [])]
        if new:
            sync.notice("copies", "The copy of the museum needs you\n" + "\n".join(new))
        if result != state.get("result"):
            sync.log(f"Copies: {'; '.join([result, *new])}")
        sync.write(path, state | {"checkedUTC": sync.now(), "result": result, "told": troubles})
        print("\n".join([result, *troubles]))
        return code


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Copy the data of the museum to a second disk, one time each day")
    parser.add_argument("--to", type=Path, metavar="FOLDER", help="set the folder for the copies, on a different disk")
    parser.add_argument("--now", action="store_true", help="copy now, also if it is not due")
    parser.add_argument("--check", action="store_true", help="copy now, and read each copy again")
    parser.add_argument("--clear", metavar="SET", help="delete the old versions of a set or a room that the owner approved")
    parser.add_argument("--status", action="store_true", help="show the result of the last run")
    options = parser.parse_args(arguments)
    if options.status:
        print(json.dumps(sync.read(sync.STATE / "copies.json"), indent=1, ensure_ascii=False))
        return 0
    if options.to or options.clear:
        try:
            with sync.only_one("copies") as mine:
                print((start(options.to.resolve()) if options.to else clear(options.clear)) if mine else "another run is active")
        except sync.Trouble as reason:
            print(reason)
            return 1
        return 0
    return once(options.now or options.check, options.check)


if __name__ == "__main__":
    if sys.stdout is not None:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    raise SystemExit(main())

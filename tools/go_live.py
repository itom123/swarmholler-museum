from __future__ import annotations

import argparse
import contextlib
import hashlib
import io
import json
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as sync
import issues
import launch_service as launcher

HOME = launcher.HOME
TASK = "Swarmholler Museum - site"
ADDRESS = "http://127.0.0.1:8760"
PARTS = ("museum", "requirements.txt")
PAGE = Path("museum") / "frontend"
DATABASE = Path("data") / "museum" / "museum.sqlite3"
NPM = sync.program("npm.cmd", r"C:\Program Files\nodejs\npm.cmd")
FEW_CORES = {"GOMAXPROCS": "4", "RAYON_NUM_THREADS": "4", "UV_THREADPOOL_SIZE": "4"}
LOOK_BACK = 20
KEEP_RELEASES, KEEP_BACKUPS = 3, 10
IDLE_SECONDS, STOP_SECONDS, START_SECONDS = 60, 20, 60
SHOWN = 1500


class Failure(Exception):
    pass


def parts_of(commit: str) -> str:
    return hashlib.sha256("".join(sync.git("rev-parse", f"{commit}:{part}") for part in PARTS).encode()).hexdigest()


def has_parts(commit: str) -> bool:
    return bool(sync.git("ls-tree", "--name-only", commit, "--", "museum"))


def newest() -> str | None:
    for commit in sync.git("rev-list", "--first-parent", f"--max-count={LOOK_BACK}", f"refs/remotes/origin/{sync.MAIN}").split():
        if not has_parts(commit):
            return None
        if sync.ci_state(commit) == "success":
            return commit
    return None


def pin() -> str:
    return launcher.commit_in(HOME / "pin.json")


def release_of(commit: str) -> Path:
    return HOME / "releases" / commit


def is_ready(commit: str) -> bool:
    return bool(commit) and launcher.commit_in(release_of(commit) / launcher.MARKER) == commit


def npm(folder: Path, *args: str) -> None:
    done = subprocess.run(
        [NPM, *args], cwd=folder, env=sync.clean_environment() | FEW_CORES, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        timeout=600, creationflags=sync.NO_WINDOW,
    )
    if done.returncode:
        raise Failure(f"npm {args[0]} failed:\n{done.stdout.decode('utf-8', 'replace')[-SHOWN:]}")


def build(commit: str) -> None:
    folder = release_of(commit)
    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(sync.raw("archive", "--format=tar", commit, "--", *PARTS))) as packed:
        packed.extractall(folder, filter="data")
    for part in sorted(path.parent for path in (folder / "museum").glob("*/package.json")):
        npm(part, "ci", "--ignore-scripts", "--no-audit", "--no-fund")
        npm(part, "run", "build:live")
        shutil.rmtree(part / "node_modules")
        if not any((part / "dist-live").glob("*")):
            raise Failure(f"the build of {part.name} made nothing")
    if not (folder / PAGE / "dist-live" / "index.html").is_file():
        raise Failure("the build made no page")
    sync.write(folder / launcher.MARKER, {"commit": commit, "builtUTC": sync.now()})


def install_packages(commit: str) -> None:
    listed = (release_of(commit) / "requirements.txt").read_bytes()
    known = HOME / "packages.json"
    mark = hashlib.sha256(listed.replace(b"\r\n", b"\n")).hexdigest()
    if sync.read(known).get("mark") == mark:
        return
    python = Path(sys.executable).with_name("python.exe")
    sync.run([str(python), "-I", "-m", "pip", "install", "--disable-pip-version-check", "--quiet", "-r", str(release_of(commit) / "requirements.txt")], seconds=900)
    sync.write(known, {"mark": mark})


def back_up() -> None:
    source = launcher.LIVE / DATABASE
    if not source.is_file():
        return
    folder = source.parent / "backups"
    folder.mkdir(exist_ok=True)
    target = folder / f"{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.sqlite3"
    with contextlib.closing(sqlite3.connect(source)) as here, contextlib.closing(sqlite3.connect(target)) as there:
        here.backup(there)
    for old in sorted(folder.glob("*.sqlite3"))[:-KEEP_BACKUPS]:
        old.unlink()


def task(verb: str) -> bool:
    return sync.run(["schtasks.exe", verb, "/TN", TASK], ok=(0, 1)).returncode == 0


def fetch(path: str) -> bytes | None:
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(ADDRESS + path, timeout=5) as answer:
            return answer.read()
    except OSError:
        return None


def health() -> dict:
    with contextlib.suppress(ValueError, TypeError):
        value = json.loads(fetch("/api/v1/health") or b"{}")
        return value if isinstance(value, dict) else {}
    return {}


def until(check, seconds: float) -> bool:
    end = time.monotonic() + seconds
    while not check():
        if time.monotonic() > end:
            return False
        time.sleep(0.5)
    return True


def restart(commit: str) -> None:
    until(lambda: not health().get("changing"), IDLE_SECONDS)
    sync.write(HOME / "pin.json", {"commit": commit, "sinceUTC": sync.now()})
    task("/End")
    until(lambda: not health(), STOP_SECONDS)
    install_packages(commit)
    if not task("/Run"):
        raise Failure(f"the task {TASK} did not start")
    if not until(lambda: health().get("release") == commit, START_SECONDS):
        raise Failure(f"the site did not answer within {START_SECONDS} seconds")
    if not (fetch("/") or b"").lstrip().startswith(b"<!doctype html>") or fetch("/api/v1/state") is None:
        raise Failure("the site answers, but its page or its catalogue does not open")


def switch(commit: str) -> str:
    old = pin()
    back_up()
    try:
        restart(commit)
    except (Failure, RuntimeError, subprocess.SubprocessError, OSError) as problem:
        if not is_ready(old) or old == commit:
            raise Failure(f"{problem}. There is no earlier release") from problem
        try:
            restart(old)
        except (Failure, RuntimeError, subprocess.SubprocessError, OSError) as worse:
            raise Failure(f"{problem}. The earlier release {old[:7]} did not start: {worse}") from problem
        raise Failure(f"{problem}. The earlier release {old[:7]} runs again") from problem
    return f"Took {commit[:7]} live"


def tidy() -> None:
    kept = {pin()}
    for folder in sorted((path for path in (HOME / "releases").glob("*") if path.is_dir()), key=lambda path: path.stat().st_mtime, reverse=True):
        if len(kept) < KEEP_RELEASES:
            kept.add(folder.name)
        elif folder.name not in kept:
            shutil.rmtree(folder, ignore_errors=True)


def step(state: dict) -> str:
    if not task("/Query"):
        raise sync.Wait(f"the task {TASK} is not installed. Run ops\\windows\\install-tasks.ps1")
    here, commit = pin(), newest()
    if not commit or commit == state.get("failed"):
        if not is_ready(here):
            raise sync.Wait("there is no version that passed the tests" if not commit else f"{commit[:7]} failed before")
        commit = here
    if is_ready(here) and (commit == here or parts_of(commit) == parts_of(here)):
        if health().get("release") == here:
            return f"Current: {here[:7]}"
        restart(here)
        return f"Started {here[:7]} again"
    try:
        build(commit)
        said = switch(commit)
    except (Failure, RuntimeError, subprocess.SubprocessError) as problem:
        state["failed"] = commit
        raise Failure(f"{commit[:7]}: {problem}") from problem
    state.pop("failed", None)
    tidy()
    return said


def report(problem: str) -> None:
    title = "The site does not go live"
    body = (
        f"{title}. A version passed CI, but `tools/go_live.py` did not take it live.\n\nThe details are in the log on the computer.\n\n"
        "Find what stops the build or the start of `museum/` on Windows while CI passes. Correct the cause and add a test. "
        "If the code is not the cause, change nothing and say so."
    )
    try:
        filed = issues.new_issue(title, body, "bug", True)
    except (RuntimeError, SystemExit, subprocess.SubprocessError) as reason:
        filed = f"no issue was made: {reason}"
    sync.notice("go-live", f"The museum's site did not go live\n{problem[:300]}\n{filed}")


def once() -> int:
    with sync.only_one("go-live") as mine:
        if not mine:
            print("another run is active")
            return 0
        path, code = sync.STATE / "go-live.json", 0
        before = sync.read(path)
        state = {"failed": before["failed"]} if before.get("failed") else {}
        try:
            result = step(state)
        except sync.Wait as reason:
            result = f"WAITS: {reason}"
        except Exception as problem:
            result, code = f"ERROR: {type(problem).__name__}: {problem}", 1
        if result != before.get("result"):
            sync.log(f"Going live: {result}")
            if result.startswith("ERROR: Failure"):
                report(result.removeprefix("ERROR: Failure: "))
        sync.write(path, {"checkedUTC": sync.now(), "result": result, **state})
        print(result)
        return code


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Take the newest tested version of the site live, and go back if it does not start")
    parser.add_argument("--status", action="store_true", help="show the result of the last run")
    parser.add_argument("--again", action="store_true", help="try a version again that failed before")
    options = parser.parse_args(arguments)
    path = sync.STATE / "go-live.json"
    if options.status:
        print(json.dumps(sync.read(path) | {"pin": pin(), "health": health()}, indent=1, ensure_ascii=False))
        return 0
    if options.again:
        sync.write(path, {key: value for key, value in sync.read(path).items() if key != "failed"})
    return once()


if __name__ == "__main__":
    if sys.stdout is not None:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    raise SystemExit(main())

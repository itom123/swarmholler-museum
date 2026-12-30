from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import guard

ROOT = guard.ROOT
OWNER = "itom123"
REPO = f"{OWNER}/swarmholler-museum"
ORIGIN = f"https://github.com/{REPO}.git"
LIVE, MAIN = "live", "main"
CHECK = "ci"
LOGIN_NAME = "MUSEUM_GH_TOKEN"
STATE = Path(os.environ.get("MUSEUM_DATA_ROOT") or ROOT).resolve() / "data" / "automation"

QUIET_SECONDS = 60
MAX_CHANGES = 300
PROMOTE_DEPTH = 20
NOTICE_AFTER = 3
CI_OVERDUE_SECONDS = 3600
LOG_BYTES = 512 * 1024
ACTIVE = ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-apply", "rebase-merge", "sequencer", "BISECT_START", "index.lock")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class Wait(Exception):
    pass


class Trouble(Exception):
    pass


def program(name: str, usual: str) -> str:
    return shutil.which(name) or usual


GIT = program("git", r"C:\Program Files\Git\cmd\git.exe")
GH = program("gh", r"C:\Program Files\GitHub CLI\gh.exe")


def clean_environment() -> dict[str, str]:
    kept = {key: value for key, value in os.environ.items() if not key.upper().startswith(("GIT_", "GH_", "GITHUB_")) and not key.upper().endswith("_GH_TOKEN")}
    return kept | {"GIT_TERMINAL_PROMPT": "0", "GH_PROMPT_DISABLED": "1", "GH_HOST": "github.com", "PYTHONIOENCODING": "utf-8"}


def login() -> dict[str, str]:
    token = os.environ.get(LOGIN_NAME) or ""
    if not token and sys.platform == "win32":
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
                token = str(winreg.QueryValueEx(key, LOGIN_NAME)[0])
        except OSError:
            pass
    return {"GH_TOKEN": token} if token else {}


def run(
    command: list[str], cwd: Path | None = None, extra: dict[str, str] | None = None, given: bytes = b"", seconds: int = 120, ok: tuple[int, ...] = (0,),
) -> subprocess.CompletedProcess[bytes]:
    done = subprocess.run(
        command, cwd=cwd or ROOT, env=clean_environment() | login() | (extra or {}), input=given, capture_output=True, timeout=seconds, creationflags=NO_WINDOW,
    )
    if done.returncode not in ok:
        said = (done.stderr or done.stdout).decode("utf-8", "replace").strip().splitlines()
        verb = next((word for word in command[1:] if word.isalpha() or word in ("read-tree", "merge-tree", "commit-tree", "ls-remote")), "")
        raise RuntimeError(f"{Path(command[0]).stem} {verb} ended with {done.returncode}: {said[-1][:300] if said else 'no message'}")
    return done


def git_command(*args: str) -> list[str]:
    helper = f'credential.helper=!"{Path(GH).as_posix()}" auth git-credential'
    return [GIT, "-c", "core.hooksPath=NUL", "-c", "credential.helper=", "-c", helper, "-c", "push.followTags=false", *args]


def raw(*args: str, **options: Any) -> bytes:
    return run(git_command(*args), **options).stdout


def git(*args: str, **options: Any) -> str:
    return raw(*args, **options).decode("utf-8", "replace").strip()


def gh(*args: str, given: str = "", seconds: int = 60) -> str:
    return run([GH, *args], given=given.encode("utf-8"), seconds=seconds).stdout.decode("utf-8", "replace").strip()


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(text: str) -> None:
    STATE.mkdir(parents=True, exist_ok=True)
    path = STATE / "automation.log"
    if path.exists() and path.stat().st_size > LOG_BYTES:
        os.replace(path, STATE / "automation.old.log")
    with path.open("a", encoding="utf-8") as stream:
        stream.write(f"{now()} {text}\n")


def read(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def write(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = path.with_name(path.name + ".new")
    staged.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(staged, path)


def notice(key: str, text: str) -> None:
    write(STATE / "notices" / f"{hashlib.sha256(key.encode()).hexdigest()[:16]}.json", {"text": text, "createdUTC": now()})


@contextmanager
def only_one(name: str) -> Iterator[bool]:
    import msvcrt

    STATE.mkdir(parents=True, exist_ok=True)
    with (STATE / f"{name}.lock").open("a+b") as stream:
        stream.seek(0)
        try:
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            yield False
            return
        try:
            yield True
        finally:
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)


def head() -> str:
    return git("rev-parse", "HEAD")


def tip(branch: str) -> str:
    return git("rev-parse", "--verify", f"refs/remotes/origin/{branch}")


def on_github(branch: str) -> str:
    return (git("ls-remote", "origin", f"refs/heads/{branch}").split() or [""])[0]


def is_ancestor(older: str, newer: str) -> bool:
    return run(git_command("merge-base", "--is-ancestor", older, newer), ok=(0, 1)).returncode == 0


def check_place() -> None:
    addresses = [git("remote", "get-url", "--all", "origin"), git("remote", "get-url", "--push", "--all", "origin")]
    if addresses != [ORIGIN, ORIGIN]:
        raise Trouble("origin has a different address")
    branch = git("branch", "--show-current")
    if branch != LIVE:
        raise Trouble(f"this folder is on the branch {branch or 'none'}, not on {LIVE}")
    active = next((name for name in ACTIVE if (ROOT / ".git" / name).exists()), None)
    if active:
        raise Wait(f"a git operation is active ({active})")
    if gh("api", "user", "--jq", ".login") != OWNER:
        raise Trouble("a different GitHub account is signed in")


def look() -> tuple[str, list[str], list[str]] | None:
    entries = [entry for entry in raw("status", "--porcelain=v1", "-z", "-uall", "--no-renames").decode("utf-8", "replace").split("\0") if entry]
    if not entries:
        return None
    known = {entry[3:]: not entry.startswith("??") for entry in entries}
    refused = {path: reason for path in known if (reason := guard.path_reason(path))}
    with tempfile.TemporaryDirectory(prefix="index-", dir=STATE, ignore_cleanup_errors=True) as folder:
        extra = {"GIT_INDEX_FILE": str(Path(folder) / "index")}
        git("read-tree", "HEAD", extra=extra)
        names = "\0".join(path for path in known if path not in refused)
        if names:
            git("--literal-pathspecs", "add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul", extra=extra, given=names.encode("utf-8"))
        changed = guard.changes(raw("diff-index", "--cached", "--raw", "-z", "--no-renames", "HEAD", extra=extra))
        found = {change.path: reason for change in changed if (reason := guard.refusal(change, lambda blob: raw("cat-file", "blob", blob)))}
        tracked = [f"{path} ({reason})" for path, reason in (refused | found).items() if known.get(path)]
        if tracked:
            raise Trouble("a published file was changed and must not be public: " + "; ".join(tracked[:6]))
        if found:
            git("update-index", "--force-remove", "-z", "--stdin", extra=extra, given="\0".join(found).encode("utf-8"))
        saved = [name for name in raw("diff-index", "--cached", "--name-only", "-z", "HEAD", extra=extra).decode("utf-8", "replace").split("\0") if name]
        if len(saved) > MAX_CHANGES:
            raise Trouble(f"{len(saved)} files changed at the same time, the limit is {MAX_CHANGES}")
        return git("write-tree", extra=extra), saved, [f"{path} ({reason})" for path, reason in (refused | found).items()]


def save_edits(left_out: list[str]) -> str | None:
    first, before = look(), head()
    if first is None:
        return None
    left_out += first[2]
    if not first[1]:
        return None
    time.sleep(QUIET_SECONDS)
    second = look()
    if second is None or second[0] != first[0] or head() != before:
        raise Wait(f"files are still being edited ({len(first[1])} changed)")
    git("read-tree", first[0])
    git("commit", "-q", "-m", f"Save the live folder, {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC")
    if git("rev-parse", "HEAD^") != before or git("rev-parse", "HEAD^{tree}") != first[0]:
        raise RuntimeError("the commit is not the tree that was checked")
    return head()


def fetch() -> None:
    git("fetch", "--no-tags", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*")


def ci_state(sha: str) -> str:
    answer = json.loads(gh("api", f"repos/{REPO}/commits/{sha}/check-runs?check_name={CHECK}&per_page=50"))
    runs = [row for row in answer["check_runs"] if row["app"]["slug"] == "github-actions"]
    if any(row["conclusion"] == "success" for row in runs):
        return "success"
    return "failure" if runs and all(row["status"] == "completed" for row in runs) else "pending"


def overdue(sha: str) -> bool:
    return time.time() - int(git("show", "-s", "--format=%ct", sha)) > CI_OVERDUE_SECONDS


def take_main() -> str | None:
    here, main = head(), tip(MAIN)
    if is_ancestor(main, here):
        return None
    state = ci_state(main)
    if state == "failure":
        raise Trouble(f"CI failed on main {main[:7]}, so this folder does not take it")
    if state == "pending":
        raise (Trouble if overdue(main) else Wait)(f"main {main[:7]} has no CI result yet")
    target = main
    if not is_ancestor(here, main):
        merged = run(git_command("merge-tree", "--write-tree", "--name-only", "--no-messages", here, main), ok=(0, 1))
        lines = merged.stdout.decode("utf-8", "replace").splitlines()
        if merged.returncode:
            raise Trouble(f"main {main[:7]} conflicts with edits in this folder: {', '.join(lines[1:6])}")
        target = git("commit-tree", lines[0], "-p", here, "-p", main, "-m", f"Take main {main[:7]} into the live folder")
    try:
        git("merge", "--ff-only", "-q", target)
    except RuntimeError as problem:
        raise Wait(f"main {main[:7]} waits for unsaved edits in this folder: {problem}") from None
    return main


def push_live() -> list[str]:
    here, there, done = head(), on_github(LIVE), []
    if here == there:
        return []
    if there and not is_ancestor(there, here):
        kept = f"kept/{LIVE}-{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}"
        git("push", "origin", f"{there}:refs/heads/{kept}")
        done.append(f"kept unknown commits of {LIVE} in {kept}")
    git("push", f"--force-with-lease=refs/heads/{LIVE}:{there}", "origin", f"{here}:refs/heads/{LIVE}")
    if on_github(LIVE) != here:
        raise RuntimeError(f"GitHub does not have {here[:7]} on {LIVE}")
    return [*done, f"pushed {here[:7]} to {LIVE}"]


def promote() -> str | None:
    here, main = head(), tip(MAIN)
    if here == main or not is_ancestor(main, here):
        return None
    waiting = git("rev-list", "--first-parent", f"--max-count={PROMOTE_DEPTH}", f"{main}..{here}").split()
    for sha in waiting:
        if not is_ancestor(main, sha):
            continue
        state = ci_state(sha)
        if state == "success":
            git("push", "origin", f"{sha}:refs/heads/{MAIN}")
            if on_github(MAIN) != sha:
                raise RuntimeError(f"GitHub does not have {sha[:7]} on {MAIN}")
            return sha
        if state == "failure" and sha == here:
            raise Trouble(f"CI failed on {sha[:7]} from this folder, main stays at {main[:7]}")
    raise (Trouble if overdue(waiting[-1]) else Wait)(f"CI has no result yet for {here[:7]}")


def sync() -> tuple[str, list[str]]:
    done, waits, troubles, left_out = [], [], [], []

    def step(action: Callable[[], Any], text: str = "") -> None:
        try:
            result = action()
        except Wait as reason:
            waits.append(f"WAITS: {reason}")
        except Trouble as reason:
            troubles.append(str(reason))
        else:
            if result:
                done.extend(result if isinstance(result, list) else [f"{text} {result[:7]}"])

    check_place()
    step(lambda: save_edits(left_out), "saved")
    troubles += [f"not published, move it to data or delete it: {item}" for item in left_out]
    fetch()
    step(take_main, "took main")
    step(push_live)
    step(promote, "main is now")
    return "; ".join(done + waits + [f"NEEDS A LOOK: {item}" for item in troubles]) or "Current", troubles


def count(before: Any, troubles: list[str]) -> tuple[dict[str, int], list[str]]:
    old = before if isinstance(before, dict) else {}
    counts = {trouble: int(old.get(trouble) or 0) + 1 for trouble in troubles}
    return counts, [trouble for trouble, times in counts.items() if times == NOTICE_AFTER]


def once() -> int:
    with only_one("sync") as mine:
        if not mine:
            print("another run is active")
            return 0
        path, code = STATE / "sync.json", 0
        before = read(path)
        try:
            result, troubles = sync()
        except Wait as reason:
            result, troubles = f"WAITS: {reason}", []
        except Trouble as reason:
            result, troubles = f"NEEDS A LOOK: {reason}", [str(reason)]
        except Exception as problem:
            result, code = f"ERROR: {type(problem).__name__}: {str(problem)[:300]}", 1
            troubles = [result]
        counts, due = count(before.get("troubles"), troubles)
        write(path, {"checkedUTC": now(), "result": result, "troubles": counts})
        if result != before.get("result"):
            log(f"Sync: {result}")
        if due:
            notice(due[0], "The museum's sync needs you\n" + "\n".join(due))
        print(result)
        return code


def check_login() -> int:
    try:
        if not login():
            raise RuntimeError(f"{LOGIN_NAME} is not set")
        if gh("api", "user", "--jq", ".login") != OWNER:
            raise RuntimeError("a different GitHub account is signed in")
        git("push", "--dry-run", "origin", "HEAD:refs/heads/login-check")
    except Exception as problem:
        log(f"Login check: FAILED: {str(problem)[:300]}")
        return 1
    log("Login check: passed")
    return 0


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Publish the edits in this folder, and take in what was tested on GitHub")
    parser.add_argument("--status", action="store_true", help="show the result of the last run")
    parser.add_argument("--check-login", action="store_true", help="for the installer: test the GitHub login without a signed-in user")
    options = parser.parse_args(arguments)
    if options.status:
        print(json.dumps(read(STATE / "sync.json"), indent=1, ensure_ascii=False))
        return 0
    return check_login() if options.check_login else once()


if __name__ == "__main__":
    if sys.stdout is not None:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    raise SystemExit(main())

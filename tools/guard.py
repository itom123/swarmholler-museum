from __future__ import annotations

import argparse
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parent.parent
ROOT_FILES = {".gitattributes", ".gitignore", "AGENTS.md", "CLAUDE.md", "README.md", "requirements.txt"}
PLACES = {
    ".claude/skills": (".md",),
    ".github": (".yml",),
    "docs": (".md",),
    "museum": (".py", ".sql"),
    "museum/atlas/src": (".css", ".ts"),
    "museum/frontend/src": (".css", ".ts", ".tsx"),
    "museum/viewer/src": (".ts",),
    "ops": (".ps1",),
    "rooms": (".py",),
    "tools": (".py",),
}
ATLAS, FRONTEND, VIEWER = "museum/atlas/", "museum/frontend/", "museum/viewer/"
NAMED = {
    "tools/hooks/pre-push",
    *(FRONTEND + name for name in (
        "index.html", "library-design.json", "package-lock.json", "package.json", "tsconfig.json", "vite.config.ts",
        "src/components/liquid-glass.LICENSE", "src/favicon.svg",
    )),
    *(ATLAS + name for name in ("index.html", "package-lock.json", "package.json", "tsconfig.json", "vite.config.ts")),
    *(VIEWER + name for name in ("package-lock.json", "package.json", "tsconfig.json", "vite.config.ts")),
}
MAX_BYTES = 1024 * 1024
ORDINARY = {"100644", "100755"}
GONE = "0" * 40

NAME = re.compile(r"[A-Za-z0-9_./ -]+")
PACKED = re.compile(r"[A-Za-z0-9+/]{3000,}")
SECRETS = {
    "private key": re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"),
    "GitHub login": re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"),
    "API key": re.compile(r"\b(?:sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[A-Za-z0-9_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,})"),
    "login in a web request": re.compile(r"(?i)authorization\s*:\s*bearer\s+[A-Za-z0-9._~+/-]{16,}"),
    "folder of a Windows user": re.compile(r"(?i)\b[a-z]:[\\/]+users[\\/]+(?!public\b)\w"),
}
EMAIL = re.compile(r"\b(?!noreply@)[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b")


class Change(NamedTuple):
    mode: str
    blob: str
    path: str


def git(*args: str, cwd: Path = ROOT) -> bytes:
    return subprocess.run(
        ["git", *args], cwd=cwd, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ).stdout


def path_reason(path: str) -> str | None:
    if not NAME.fullmatch(path):
        return "the name has unusual characters"
    if path in ROOT_FILES or path in NAMED or re.fullmatch(r"test_\w+\.py", path):
        return None
    place = max((place for place in PLACES if path.startswith(place + "/")), key=len, default=None)
    if not place or place == "museum" and path.startswith((ATLAS, FRONTEND, VIEWER)):
        return "this place is private"
    return None if path.endswith(PLACES[place]) else f"only {', '.join(PLACES[place])} files are public in {place}"


def private_reason(text: str) -> str | None:
    found = next((name for name, pattern in SECRETS.items() if pattern.search(text)), None)
    return found or ("email address" if EMAIL.search(text) else None)


def content_reason(blob: bytes) -> str | None:
    if len(blob) > MAX_BYTES:
        return "larger than 1 MB"
    try:
        text = blob.decode("utf-8")
    except UnicodeDecodeError:
        return "not text"
    if "\0" in text:
        return "not text"
    if PACKED.search(text):
        return "packed data in the text, such as a picture"
    reason = private_reason(text)
    return f"it contains: {reason}" if reason else None


def refusal(change: Change, read: Callable[[str], bytes]) -> str | None:
    if change.mode not in ORDINARY:
        return "a link or a repository, not a file"
    return path_reason(change.path) or content_reason(read(change.blob))


def changes(raw: bytes) -> list[Change]:
    found, parts = [], raw.decode("utf-8", "replace").split("\0")
    for head, path in zip(parts[::2], parts[1::2]):
        _, mode, _, blob, status = head.split()
        if status != "D":
            found.append(Change(mode, blob, path))
    return found


def tree(ref: str, cwd: Path = ROOT) -> list[Change]:
    found = []
    for entry in git("ls-tree", "-r", "-z", "--full-tree", ref, cwd=cwd).decode("utf-8", "replace").split("\0"):
        if entry:
            head, path = entry.split("\t", 1)
            mode, _, blob = head.split()
            found.append(Change(mode, blob, path))
    return found


def problems(found: list[Change], cwd: Path = ROOT) -> list[str]:
    reasons = {change: refusal(change, lambda blob: git("cat-file", "blob", blob, cwd=cwd)) for change in dict.fromkeys(found)}
    return [f"{change.path}: {reason}" for change, reason in reasons.items() if reason]


def pushed(lines: str, cwd: Path = ROOT) -> list[str]:
    found, said = [], []
    for line in lines.splitlines():
        sha = line.split()[1]
        if sha == GONE:
            continue
        for commit in git("rev-list", sha, "--not", "--remotes=origin", cwd=cwd).decode().split():
            found += changes(git("diff-tree", "-r", "-m", "--root", "--no-commit-id", "--no-renames", "-z", commit, cwd=cwd))
            reason = private_reason(git("show", "-s", "--format=%B", commit, cwd=cwd).decode("utf-8", "replace"))
            if reason:
                said.append(f"message of {commit[:7]}: it contains: {reason}")
    return problems(found, cwd) + said


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refuse files that must not be public")
    what = parser.add_mutually_exclusive_group(required=True)
    what.add_argument("--tree", metavar="COMMIT", help="check each file of a commit")
    what.add_argument("--push", action="store_true", help="check the commits that git names on standard input before a push")
    options = parser.parse_args(arguments)
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    refused = pushed(sys.stdin.read()) if options.push else problems(tree(options.tree))
    if refused:
        print("NOT PUBLIC. docs/AUTOMATION.md has the rules.\n" + "\n".join(refused), file=sys.stderr if options.push else sys.stdout)
    return int(bool(refused))


if __name__ == "__main__":
    raise SystemExit(main())

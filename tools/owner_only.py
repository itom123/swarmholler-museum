from __future__ import annotations

import argparse
import fnmatch
import os
import re
import subprocess
from pathlib import Path

OWNER_ONLY = (
    ".github/*", ".claude/*", ".gitignore", ".gitattributes", "AGENTS.md", "CLAUDE.md", "ops/*", "tools/*", "requirements.txt",
    "museum/schema.sql", "museum/frontend/package.json", "museum/frontend/package-lock.json", "museum/frontend/vite.config.ts",
    "test_guard.py", "test_auto_sync.py", "test_issues.py", "test_owner_only.py", "test_go_live.py",
)
TABLES = re.compile(r"(?i)\b(?:create|alter|drop)\s+(?:virtual\s+)?(?:table|index|trigger|view)\b")
TESTS = "test_*.py"


def git(*args: str, cwd: Path | None = None) -> str:
    return subprocess.run(["git", *args], cwd=cwd, check=True, stdout=subprocess.PIPE).stdout.decode("utf-8", "replace")


def changes_tables(start: str, head: str, name: str, cwd: Path | None) -> bool:
    if not name.endswith(".py") or fnmatch.fnmatchcase(name, TESTS):
        return False
    lines = git("diff", "--unified=0", "--no-renames", start, head, "--", name, cwd=cwd).splitlines()
    return any(TABLES.search(line) for line in lines if line.startswith(("+", "-")))


def sensitive(base: str, head: str, cwd: Path | None = None) -> list[str]:
    start = git("merge-base", base, head, cwd=cwd).strip()
    names = git("diff", "--name-only", "-z", "--no-renames", start, head, cwd=cwd).split("\0")
    found = [name for name in names if any(fnmatch.fnmatchcase(name, pattern) for pattern in OWNER_ONLY)]
    return found + [name for name in names if name not in found and changes_tables(start, head, name, cwd)]


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="List the changes that need an approval")
    parser.add_argument("base")
    parser.add_argument("head")
    parser.add_argument("--report", type=Path, help="write the list as Markdown to this file")
    options = parser.parse_args(arguments)
    found = sensitive(options.base, options.head)
    print("\n".join(found) or "nothing needs an approval")
    if options.report:
        safe = ("".join(letter if letter.isalnum() or letter in "_./() -" else "?" for letter in name) for name in found[:50])
        options.report.write_text("".join(f"- `{name}`\n" for name in safe), encoding="utf-8")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            output.write(f"hold={'true' if found else 'false'}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

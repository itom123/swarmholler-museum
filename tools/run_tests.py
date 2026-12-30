from __future__ import annotations

import argparse
import ast
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SLOW = ("GoingLive", "Measuring", "Publishing", "Taking")


def units() -> list[str]:
    found = []
    for path in sorted(ROOT.glob("test_*.py")):
        for node in ast.parse(path.read_text(encoding="utf-8")).body:
            tests = [item.name for item in getattr(node, "body", []) if isinstance(item, ast.FunctionDef) and item.name.startswith("test")]
            if isinstance(node, ast.ClassDef) and tests:
                name = f"{path.stem}.{node.name}"
                found += [f"{name}.{test}" for test in tests] if node.name in SLOW else [name]
    return sorted(found, key=lambda name: name.split(".")[1] not in SLOW)


def written() -> set[str]:
    state = subprocess.run(
        ["git", "status", "--porcelain=v1", "-z", "--ignored", "-uall", "--no-renames"], cwd=ROOT, stdout=subprocess.PIPE, check=True,
    ).stdout.decode("utf-8", "replace")
    return {entry for entry in state.split("\0") if entry and not entry[3:].startswith((".venv/", "data/", "node_modules/"))}


def run(name: str) -> tuple[str, int, float, str]:
    start = time.monotonic()
    done = subprocess.run([sys.executable, "-B", "-m", "unittest", name], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    return name, done.returncode, time.monotonic() - start, done.stdout.decode("utf-8", "replace")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run all tests, some at the same time")
    parser.add_argument("--processes", type=int, default=min(6, os.cpu_count() or 2))
    options = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    before, failed, names = written(), 0, units()
    with ThreadPoolExecutor(options.processes) as pool:
        for name, code, seconds, output in pool.map(run, names):
            print(f"{'FAILED' if code else 'ok':6} {seconds:5.1f} s  {name}")
            if code:
                failed += 1
                print(output)
    left = sorted(written() - before)
    if left:
        print("The tests wrote into the repository: " + ", ".join(left[:20]))
    print(f"{len(names)} parts, {failed} failed")
    return int(bool(failed or left))


if __name__ == "__main__":
    raise SystemExit(main())

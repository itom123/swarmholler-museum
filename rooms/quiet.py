from __future__ import annotations

import contextlib
import ctypes
import os
import subprocess
import sys
import time
from collections.abc import Iterator
from pathlib import Path

from rooms.home import Problem, data

NO_WINDOW = 0x08000000
BELOW_NORMAL = 0x4000
THREADS = max(1, min(12, (os.cpu_count() or 2) // 2))
SPARE_GPU_MB = 1500


def settle() -> None:
    if sys.platform != "win32":
        return
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    process = ctypes.c_void_p(kernel.GetCurrentProcess())
    count = os.cpu_count() or 1
    kernel.SetPriorityClass(process, BELOW_NORMAL)
    kernel.SetProcessAffinityMask(process, ctypes.c_size_t(((1 << THREADS) - 1) << (count - THREADS)))


def run(command: list[object], log: Path, cwd: Path | None = None) -> str:
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open("wb") as stream:
        code = subprocess.run(
            [str(part) for part in command], cwd=cwd, stdin=subprocess.DEVNULL, stdout=stream, stderr=subprocess.STDOUT,
            creationflags=NO_WINDOW if sys.platform == "win32" else 0,
        ).returncode
    text = log.read_text(encoding="utf-8", errors="replace")
    if code:
        raise Problem(f"{Path(str(command[0])).stem} ended with {code}. The end of {log}:\n" + "\n".join(text.splitlines()[-12:]))
    return text


def free_gpu_mb() -> int | None:
    try:
        answer = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=20,
            creationflags=NO_WINDOW if sys.platform == "win32" else 0,
        )
        return int(answer.stdout.split()[0])
    except (OSError, ValueError, IndexError, subprocess.TimeoutExpired):
        return None


@contextlib.contextmanager
def gpu_turn(wait_minutes: float, free=free_gpu_mb, pause: float = 15) -> Iterator[None]:
    import msvcrt

    path = data() / "locks" / "gpu.lock"
    path.parent.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + wait_minutes * 60
    with path.open("a+b") as stream:
        while True:
            reason = ""
            try:
                stream.seek(0)
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError:
                reason = "another room uses the graphics card"
            else:
                spare = free()
                if spare is None:
                    reason = "the graphics card does not answer"
                elif spare < SPARE_GPU_MB:
                    reason = f"only {spare} MB of graphics memory is free, {SPARE_GPU_MB} MB is necessary"
                if not reason:
                    break
                stream.seek(0)
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            if time.monotonic() >= deadline:
                raise Problem(f"Waited {wait_minutes:g} minutes: {reason}. Try again later.")
            time.sleep(pause)
        try:
            yield
        finally:
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)

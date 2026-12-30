from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as sync

APP = "Swarmholler Museum"
LINK = re.compile(r"https://github\.com/[\w./#-]+")
SHOW = """$ErrorActionPreference = 'Stop'
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$content = [Windows.Data.Xml.Dom.XmlDocument]::new()
$content.LoadXml($env:MUSEUM_NOTICE)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:MUSEUM_NOTICE_APP).Show([Windows.UI.Notifications.ToastNotification]::new($content))
Start-Sleep -Seconds 1"""


def toast(text: str) -> str:
    title, _, body = text.partition("\n")
    link = LINK.search(body)
    button = f'<action content="Open" activationType="protocol" arguments={quoteattr(link.group())}/>' if link else ""
    return (
        '<toast scenario="reminder"><visual><binding template="ToastGeneric">'
        f"<text>{escape(title)}</text><text>{escape(body[:400])}</text></binding></visual>"
        f'<actions>{button}<action content="Close" activationType="system" arguments="dismiss"/></actions></toast>'
    )


def show(text: str) -> None:
    import winreg

    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"Software\Classes\AppUserModelId\{APP}") as key:
        winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, APP)
    subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", SHOW],
        env={**os.environ, "MUSEUM_NOTICE": toast(text), "MUSEUM_NOTICE_APP": APP},
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60, check=True, creationflags=sync.NO_WINDOW,
    )


def show_waiting() -> int:
    failed = 0
    for path in sorted((sync.STATE / "notices").glob("*.json"), key=lambda path: path.stat().st_mtime):
        try:
            show(json.loads(path.read_text(encoding="utf-8"))["text"])
            path.unlink()
        except (OSError, ValueError, KeyError, subprocess.SubprocessError) as problem:
            failed += 1
            sync.log(f"ERROR: a notice was not shown: {type(problem).__name__}")
    return int(failed > 0)


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Show the notices that wait to the signed-in user")
    parser.add_argument("--test", action="store_true", help="show a test notice")
    if parser.parse_args(arguments).test:
        sync.notice("test", "The museum's notices work\nA notice like this one tells you when the automation needs you.")
    return show_waiting()


if __name__ == "__main__":
    raise SystemExit(main())

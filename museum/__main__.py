from __future__ import annotations

import argparse
from pathlib import Path


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m museum", description="The website of the Swarmholler Museum")
    commands = parser.add_subparsers(dest="command", required=True)
    serve = commands.add_parser("serve", help="open the website on this computer")
    serve.add_argument("--port", type=int)
    sample = commands.add_parser("sample", help="fill an empty folder with a made-up catalogue, to look at the design")
    sample.add_argument("folder", type=Path)
    options = parser.parse_args(arguments)
    if options.command == "sample":
        from museum.sample import make

        print(f"{make(options.folder)} made-up records in {options.folder}")
        return 0
    from museum.server import PORT, serve as open_website

    open_website(options.port or PORT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

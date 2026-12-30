from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

CODE = Path(__file__).resolve().parent.parent


class Problem(Exception):
    pass


def data() -> Path:
    return Path(os.environ.get("MUSEUM_DATA_ROOT") or CODE).resolve() / "data"


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise Problem(f"{path} does not exist") from None
    except ValueError as error:
        raise Problem(f"{path} is not valid JSON: {error}") from None


def write_json(path: Path, value: Any) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = path.with_name(path.name + ".new")
    staged.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(staged, path)
    return path

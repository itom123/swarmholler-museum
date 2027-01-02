from __future__ import annotations

import io
import json
import sys

FORM = {"quality": 74, "method": 1}
MOST_PIXELS = 40_000_000


def draw(path: str, page: int, width: int) -> bytes:
    import pypdfium2

    document = pypdfium2.PdfDocument(path)
    try:
        sheet = document[page - 1]
        across, down = sheet.get_size()
        scale = width / across
        if width * down * scale > MOST_PIXELS:
            raise ValueError("This page is too large.")
        made = io.BytesIO()
        sheet.render(scale=scale).to_pil().convert("RGB").save(made, "WEBP", **FORM)
        return made.getvalue()
    finally:
        document.close()


def main() -> None:
    for line in sys.stdin.buffer:
        try:
            body = draw(*json.loads(line))
        except Exception:
            body = b""
        sys.stdout.buffer.write(len(body).to_bytes(4, "big") + body)
        sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()

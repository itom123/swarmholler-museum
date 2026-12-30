from __future__ import annotations

import contextlib
import hashlib
import io
import os
import warnings
from pathlib import Path

from PIL import Image, ImageCms, ImageOps

FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "TIFF": "tif"}
MIME = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "tif": "image/tiff"}
WIDTHS = (160, 320, 640, 1200, 2400)
MOST_BYTES = 200 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 400_000_000


class Unreadable(Exception):
    pass


def original(data: Path, sha256: str, ending: str) -> Path:
    return data / "originals" / f"{sha256}.{ending}"


def smaller(data: Path, sha256: str, width: int) -> Path:
    return data / "pictures" / f"{sha256}-{width}.webp"


def put(path: Path, body: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = path.with_name(f"{path.name}.{os.getpid()}.new")
    staged.write_bytes(body)
    os.replace(staged, path)


def in_srgb(image: Image.Image) -> Image.Image:
    profile = image.info.get("icc_profile")
    if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info:
        image = image.convert("RGBA")
        ground = Image.new("RGBA", image.size, "white")
        return Image.alpha_composite(ground, image).convert("RGB")
    if profile and image.mode in ("RGB", "CMYK", "L"):
        with contextlib.suppress(ImageCms.PyCMSError, OSError):
            return ImageCms.profileToProfile(image, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile("sRGB"), outputMode="RGB")
    if image.mode.startswith("I;16"):
        image = image.point(lambda value: value / 256).convert("L")
    return image.convert("RGB")


def add(data: Path, body: bytes) -> dict:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(body)) as opened:
                ending = FORMATS[opened.format or ""]
                image = in_srgb(ImageOps.exif_transpose(opened))
    except (KeyError, OSError, ValueError, SyntaxError, Image.DecompressionBombError, Image.DecompressionBombWarning) as problem:
        raise Unreadable from problem
    sha256 = hashlib.sha256(body).hexdigest()
    put(original(data, sha256, ending), body)
    for width in WIDTHS:
        if width == WIDTHS[0] or width < image.width or width == min((one for one in WIDTHS if one >= image.width), default=0):
            size = min(width, image.width)
            made = io.BytesIO()
            image.resize((size, max(1, round(image.height * size / image.width))), Image.Resampling.LANCZOS).save(made, "WEBP", quality=86, method=4)
            put(smaller(data, sha256, width), made.getvalue())
    red, green, blue = image.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
    return {"sha256": sha256, "ending": ending, "width": image.width, "height": image.height, "tint": f"{red:02x}{green:02x}{blue:02x}"}


def read(data: Path, sha256: str, width: int) -> bytes | None:
    for one in sorted((one for one in WIDTHS if one <= width), reverse=True):
        with contextlib.suppress(OSError):
            return smaller(data, sha256, one).read_bytes()
    return None

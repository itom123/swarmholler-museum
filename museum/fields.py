from __future__ import annotations

from typing import NamedTuple


class Field(NamedTuple):
    name: str
    label: str
    form: str = "text"
    choices: tuple[str, ...] = ()


ABOUT = (Field("web", "Website", "web"), Field("text", "About", "long"), Field("source", "Source"))

KINDS: dict[str, tuple[Field, ...]] = {
    "work": (
        Field("other", "Other title"),
        Field("series", "Series"),
        Field("year", "Year"),
        Field("type", "Type"),
        Field("medium", "Medium"),
        Field("height", "Height (cm)", "number"),
        Field("width", "Width (cm)", "number"),
        Field("depth", "Depth (cm)", "number"),
        Field("duration", "Duration"),
        Field("edition", "Edition"),
        Field("number", "Inventory number"),
        Field("credit", "Credit line"),
        *ABOUT,
    ),
    "exhibition": (
        Field("form", "Type", "choice", ("Exhibition", "Project")),
        Field("other", "Other title"),
        Field("from", "From", "date"),
        Field("to", "To", "date"),
        Field("opening", "Opening", "date"),
        Field("curator", "Curator"),
        Field("organiser", "Organiser"),
        Field("room", "3D room", "room"),
        Field("rooms", "3D rooms", "rooms"),
        *ABOUT,
    ),
    "artist": (
        Field("other", "Other name"),
        Field("born", "Born"),
        Field("died", "Died"),
        Field("place", "Place"),
        *ABOUT,
    ),
    "space": (
        Field("form", "Type", "choice", ("Museum", "Gallery", "Artist-run space", "Institution", "Other")),
        Field("other", "Other name"),
        Field("address", "Address"),
        Field("city", "City"),
        Field("country", "Country"),
        Field("room", "3D room", "room"),
        Field("rooms", "3D rooms", "rooms"),
        *ABOUT,
    ),
    "archive": (
        Field("form", "Type", "choice", ("Public records", "Papers", "Photographs", "Sound and film", "Other")),
        Field("other", "Other title"),
        Field("keeper", "Keeper"),
        Field("from", "From", "date"),
        Field("to", "To", "date"),
        Field("extent", "Extent"),
        Field("languages", "Languages"),
        Field("rights", "Terms of use"),
        Field("atlas", "Atlas", "atlas"),
        Field("scans", "Scans open to", "choice", ("Members", "Owner only")),
        *ABOUT,
    ),
}

LINKS = {("work", "artist"), ("exhibition", "work"), ("exhibition", "artist"), ("exhibition", "space"), ("archive", "space"), ("archive", "exhibition"), ("archive", "work")}

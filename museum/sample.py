from __future__ import annotations

import io
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from museum import home
from museum.catalogue import Catalogue
from museum.library import Library

PALETTES = (("#e8dcc4", "#b5452f", "#22333b", "#d9a441"), ("#dfe6e9", "#2d3436", "#6c9a8b", "#e17055"), ("#1d1d28", "#c9b79c", "#8d5b4c", "#f1ede4"), ("#f4f1ea", "#30578a", "#d64933", "#111111"))
ARTISTS = (("Ines Varga", "1961", "", "Lisbon"), ("Tobias Achterberg", "1934", "2009", "Hamburg"), ("Nadia Okafor", "1988", "", "Glasgow"), ("Omar Lindqvist", "1975", "", "Malmö"), ("Lucia Ferrand", "1949", "", "Marseille"))
SPACES = (("The Quiet Quarry", "Gallery", "Glasgow", "United Kingdom"), ("Orchard House Museum", "Museum", "Hamburg", "Germany"), ("Belfry Rooms", "Artist-run space", "Lisbon", "Portugal"))
WORKS = (
    ("Notes on the Harbour", "2019", "Painting", "Oil on canvas", 120, 90), ("A Ledger of Rain", "2021", "Photograph", "Gelatin silver print", 40, 60),
    ("Causeway", "1987", "Print", "Etching on paper", 28, 21), ("The Measure of the Tide", "2024", "Film", "Two-channel video, 12 minutes", 90, 160),
    ("Lantern (Second State)", "1992", "Print", "Aquatint", 50, 50), ("Granite Almanac", "2008", "Installation", "Granite, paper, steel shelf", 200, 80),
    ("Thicket", "2023", "Painting", "Tempera on panel", 30, 90), ("Window for a Letter", "2016", "Photograph", "Pigment print", 60, 48),
    ("Ember", "1971", "Painting", "Oil on linen", 150, 150), ("Compass Drawing No. 7", "1968", "Drawing", "Pencil on paper", 70, 50),
    ("The Way to the Lantern", "2025", "Photograph", "Chromogenic print", 100, 150), ("Winter Paper", "2003", "Collage", "Paper on board", 42, 30),
)
EXHIBITIONS = (
    ("Meridian", "Exhibition", "2026-04-10", "2026-06-21", 0, (0, 1, 3, 6, 10)), ("Slow Water", "Exhibition", "2025-09-05", "2025-11-30", 1, (2, 4, 8, 9)),
    ("The Rain Archive", "Project", "2024", "", 2, (1, 7, 11)),
)


def picture(seed: int, width: int, height: int) -> bytes:
    chance = random.Random(seed)
    ground, *paints = PALETTES[seed % len(PALETTES)]
    image = Image.new("RGB", (width, height), ground)
    draw = ImageDraw.Draw(image)
    for _ in range(9):
        x, y, size = chance.randrange(width), chance.randrange(height), chance.randrange(min(width, height) // 8, min(width, height) // 2)
        (draw.ellipse if chance.random() < 0.5 else draw.rectangle)((x - size, y - size // 2, x + size, y + size // 2), fill=chance.choice(paints))
    made = io.BytesIO()
    image.filter(ImageFilter.GaussianBlur(chance.choice((0, 2, 14)))).save(made, "JPEG", quality=88)
    return made.getvalue()


def make(folder: Path) -> int:
    catalogue = Catalogue(folder / "data" / "museum", Library(home.library()), folder / "data" / "rooms")
    if catalogue.state()["records"]:
        raise SystemExit("This folder has a catalogue already.")
    books = [{"itemId": item["id"], "passage": f"p. {12 + 7 * at}"} for at, item in enumerate((catalogue.library.search("photography") + catalogue.library.search("dream"))[:8])]
    typed = {"title": "A Made-up Guide to the Harbour", "authors": ["Priya Raman"], "year": "1999", "note": "Read aloud in the second room."}
    said = "A made-up record that shows how a page looks.\n\nIt has two paragraphs, and it names no real artist, work or place."
    artists = [catalogue.save(None, {"kind": "artist", "title": name, "details": {"born": born, "died": died, "place": place, "text": said}}) for name, born, died, place in ARTISTS]
    spaces = [catalogue.save(None, {"kind": "space", "title": name, "details": {"form": form, "city": city, "country": country}}) for name, form, city, country in SPACES]
    works = []
    for at, (title, year, form, medium, height, width) in enumerate(WORKS):
        works.append(catalogue.save(None, {
            "kind": "work", "title": title, "links": [{"to": artists[at % len(artists)]}], "citations": [*books[at % 4:at % 4 + 2], *([typed] if at % 3 == 0 else [])],
            "details": {"year": year, "type": form, "medium": medium, "height": height, "width": width, "text": said, "credit": "Made-up collection"},
        }))
        if at != 5:
            scale = 1500 / max(height, width)
            catalogue.add_picture(works[-1], f"{title}.jpg", "", picture(at, round(width * scale), round(height * scale)))
    for at, (title, form, start, end, space, shown) in enumerate(EXHIBITIONS):
        links = [{"to": spaces[space]}, *({"to": works[work], "number": str(number)} for number, work in enumerate(shown, 1))]
        made = catalogue.save(None, {"kind": "exhibition", "title": title, "links": links, "citations": books[4:6 + at], "details": {"form": form, "from": start, "to": end, "curator": "Greta Mbeki", "text": said}})
        catalogue.add_picture(made, f"{title}.jpg", "", picture(40 + at, 1500, 1000))
        catalogue.add_picture(made, f"{title} room.jpg", "The second room", picture(50 + at, 1500, 1000))
    return len(catalogue.state()["records"])

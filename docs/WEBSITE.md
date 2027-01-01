# Website

The website of the museum shows and edits the catalogue. It has the design of The Library of Babel, and it links to the books there.

It is open on this PC only: `http://127.0.0.1:8760`. The service refuses each request that comes through a different address. The owner decides later who can see it from outside.

## Parts

```
museum/                  the service: Python standard library and Pillow
   fields.py             the fields of each kind of record, and which kinds can be linked
   catalogue.py          reads and saves records in data/museum/museum.sqlite3
   library.py            reads the public books of the library
   pictures.py           keeps the original picture and makes smaller copies
   server.py             the addresses below /api/v1, the page and the viewer
   frontend/             the page: React, Vite and Tailwind, built to one HTML file
      src/museum/        the catalogue in the page, the search and the words
      src/views/         search, lists, record, editor
      src/ui/            parts of the page
   viewer/               the 3D viewer: three.js and Spark, built to JavaScript files
```

The page loads the full catalogue once and searches it while you type. The service sends it again only if it changed.

## Records

There are four kinds: **work**, **exhibition** (also for projects), **artist** and **space**. Each has a title and the fields in `fields.py`.

- **A new field** is one line in `fields.py`. The editor and the record page then show it. The database does not change.
- **Links:** a work has artists. An exhibition has works, artists and spaces. A work in an exhibition can have its number from the list of works.
- **References:** each record can have books, with pages and a note.
- **3D room:** the field `room` is the name of a folder in `data/rooms`. The page then shows `planned.glb`, `installed.glb` and `photoreal.ply`, and gives them as downloads. Positions stay in `room.json` and `measured.json`; the catalogue does not copy them.
- **Dates** can be a day, a month or a year: `2026-04-05`, `2026-04`, `2026`.
- A deleted record stays in the database. The notice after a delete has Undo.

If a record changed in another window meanwhile, the editor refuses to save the old copy.

## The 3D room

The page of an exhibition shows its room. `src/ui/Room.tsx` is the panel, and `museum/viewer` draws the room.

- **To move:** drag to turn, and use two fingers or the wheel to go nearer. The wheel moves the room only after a click in it, or in full screen. Before that it scrolls the page.
- **To see one work:** click it, or use the left and right arrow keys. The label then opens the record of the work. Home and Escape show the full room again.
- **The label finds the record by title.** The title of the work in `room.json` must be the title of a work in the exhibition, or one of its other titles (separate them with `;`).
- **All versions have the same coordinates**, so the view stays the same when you change the version. `photoreal.ply` has no works in it: the viewer uses the positions from `installed.glb`.
- **The first view** shows all works. If works hang on opposite walls, it looks into the room from above. Walls, ceiling and works are visible only from their front.
- **A closed room** has nodes of the kinds `floor` and `ceiling` in `installed.glb`. Its ceiling disappears when you look from above it. Its photo-real version starts inside the room, at the height of the eyes, and the view stays inside.
- **Several rooms:** an exhibition can keep `room` for its first room and add `rooms` as a JSON list of `{ "id", "label", "folder" }` objects. Each folder uses the same `planned.glb`, `installed.glb` and `photoreal.ply` files. The page shows a room switcher and keeps work labels linked to the exhibition's works.
- **Glass** (a material with transmission) shows reflections of a plain studio, because the room itself has no lamps to reflect.
- A print and a projection have their true colours, without light or shadow. Everything else has light.
- A file of more than 64 MB waits for a click.

The viewer is a separate package because the packages of `frontend` are the library's. The page loads it only when a room comes near the screen, and loads Spark (2.7 MB) only for a photo-real room. It sends nothing to a different server.

## Enter a set

Use the editor for one record. For a full exhibition, a script in `data/` can send the records to the service, with the same addresses as the page. Each change needs the header `X-Museum: 1`.

1. **Collect the sources first:** poster, wall texts, list of works, photographs. If two sources say different things, write both in the record. Do not choose one.
2. **Do not write what no source says.** Leave the field empty. Write the sources in the field Source.
3. **Do not use the date in a picture file as the year of a work.** For photographs on film it is the day of the scan.
4. **Try the script on a copy:** start the service with a different `MUSEUM_DATA_ROOT` and port, and look at the pages. Then send the records to the real catalogue.
5. **Order:** artists and spaces, then works, then the exhibition with its links and the numbers from the list of works.
6. **Print files** are large. Send a JPEG of about 3500 pixels, and keep the print file where it is.
7. **OneDrive:** a file can be in the cloud only, and to read it downloads all of it. Look at its size and its attributes first.
8. **References** need a reason: a quotation in the work, its script or its wall text. Write the reason in the note. Give the ISBN or DOI if the library does not have the book.

## References to the library

The museum reads the library's database file directly and cannot write to it. The library does not know the museum, and it did not change.

- A reference keeps the library's `items.id`, and also ISBN, DOI and SHA-256. If the library merges two entries, the museum finds the book by the other keys.
- Only public books are found. If a book becomes private later, the page shows "Private in the library" and not its title.
- If a book leaves the library, its title stays here without a link.
- A book that is not in the library can be typed. Give its ISBN or DOI: when the library gets the book, the reference then finds it by itself.
- In the search, each book shows the records that refer to it.

`MUSEUM_LIBRARY_DATA` and `MUSEUM_LIBRARY_ORIGIN` change where the library's data and address are.

A later link from the library to the museum can use the addresses `/work/<id>`, `/exhibition/<id>`, `/artist/<id>` and `/space/<id>`. They do not change when a title changes.

## Design

Rules: `docs/UI.md` sections 10 and 11 in the library's repository. They apply here too.

The files that make the design are **the library's own files**. Do not edit them here. A test fails if somebody does. `tools/library_design.py` has the list:

```powershell
<live folder>\.venv\Scripts\python.exe tools\library_design.py          # what is different now
<live folder>\.venv\Scripts\python.exe tools\library_design.py --take   # take the library's new files, in a worktree
```

A few files need another word, such as the name of the site. `CHANGED` in the same tool has these replacements. If a file of the library no longer has the old word, `--take` stops and says so.

What is different on purpose, all in `src/museum.css`:

- Pictures have their own shape and no book spine. A shelf has five works or three exhibitions in a row.
- A work without a picture shows its title on a sheet with the shape of its real size.
- The colours of the search sections: works pink, exhibitions amber, artists violet, spaces blue, library green. Green is also the colour of the library's own books in the library.

## Work on it

In a worktree. The commands use made-up data, so you do not touch the real catalogue:

```powershell
$env:MUSEUM_DATA_ROOT = '<live folder>\data\preview'; $env:MUSEUM_LIBRARY_DATA = '<library>\babel\data'
<live folder>\.venv\Scripts\python.exe -m museum sample $env:MUSEUM_DATA_ROOT   # once: fills the folder
<live folder>\.venv\Scripts\python.exe -m museum serve --port 8769
cd museum\frontend; npm ci; npm run build:live                                 # the types and the page
cd museum\viewer; npm ci; npm run build:live                                   # the types and the 3D viewer
```

For work on the page, `npm run dev` reloads it at each change. Set `MUSEUM_SERVICE` to the address of the service.

A hidden Chrome needs `--use-angle=swiftshader --enable-unsafe-swiftshader` to draw a room, and real time: with `--virtual-time-budget` pictures and rooms can stay empty. It also refuses full screen. The headless shell of Playwright permits it.

Compare the result with the library at 1440, 820 and 390 pixels, light and dark (`?theme=dark`). `test_museum.py` tests the service.

## Going live

[AUTOMATION.md](AUTOMATION.md#going-live) has the steps. Nobody deploys by hand.

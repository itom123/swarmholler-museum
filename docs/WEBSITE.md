# Website

The website of the museum shows and edits the catalogue. It has the design of The Library of Babel, and it links to the books there.

On this PC it is at `http://127.0.0.1:8760`, and everybody at this PC can edit. From outside, it is for the members of the library: see [Who can see it](#who-can-see-it).

## Parts

```
museum/                  the service: Python standard library and Pillow
   fields.py             the fields of each kind of record, and which kinds can be linked
   catalogue.py          reads and saves records in data/museum/museum.sqlite3
   library.py            reads the public books of the library
   pictures.py           keeps the original picture and makes smaller copies
   sounds.py             keeps the sound of a work
   archives.py           reads the atlas of an archive and searches its files
   drawing.py            draws one page of a scan, in a process of its own
   members.py            asks the library who a visitor is
   server.py             the addresses below /api/v1, the page and the viewer
   frontend/             the page: React, Vite and Tailwind, built to one HTML file
      src/museum/        the catalogue in the page, the search and the words
      src/views/         search, lists, record, editor
      src/ui/            parts of the page
   viewer/               the 3D viewer: three.js and Spark, built to JavaScript files
   atlas/                the page of an atlas, built to one HTML file: see ARCHIVES.md
```

The page loads the full catalogue once and searches it while you type. The service sends it again only if it changed.

## Who can see it

The owner decided on 2 January 2027: the members of the library can look and listen, and only the owner edits.

| Visitor | Can do |
| --- | --- |
| At this PC, `http://127.0.0.1:8760` | All, without an account. Scripts use this address |
| Outside, not signed in | Opens the sign-in page. All data gives `401` |
| Outside, a member of the library | Sees the records, pictures, sounds and rooms. Each change gives `403`, and the page has no edit buttons |
| Outside, the administrator of the library | All, as at this PC |

**The accounts stay in the library.** `members.py` is an ordinary client of its sign-in, at `http://127.0.0.1:8750`:

- It gives the library the address of the visitor in `CF-Connecting-IP`. The library then asks for its Cloudflare check (Turnstile), as on its own page. Do not remove this header: without it the library thinks that the request comes from this PC, and does not ask for the check.
- A correct password is not sufficient. The library must say `libraryAccess: granted`.
- The cookie `__Host-museum_session` has a session of the library that is only for the museum. The museum keeps no account, no password and no list of sessions.
- For each request the museum asks the library again who the visitor is, and remembers the answer for 60 seconds. A member who leaves the library loses the museum after that time. The library sees a visit to the museum as a visit of this member.
- After 10 tries from one address or 30 tries for one name, the sign-in stops for 15 minutes.
- If the library is offline, nobody gets in from outside. This PC stays open.

**How the service knows where a request comes from.** A request is from this PC only if its `Host` is the loopback address and it has no header from Cloudflare. A request from outside must have the name of the museum as its `Host` and the address of the visitor from Cloudflare. All others get `403`. Thus the tunnel entry must not change the `Host`.

The tunnel uses one connection for many visitors. For this reason the service closes the connection if it did not read the full request. Otherwise the rest could count as a second request, from this PC. `test_a_request_cannot_hide_a_second_one` checks this.

Only the owner can open the original file of a picture, because a photograph can have the place and the camera in it. Members get the smaller copies, without these facts.

The scans of an archive are also closed to members until the owner opens them: see [ARCHIVES.md](ARCHIVES.md#the-record).

**The address** is `museum.a-v-a-n-t-g-a-r-d-e.com` (`MUSEUM_ADDRESS`). It needs one entry in the Cloudflare Tunnel of the library: this name, to `http://127.0.0.1:8760`. Leave the other entries, the token and the service as they are. `MUSEUM_LIBRARY_SERVICE` changes where the library's service is.

Cloudflare refuses a request of more than 100 MB. Send a larger sound from this PC.

## Records

There are five kinds: **work**, **exhibition** (also for projects), **artist**, **space** and **archive**. Each has a title and the fields in `fields.py`.

- **A new field** is one line in `fields.py`. The editor and the record page then show it. The database does not change.
- **Links:** a work has artists. An exhibition has works, artists and spaces. An archive has works, exhibitions and a space. A work in an exhibition can have its number from the list of works.
- **References:** each record can have books and files of an archive, with pages and a note.
- An exhibition or a space can have one or more 3D rooms. Positions stay in `room.json` and `measured.json`. The catalogue does not copy them.
- **Sound:** a work can have one sound, an MP3 or FLAC file of up to 200 MB. Select **Choose a sound** in the part **Details**. The player is at the top of the facts on the page of the work. Nothing plays by itself. The service sends the file in parts, so a listener can go to any time at once. A script sends the file as the body of `POST /api/v1/records/<id>/sound?name=<file name>`.
- **Dates** can be a day, a month or a year: `2026-04-05`, `2026-04`, `2026`.
- A deleted record stays in the database. The notice after a delete has Undo.

If a record changed in another window meanwhile, the editor refuses to save the old copy.

## The edit page

`/edit/<id>` and `/new/<kind>` show one part of the record at a time. The list of the parts is at the left, or above the part if the window is narrower than 1024 px. `?part=works` in the address opens a part.

| Kind | Parts |
| --- | --- |
| Work | Details, About, Pictures, References |
| Exhibition | Details, About, Pictures, Works, Artists, 3D rooms, References |
| Artist | Details, About, Pictures, References |
| Space | Details, About, Pictures, 3D rooms, References |
| Archive | Details, About, Pictures, Works, References |

- **Save** is always in view and saves all parts. It is active only after a change. Ctrl+S does the same.
- **The page asks before it discards a change:** at Cancel, Back, a link and Ctrl+K. If you close the tab, the browser asks.
- **To change an order,** drag a picture or a row, or use its three dots. The first picture is the cover.
- **Remove** acts at once. The notice has Undo. The catalogue changes only at Save.
- **Find or add:** Enter takes the first result, and the arrow keys move through the results. "Add" makes the new artist, work or space at once, also if you then discard the other changes.
- **Works** stand below their room, in the order of the public page. Use the three dots or drag to move a work to a different room.
- If the service refuses a value, the page opens its part and goes to its field.

For a change to this page:

- `src/museum/draft.ts` has the parts, the rows of Details and all changes to a list, without React. `test_editor_ui.py` tests it with Node. A new field of `fields.py` that has no row there comes last in Details.
- **A room keeps only the works that are linked to its exhibition.** The page joins each work in a room list to the exhibition. Thus a work that leaves the exhibition must also leave its room, or it comes back. The service refuses a room list with a deleted work, so the draft leaves that work out.
- **`src/app/leave.ts` must load before the router.** `main.tsx` imports it first. The browser calls the listeners of `popstate` in the order in which they were added, and the router belongs to the library. If the router is first, Back closes the page without a question.
- The service puts a new picture last. If its place is different, the page sends the order again after the upload.
- `src/ui/GlassText.tsx` is a glass field that grows with its text, because the field of the kit has only one line and cuts a long value.

## Enter the rooms

In the part **3D rooms** of the edit page, select **Add room**. Enter a name and select a folder. The list includes each folder in `data/rooms` that has `installed.glb`, `photoreal.ply` or `planned.glb`. Use the three dots to move a room. Its works move with it. The three dots also remove a room from the list. This keeps the model files and the work records, and its works then have no room.

For an import, give `details.rooms` as a JSON list. For example, if two work records have the IDs `w1` and `w2`, use this form.

```json
{
  "rooms": [
    { "id": "east", "label": "East hall", "folder": "east-hall", "works": ["w2", "w1"] },
    { "id": "west", "label": "West hall", "folder": "west-hall" }
  ]
}
```

- Give each room a different `id`. For the ID and the folder name, use 1 to 81 lower-case letters, digits or hyphens. Start with a letter or digit. Keep the ID when you change the name or folder.
- `works` is optional. Use the IDs of work records in the order in which they must appear. The **Works** section follows the room order. Works with no room come last. If no room has a work list, the page uses the order of the exhibition links.
- The service also reads the old JSON list in a text field. The single field `room` still gives the folder for one room. The page uses it if no room in the list has a model. The facts do not show either field.

## The 3D room

The page shows **3D room** or **3D rooms**. `src/ui/Room.tsx` is the panel, and `museum/viewer` draws the room.

Select a room above the picture. Use the arrow keys to change the selection. On a phone, slide the names to the side. If both versions are available, select **Installed** or **Photo-real**. The three dots give the downloads for this room, including **Planned** if available.

Use **Show in 3D** beside a group of works to go to that room. On a work page, **See it in the room** opens `/exhibition/<id>?room=<room-id>&work=<work-id>`. The viewer goes near the work if it can find its title in the model. Otherwise it shows the room and the work label.

- **To move:** drag to turn, and use two fingers or the wheel to go nearer. The wheel moves the room only after a click in it, or in full screen. Before that it scrolls the page.
- **To see one work:** click it, or use the left and right arrow keys. The label then opens the record of the work. Home and Escape show the full room again.
- **The label finds the record by title.** The title of the work in `room.json` must be the title of a work in the exhibition, or one of its other titles (separate them with `;`).
- **All versions have the same coordinates**, so the view stays the same when you change the version. `photoreal.ply` has no works in it: the viewer uses the positions from `installed.glb`.
- The viewer finds the floor and ceiling by the node kind or name. It uses the floor to find the vertical axis. The ceiling disappears only when the camera is above it. The photo-real view of a closed room stays inside.
- For each room, `firstView.ts` sets the near and far limits from the room size. It compares views from inside the room at the size of the picture on the screen. It checks the fronts of works and tests the lines of sight for obstacles. It selects a view with the most visible works. If there are no works, it looks for a wide view of the floor and two walls.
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
9. **Ask the owner to approve the set** when its page is complete. Then remove the working files: [STORAGE.md](STORAGE.md#when-a-set-is-approved).

## References to the library

The museum reads the library's database file directly and cannot write to it. The library does not know the museum, and it did not change.

- A reference keeps the library's `items.id`, and also ISBN, DOI and SHA-256. If the library merges two entries, the museum finds the book by the other keys.
- Only public books are found. If a book becomes private later, the page shows "Private in the library" and not its title.
- If a book leaves the library, its title stays here without a link.
- A book that is not in the library can be typed. Give its ISBN or DOI: when the library gets the book, the reference then finds it by itself.
- In the search, each book shows the records that refer to it.

`MUSEUM_LIBRARY_DATA` and `MUSEUM_LIBRARY_ORIGIN` change where the library's data and address are.

A later link from the library to the museum can use the addresses `/work/<id>`, `/exhibition/<id>`, `/artist/<id>`, `/space/<id>` and `/archive/<id>`. They do not change when a title changes.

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
- On a phone narrower than 360 pixels, the six tabs show only their pictures.
- A work without a picture shows its title on a sheet with the shape of its real size.
- The colours of the search sections: works pink, exhibitions amber, artists violet, spaces blue, archives dark blue, library green. Green is also the colour of the library's own books in the library.

## Work on it

In a worktree. The commands use made-up data, so you do not touch the real catalogue:

```powershell
$env:MUSEUM_DATA_ROOT = '<live folder>\data\preview'; $env:MUSEUM_LIBRARY_DATA = '<library>\babel\data'
<live folder>\.venv\Scripts\python.exe -m museum sample $env:MUSEUM_DATA_ROOT   # once: fills the folder
<live folder>\.venv\Scripts\python.exe -m museum serve --port 8769
cd museum\frontend; npm ci; npm run build:live                                 # the types and the page
cd museum\viewer; npm ci; npm run build:live                                   # the types and the 3D viewer
cd museum\atlas; npm ci; npm run build:live                                    # the types and the page of an atlas
```

For work on the page, `npm run dev` reloads it at each change. Set `MUSEUM_SERVICE` to the address of the service.

A hidden Chrome needs `--use-angle=swiftshader --enable-unsafe-swiftshader` to draw a room, and real time: with `--virtual-time-budget` pictures and rooms can stay empty. It also refuses full screen. The headless shell of Playwright permits it.

Compare the result with the library at 1440, 820 and 390 pixels, light and dark (`?theme=dark`). `test_museum.py` tests the service, `test_archives.py` tests the archives, and `test_editor_ui.py` tests the edit page.

## Going live

[AUTOMATION.md](AUTOMATION.md#going-live) has the steps. Nobody deploys by hand.

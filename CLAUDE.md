# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Swarmholler Museum: a personal archive of artworks, exhibitions, exhibition spaces and museum information, with 3D models of the works and the rooms. It is the sister project of [swarmholler-AA](https://github.com/itom123/swarmholler-AA) ("the neighbour"), which holds the book search and The Library of Babel.

| | Neighbour | This project |
|---|---|---|
| Repository | `itom123/swarmholler-AA` | `itom123/swarmholler-museum` (public) |
| Local folder | `..\swarmholler-AA` | `swarmholler-records` (the name differs from the repository) |
| Subject | Books, papers, notes | Artists, artworks, exhibitions, venues, archives, 3D models |
| Public address | `library.` prefix | `museum.` prefix on the same domain |

**This folder is live. Do not edit, commit or switch branches in `swarmholler-records`.** A file that is saved here is public in some minutes. Work in a worktree and send a pull request: `docs/AUTOMATION.md` has the steps. Only `data/` is for work in this folder, and it is never published.

**State:** the 3D rooms (`rooms/`, four skills), the automation (`tools/`) and the website (`museum/`) work. The website is at `http://127.0.0.1:8760` on this PC. From outside, the members of the library can sign in and look, and only the owner edits. The public address needs one entry in the Cloudflare Tunnel: see "Who can see it" in `docs/WEBSITE.md`. The catalogue has two exhibitions with their works. The page of an exhibition shows its 3D room, and the page of a work plays its sound. An archive can have an atlas: a page of all its files with a reader for the scans, closed to members until the owner opens them. Update this file in the same pull request that changes this. Do not describe something as working before it is.

## The owner's decisions

- **Order of work:** (1) choose the 3D modelling tools and skills, (2) catalogue a few sets of exhibition spaces and artworks as groundwork, (3) integrate with the neighbour's system. The website came before step 2, at the owner's request (30 December 2026). References from the museum to the library are part of it. The library gets links to the museum only when the collection is strong enough. The rest of step 3 waits for step 2.
- **Do not disturb the neighbour.** Its book and note search stays as it is. This is a separate system that follows the same logic.
- **Who can see the site** (2 January 2027): the members of the library look and listen, with their library account. Only the owner edits.
- **Separate code, linked data.** Exhibitions often cite philosophy and psychoanalytic texts, so a work or an exhibition must be able to point to a book in the library.
- **Same way of running as the neighbour:** automatic pull requests, merge, deployment and going live, hosted on this PC, with automatic restart. The owner does not watch pull requests.
- **Headless.** Nothing may open a window or take the focus while the owner works.
- **One copy of each program on the PC.** Find the installed one and use it. Do not download a second copy.
- **Finished work does not stay on the disk** (2 January 2027). When the catalogue of a set is made and the owner approves it, its working files go, also from the copy on the second disk.
- **The database and the files have one order on the disk** (2 January 2027), similar to the library's, so that the collection is easy to copy and to move. This applies to all parts of the museum. A second disk gets a copy each day.

## Rules taken over from the neighbour

`..\swarmholler-AA\AGENTS.md` is the source. These apply here too:

- Simplified Technical English (ASD-STE100) in docs, issues and pull requests.
- No comments or docstrings in code, except shebangs, tool directives and licence notices. Rationale goes in `docs/`.
- No unnecessary secondary labels or descriptions in a page. `..\swarmholler-AA\docs\UI.md` section 10 has the design rules.
- Tests pass from a clean clone, use made-up data and write nothing into the repository.
- Send each change through a pull request with auto-merge. Do not deploy, restart or push to `main` by hand. If it waits at `owner-approval`, run `tools\issues.py approve <number>`: the owner does not approve.
- When the pull request is merged, remove its worktree and its local branch.

**Never edit, build, commit or switch branches in `..\swarmholler-AA`.** It is a live folder: its sync publishes a saved file within minutes. Reading is safe. A change to the neighbour goes through its own issue or pull request.

## What never goes to GitHub

The repository is public. Artwork images, installation photographs, scans, 3D models, catalogue records, databases, credentials and private paths stay on this PC. Tests make their own shapes and pictures.

`tools/guard.py` has a list of the places and file types that may be public, and refuses all others. The neighbour's guard does the opposite and is **not sufficient here**: it lets through pictures in subfolders, 3D formats that are plain text, and records as JSON or CSV. Do not copy it.

- New code in a new folder: add the folder to `PLACES` in the same pull request.
- The guard cannot see that ordinary text is a catalogue record. Keep records and local results in `data/`.

## The data

Read `docs/STORAGE.md` before you add a file, a folder or a table to `data/`. It has the place of each file, the folder of a set, and the steps to move the collection.

- **The database has names, not paths.** Pictures and sounds have their SHA-256 as the file name, rooms the name of their folder. Get each folder from `museum/home.py` or `rooms/home.py`. Never store a drive letter.
- **What came in does not change:** `data/museum/originals` and the `source/` of a set. A better version is a new file.
- **A new set** has one folder, `data/exhibitions/<set>/`, with `manifest.csv`, `source/`, `catalogue/`, `made/` and `work/`. Anybody can delete `work/`, so put nothing there that you cannot make again. The sets from before 2 January 2027 keep their own order: do not move them.
- **When the owner approves a set,** follow "When a set is approved" in `docs/STORAGE.md`. Build the models again from the files that stay before you delete the others. Without an approval, keep the files.
- **Tables:** `museum/schema.sql` runs at each start and only adds, because a rollback starts the earlier version with the same database. All other changes need their own step: `docs/STORAGE.md` has it.
- **Do not copy `museum.sqlite3` as a file** while the site runs. Use the backup function of SQLite.
- **Copies:** `tools/copies.py` copies `data/` to a second disk one time each day and keeps old versions. It leaves out the `work/` of a set or a room. Before you change or replace many files in `data/`, run it with `--now`. Never write into the folder of the copies, and never start the museum in it.

## The website

Read `docs/WEBSITE.md` before you change `museum/`.

- **The design is the library's.** The files that `tools/library_design.py` lists come from `swarmholler-AA` and must stay the same. To change one, change it in the library, then run `--take`. Words, colours of sections and everything about pictures are the museum's own.
- **The 3D viewer** is `museum/viewer`, a separate package. The versions of three.js and Spark are fixed together: try a photo-real room before you change one.
- **The atlas of an archive** is `museum/atlas`, a separate package. Read `docs/ARCHIVES.md` first. Its texts, fonts and data are in `data/archives`, never in the repository.
- **To catalogue a set**, follow "Enter a set" in `docs/WEBSITE.md`.
- **A new catalogue field** is one line in `museum/fields.py`, without a change to the database.
- **Never name a private book of the library**, and never write to the library's database.
- From outside, the service gives data only to a member of the library and takes changes only from its administrator. Each new address below `/api` or `/viewer` is closed to strangers by itself: keep this order in `route()`.

## Architecture to mirror

Read these in `..\swarmholler-AA\docs` before you build a part: `ARCHITECTURE.md`, `AUTO_SYNC.md`, `GOING_LIVE.md`, and `..\swarmholler-AA\babel\README.md`.

**The application** is `babel/`: a Python standard-library HTTP server on loopback, SQLite in WAL mode, a separate worker process for slow jobs, and a React, Vite and Tailwind page that builds to one HTML file. A Cloudflare Tunnel makes the loopback port public.

**The pipeline** has four independent parts, each a scheduled task. All four work here, and `docs/AUTOMATION.md` describes them:

```
worktree -> pull request -> ci + owner-approval -> main
                                                    |
   auto_sync.py: main <-> live folder (holds the data)
   issues.py:    repairs red CI, conflicts and issues with the label agent-fix
   notices.py:   shows a Windows notice when a person is necessary
   go_live.py:   main -> release folder -> restart, health check, roll back on failure
```

`go_live.py` here is smaller than the neighbour's: there is one service, and the page is part of its release.

- The site runs from a release folder beside the live folder, never from the live folder. Only data stays in the live folder. `MUSEUM_DATA_ROOT` names it.
- `tools/launch_service.py` starts the pinned commit, so a crash or a reboot loads tested code.
- `tools/owner_only.py` also finds changes to the database tables.
- `go_live.py` copies one database, `DATABASE`, before each release. Add a new database file there if it cannot be made again.

**Headless** means: `pythonw.exe` in a hidden scheduled task with logon type S4U, a start at boot, and a trigger every 2 minutes that restarts a dead service. Each child process needs `CREATE_NO_WINDOW`; `powershell -WindowStyle Hidden` still flashes. The installers need one run in an elevated PowerShell.

## Names that must differ

The neighbour's tools hold these as constants in several files. An unchanged copy would share its lock and state, or replace its tasks.

| Neighbour | Here |
|---|---|
| Live branch `review-implementation-20261221` | `live` |
| `%LOCALAPPDATA%\SwarmhollerAutoSync` | `data/automation` |
| `swarmholler-agent-work` | `swarmholler-museum-agent-work` |
| Tasks `Swarmholler AA - …`, `Babel …` | `Swarmholler Museum - …` |
| `SWARMHOLLER_*`, `BABEL_*` | `MUSEUM_*` |
| `SWARMHOLLER_GH_TOKEN` | `MUSEUM_GH_TOKEN`: the neighbour's `-Remove` deletes its variable |
| `swarmholler-release` | `swarmholler-museum-release` |
| Ports 8743 and 8750 | 8760 |

- **The tunnel is shared.** Add one hostname to the existing Cloudflare Tunnel. Do not replace its configuration, token or service: the library uses it.
- **GitHub settings are not in the code:** the rule on `main` (checks `ci` and `owner-approval`), the environment `owner-approval` with a required reviewer, auto-merge, and the labels `agent-fix`, `agent-working`, `agent-pr` and `needs-owner`.

## The link to the library

The library's data is in `..\swarmholler-AA\babel\data\user-library.sqlite3`. Books are in `items`, their files in `item_files`.

- This project has its own database. It never writes to the library's database and adds no tables to it.
- SQLite has no foreign keys between files. Store a reference with the library's `items.id` **and** a stable key (ISBN, DOI, or `item_files.sha256`), because the library removes and merges duplicate entries.
- The library has private items of its members. A reference must not show a private title to a person who cannot see it there.
- The museum reads the database file, read only. This needs no change in the library. If the two run on different PCs one day, it needs a read-only route.
- Two patterns exist in the neighbour: a key with read-only routes for one account (`docs/TABLET.md`), and one identity for several products (`product_access`, `docs/SHARED_ACCOUNTS.md`). A successful sign-in does not give access to a product. Today the library checks only `product='library'`, and the museum lets the same members in.

## 3D work

`python -m rooms` turns installation photographs and records into measured positions, a clean GLB and a photo-real PLY. Read `docs/ROOMS.md` for the record format, the marks and the coordinates, and `docs/3D_TOOLS.md` for the reasons behind COLMAP, Blender, Brush, and three.js with Spark. The skills in `.claude/skills` have the steps: `photos-to-measurements`, `record-to-room`, `photoreal-room`, `check-room`.

- `room.json` (what a person knows) goes in, and `measured.json` (what the photographs show) comes out. No command writes to `room.json`.
- `layout.py` changes both into one list of surfaces. `blender_room.py` runs inside Blender and knows only that list, so it cannot import the other modules.
- Pixels have three forms: as stored, straight (without lens distortion), and upright. Marks are straight and upright. `View` in `photos.py` changes one into another. Do not correct the distortion of a mark a second time.
- **Keep the planned and the installed position of a work in separate fields.** In the first test, a row of prints hung about 40 cm from its planned place.
- **Record at least one known size for each room.** Photos alone give the shape, not the scale.
- **A generated model is not a record.** Do not use a tool that invents the sides that no photo shows.
- The graphics card (12 GB) is shared with the neighbour's scan reader and other local models, which load by themselves. Check the free memory first, queue GPU jobs one at a time, and let them wait instead of fail.
- Check the licence of each model and tool before use, also for its territory and for non-commercial limits. Hunyuan3D 2.x excludes the UK, the EU and South Korea, also for its output. Gaussian splatting code that comes from the Inria original is for research only; `gsplat` is Apache-2.0.

## Open decisions

Ask the owner, or record the answer here when it is made:

- The method for sculpture, which is not tested
- The next sets to catalogue. The fields in `museum/fields.py` are not tested with sculpture

## Commands

```powershell
py -3.14 -m venv .venv; .venv\Scripts\python.exe -m pip install -r requirements.txt   # once
.venv\Scripts\python.exe -m rooms install                                            # COLMAP and Brush, once
.venv\Scripts\python.exe -m rooms -h                                                 # all commands
.venv\Scripts\python.exe tools\run_tests.py                                           # all tests, some at the same time
.venv\Scripts\python.exe -m unittest test_rooms_measure                              # one file
.venv\Scripts\python.exe -m unittest test_rooms_measure.Measuring.test_the_plan_is_compared_with_the_hang   # one test
.venv\Scripts\python.exe tools\auto_sync.py --status                                  # the last result of the sync
.venv\Scripts\python.exe tools\go_live.py --status                                    # which version of the site runs
.venv\Scripts\python.exe tools\copies.py --status                                     # the last copy to the second disk
cd museum\frontend; npm ci; npm run build:live                                       # types and page; the same in museum\viewer and museum\atlas
```

To send a change:

```powershell
git worktree add ..\swarmholler-museum-agent-work\<name> -b <branch> origin/main   # from the live folder, then work there
git push -u origin <branch>; gh pr create --base main --fill; gh pr merge --auto --squash
<live folder>\.venv\Scripts\python.exe tools\issues.py approve <number>            # if it changes the automation
git worktree remove ..\swarmholler-museum-agent-work\<name>; git branch -D <branch>   # when it is merged
```

The tests make their own room and photographs. The test that starts Blender is skipped if Blender is not installed. There is no linter. `docs/WEBSITE.md` has the commands to look at the site with made-up data.

Always use the Python of the `.venv` in the live folder: it has the pinned packages. A worktree has none of its own.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Swarmholler Museum: a personal archive of artworks, exhibitions, exhibition spaces and museum information, with 3D models of the works and the rooms. It is the sister project of [swarmholler-AA](https://github.com/itom123/swarmholler-AA) ("the neighbour"), which holds the book search and The Library of Babel.

| | Neighbour | This project |
|---|---|---|
| Repository | `itom123/swarmholler-AA` | `itom123/swarmholler-museum` (public) |
| Local folder | `..\swarmholler-AA` | `swarmholler-records` (the name differs from the repository) |
| Subject | Books, papers, notes | Artists, artworks, exhibitions, venues, 3D models |
| Public address | `library.` prefix | `museum.` prefix on the same domain |

**State:** the 3D rooms work (`rooms/`, four skills). There is no catalogue, website, service or automation yet. Update this file in the same pull request that adds one of them. Do not describe something as working before it is.

## The owner's decisions

- **Order of work:** (1) choose the 3D modelling tools and skills, (2) catalogue a few sets of exhibition spaces and artworks as groundwork, (3) integrate with the neighbour's system. Do not start at step 3.
- **Do not disturb the neighbour.** Its book and note search stays as it is. This is a separate system that follows the same logic.
- **Separate code, linked data.** Exhibitions often cite philosophy and psychoanalytic texts, so a work or an exhibition must be able to point to a book in the library.
- **Same way of running as the neighbour:** automatic pull requests, merge, deployment and going live, hosted on this PC, with automatic restart. The owner does not watch pull requests.
- **Headless.** Nothing may open a window or take the focus while the owner works.
- **One copy of each program on the PC.** Find the installed one and use it. Do not download a second copy.

## Rules taken over from the neighbour

`..\swarmholler-AA\AGENTS.md` is the source. These apply here too:

- Simplified Technical English (ASD-STE100) in docs, issues and pull requests.
- No comments or docstrings in code, except shebangs, tool directives and licence notices. Rationale goes in `docs/`.
- No unnecessary secondary labels or descriptions in a page. `..\swarmholler-AA\docs\UI.md` section 10 has the design rules.
- Tests pass from a clean clone, use made-up data and write nothing into the repository.
- Once the pipeline exists: work in a separate worktree, send a pull request, and do not deploy, restart or push to `main` by hand.

**Never edit, build, commit or switch branches in `..\swarmholler-AA`.** It is a live folder: its sync publishes a saved file within minutes. Reading is safe. A change to the neighbour goes through its own issue or pull request.

## What never goes to GitHub

The repository is public. Artwork images, installation photographs, scans, 3D models, catalogue records, databases, credentials and private paths stay on this PC. Tests make their own shapes and pictures.

The neighbour's guard (`forbidden_reason` and `content_reason` in `tools/auto_sync.py`) is made for books and is **not sufficient here**. It lets through:

- JPEG, PNG, GIF and WebP pictures in any subfolder
- 3D formats that are plain text: OBJ, MTL, glTF, DAE, USDA, and ASCII PLY or STL
- Catalogue records as JSON, and as CSV in any subfolder

`.gitignore` leaves out pictures and 3D formats, but not JSON or CSV. Keep catalogue records and local results in `data/`, which it also leaves out. Extend the guard before the sync runs for the first time.

## Architecture to mirror

Read these in `..\swarmholler-AA\docs` before you build a part: `ARCHITECTURE.md`, `AUTO_SYNC.md`, `GOING_LIVE.md`, and `..\swarmholler-AA\babel\README.md`.

**The application** is `babel/`: a Python standard-library HTTP server on loopback, SQLite in WAL mode, a separate worker process for slow jobs, and a React, Vite and Tailwind page that builds to one HTML file. A Cloudflare Tunnel makes the loopback port public.

**The pipeline** has four independent parts, each a scheduled task:

```
worktree -> pull request -> ci + owner-approval -> main
                                                    |
   auto_sync.py: main -> live folder (holds the data)
   go_live.py:   main -> release folder -> restart, health check, roll back on failure
   issues.py:    repairs red CI, conflicts and issues with the label agent-fix
   notices.py:   shows a Windows notice when a person is necessary
```

- Services run from a release folder beside the live folder, never from the live folder. Only data stays in the live folder. `data_home.py` finds it through an environment variable.
- `tools/launch_service.py` starts the pinned commit, so a crash or a reboot loads tested code.
- `tools/owner_only.py` lists the changes that need an approval. Agents give it with `tools/issues.py approve <number>`.
- A new database file must be in `DATABASES` in `go_live.py`, and that change must be live before the file arrives. Otherwise each release waits for the owner.

**Headless** means: `pythonw.exe` in a hidden scheduled task with logon type S4U, a start at boot, and a trigger every 2 minutes that restarts a dead service. Each child process needs `CREATE_NO_WINDOW`; `powershell -WindowStyle Hidden` still flashes. The installers need one run in an elevated PowerShell.

## Names that must differ

The neighbour's tools hold these as constants in several files. An unchanged copy would share its lock and state, or replace its tasks.

| Neighbour | Where | Here |
|---|---|---|
| `REPO_SLUG`, `LIVE_BRANCH` | `tools/auto_sync.py`, both workflows | This repository and its own live branch |
| `%LOCALAPPDATA%\SwarmhollerAutoSync` | `auto_sync.py`, `start-with-windows.ps1`, `babel/notices.py` | `SwarmhollerMuseumAutoSync` |
| `swarmholler-release`, `swarmholler-agent-work` | `go_live.py`, `issues.py`, installers | `swarmholler-museum-release`, `swarmholler-museum-agent-work` |
| Tasks `Swarmholler AA - …`, `Babel …` | `go_live.py`, `issues.py`, `ops/windows/*.ps1` | `Swarmholler Museum - …` |
| `SWARMHOLLER_*`, `BABEL_*` | `data_home.py`, `launch_service.py`, services | `MUSEUM_*` |
| `SWARMHOLLER_GH_TOKEN` | `auto_sync.py`, `start-with-windows.ps1` | An own variable: the neighbour's `-Remove` deletes its variable |
| Ports 8743 and 8750 | Services | 8760 |

- **The tunnel is shared.** Add one hostname to the existing Cloudflare Tunnel. Do not replace its configuration, token or service: the library uses it.
- **GitHub settings are not in the code.** The new repository needs the ruleset on `main` (checks `ci` and `owner-approval`), the environment `owner-approval` with a required reviewer, auto-merge, and the labels `agent-fix`, `agent-working`, `agent-pr` and `needs-owner`. The approval workflow reads its rules from `main`, so `main` needs a first commit with the tools before the ruleset starts.

## The link to the library

The library's data is in `..\swarmholler-AA\babel\data\user-library.sqlite3`. Books are in `items`, their files in `item_files`.

- This project has its own database. It never writes to the library's database and adds no tables to it.
- SQLite has no foreign keys between files. Store a reference with the library's `items.id` **and** a stable key (ISBN, DOI, or `item_files.sha256`), because the library removes and merges duplicate entries.
- The library has private items of its members. A reference must not show a private title to a person who cannot see it there.
- Two patterns exist in the neighbour: a key with read-only routes for one account (`docs/TABLET.md`), and one identity for several products (`product_access`, `docs/SHARED_ACCOUNTS.md`). A successful sign-in does not give access to a product. Today the library checks only `product='library'`.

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
- The catalogue fields and the first sets to catalogue
- Who can see the site: only the owner, the library's members, or the public
- Whether accounts are shared with the library
- Whether the link to the library reads the database or uses a new read-only route

## Commands

```powershell
py -3.14 -m venv .venv; .venv\Scripts\python.exe -m pip install -r requirements.txt   # once
.venv\Scripts\python.exe -m rooms install                                            # COLMAP and Brush, once
.venv\Scripts\python.exe -m rooms -h                                                 # all commands
.venv\Scripts\python.exe -m unittest                                                 # all tests
.venv\Scripts\python.exe -m unittest test_rooms_measure                              # one file
.venv\Scripts\python.exe -m unittest test_rooms_measure.Measuring.test_the_plan_is_compared_with_the_hang   # one test
```

The tests make their own room and photographs. The test that starts Blender is skipped if Blender is not installed. There is no linter, frontend or CI yet. When they come, use the layout of the neighbour: `tools/run_tests.py`, and `npm run typecheck` and `npm run build:live` in the frontend folder.

Always use the Python of the `.venv`: it has the pinned packages.

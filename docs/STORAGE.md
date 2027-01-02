# Where the data is

This document says where each file of the museum goes, what a copy needs, and how to move the collection to a different disk or PC. It follows the library, which keeps the Reading Room on a disk of its own with a list of checksums, and its copies of GitHub on a different disk from the projects.

**State, 2 January 2027:** the folders, the names of the files and the database work as described. [The copy on a second disk](#copies) is a plan. Today `data/` is on one disk only.

## Five rules

1. **One root.** All data is below `data/` in the live folder. Code asks `museum/home.py` or `rooms/home.py` for a folder and never writes a drive letter.
2. **The database has names, not paths.** It names a picture or a sound by its checksum, and a room by the name of its folder. Thus the root can change without a change to a record.
3. **What came in does not change.** Nobody edits, renames or converts a file in `source/` or `originals/`. A better version is a new file.
4. **Separate what you can lose.** In a set and in a room, files that a program can make again go to `work/`, which anybody can delete. All others need a copy.
5. **Open formats.** SQLite, JSON, CSV, and the original picture, sound and model files. A person must be able to read the collection without this program.

## What is where

| In `data/` | Contents | If it is lost |
|---|---|---|
| `museum/museum.sqlite3` | The catalogue | Gone |
| `museum/originals/` | Pictures and sounds as they came, `<sha256>.<type>` | Gone |
| `museum/pictures/` | Smaller copies for the page, `<sha256>-<width>.webp` | Can come from `originals/`, but no command does this yet |
| `museum/backups/` | The last 10 copies of the database | See [Copies](#copies) |
| `rooms/<room>/` | The models that the page shows. Also `room.json` and `measured.json`, if `python -m rooms` made the room | `room.json` is gone. The models are days of work |
| `rooms/<room>/work/` | Steps of `python -m rooms` | `place` takes long, the rest is fast |
| `archives/<name>/` | The atlas of an archive: see [ARCHIVES.md](ARCHIVES.md#the-folder-of-an-atlas). `scans/` can be hard links to the files of the project that collected them | The project can make all but `scans/` again. The scans are gone if the project lost them too |
| `exhibitions/<set>/` | The sources and the work of one set | Gone, or days of work |
| `tools/` | COLMAP and Brush | `python -m rooms install` |
| `automation/`, `logs/`, `locks/` | The state of the tasks | They start again |

A new kind of collection gets its own folder in `data/`, a function in `museum/home.py` and a line in this table.

**A collection that is too large for this disk** stays on its own disk, as the Reading Room does. Give it a root of its own: one function in `home.py` and one variable `MUSEUM_…`. A record then keeps the name of the collection and the path below its root, with `/`. Refuse a path that leaves the root. `resolve_storage_path` in the library's `babel/server.py` is the example.

## The folder of a set

For each new set:

```
data/exhibitions/<set>/
   manifest.csv     one line for each file in source/
   source/          photographs, footage, recordings and documents, as they came
   catalogue/       what we know, as JSON, and the script that sends it to the museum
   made/            models, textures, clean sound: results that took work
   work/            tests, previews, notes of agents: delete it when the set is complete
```

- **The name** has lower-case letters, digits and hyphens: `<artist or title>-<place>-<year>`, for example `example-gallery-2026`. Do not change it later. A room in `data/rooms` has the same name, and `-<room>` at the end if there are more rooms.
- **One set is one folder.** More rooms or a second visit do not make a second one.
- **`manifest.csv`** has the columns `relative_path`, `bytes`, `sha256`, `original_filename`, `source`, `rights` and `notes`. The first four and `notes` have the same names as in the list of the Reading Room, so one program can read both. `source` says who made the file, when it came, and from where.
- **An old version** that you still need stays in `made/`, with the date in its name.
- **Paths in JSON and CSV** are relative, with `/`: in a set from the folder of the set, in `room.json` from the folder of the room.
- **A file that stays in a different place**, for example a large print file, also gets a line, with its full path in `source`.

The first two sets are older than this rule. The first has no folder here, because its sources stayed in their own place. The second has five folders with their own order, and some files there have full paths. Do not move them: the scripts of the set need these places.

## The database

`data/museum/museum.sqlite3`, SQLite in WAL mode. `museum/schema.sql` has the tables.

- **The id** of a record is a UUID and never changes. It is also in the address of its page.
- **Times** are milliseconds since 1970, in UTC.
- **A delete** sets `deleted_at`. The record and its files stay. If a picture is taken off a record, its original also stays.
- **The fields** of a record are JSON in `details`. A new field needs no change to the tables.
- **Do not copy the file while the site runs.** The last changes can be in `museum.sqlite3-wal`. Use the backup function of SQLite, as `back_up` in `tools/go_live.py` does.

**To change the tables:** `schema.sql` runs at each start, so it can only add. If a new version fails, the earlier version starts again with the same database and must be able to read it. A change that does more than add needs a step of its own:

1. One transaction, with `PRAGMA foreign_key_check` before its end.
2. A number in `PRAGMA user_version`, so that it runs one time. The number is `VERSION` in `museum/catalogue.py`, 1 today.
3. A test that starts with the old tables and with records in them.

`renew` in `museum/catalogue.py` is the example. It opened the kinds of record: since then, `fields.py` has the only list, and a new kind needs no change to the tables. A version from before this change starts with the new tables, but its search page fails if a record has a kind that it does not know. Thus enter the first record of a new kind after the version that knows it is live.

`go_live.py` copies the database before it starts a new version.

## Copies

**Today:** `go_live.py` copies the database to `data/museum/backups`, only when a new version goes live. It keeps 10. This helps against a bad version, but not against a broken disk, because the copies are on the same disk. The museum makes no copy of pictures, sounds, rooms and sources. Some photographs are also in the owner's own folders on other disks, but no list says which.

**The plan, not built.** It follows the library's copy of GitHub, `..\swarmholler-AA\docs\REPOSITORIES.md`:

| Question | Answer |
|---|---|
| Where | A different disk from the live folder. The owner decides which. A variable names the folder |
| When | Each day, and before each new version |
| What | All of `data/`, without `tools/`, `automation/`, `logs/`, `locks/` and each `work/` |
| Form | The same folders and names, so a person can copy a file back without a program |
| The catalogue | A copy by SQLite, and the same records as JSON |
| A file that changed or is gone | Its old version goes to `kept/<time>/`. The program deletes nothing |
| The list | `MANIFEST.csv` with path, size and SHA-256 of each file |
| Check | Each new copy is compared with its checksum. Each 7 days, all are |
| The disk is away, or has less than 20 GB free | It waits, and a Windows notice tells the owner |

It is complete only when a test starts the museum from the copy.

## Move to a different PC

Tested on 2 January 2027 with a copy of `museum/` and `rooms/` in a different folder: the catalogue, all pictures and all rooms were the same as on the live site.

1. Remove the tasks: `ops\windows\install-tasks.ps1 -Remove`. Make sure that `http://127.0.0.1:8760` does not answer.
2. Clone the repository on the new PC, and change to the branch `live`.
3. Copy `data/`.
4. Make the `.venv` and run `python -m rooms install`. The commands are in `CLAUDE.md`.
5. Run `ops\windows\install-tasks.ps1` as administrator.
6. Move the library too, or set `MUSEUM_LIBRARY_DATA` and `MUSEUM_LIBRARY_SERVICE`. Without the library, references have no link and nobody can sign in from outside.
7. Move the entry in the Cloudflare Tunnel.

The other steps are not tested.

**To try a copy** without a change to the live site, start the service with `MUSEUM_DATA_ROOT` and a free port, as in [WEBSITE.md](WEBSITE.md#work-on-it).

**Limit:** `launch_service.py` and `go_live.py` always use `data/` in the live folder. To put only the data on a different disk, change these two first.

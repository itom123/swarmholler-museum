# Where the data is

This document says where each file of the museum goes, what a copy needs, and how to move the collection to a different disk or PC. It follows the library, which keeps the Reading Room on a disk of its own with a list of checksums, and its copies of GitHub on a different disk from the projects.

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
| `museum/backups/` | The database before each of the last 10 versions | See [Copies](#copies) |
| `rooms/<room>/` | The models that the page shows. Also `room.json` and `measured.json`, if `python -m rooms` made the room | `room.json` is gone. The models are days of work |
| `rooms/<room>/work/` | Steps of `python -m rooms` | `place` takes long, the rest is fast |
| `archives/<name>/` | The atlas of an archive: see [ARCHIVES.md](ARCHIVES.md#the-folder-of-an-atlas). `scans/` can be hard links to the files of the project that collected them. The copy on the second disk has them as full files | The project can make all but `scans/` again. The scans are gone if the project lost them too |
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
   work/            all that is not a result: see "When a set is approved"
```

- **The name** has lower-case letters, digits and hyphens: `<artist or title>-<place>-<year>`, for example `example-gallery-2026`. Do not change it later. A room in `data/rooms` has the same name, and `-<room>` at the end if there are more rooms.
- **One set is one folder.** More rooms or a second visit do not make a second one.
- **`manifest.csv`** has the columns `relative_path`, `bytes`, `sha256`, `original_filename`, `source`, `rights` and `notes`. The first four and `notes` have the same names as in the list of the Reading Room, so one program can read both. `source` says who made the file, when it came, and from where.
- **An old version** that you still need stays in `made/`, with the date in its name.
- **Paths in JSON and CSV** are relative, with `/`: in a set from the folder of the set, in `room.json` from the folder of the room.
- **A file that stays in a different place**, for example a large print file, also gets a line, with its full path in `source`.

The first two sets are older than this rule. The first has no folder here, because its sources stayed in their own place. The second has five folders with their own order, and some files there have full paths. Do not move them: the scripts of the set need these places.

## When a set is approved

The owner's rule (2 January 2027): do not use the disk for work that is finished. When the catalogue of a set is made and the owner approves it, its working files go.

**Only the owner approves**, in words. Before that, nothing goes because of this rule. After that, the working files need no second question. Ask about a file if it is not clear that it is one.

| Stays | Goes |
|---|---|
| `manifest.csv`, `source/`, `catalogue/` | Tests, proofs, previews and comparisons |
| `made/`: the models, textures, measurements and clean sound that the page or a correction needs | Trial builds and earlier versions |
| The programs of the set | Notes and logs of agents, caches, environments |
| The film | Frames cut out of it, if the film and the command that cuts them are still there |

1. **Make a list** with the size of each folder that goes.
2. **Prove that the rest is sufficient.** Copy only the files that stay to a different folder, and build the models there. A program can read a small file in a folder that looks like work. Move such a file to `made/` or keep it.
3. **Delete**, then look at the page of the set.
4. **Clear the copy too:** `tools\copies.py --now`, then `tools\copies.py --clear exhibitions/<set>`, and the same for each room. Otherwise the second disk keeps all that was deleted.
5. **Delete the test folder** of step 2.

For a new set, put these files into `work/` from the start, also the frames of a film. The daily copy leaves `work/` out, and the end is then one folder to delete.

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

There are two kinds:

- **Before each new version,** `go_live.py` copies the database to `data/museum/backups`. It keeps 10. This helps against a bad version.
- **One time each day,** `tools/copies.py` copies all data to a folder on a different disk. This helps against a broken disk.

The task `Swarmholler Museum - copies` looks each hour if a copy is due, so a computer that was off, or a disk that was away, makes no gap of a full day. The folder for the copies is not in this document, because it is a private path. `tools\copies.py --status` shows it.

| In the folder of the copies | Contents |
|---|---|
| `data/` | The files as they are in the museum, with the same folders and names |
| `catalogue.json` | All tables of the database as text |
| `MANIFEST.csv` | Path, size, SHA-256 and the time of the last check, for each file |
| `kept/<time>/` | Files that changed or were deleted in the museum, as they were before that run |
| `READ-ME.txt` | How to get files back without a program |

**Not copied:** `tools/`, `automation/`, `logs/` and `locks/`, the `work/` directly in the folder of a set or a room, `__pycache__` and `node_modules`. Links are not followed: the result names them. A collection with a root of its own needs a copy of its own.

- **Nothing is deleted by itself.** `kept/` grows until a set is approved. Then `--clear` removes the old versions of this set or room. It changes nothing in `data/`.
- **Each new copy is read again** and compared with its checksum. After 7 days, each copy is read again.
- **A damaged copy** is set aside and made again, and a notice tells it.
- **Damage in the museum does not reach the copy.** If the content of a file is different but its size and date are not, the copy keeps the earlier version, and a notice names the file.
- **A damaged or missing catalogue** never replaces the last good copy.
- **Only the Windows account of the owner and the system** can open the folder, because original photographs can have a place in them.

| Event | Result |
|---|---|
| The disk is away, or would have less than 20 GB free | It waits and tries again each hour. After 2 days without a complete copy, there is a notice |
| A file is in use, or changes during the copy | The others are copied. This one is tried again in the next hour |
| The run is broken off | The next run continues. `MANIFEST.csv` is saved each minute |
| The folder has the copy of a different museum | Nothing is written, and there is a notice |

```powershell
.venv\Scripts\python.exe tools\copies.py --status          # the folder and the last result
.venv\Scripts\python.exe tools\copies.py --now             # copy now
.venv\Scripts\python.exe tools\copies.py --check           # copy now, and read each copy again
.venv\Scripts\python.exe tools\copies.py --to <folder>     # one time: the folder, on a different disk
.venv\Scripts\python.exe tools\copies.py --clear exhibitions/<set>     # when the owner approved the set: delete its old versions
```

**To get a file back,** copy it from `data/` or `kept/`. Do not start the museum in the folder of the copies, because it would change the copy. Copy `data/` to a different place first.

## Move to a different PC

Tested on 2 January 2027 with a copy of `museum/` and `rooms/` in a different folder: the catalogue, all pictures and all rooms were the same as on the live site.

1. Remove the tasks: `ops\windows\install-tasks.ps1 -Remove`. Make sure that `http://127.0.0.1:8760` does not answer.
2. Clone the repository on the new PC, and change to the branch `live`.
3. Copy `data/`, or take it from the [copy on the second disk](#copies).
4. Make the `.venv` and run `python -m rooms install`. The commands are in `CLAUDE.md`.
5. Run `ops\windows\install-tasks.ps1` as administrator, and set the folder for the copies with `tools\copies.py --to <folder>`.
6. Move the library too, or set `MUSEUM_LIBRARY_DATA` and `MUSEUM_LIBRARY_SERVICE`. Without the library, references have no link and nobody can sign in from outside.
7. Move the entry in the Cloudflare Tunnel.

The other steps are not tested.

**To try a copy** without a change to the live site, start the service with `MUSEUM_DATA_ROOT` and a free port, as in [WEBSITE.md](WEBSITE.md#work-on-it).

**Limit:** `launch_service.py` and `go_live.py` always use `data/` in the live folder. To put only the data on a different disk, change these two first.

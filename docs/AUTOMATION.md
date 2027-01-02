# Automation

```
worktree --push--> pull request --ci + owner-approval--> main --sync--> live folder
live folder --sync--> live branch --ci--> main
main --going live--> release folder --> website
issue (agent-fix) --> fixing agent --> pull request --> main
```

The automation publishes, tests, merges, and takes the website live.

## What can be public

The repository is public, so `tools/guard.py` has a list of what **may** go there. All other files are private. A file is refused if one of these is true:

- It is not in a place on the list, or it has a different file type. For example, `docs/` has only `.md` and `rooms/` has only `.py`. The files of the page that are JSON, SVG or HTML are named one by one in `NAMED`.
- It is not text, it is larger than 1 MB, or it has packed data in it, such as a picture.
- It contains a login, a key, an email address or the folder of a Windows user.

The guard runs four times: before each `git push` (a hook), in the sync, before the fixing agent publishes, and in `ci` on GitHub. The hook also reads the commits between, so a picture that a later commit removes is refused too.

**A new folder or file type:** add it to `PLACES`, or a single file to `NAMED`, in the same pull request. Add only what the code needs. Do not add a type that can hold a picture, a 3D model or a catalogue record.

**Limit:** the guard cannot see that ordinary text is a catalogue record. Do not write real records in documents or tests.

## The live folder

`swarmholler-records` is the live folder. It is on the branch `live` and holds `data/`. Files that you save there are public in some minutes, if the guard lets them through. Use a worktree for work:

```powershell
git worktree add ..\swarmholler-museum-agent-work\<name> -b <branch> origin/main
```

- A worktree has no `.venv` and no `data/`. Use the Python of the live folder. To use its rooms, set `MUSEUM_DATA_ROOT` to the live folder.
- Send a pull request into `main` and turn on auto-merge: `gh pr merge <number> --auto --squash`.
- When it is merged, remove the worktree and its local branch.

CI takes about 2 minutes. A merged change is in the live folder about 5 minutes later.

## Sync

The task `Swarmholler Museum - sync` runs `tools/auto_sync.py` every 2 minutes. Each run:

1. Looks at the edits, waits 60 seconds and looks again. It saves them only if nothing changed meanwhile.
2. Takes `main` into the live folder, if `ci` passed. It never writes over an edit that is not saved.
3. Pushes the live branch. If GitHub has unknown commits on it, they are kept in a branch `kept/...`.
4. Moves `main` to the newest commit of the live branch that passed `ci`.

A private file that is new stays where it is, and the rest goes on. If a published file changes and is not permitted, nothing is saved.

`tools\auto_sync.py --status` shows the last result:

| Result | Meaning |
|---|---|
| `Current` | The live folder, GitHub and `main` are the same |
| `WAITS` | Normal: an edit is not complete, or CI runs |
| `NEEDS A LOOK` | A refused file, a conflict or red CI. The fixing agent repairs red CI. The rest needs a person |

**A conflict:** in the live folder, run `git merge origin/main`, resolve the files and commit.

## Checks on GitHub

A rule protects `main`: no deletion, no forced push, and only commits that passed two checks.

- **`ci`** runs the guard on each file, all tests on Windows, and builds each part of `museum/` that has a `package.json`. Blender is not there, so its test is skipped. Run the tests on this PC if you change `blender_room.py`, `build.py` or `check.py`.
- **`owner-approval`** passes immediately, unless a pull request changes the automation, the tables of the database, or what the build of the page installs and runs. `OWNER_ONLY` in `tools/owner_only.py` has the list. Then it waits for an approval. Agents give it, not the owner: `tools\issues.py approve <number>`. The list comes from `main`, so a pull request cannot make it shorter for itself.

To stop a merge, convert the pull request to a draft.

## Fixing agent

The task `Swarmholler Museum - fixing agent` runs `tools/issues.py work` every 5 minutes. Each run does one step, in this order:

1. **Red `main` or live branch:** repeats the failed jobs once, then repairs the cause in a pull request.
2. **Open pull requests of the owner's account:** repairs red CI and conflicts, and approves and merges what passed. It waits until a branch of a different author is quiet for 15 minutes. It ignores drafts.
3. **Issues with the label `agent-fix`** that the owner's account opened, the oldest first.

To file an issue, write the text on standard input: `tools\issues.py new --title "..."`. The tool refuses private details.

- The agent works in its own clone. It can read and edit there. It cannot run commands or open other folders.
- It has 3 rounds for each issue or pull request, and 5 USD for each round. Then the label `needs-owner` and a notice tell the owner.
- A comment of the owner on a paused issue starts it again. On a pull request, remove the label.
- Issues and comments from other people are ignored.

## Going live

The task `Swarmholler Museum - going live` runs `tools/go_live.py` every 5 minutes. If `museum/` or `requirements.txt` changed on `main` and `ci` passed, it:

1. Copies that version to `..\swarmholler-museum-release\releases\<commit>` and builds the page there, and each other folder of `museum/` that has a `package.json`. The old version runs meanwhile.
2. Copies the database to `data/museum/backups`. It keeps the last 10. Pictures, sounds, rooms and sources are not in this copy: see [STORAGE.md](STORAGE.md#copies).
3. Waits until no change is being saved, writes the version to `pin.json`, and starts the site again.
4. Asks the site for its version, its page and its catalogue. If one is missing after 60 seconds, the earlier version comes back, the fixing agent gets an issue, and the owner gets a notice. The same version is not tried again.

The task `Swarmholler Museum - site` runs `tools/launch_service.py`, which starts the version in `pin.json`. Windows starts it again within 2 minutes if it stops. So a crash or a restart of the PC always loads a tested version, never the files in the live folder.

- `tools\go_live.py --status` shows the last result. `--again` tries a version again that failed.
- A rollback does not change the catalogue back. Changes to the tables only add; [STORAGE.md](STORAGE.md#the-database) has the steps for all others.
- Logs: `data/automation/automation.log`, `data/logs/museum.log`, and `launch.log` in the release folder.

## Tasks on this PC

`ops\windows\install-tasks.ps1` installs six hidden tasks: the sync, the fixing agent, the site, going live, the [daily copy](STORAGE.md#copies), and the notices. It also turns on the hook.

- **In an ordinary PowerShell,** the tasks work while the owner is signed in. Tasks that start with Windows already stay as they are.
- **In PowerShell as administrator,** all tasks but the notices start with Windows, also without a sign-in. For this, the installer copies the login of `gh` to the user environment variable `MUSEUM_GH_TOKEN`. The variable is not encrypted: a program that runs as the owner can read it. After a new `gh auth login`, run the installer again.
- `-Remove` removes the tasks and the variable.
- To pause one: `Disable-ScheduledTask 'Swarmholler Museum - sync'`.

The state, the log and the notices are in `data/automation/`. They are not in `%LOCALAPPDATA%`, because the Claude desktop app sees a private copy of that folder.

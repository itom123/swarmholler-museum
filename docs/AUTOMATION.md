# Automation

```
worktree --push--> pull request --ci + owner-approval--> main --sync--> live folder
live folder --sync--> live branch --ci--> main
issue (agent-fix) --> fixing agent --> pull request --> main
```

The automation publishes, tests and merges. It does not start a service or a website, because there is none yet.

## What can be public

The repository is public, so `tools/guard.py` has a list of what **may** go there. All other files are private. A file is refused if one of these is true:

- It is not in a place on the list, or it has a different file type. For example, `docs/` has only `.md` and `rooms/` has only `.py`.
- It is not text, it is larger than 1 MB, or it has packed data in it, such as a picture.
- It contains a login, a key, an email address or the folder of a Windows user.

The guard runs four times: before each `git push` (a hook), in the sync, before the fixing agent publishes, and in `ci` on GitHub. The hook also reads the commits between, so a picture that a later commit removes is refused too.

**A new folder or file type:** add it to `PLACES` in the same pull request. Add only what the code needs. Do not add a type that can hold a picture, a 3D model or a catalogue record.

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

- **`ci`** runs the guard on each file, and all tests on Windows. Blender is not there, so its test is skipped. Run the tests on this PC if you change `blender_room.py`, `build.py` or `check.py`.
- **`owner-approval`** passes immediately, unless a pull request changes the automation. `OWNER_ONLY` in `tools/owner_only.py` has the list. Then it waits for an approval. Agents give it, not the owner: `tools\issues.py approve <number>`. The list comes from `main`, so a pull request cannot make it shorter for itself.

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

## Tasks on this PC

`ops\windows\install-tasks.ps1` installs three hidden tasks: the sync, the fixing agent, and the notices. It also turns on the hook.

- **In an ordinary PowerShell,** the tasks work while the owner is signed in.
- **In PowerShell as administrator,** the sync and the fixing agent start with Windows, also without a sign-in. For this, the installer copies the login of `gh` to the user environment variable `MUSEUM_GH_TOKEN`. The variable is not encrypted: a program that runs as the owner can read it. After a new `gh auth login`, run the installer again.
- `-Remove` removes the tasks and the variable.
- To pause one: `Disable-ScheduledTask 'Swarmholler Museum - sync'`.

The state, the log and the notices are in `data/automation/`. They are not in `%LOCALAPPDATA%`, because the Claude desktop app sees a private copy of that folder.

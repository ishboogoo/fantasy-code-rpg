# Does the game beat Claude Code alone?

The game's first promise is that it does real work better than one AI app by itself. This folder tests that: ten coding tasks, each done twice, once in the game and once in Claude Code alone, then scored by checks that neither side sees.

**No results yet.** The checks and the runner are tested; the real runs still have to be made on a computer where Claude Code is signed in.

## Run it

You need Node 22.18 or newer, Git, and Claude Code signed in. The game needs the same three.

- **Windows:** double-click `Start-Windows.cmd`.
- **Mac:** double-click `Start-Mac.command`.
- **Terminal:** `node run.mjs`

Before you start:

- It uses your Claude plan. The game started six Claude runs for each task in our rehearsal, so expect about 120 Claude runs in all: 70 for the main comparison, 20 short ones for the blind review and 30 to see whether the guild's lessons help.
- Claude works in a new folder, `fcrpg-comparison` in your home folder, and **may run commands there without asking you**. It isn't locked into that folder, so don't run this on a computer you can't risk.
- You can close the window at any time. Start it again and it carries on. If Claude's usage limit is reached, it stops, doesn't count that run, and waits for you to start it again.

At the end it writes `report.html` and `results.json` in that folder.

| Option | What it does |
|---|---|
| `--try` | One small task on both sides, to see that everything works |
| `--only 07,08` | Just these tasks |
| `--repeat 3` | Every task three times, for a steadier answer |
| `--no-lessons` | Skips the last part, which replays five tasks with the lessons earlier tasks left behind |
| `--trained` | Also plays the game with heroes at rank 2, who may run commands |
| `--model <name>` | Another model, the same on both sides (default `claude-sonnet-5-6`) |
| `--game <version>` | Another version of the game (default: the newest on `main`, fixed from the first start) |

## The tasks

| # | Task | Kind | From |
|---|---|---|---|
| 01 | Undone battles counted wrongly | fix | the game's own history |
| 02 | Dropped quest can't be marked done | fix | the game's own history |
| 03 | Losing first makes a win pay more | fix | the game's own history |
| 04 | Clicking to walk in town misbehaves | fix | the game's own history |
| 05 | Files blamed on the hero by mistake | fix | the game's own history |
| 06 | A pause switch for the whole guild | build | the game's own history |
| 07 | Sales report from a ticket export | build | a small new app |
| 08 | Timetable goes wrong after midnight | fix | a small new app |
| 09 | Waiting list for class sign-ups | build | a small new app |
| 10 | Duplicate finder takes minutes | improve | a small new app |

The scoring rules were written before any run: [SCORING.md](SCORING.md).

## Check the checks

`node check-the-checks.mjs --game <a clone of the game>` uses no AI. It shows that every task's starting code fails, that the known right answer passes everything, and that known half-right answers are caught. `node --test test/verdict.test.mjs` tests the verdict rule.

`test/pretend-claude.mjs` is a stand-in that pastes in known answers. It only rehearses the runner. Nothing it produces is a result.

To add a task, copy a folder in `tasks/`: the request in `task.json`, the checks in `hidden/`, a right answer, and at least one half-right one.

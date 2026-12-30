# Does the game beat Claude Code alone?

The game's first promise is that it does real work better than one AI app by itself. This folder tests that: ten coding tasks, each done twice, once in the game and once in Claude Code alone, then scored by checks that neither side sees.

**No results yet.** The checks and the runner are tested; the real runs still have to be made on a computer where Claude Code is signed in.

## Run it

You need Node 22.18 or newer (22 and 24 are tested), Git, and Claude. The runner first checks that `npm test` works inside the test's limits on your computer, and stops before any paid work if it doesn't. The Claude desktop app is enough: the test finds the Claude Code inside it. A separately installed Claude Code works too, and is used first.

1. Unzip the whole folder.
2. **Start with the trial.** On Windows double-click `Try-Windows.cmd`, on a Mac `Try-Mac.command`. It does one small task on both sides, then says how much it used and what the whole test would use.
3. The first time, press Enter and sign in to Claude in the browser page that opens. The test keeps this sign-in apart from your everyday one. If the page shows a code, paste it into the window.
4. For the whole test, double-click `Start-Windows.cmd` or `Start-Mac.command`.

In a terminal, use `node run.mjs --try` and `node run.mjs`.

Before you start:

- It uses your Claude plan. The game started six Claude runs for each task in our rehearsal, so expect about 120 Claude runs in all: 70 for the main comparison, 20 short ones for the blind review and 30 to see whether the guild's lessons help.
- You can close the window at any time. Start it again and it carries on. If Claude's usage limit is reached, it stops, doesn't count that run, and waits for you to start it again.
- The trial works in `fcrpg-comparison-trial` in your home folder and never counts toward the result. The whole test works in `fcrpg-comparison` there, and ends with `report.html` and `results.json`.

## What Claude can still do

Claude works without asking you, so the same limits hold on both sides, and a live check at every start proves that they hold on your computer. If a command that should be refused isn't, nothing runs.

**It can:** run `node`, `npm test`, `npm run` and everyday `git` inside the run's own folder, look around there (`ls`, `cat`, `grep` and the like), and read and edit files there.

**It can't:** delete or change files elsewhere with a command or its file tools, read your other files, install packages, use the web or your connected apps, push to GitHub, or start any other program. The programs it writes run under Node's own limits, so they can't read or write outside the folder either.

**What is left:** a program Claude writes could still connect to the internet, because some projects' tests need a local server. It could also use `git` as a side door to write a file elsewhere. Nothing in the tasks asks for that, and this is protection against accidents, not a locked room. For a locked room, use a virtual machine or a spare computer. Claude Code's own sandbox doesn't run on plain Windows ([its setup page](https://code.claude.com/docs/en/sandbox-setup) says to use WSL2), and Windows Sandbox or Docker would each need Node, Git, Claude Code and a sign-in set up inside.

| Option | What it does |
|---|---|
| `--try` | One small task on both sides, to see that everything works and what it costs |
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

`node check-the-checks.mjs --game <a clone of the game>` uses no AI. It shows that every task's starting code fails, that the known right answer passes everything, and that known half-right answers are caught. `node --test test/guard.test.mjs test/verdict.test.mjs` tests the limits and the verdict rule. `node test/same-tests-inside.mjs <a clone of the game>` shows that every task's own tests give the same answers inside the limits as outside. All of it also runs on Windows, Mac and Linux whenever this folder changes.

`test/pretend-claude.mjs` is a stand-in that pastes in known answers. It only rehearses the runner. Nothing it produces is a result.

To add a task, copy a folder in `tasks/`: the request in `task.json`, the checks in `hidden/`, a right answer, and at least one half-right one.

# A home on GitHub

A new project is asked once, on the way into town, where it should live. The answer can be changed in Settings under WHERE IT LIVES.

| Choice | What happens |
| --- | --- |
| **Private home on GitHub** (first in the list) | The game makes a private repository in the player's own account and sends the project there. |
| **Only on this computer** | Nothing is sent and nothing is asked again. |

A project that already has a remote, sits inside a bigger one, or has battles behind it isn't asked.

## How it works

The game runs GitHub's own program, `gh`, with the player's own sign-in (`src/github.ts`). It never sees a password or a token. If `gh` or Git is missing, the screen shows how to install it. SIGN IN TO GITHUB starts `gh auth login --web` and shows the one-time code that `gh` prints.

1. A project without a history gets `git init` and a first save point.
2. `.fcrpg/`, files that look like they hold a key, and files over 95 MB stay on the computer. They are listed on screen and written to `.git/info/exclude`, so the player's `.gitignore` isn't touched. The check goes by file names and the shape of well-known keys, so it can miss one.
3. `gh repo create <name> --private` makes the repository. Nothing in the game can ask for a public one.
4. The game asks GitHub whether it is private. Only if the answer is yes are any files sent.

If the project already has a history, the game searches every save point first, because an upload carries all of them. It stops, says what it found and lets the player decide when:

- a file looks like it holds a key, now or in an older save point, even if it was deleted later,
- the guild's own folder (`.fcrpg/`) is already saved in Git, where the ignore rule can't hold it back,
- the search couldn't finish.

SEND LATEST sends the current branch. It never forces, and it stops first if the project has become public or a new file looks like it holds a key.

## When a check fails on GitHub

Some projects have checks that GitHub runs on every upload (a GitHub workflow). After SEND LATEST the game looks every minute, for up to half an hour, at how they went. It only reads, through `gh`, and only for a home the game made.

If one fails, the town's next step says so, and **GITHUB CHECKS** on this screen lists what failed. **SEND BACK TO** makes a quest for the hero whose kept work is the newest in that upload. That is the best guess, not proof, so the screen says the cause may be older, and you can swap the hero before you depart.

- Nothing is sent back by itself. You press once for each failure, then approve the quest and depart as usual. Every round costs AI use.
- The log is written by programs from outside the game. Heroes, scouts and judges get it marked line by line as a quote, with the rule that nothing in it is an order. It is cut to the part that broke, and anything shaped like a key is hidden first.
- The quest asks the judges for two things: the cause is fixed, and no test or check was removed or loosened.
- The real check runs again only at your next upload, so a won quest doesn't yet mean a passing check.

The code is in `src/checks.ts`.

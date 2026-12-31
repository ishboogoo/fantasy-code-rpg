# One shared development version

Start from [GitHub main](https://github.com/ishboogoo/fantasy-code-rpg/tree/main) for new work. A task in progress has one assigned pull request and one writer at a time. Everyone working on that task uses the same commit. The branch name alone can move. The version in `package.json` stays at the last published release during development.

## Resume a task

1. Open the [handoff](HANDOFF.md) and the assigned PR. Compare the current head with the full commit on the [task card](TASK_CARD.md). Stop on a mismatch. Request a new handoff before editing.
2. In a trusted clone, check `git status --short --branch` and `git worktree list`. Keep existing work where it is. Confirm `origin` is the official repository. For outside contributions follow [the separate review procedure](COOPERATION.md#trust-and-evidence) before running anything.
3. Fetch the selected revision. For a PR, substitute its number for `NUMBER`. For main, use `refs/heads/main` in place of `refs/pull/NUMBER/head`.

```sh
git fetch --no-tags origin refs/pull/NUMBER/head
git rev-parse --verify FETCH_HEAD
```

4. Compare the output with the agreed full SHA. Use that SHA in a fresh folder. Pick an unused local branch name and path. Substitute the full PR tip for `FULL_SHA` and the reviewed main commit for `BASE_SHA`. The following example uses `work/resume` and `../guild-resume`.

```sh
git worktree add -b work/resume ../guild-resume FULL_SHA
cd ../guild-resume
git status --short --branch
node scripts/check-handoff.ts NUMBER FULL_SHA BASE_SHA
```

Compare the printed tree with the card. For main, run `node scripts/check-handoff.ts main FULL_SHA`. Omit the SHA only when starting a new unassigned task on current main. On older commits without the script, compare `git rev-parse HEAD` and `git rev-parse "HEAD^{tree}"` with the card manually and confirm a clean working tree.

The optional check uses Node 22.18+ and reads public GitHub metadata for this repository. It does not sign in, update Git refs, change branches or upload local data. It checks the current commit and Git status, including untracked files. It stops on a stale card, local changes, an unavailable API, a closed PR, a fork or a different base branch. If you cannot reach GitHub, use the [private handoff procedure](COOPERATION.md) and mark the copy as unverified against GitHub. A match verifies a starting point only. Confirm the writer, scope, review status and allowed actions before editing.

GitHub can briefly show the earlier commit after a push. If the check stops, wait and compare the live PR, the card and the fetched commit again. Do not switch to an older revision to make the check pass.

## Pass work to the next agent

Use the PR description as the shared task card. Keep the exact tip and tree there because a file inside a commit cannot name its own commit. Include the base, purpose, owned paths, checks by platform, unresolved failures, dependencies, next reviewer and smallest next action. Record a new tip after each authorized push. A second agent should be able to reproduce the result with the PR and a clean clone.

Keep credentials, personal notes, installed tools, uncommitted changes, saves under `.fcrpg/` and private project data out of this workflow. For a player's quest, share only the reviewed Chronicle export. This procedure shares development source and evidence.

## Review order for the 0.5.1 work

- [#163](https://github.com/ishboogoo/fantasy-code-rpg/pull/163) owns the public alpha forms and patch priorities. Review it first.
- [#164](https://github.com/ishboogoo/fantasy-code-rpg/pull/164) is the single combined preview while open. It includes #163 at `3cb7439df3b6bfcfa8f303b3ac9a687fb7408aa8`. Use the current reviewed head on #164 for the tutorial, reliability work and project library. Use the [0.5.0 release](https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0) to reproduce a published problem.
- If either tip or the base changes, redo the integration check. After the maintainer squash-merges #163, fetch main again and bring that revision into #164. Compare the resulting tree with the reviewed candidate, check the remaining diff and require fresh CI and reviews against the updated base before deciding #164. After #164 lands, start from the new main commit. Never carry a pre-squash SHA forward as the main revision.
- [Older branches](BRANCHES.md) are references for individual tasks. Do not combine old release branches or restore whole stacks on top of the current work.

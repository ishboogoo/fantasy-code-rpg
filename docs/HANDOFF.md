# Handoff for the next coding agent

Public notes for people and coding agents. Start with [the working agreement](COOPERATION.md). Keep local project data and private coordination out of Git.

## Start or resume on any device

Follow the [shared development guide](SHARED_DEVELOPMENT.md) to check a revision from Windows or Linux. The [branch inventory](BRANCHES.md) explains how earlier drafts relate to current work. The alpha forms and first adventure landed on main through #163 and #164. Start new tasks from current main.

Use the shared GitHub repository as the source of truth. For new work, fetch `origin/main` and branch from it in a fresh worktree. For unfinished work, find its open PR first. Use the same branch and compare the full commit ID with the latest handoff. A published package can lag behind both.

```sh
git status --short --branch
git worktree list
git fetch --no-tags origin
git rev-parse origin/main
```

For a PR from this repository, replace `BRANCH` with its actual head branch. Check `git rev-parse origin/BRANCH` against the recorded tip. If it moved, read the changes and agree on the new starting point before editing. If the tip matches, use a clean checkout of that branch and verify `git rev-parse HEAD`. For outside contributions, follow the [separate review process](COOPERATION.md) before running anything.

Before switching devices or agents, leave an authorized, reviewed commit on the shared branch and update the PR with the goal, tip, tests, remaining decisions and next writer. One writer at a time per branch. If work must stay local, mark it as pending and use the private handoff in the [working agreement](COOPERATION.md). Uncommitted files, stashes, installed tools, credentials, saves and chat history do not travel with Git.

## Public alpha · 2026-12-30

- [#160](https://github.com/ishboogoo/fantasy-code-rpg/pull/160) shipped [0.5.0](https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0) at `6861299bb62ee39e9301b6fad9fb85c390278c20`. Use the tag to reproduce the alpha, including [upgrade notes](../CHANGELOG.md#050). Start fixes from current main. Check the [patch priorities](../ROADMAP.md#patch-priorities-for-051) and [open PRs](https://github.com/ishboogoo/fantasy-code-rpg/pulls) before taking a task. Earlier draft releases and combined branches predate this baseline.
- [#154](https://github.com/ishboogoo/fantasy-code-rpg/pull/154) added Windows fixes and cross-agent contribution guidance. [#158](https://github.com/ishboogoo/fantasy-code-rpg/pull/158) integrated the guild pane, Tavern, War Room, queue, Vault, portable Chronicle, guided play, artwork and battle cues. The separate draft stages are already included.
- [#159](https://github.com/ishboogoo/fantasy-code-rpg/pull/159) updates the desktop packaging tools. Use the exact Node version from `desktop/package.json` for desktop builds. See [desktop checks](../desktop/README.md#working-on-it).
- A version change on `main` can publish immediately. Review the current [release notes](../CHANGELOG.md#050) and [offline artwork instructions](OFFLINE_ART.md) before preparing a release. Earlier release drafts predate the combined changes.

Start with [CONTRIBUTING.md](../CONTRIBUTING.md), [docs/MAINTAINING.md](MAINTAINING.md), [ROADMAP.md](../ROADMAP.md) and [docs/DECISIONS.md](DECISIONS.md). How releases work: [docs/RELEASING.md](RELEASING.md).

## First adventure checks

The published 0.5.0 build predates the tutorial and project library. Check current main, the [roadmap](../ROADMAP.md) and [desktop guide](../desktop/README.md) before continuing. Run the normal checks, then play a fresh practice guild in both languages. Try the level questions, switch levels with an unsent quest, return from Party to the second quest, and verify that answering a goal leaves the work pending until Keep. Test the archive on throwaway folders, including a nested project with unrelated staged files. Check provider failure recovery with fixtures only.

Record the version or commit, language and how far a new player got, including where they stopped. Ask what they expected **Yes** to do, whether they knew practice was simulated and what they thought **Keep** would change. Separate reports from the published game from development builds. Automated walkthroughs check behavior and cannot tell us what a player understood.

Keep the 30-second Windows shutdown check intact. Record CPU load, time to hide, process exit and child cleanup for both practice and launcher closes. Repeat on an idle PC and in the packaged app before release. See [#161](https://github.com/ishboogoo/fantasy-code-rpg/issues/161) and the [first quest playtest](https://github.com/ishboogoo/fantasy-code-rpg/issues/162).

## What landed on 2026-12-28 and 2026-12-29

- [#120](https://github.com/ishboogoo/fantasy-code-rpg/pull/120) Council JA wording
- [#96](https://github.com/ishboogoo/fantasy-code-rpg/pull/96) comparison test kit
- [#119](https://github.com/ishboogoo/fantasy-code-rpg/pull/119) mass-deletion alarm
- [#108](https://github.com/ishboogoo/fantasy-code-rpg/pull/108) Adventurer renamed Engineer
- [#87](https://github.com/ishboogoo/fantasy-code-rpg/pull/87) Windows desktop app (notify-only updates, update signature verifier; signing key not set up yet; see [CODE_SIGNING_POLICY.md](../CODE_SIGNING_POLICY.md))
- [#105](https://github.com/ishboogoo/fantasy-code-rpg/pull/105) every rank may run `fcrpg check`
- [#116](https://github.com/ishboogoo/fantasy-code-rpg/pull/116) Japanese gaps
- [#113](https://github.com/ishboogoo/fantasy-code-rpg/pull/113) tests that can fail
- [#118](https://github.com/ishboogoo/fantasy-code-rpg/pull/118) installed programs / plain git until trusted / Gatekeeper fail-safe
- [#115](https://github.com/ishboogoo/fantasy-code-rpg/pull/115) Guild pane beside Claude Code chat
- [#89](https://github.com/ishboogoo/fantasy-code-rpg/pull/89) Art Forge recipes + Ready-made shelf
- [#95](https://github.com/ishboogoo/fantasy-code-rpg/pull/95) private GitHub home
- [#114](https://github.com/ishboogoo/fantasy-code-rpg/pull/114) failed GitHub check back to hero
- [#94](https://github.com/ishboogoo/fantasy-code-rpg/pull/94) Art Forge online painters (offline default, Cloudflare bring-your-own key + daily cap, AI Horde opt-in; Pollinations intentionally not included)
- [#99](https://github.com/ishboogoo/fantasy-code-rpg/pull/99) Library / Master Quill
- [#111](https://github.com/ishboogoo/fantasy-code-rpg/pull/111) spell maker
- [#112](https://github.com/ishboogoo/fantasy-code-rpg/pull/112) spell constellation
- [#117](https://github.com/ishboogoo/fantasy-code-rpg/pull/117) shared spell shelf (switched off via `SHARING_OPEN = false`)
- [#109](https://github.com/ishboogoo/fantasy-code-rpg/pull/109) Sparring Ground
- [#106](https://github.com/ishboogoo/fantasy-code-rpg/pull/106) page check in Treasure Vault
- [#110](https://github.com/ishboogoo/fantasy-code-rpg/pull/110) picture notes + send heroes back
- [#37](https://github.com/ishboogoo/fantasy-code-rpg/pull/37) / [#121](https://github.com/ishboogoo/fantasy-code-rpg/pull/121) / [#122](https://github.com/ishboogoo/fantasy-code-rpg/pull/122) dependency bumps
- [#80](https://github.com/ishboogoo/fantasy-code-rpg/pull/80) docs refresh
- [#123](https://github.com/ishboogoo/fantasy-code-rpg/pull/123) closed (wrong fix; real cause fixed in [#118](https://github.com/ishboogoo/fantasy-code-rpg/pull/118))

A desktop update signing key still needs to be set up by the maintainer.

## Rules for agents

- Never bump the version, publish to npm, or merge the `claude/release-v0.5.0` branch without the maintainer.
- Keep `package.json` at the current `main` version on feature PRs.
- UI changes need before/after screenshots in English and Japanese at 1152x648, 1280x800 and 1920x1080, plus green CI (including the Windows app) before merge.
- Keep Japanese text complete.

## Known rough spots

- Art Forge auto-names "a grumpy old lighthouse keeper" as "A Grumpy", and the face doesn't look old.
- Minor label/bracket overlap on the spell constellation.
- Sparring Ground has not yet been run with a real AI.
- Hero sprites are small and crowded at fleet zoom.
- The battle log is dense with file paths.

## Issue references

Check the tracker before starting work. The hidden flag and Windows browser fixes are in #154. Keep the macOS check separate.

- [#85](https://github.com/ishboogoo/fantasy-code-rpg/issues/85) Compose a boss battle track
- [#84](https://github.com/ishboogoo/fantasy-code-rpg/issues/84) Run the browser screen tests on macOS and Windows
- [#82](https://github.com/ishboogoo/fantasy-code-rpg/issues/82) Let the Claude Code flag test accept a hidden flag
- [#14](https://github.com/ishboogoo/fantasy-code-rpg/issues/14) Call for designs: heroes, races and monsters / キャラクターとモンスターのデザイン募集
- [#4](https://github.com/ishboogoo/fantasy-code-rpg/issues/4) Verify the Gemini CLI adapter on a real install
- [#3](https://github.com/ishboogoo/fantasy-code-rpg/issues/3) Verify the Codex CLI adapter on a real install

## Suggested next steps

1. Reproduce any remaining rough spot on current main before proposing an issue. Look for an existing report first.
2. With explicit approval for a live run, verify Codex ([#3](https://github.com/ishboogoo/fantasy-code-rpg/issues/3)) and Gemini ([#4](https://github.com/ishboogoo/fantasy-code-rpg/issues/4)); checklist in [docs/CLI_VERIFICATION.md](CLI_VERIFICATION.md).
3. Validate Sparring with a connected assistant only after approval for the account and cost.
4. Verify the reviewed commit against the [release checklist](RELEASING.md#rehearse-a-release-locally). Only the maintainer can authorize publication.

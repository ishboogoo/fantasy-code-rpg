# Handoff for the next coding agent

Public-safe notes for the next coding agent (Claude Code). The repository is public: this page names only the GitHub handle `ishboogoo` and "the maintainer".

- **Date:** 2026-12-29
- **`main` HEAD at time of writing:** `ca19363` (`ca19363cdc0de4f66a650c5dc43f91ecdf587f2b`, docs refresh [#80](https://github.com/ishboogoo/fantasy-code-rpg/pull/80))
- **Open pull requests:** none
- **Version:** `0.4.0` on npm and on `main` (`package.json`)

Start with [CONTRIBUTING.md](../CONTRIBUTING.md), [docs/MAINTAINING.md](MAINTAINING.md), [ROADMAP.md](../ROADMAP.md) and [docs/DECISIONS.md](DECISIONS.md). How releases work: [docs/RELEASING.md](RELEASING.md).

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
- Never post an `approve-…`, `restore-…` or `withdraw-…` word on GitHub. Only the maintainer types those, by hand (see [MAINTAINING.md](MAINTAINING.md), Shared spells).

## Known rough spots

- At 768x432 the desktop start page scrolls and crops the logo.
- The game screen stays English when the desktop app notice is Japanese.
- Art Forge auto-names "a grumpy old lighthouse keeper" as "A Grumpy", and the face doesn't look old.
- Minor label/bracket overlap on the spell constellation.
- Sparring Ground has not yet been run with a real AI.
- Hero sprites are small and crowded at fleet zoom.
- The battle log is dense with file paths.

## Open issues

- [#85](https://github.com/ishboogoo/fantasy-code-rpg/issues/85) Compose a boss battle track
- [#84](https://github.com/ishboogoo/fantasy-code-rpg/issues/84) Run the browser screen tests on macOS and Windows
- [#82](https://github.com/ishboogoo/fantasy-code-rpg/issues/82) Let the Claude Code flag test accept a hidden flag
- [#14](https://github.com/ishboogoo/fantasy-code-rpg/issues/14) Call for designs: heroes, races and monsters / キャラクターとモンスターのデザイン募集
- [#4](https://github.com/ishboogoo/fantasy-code-rpg/issues/4) Verify the Gemini CLI adapter on a real install
- [#3](https://github.com/ishboogoo/fantasy-code-rpg/issues/3) Verify the Codex CLI adapter on a real install

## Suggested next steps

1. File the rough spots above as issues.
2. Real-install runs for Codex ([#3](https://github.com/ishboogoo/fantasy-code-rpg/issues/3)) and Gemini ([#4](https://github.com/ishboogoo/fantasy-code-rpg/issues/4)); checklist in [docs/CLI_VERIFICATION.md](CLI_VERIFICATION.md).
3. A real-AI Sparring Ground run.
4. A 0.5.0 release only when the maintainer asks.

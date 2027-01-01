# Fantasy Code RPG

English | [日本語](README.ja.md)

[![npm](https://img.shields.io/npm/v/fantasy-code-rpg?color=1f8a3c)](https://www.npmjs.com/package/fantasy-code-rpg)
[![CI](https://github.com/ishboogoo/fantasy-code-rpg/actions/workflows/ci.yml/badge.svg)](https://github.com/ishboogoo/fantasy-code-rpg/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f8a3c)](LICENSE)
[![Good first issues](https://img.shields.io/github/issues/ishboogoo/fantasy-code-rpg/good%20first%20issue?label=good%20first%20issues&color=7dff9a)](https://github.com/ishboogoo/fantasy-code-rpg/contribute)

**Fantasy Code RPG turns real coding-agent sessions into a 16-bit tactical RPG.** Claude Code, Codex, Gemini CLI, and API models join a party. Your tasks become monsters. Acceptance criteria are their HP. The guild looks and plays like a 16-bit console RPG from the 1990s, and the harness underneath still decides who is trusted to write, test, and ship.

![Fantasy Code RPG title screen: a mythical 16-bit vista, sculpted logo, and start menu](docs/screenshots/title-screen.png)

**Try a practice quest.** Choose **Practice guild** in the [Windows app](https://github.com/ishboogoo/fantasy-code-rpg/releases) (unsigned). For the browser, once 0.5.2 is on npm, run `npx fantasy-code-rpg@0.5.2 play --demo` with Node.js 22.18+. Choose **NEW GAME** to meet Mira. Practice uses simulated heroes and a sample project. No AI account is needed. [Tell us where you got stuck](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=playtest.yml) or [ask a question](https://github.com/ishboogoo/fantasy-code-rpg/discussions/categories/q-a).

The game is *Fantasy Code RPG*. Its command is `fcrpg`.

## See the guild

| Guild Town | 4v1 battle | 6v5 fleet battle |
|---|---|---|
| ![Walking the explorable 16-bit Guild Town, with the crystal fountain, NPCs, airship, and minimap](docs/screenshots/guild-town.png) | ![A 4v1 diagonal battle against a mimic, with royal-indigo windows and stacked HP and MP bars](docs/screenshots/battle-4v1.png) | ![A zoomed-out 6v5 fleet battle: heroes on the right, goblins and the lich facing them from the left](docs/screenshots/battle-6v5.png) |

Walk the town, send a party out, and watch the camera pull back when the fight becomes a fleet.

## What's built so far

This guide covers [0.5.2](CHANGELOG.md#052), an alpha and a safety update. Please update from any earlier version. Check [published releases](https://github.com/ishboogoo/fantasy-code-rpg/releases) for available downloads. You can also [run the source](#local-development).

- **From idea to quest.** Sketch an idea at the Tavern, choose specialists in the War Room and check the Quest Queue for the next task. The Treasure Vault shows what passed and what still needs your decision.
- **16-bit SNES art and a mythical title vista.** Original pixel scenes, an illustrated logo, star sparkles, phoenix embers, and a start menu that opens the guild.
- **Explorable Guild Town.** A 960×540 town scrolled by a 480×270 camera. Walk the plaza, talk to NPCs, visit landmarks, fast-travel, and keep an eye on the minimap. The tavern, Art Forge, quest board, Trophy Hall, and airship are real places you can enter.
- **Tactical RPG battles, told at five knowledge levels.** Beginner, Apprentice, Engineer, Veteran, and Hardcore show the same fight in different words, from plain analogies to dense engineering detail. Jobs, combos, status effects, and the Council still decide the fight.
- **Diagonal formations and automatic camera zoom.** Heroes stand on the right in a diagonal echelon. Enemy fleets stand on the left and face the party. When the field grows past a classic 4v1, the camera zooms out so every rank stays on screen.
- **Mid-battle boss phases.** A boss can evolve into a truer form, heal, enrage, or call reinforcements. In a real guild that happens when the work grows, a check fails twice, or a turn errors. The practice guild also has a button for each.
- **Art Forge.** A recipe of the game's own parts comes first, with a ready-made shelf. Offline is the default. Optional online painters: Cloudflare with your own key, and AI Horde behind its warning. Share a hero or an enemy by code. See [docs/ART_FORGE.md](docs/ART_FORGE.md).
- **Ever-growing World Map.** Board the airship, pan and zoom a territory map that expands as the guild ventures out, and pick where the next quest lands.
- **Achievement Board and Trophy Hall.** Bronze through mythic trophies track party feats, knowledge-level wins, forged art, and hardcore tactics.
- **Raid Board.** Post a boss, send a friend an invite code, and trade codes as you both chip away at it. It isn't live multiplayer yet.
- **WebAudio 16-bit sound.** Battle effects and background music are generated in the browser. No audio files to download.
- **Guild Setup, on the CLI and in the browser.** Scan Claude Code, Codex, Gemini CLI, and API keys, wire a starter party, and open the practice guild with `fcrpg play --demo`.
- **Spells, the Sparring Ground, and Page Check.** The Library teaches working habits. The Sparring Ground tries a hero or a spell where nothing counts. At the Treasure Vault, heroes can show a picture of a page they made, and you can write on it.
- **Windows desktop app.** Double-click to play. Until the app is code-signed, a new release is only a notice with a link. See [desktop/README.md](desktop/README.md).

Under the paint, Fantasy Code RPG is still a progressive-trust harness. Agents start as Novices. Reliable wins earn more autonomy. Sloppy work curses a rank back down. Permissions are enforced by adapters, and a character never grades its own battle.

## Quick start

For the published npm version, use Node **22.18 or newer**. The core game has zero runtime dependencies.

```bash
npx fantasy-code-rpg play --demo
```

That opens a practice guild with simulated heroes, a few quests, and the browser game. Use the link it prints.

Install the `fcrpg` command to play again later.

```bash
npm install -g fantasy-code-rpg
fcrpg play --demo
```

You can also watch a practice battle in your terminal.

```bash
npx fantasy-code-rpg demo
```

**Windows.** Check the [release files](https://github.com/ishboogoo/fantasy-code-rpg/releases) for `Fantasy-Code-RPG-Setup.exe`. If your version has no installer, use the browser demo above. The Windows app is unsigned. It shows a link when a new release is available and leaves installation to you.

### Upgrading an existing guild

**Is your project in a subfolder of a larger Git repository?** For example, you might work in `apps/shop` while Git tracks several apps. Back up your work and review unfinished drafts in 0.5.0 first. Check every changed file, even outside your project folder. Wait to update if you still need a pending draft.

Older drafts don't record which subfolder you chose. For your protection, 0.5.1 and later may refuse to open, resume or apply one even after you answer **Yes** to every question. If that happens, leave the project and draft folders in place and [ask for help](https://github.com/ishboogoo/fantasy-code-rpg/discussions/categories/q-a). **Undo discards the draft.**

1. Finish any active battles, then close the game. Back up your project and the hidden `.fcrpg/` folder privately. A Git commit alone can miss local saves. Leave the folders holding unfinished drafts where they are.
2. After upgrading, run `fcrpg play` in the same project. Open the Treasure Vault and answer each outstanding question, including those on older drafts.
3. **Keep** a verified victory to unlock the quests that depend on it. If you choose **Save unfinished work**, the changes still enter your project, but those quests stay locked. Use `fcrpg queue` to see what's waiting.

If Git settings can start programs, the game lists them. Review them before trusting the project. On Windows, use a path like `.\build.bat` for a check stored in the project. Use Claude Code 2.1.295 or newer for full hook failure handling. If Keep lists files for removal, review them before confirming the count.

### Play in your own project

```bash
cd your-project
fcrpg init
fcrpg doctor                 # scan Claude Code, Codex, Gemini CLI and API keys
fcrpg setup                  # guided wiring; --yes applies a starter party
fcrpg play                   # Guild Setup in the browser, including Practice Mode
```

Or recruit by hand, then send the party out:

```bash
fcrpg recruit Aria --adapter claude-code --job fighter --mp 200 --refill 5
fcrpg recruit Cass --adapter anthropic-api --job cleric --billing api
fcrpg fund 5
fcrpg request "Login crashes when the email field is empty"
fcrpg battle q1
fcrpg vault <battle-id>      # See each goal and the next command
fcrpg keep <battle-id> <key> # Bring the reviewed changes into your project
fcrpg undo <battle-id>       # or throw them away
```

Every battle runs in its own copy of the project. The Treasure Vault shows which checks passed and which goals need you to try something. Answer **Yes**, **No** or **Not yet** for each question. You can leave and come back. Answering a question leaves the draft in the Vault until you decide whether to take the changes.

If the project has moved on, choose **Check together** to try the listed checks on a private copy of the combined changes. Review that version again. A conflict or failed project safety check leaves your original draft in the Vault. If a goal needs another opinion, choose **Ask reviewers**. See the reviewers, cost and the exact text they will receive. Nothing goes out until you agree. Every reviewer must say Yes. You still answer your own questions and choose Keep separately. A changed draft needs fresh answers.

In the terminal, use the latest key from `fcrpg vault <battle-id>`. Follow the printed command to recheck or answer one question with `fcrpg review <battle-id> <number> yes|no|later <key>`. Each answer gives you a new key. Use `fcrpg assess <battle-id> <key>` to preview a combined review. Repeat it with the printed single-use ticket to send it within five minutes. Practice is simulated. Connected reviews can use your subscription or Gold.

### Local development

```bash
git clone https://github.com/ishboogoo/fantasy-code-rpg.git
cd fantasy-code-rpg
npm ci
npm test
npm run typecheck
node src/cli.ts play --demo
```

Node runs the TypeScript sources directly. `npm run build` compiles the published `dist/` package.

## Use it, contribute, and tell us how it feels

Play a quest, walk the town, and tell us what felt right and what felt off.

- [Share one moment](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=playtest.yml), [report a bug](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=bug.yml) or [discuss an idea](https://github.com/ishboogoo/fantasy-code-rpg/discussions/categories/ideas).
- [Describe a sound](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=sound.yml), [design a monster or hero](https://github.com/ishboogoo/fantasy-code-rpg/issues/14) or [pick a contribution](CONTRIBUTING.md). A sentence or sketch is enough to start.
- GitHub posts are public. Leave out game URLs, logs, private projects and account details. [Report security problems privately](SECURITY.md).

Design plan: **[docs/DESIGN_PLAN.md](docs/DESIGN_PLAN.md)** · Decisions: **[docs/DECISIONS.md](docs/DECISIONS.md)** · Full rules: **[docs/WORLD.md](docs/WORLD.md)** · How it is built: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** · Art guide: **[docs/ART_GUIDE.md](docs/ART_GUIDE.md)** · Roadmap: **[ROADMAP.md](ROADMAP.md)**

## Controls

The browser game plays with the keyboard, like an old console RPG. The mouse works too.

| Key | What it does |
|---|---|
| Arrow keys ↑ ↓ ← → | Move the ▶ cursor in a menu. In Guild Town, walk. On the Quest Board, ← → change quest |
| Enter or Z | Pick the menu item, enter the building, or open the quest |
| Esc or X | Go back |
| B | Go to battle |
| S | Open the party screen |
| M | Open the World Map |
| P | Take a snapshot of the screen |

## Pass a quest to a teammate

In the **Quest Queue**, select a quest and open **Chronicle**. Choose the request lines and earlier quests to include. Review the files, then save a new folder. Give a teammate or coding agent the reviewed `Handoff.md`, or open the folder as its own vault in Obsidian and choose `Route.canvas`. The game sends nothing. Each battle, review and Keep still needs its usual checks. See [portable handoffs](docs/ARCHITECTURE.md#portable-chronicle).

**Borrow a tactic for one battle.** Recruit a specialist, then choose a tactic in the War Room. Sable traces an input to its result. Bront starts with one small working feature. Nix repeats a failing example. Sol checks the limits. Pollen tries the steps as a new user. Tide plans how to go back safely. Your chosen team gets the instructions, including any connected coding agents. Leave the choice blank to fight as usual. The Vault asks what you checked. You still decide what to keep.

**Team up for one quest.** Recruit both specialists, choose Relay in the War Room and pick two different workers. Under **Or pick a two-hero tactic**, choose **Stop repeat bugs** (Nix and Sol), **Trace and build** (Sable and Bront), or **Safe first try** (Pollen and Tide). Check the names beside steps 1 and 2. Extra help and cleanup are up to you. Your first worker sends a short note. The next worker checks it independently and starts fresh if the note is missing or uncertain. In the Vault, open the pair’s question to see how the handoff went. You decide whether to keep the work.

**Want a suggestion?** The War Room can show which specialists fit the quest and why. For a login bug, Nix tries a blank email and Sol checks a filled one. Missing someone? Invite one free practice hero at a time, or skip the offer. When both have joined, choose **Use this pair** to borrow their tactic. You still choose who works, when to start and what to keep.

**Who is on the next page?** Select **Monsters** at the Quest Board to browse all 16 creatures. Try **See attack** or use the arrow keys to browse. Each page suggests a way to check your work. No quest starts from the guide. The practice board has three pages.

**Meet the practice heroes.** Open Guild Setup or the Tavern to see the four starters and four extra heroes. Choose a companion to see what they do before adding them. Switch to the specialists to meet six more heroes. Recruit one to unlock their questions at the Round Table. A fresh `fcrpg play --demo` has 16 enemies. Try sorting books with the Golem, speeding up photos with the Wyvern or building a calendar with the Dragon.

**Take a look around.** Select **View scene** at the Tavern, Forge or Vault to see the whole room. Choose **Back** or press **Esc** to return to your work. For still scenes, turn on **Less movement** (or **Reduce motion**) in Settings.

**Want more detailed artwork?** Source play includes all 20 Moonwatch paintings and character sheets. The packaged game and Windows app start with classic art. The optional `.fcrpg-art` file (8.36 MB) is separate. You can [build and verify it from the matching source](docs/OFFLINE_ART.md). The game never downloads it.

Open **Settings → Art pack → Choose file**, select the pack and choose **Yes, install**. To switch back, choose **Yes, remove**. Restart the game after either change. Projects sharing a game settings folder share the artwork too.

**New to the guild?** In 0.5.1 and later, start **Practice guild → NEW GAME** to meet Mira. Use a nickname for this visit or stay Captain. Choose a level directly or try three optional questions. **Guide** lets you replay the steps or change the detail while you work. In town, press **Q** or choose the hint. Review the team and goals before starting. In the Vault, **Yes** answers one question. **Keep** is a separate decision. Changing the level never disconnects real AI helpers.

**Starting your own project?** On desktop, choose **New project** and review the full folder path. **Guild archive** lets you search, pin, archive, restore or locate a moved project. Removing a shortcut leaves the files in place. In the terminal, open your project's folder and run `fcrpg play`. To use battle copies inside a larger repository, first commit a file in the selected folder. Check GitHub sharing separately before sending anything.

At the Counter, choose **Yes, talk it over** to explore an idea at the Round Table or **No, I’m ready** to write a request. Read the goals and check the cost before you start. A hero asking to change files still needs your permission when the rules require it. You decide what to keep in the Vault.

**Bring a reply back.** At Beginner or Apprentice, open **Quest list → Share a note**. Answer one question at a time. Save the copy, choose **Ask for a reply** and give your helper the request and the reviewed `Handoff.md`. In the same quest, choose **Replies → Bring back a reply**. Other levels use **Quest Queue → Chronicle** and **Reports**. Paste the completed reply or open its text file. Read it before saving.

Review one idea at a time. Ask someone else to check it and record what they saw. You can save a private note, set it aside or come back later. A saved quest idea opens an editable draft. Choose how to check it, whether to finish the original quest first and whether to add it. Nothing starts automatically. See [the return format and limits](docs/ARCHITECTURE.md#returning-to-the-guild).

## The world in one table

| Game | Reality |
|---|---|
| Character | An agent: one model behind one CLI or API |
| Job class | Role: Fighter (build) · Mage (design) · Cleric (review/test) · Thief (debug) · Bard (docs) |
| Tier T0→T4 | Permissions: read → write → run commands → network/PRs → merge/recruit. Publishing and deploying always ask you |
| Enemy / HP | A task / its acceptance criteria |
| Gold / MP | API dollars / subscription CLI quota that refills at the Inn |
| Knowledge level | How the same battle facts are explained, from Beginner to Hardcore |

## Three rules that make this more than a skin

1. **No self-grading.** A character never judges its own battle. Tests, CI, another character, or a human do.
2. **Permissions are enforced by adapters**, through each CLI's own sandbox and tool-allowlist flags.
3. **Trust is per job.** A great Fighter is not automatically a trustworthy Cleric.

## Code signing policy

See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md). Free code signing provided by SignPath.io, certificate by SignPath Foundation — not in place yet; the Windows app is unsigned.

## Status and safety

**Alpha.** Practice uses simulated heroes. Connected assistants may spend money or use your subscription. Claude Code has been tested on a real installation. Codex and Gemini CLI still need [live battle checks](docs/CLI_VERIFICATION.md). Keep those heroes at low ranks and start in a project you can afford to break. Connected Sparring still needs a live test. Online painters, private GitHub project creation and feedback from GitHub checks were tested with stand-ins.

Heroes work in private Git copies. Project-supplied AI settings stay off until you run `fcrpg trust` there. Keep `.fcrpg/` out of public commits and screenshots. It can contain private code, settings and conversation history. See [SECURITY.md](SECURITY.md).

## Credits

- Pixel font: [DotGothic16](https://github.com/fontworks-fonts/DotGothic16) by the DotGothic16 Project Authors, under the SIL Open Font License 1.1.
- The art was made for this game with AI image tools and code ([how the characters were made](docs/character-art-journey.md)). The source includes `assets/generators/`, `assets/scenes/`, `assets/sprites/` and the [Moonwatch paintings and character sheets](docs/OFFLINE_ART.md) in `src/web/art/`.
- The game nods to the 16-bit RPGs that inspired it. It is not affiliated with or endorsed by their makers.

## Licence

MIT. See [LICENSE](LICENSE).

# Fantasy Code RPG

English | [日本語](README.ja.md)

[![npm](https://img.shields.io/npm/v/fantasy-code-rpg?color=1f8a3c)](https://www.npmjs.com/package/fantasy-code-rpg)
[![CI](https://github.com/ishboogoo/fantasy-code-rpg/actions/workflows/ci.yml/badge.svg)](https://github.com/ishboogoo/fantasy-code-rpg/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f8a3c)](LICENSE)
[![Good first issues](https://img.shields.io/github/issues/ishboogoo/fantasy-code-rpg/good%20first%20issue?label=good%20first%20issues&color=7dff9a)](https://github.com/ishboogoo/fantasy-code-rpg/contribute)

**Fantasy Code RPG turns real coding-agent sessions into a 16-bit tactical RPG.** Claude Code, Codex, Gemini CLI, and API models join a party. Your tasks become monsters. Acceptance criteria are their HP. The guild looks and plays like a 16-bit console RPG from the 1990s, and the harness underneath still decides who is trusted to write, test, and ship.

![Fantasy Code RPG title screen: a mythical 16-bit vista, sculpted logo, and start menu](docs/screenshots/title-screen.png)

The game is *Fantasy Code RPG*. Its command is `fcrpg`.

## See the guild

| Guild Town | 4v1 battle | 6v5 fleet battle |
|---|---|---|
| ![Walking the explorable 16-bit Guild Town, with the crystal fountain, NPCs, airship, and minimap](docs/screenshots/guild-town.png) | ![A 4v1 diagonal battle against a mimic, with royal-indigo windows and stacked HP and MP bars](docs/screenshots/battle-4v1.png) | ![A zoomed-out 6v5 fleet battle: heroes on the right, goblins and the lich facing them from the left](docs/screenshots/battle-6v5.png) |

Walk the town, send a party out, and watch the camera pull back when the fight becomes a fleet.

## What's built so far

This is the playable guild on `main`, version **0.4.0**.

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

Node **22.18 or newer**. The published package has zero runtime dependencies.

```bash
npx fantasy-code-rpg play --demo
```

That opens a practice guild with simulated heroes, a few quests, and the browser game. Use the link it prints.

Install the `fcrpg` command:

```bash
npm install -g fantasy-code-rpg
fcrpg play --demo
```

Watch the terminal demo instead:

```bash
npx fantasy-code-rpg demo
```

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
fcrpg keep <battle-id>       # Treasure Vault: bring the changes into your project
fcrpg undo <battle-id>       # or throw them away
```

Every battle runs in its own copy of the project. Nothing touches your folder until you choose Keep.

### Local development

```bash
git clone https://github.com/ishboogoo/fantasy-code-rpg.git
cd fantasy-code-rpg
npm install
npm test
npm run typecheck
node src/cli.ts play --demo
```

Node runs the TypeScript sources directly. `npm run build` compiles the published `dist/` package.

## Use it, contribute, and tell us how it feels

Play a quest, walk the town, and tell us what felt right and what felt off.

- **Try it.** Run `npx fantasy-code-rpg play --demo`, then try a real project when you are ready.
- **Share feedback.** Open a [GitHub issue](https://github.com/ishboogoo/fantasy-code-rpg/issues) or start a [Discussion](https://github.com/ishboogoo/fantasy-code-rpg/discussions). Screenshots, battle stories, and "this confused me" notes are all useful. Tag posts with **#fcrpg**.
- **Share a hero or an enemy.** Forge art in the Art Forge, export the share code, and post it so someone else can recruit it.
- **Send a pull request.** Read [CONTRIBUTING.md](CONTRIBUTING.md). First-timers can pick a [good first issue](https://github.com/ishboogoo/fantasy-code-rpg/contribute). Small PRs, one monster per battle.
- **Wanted most.** Codex and Gemini CLI testers, pixel artists, chiptune composers, and players who will say how the five knowledge levels feel in a real fight.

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

**New to the guild?** Pick **Beginner** on a fresh title screen or choose **Beginner** or **Apprentice** in Settings. Select **Help** in a room for the next step. To practise, add practice heroes in Guild Setup. If you already have real AI helpers, they stay connected. Check which hero you pick.

At the Counter, choose **Yes, talk it over** to explore an idea at the Round Table or **No, I’m ready** to write a request. Read the goals and check the cost before you start. A hero asking to change files still needs your permission when the rules require it. You decide what to keep in the Vault.

**Bring a reply back.** At Beginner or Apprentice, open **Quest list → Share a note**. Answer one question at a time. Save the copy, choose **Ask for a reply** and give your helper the request and the reviewed `Handoff.md`. In the same quest, choose **Replies → Bring back a reply**. Other levels use **Quest Queue → Chronicle** and **Reports**. Paste the completed reply or open its text file. Read it before saving.

Review one idea at a time. Ask someone else to check it and record what they saw. You can save a private note, set it aside or come back later. A saved quest idea opens an editable draft. Choose how to check it, whether to finish the original quest first and whether to add it. Nothing starts automatically. See [the return format and limits](docs/ARCHITECTURE.md#returning-to-the-guild).

## The world in one table

| Game | Reality |
|---|---|
| Character | An agent: one model behind one CLI or API |
| Job class | Role: Fighter (build) · Mage (design) · Cleric (review/test) · Thief (debug) · Bard (docs) |
| Tier T0→T4 | Permissions: read → write → run commands → network/PRs → merge/recruit |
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

**v0.4.0, alpha.** The browser guild, town, battles, Art Forge, world map, trophies, and raids are playable. `main` also has the Windows desktop app, spells, the Sparring Ground, and Page Check. Claude Code support has been tested on a real install. Codex and Gemini CLI support follows their documented hook systems and still needs community testing on real installs; keep those heroes at low ranks until then. Heroes work in private git copies of your project. Setup for AI apps that comes with a project stays off until you run `fcrpg trust` there. Start in a project you can afford to break. See [SECURITY.md](SECURITY.md).

## Credits

- Pixel font: [DotGothic16](https://github.com/fontworks-fonts/DotGothic16) by the DotGothic16 Project Authors, under the SIL Open Font License 1.1.
- The art was made for this game with AI image tools and code ([how the characters were made](docs/character-art-journey.md)). It lives in `assets/generators/`, `assets/scenes/` and `assets/sprites/`.
- The game nods to the 16-bit RPGs that inspired it. It is not affiliated with or endorsed by their makers.

## Licence

MIT. See [LICENSE](LICENSE).

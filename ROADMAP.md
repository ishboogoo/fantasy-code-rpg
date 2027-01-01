# Roadmap — the World Map

## 0.5.2

A safety update, with no new features. Publishing and deploying always ask the player. Choices about online painters stay with the player. Anything that belongs to a project waits until the player trusts it. See the [release notes](CHANGELOG.md#052). Please report safety problems [privately](SECURITY.md).

**安全のための更新です。** 新しい機能はありません。公開とデプロイは毎回プレイヤーに確認します。オンラインの画家の設定はプレイヤーのもとに残ります。プロジェクトに付いてきたものは、信頼するまで使いません。[変更点](CHANGELOG.md#052)をご覧ください。安全上の問題は[非公開で](SECURITY.md)お知らせください。

## 0.5.1

The [original patch priorities](#patch-priorities-for-051) describe the published alpha. The tutorial and project library landed in [#164](https://github.com/ishboogoo/fantasy-code-rpg/pull/164). Start from current main. See the [branch inventory](docs/BRANCHES.md) for earlier proposals.

公開版で見つかった課題に取り組む前に、[開発版の変更点](https://github.com/ishboogoo/fantasy-code-rpg/pull/164)と[以前の提案](docs/BRANCHES.md)をご確認ください。

- **Title and shutdown.** Load the guild while the rooms load. Check the first achievement, keyboard controls and late artwork with reduced motion. Time window disappearance, process exit and cleanup separately.
- **起動と終了**　画面とギルドを並行して読み込みます。最初の実績、キー操作、動きを減らしたときの背景を確認し、画面が消える時間と終了処理を分けて測ります。

- **Review follow-up.** Check the original project before restarting a draft, even after a trusted move. Keep failed command-line tool tests out of recommendations. Compare time until the Windows app disappears with process exit and cleanup.
- **レビュー後の対応**　移動後の再開前に元のフォルダーを照合し、接続テストに失敗したツールは再確認まで推薦しません。Windows では画面が閉じる時間と処理の終了を分けて測ります。

- **Reliability for 0.5.1.** Check the selected app in nested repositories. Preserve failed provider checks, explain practice costs, return from Party to the selected quest and bound stalled browser tests. Keep the native Windows exit check at 30 seconds and collect timings under ordinary load.
- **First adventure.** Start practice at step one. Meet Mira, choose the amount of help directly or try three optional questions, then use the real War Room and Treasure Vault. A goal answer and Keep remain separate.
- **Guild archive.** Create a local project inside a chosen parent, search shortcuts and restore archived projects. A private GitHub copy is still optional. Automatic sync and permanent deletion are outside this change.

**開発中**　選んだフォルダーでの検証、接続失敗の表示、練習時の費用案内、クエストに戻る操作を改善します。酒場のミラが案内し、任意の3問で説明の詳しさを提案します。デスクトップ版のギルドの書庫で、プロジェクトを作成、検索、保管、復元できます。保管や一覧からの削除でファイルは消えません。

[Open campaign ideas](docs/GUILD_BOARD.md) collects future experiments, ways to test them and a short proposal template. Shipped milestones are listed below.

Quests are sized like enemies. 🟢 Slimes are perfect first PRs: see the [good first issues](https://github.com/ishboogoo/fantasy-code-rpg/contribute). Progress on each Act is tracked in the [milestones](https://github.com/ishboogoo/fantasy-code-rpg/milestones).

**Where we are (December 2026).** The [0.5.0 release notes](CHANGELOG.md#050) cover the upgrade from 0.4.0. On `main`, start in the Tavern, assign work in the War Room, follow the Quest Queue and review each goal in the Treasure Vault. The portable Chronicle can bring selected context and findings between people and agents. The Windows app and browser game both support the [offline artwork pack](docs/OFFLINE_ART.md). Check [published releases](https://github.com/ishboogoo/fantasy-code-rpg/releases) for available versions.

**Still open.** Verify live battles with [Codex](https://github.com/ishboogoo/fantasy-code-rpg/issues/3) and [Gemini CLI](https://github.com/ishboogoo/fantasy-code-rpg/issues/4), explore live sharing through the Chronicle server, and welcome community character designs and original sound contributions. ✅ means a change is on `main`.

## Patch priorities for 0.5.1

Proposed order after the [0.5.0 public alpha](https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0). Keep feature branches at the version on main. Reproduce on the release, then check current main before assigning a fix. Earlier draft PRs are leads. Review each change against the current code. A credible report of lost work or unexpected spending takes priority and belongs in [private reporting](SECURITY.md).

| Order | Evidence and owner to find | Smallest useful check |
| --- | --- | --- |
| 1. Run checks in the selected project | Core and test contributors. On Windows, a check reading a relative file passed in `apps/shop`, failed at the battle copy’s root and passed in its `apps/shop`. See [#137](https://github.com/ishboogoo/fantasy-code-rpg/pull/137). | Give the root and two sibling apps different marker files. First reproduce the failed check. Then check the hero, test runner, Vault and Keep use the intended app and leave its sibling untouched. Include a root-level project as a control on Windows and Linux. |
| 2. Keep a failed connection check visible | Guild Setup contributors. The key-saving path displays a message, then reloads local discovery. A key on file can look ready again. This is a source review finding to reproduce with a fake provider. | Simulate a failed test, return to setup and check that the tool is excluded from recommendations until successfully checked again. Distinguish found, signed in, checked and used in a real quest. Test in English and Japanese without accounts. |
| 3. Make practice costs clear | Beginner UI and language contributors. In the published demo, the first town hint started at step 3. Both languages showed a paid-AI warning for the simulated team. [Playtest #162](https://github.com/ishboogoo/fantasy-code-rpg/issues/162) also checks how players read a Vault decision. | Trace the starter steps on a fresh guild. Explain simulation only when every worker and reviewer is known to be simulated. Retain warnings for real, mixed and unknown teams. Verify that answering one goal still leaves Keep as a separate decision. |
| 4. Check Windows shutdown and startup | Windows players can start [#161](https://github.com/ishboogoo/fantasy-code-rpg/issues/161) now. The [release test](https://github.com/ishboogoo/fantasy-code-rpg/actions/runs/52750835198/job/163268634544) passed. It took 388 ms to show the first screen and 755 ms to open a guild, against references of 320 ms and 620 ms. | Separate window disappearance from process exit. Record idle and practice close times under measured load. Compare repeated launches on the same machine before changing rendering. Keep the existing cleanup checks and time limits. |
| 5. Reproduce before taking more fixes | Test contributors. Inspect [Party navigation](https://github.com/ishboogoo/fantasy-code-rpg/pull/135), [the S shortcut](https://github.com/ishboogoo/fantasy-code-rpg/pull/152) and [browser test waits](https://github.com/ishboogoo/fantasy-code-rpg/pull/149) independently. | Return from Party to the second quest by mouse and keyboard. Separately, make a silent browser fixture report a bounded failure. Only propose a patch for a reproduced problem. |

Players can [describe one moment](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=playtest.yml) in either language. Reviewers should group duplicate reports, record version and reproduction steps, name an independent checker and link the smallest relevant issue or PR. A result that cannot be repeated stays open for evidence. Keep original music [#85](https://github.com/ishboogoo/fantasy-code-rpg/issues/85) and character designs [#14](https://github.com/ishboogoo/fantasy-code-rpg/issues/14) open to proposals alongside patch work.

**日本語で参加するには**　まず、選んだサブフォルダーで検証が行われるかを確認します。次に接続テストの失敗が画面に残るか、練習時の料金表示と案内、Windows 版の終了と起動、画面移動とテストの待ち時間を調べます。[練習の感想](https://github.com/ishboogoo/fantasy-code-rpg/issues/162)や[終了時間](https://github.com/ishboogoo/fantasy-code-rpg/issues/161)は今から日本語で報告できます。修正版の公開日は未定です。

## Act I — "Leaving the Village" (v0.1 ✅ done, not published)

- ✅ Rules engine: tiers, XP, Wilson-bound reliability, promotions, curses
- ✅ Battle loop with save points, shared scroll, independent judge, regression guard
- ✅ The Gatekeeper: per-tool-call tier enforcement through Claude Code's `PreToolUse` hook
- ✅ Adapters: claude-code, codex, gemini-cli, anthropic-api, openai-compatible, shell, mock
- ✅ Terminal UI, status-line HUD, simulated demo campaign, 17 tests

## Act II — "The First Dungeon" (v0.2, first public release): make it safe to play for real

**Still open before this act is done:** real-install checks of Codex and Gemini CLI, and in-flight budgets.

Published as `fantasy-code-rpg` on npm (command: `fcrpg`). How releases work: [docs/RELEASING.md](docs/RELEASING.md).

| Quest | Size | Notes |
|---|---|---|
| ✅ Verify Claude Code flags + a `--help` contract test | 🟢 | `test/claude-help.test.ts` checks every adapter flag in source. The installed CLI check skips when Claude Code is absent and allows only `--max-turns` to be hidden from help ([#82](https://github.com/ishboogoo/fantasy-code-rpg/issues/82)). |
| **Real battles on real installs: Codex and Gemini CLI** | 🐗 | [#3](https://github.com/ishboogoo/fantasy-code-rpg/issues/3) and [#4](https://github.com/ishboogoo/fantasy-code-rpg/issues/4); follow [docs/CLI_VERIFICATION.md](docs/CLI_VERIFICATION.md) |
| ✅ Verify Codex sandbox flags | 🟢 | Checked against Codex CLI 0.179.0 `codex exec --help` |
| ✅ Verify Gemini CLI approval-mode flags | 🟢 | Checked against Gemini CLI 0.74.1 `gemini --help` |
| ✅ Git **worktree per battle**, save point per turn, `keep` / `undo` | 🐗 | Done in v0.2, including one copy per hero for Pincer and Siege |
| Guild coordination and independent review | 🐗 | Watch from a second session, preserve the first answer, protect pending Vault results and keep helpers and past contributors out of judging. |
| Shared memory and quest handoffs | 🐗 | Inspect handoffs in the Vault or with `fcrpg brief`. Keep the diary, carry current evidence through revisions and teach lessons after Keep. |
| Delegation and dependencies | 🐗 | Set owners and prerequisites in the War Room. Relay directs requests to the owner. Siege waits for the declared inputs and shows blocked work at review. |
| Quest Queue | 🐗 | Link quests on the Quest Board, see which work is ready, and carry kept inputs to the next team. The player chooses each launch. |
| Tavern quest chains | 🐗 | Propose a route from pins, edit the dependencies, assign available specialists and set review checkpoints. Confirm the proposal once to queue it. Approve and launch each quest separately. |
| Provider compatibility in the Tavern | 🐗 | See a hero's current abilities and choose an exact connection. Local substitutes cover Relay across all seven adapters. Live provider trials are still pending. |
| Interrupted battles in the Treasure Vault | 🐗 | Inspect a saved Relay turn or joined Siege parts and their costs. Choose a Relay hero or continue the original Siege assignments after fresh checks. Other formations, revisions and work in place can be set aside. |
| ✅ **Quest types** and proof per victory condition | 👺 | `src/quests.ts` |
| ✅ **The Council**, seats 1–2 (Law, Ledger) with decision records and outcomes | 🐗 | `src/council.ts`, `src/ledger.ts` |
| ✅ Council seat 3: **the Seer** (`fcrpg seer <hero>`, asked 3×, unanimous only) | 👺 | Done. Outside services (Jev, Arch-Router) can still plug into this seat; see docs/DESIGN_PLAN.md §8–9 |
| ✅ Council seat 4: **fair cross-company judge** (authors hidden, order rotated, unanimous vote per condition) and **Pincer** side-by-side comparison | 🐗 | ✅ Risky quests flagged and stuck battles watched (carry on, retreat, or call for help). ✅ **Siege**: a quest split into parts fought at once and joined (`fcrpg split`, `--formation siege`) |
| ✅ **Clerk, Scout and Plan** (`request`, `answer`, `plan`, `approve`) and play styles | 🐗 | GitHub Issues import is done (`fcrpg import github`); Linear and Notion are still later |
| ✅ Enemy state machine: lurking → engaged → review → defeated / enraged (retrying) / escaped | 👺 | `src/enemies.ts`. See ORCH in docs/CROSS_REFERENCE.md |
| ✅ **Battlefield**: file globs a battle may touch; edits outside = violation | 👺 | `fcrpg spawn … --battlefield "src/**"` |
| ✅ Stop hook: "The enemy still stands!" — no proof, no victory, in Claude Code, Codex and Gemini CLI | 👺 | Capped at 3 pushes per battle |
| In-flight budget enforcement | 👺 | CLI budget flags where available; LiteLLM keys for API characters |
| ✅ Richer ledger fields in `log.jsonl` (model, tokens, duration) | 🟢 | Unknown values are left out |
| ✅ `fcrpg pause` / `fcrpg resume` — pause the guild | 🟢 | Freezes battles, drops everyone to T0 |
| ✅ Diminishing XP for repeat Slimes (anti-grind) | 🟢 | Same Slime type within 24h pays ½, then ¼; a victory never pays 0 |

## Act III — "The Guild Hall" (v0.3): shared world

| Quest | Size | Notes |
|---|---|---|
| **Tavern Round Table** | 🐗 | Offline planning, private notebooks, editable diagrams, mockups and manual walkthroughs, optional specialist proposals, per-question sharing and Gold controls, and an editable handoff to the Counter. Local stand-ins cover the invitation flow. Live provider trials remain pending. |
| ✅ **Walk around Guild Town** (headline of 0.3): your party leader is a sprite you walk through town Chrono Trigger-style, the party follows, doors open as you walk in; arrows, WASD, mouse-click to walk there. The building cursor stays as the accessible shortcut | 🐲 | Asked for by the maintainer after the first real playthrough |
| **Portable Chronicle** | 🐗 | Select excerpts and prerequisites, inspect every file and save a new Markdown and JSON Canvas folder. Share a reviewed brief across agents using files or an optional MCP resource alongside read-only `party_status`. No automatic sync, account setup or write tools. |
| **Borrow a specialist’s tactic** | 🟢 | The War Room offers six approaches to a new battle. Each worker gets a starting point and a handoff request. Review the result in the Vault. |
| **Pair two specialist tactics** | 🟢 | The first two Relay workers can reproduce and guard against a bug, trace and build a small feature, or test a first run and plan recovery. Review the handoff in the Vault. |
| **Hear the guild at work** | 🟢 | Watch the lantern, bow and shield, follow specialist handoffs and see what a quiet hero did last. Hear every move or just requests for help. Keep a confirmed win to celebrate and see any ready follow-up. [Try the cue sheet](docs/GAMEPLAY_SOUND.md). |
| **Town tabby** | 🟢 | The tabby crouches, chases a firefly and lands in both directions, with a still pose when motion is off. |
| **Ask for a new opinion in the Vault** | 🟢 | Preview a combined copy, see who can check it and what it costs, then ask once. Only unanimous evidence plus the player's own answers and Keep can open a follow-up. |
| **Check the combined project** | 🟢 | When the project changes, try the draft with the latest work in a private copy. Keep the exact version you reviewed before the next quest can open. |
| **Review safely across windows** | 🟢 | A changed plan asks you to reopen the War Room. An interrupted review shows who answered and who may have charged you. The alternate in a tied Pincer gets its own safety check. Only settled work can earn more permissions. The Vault leaves edited copies and local notes in place. Find preserved copies with `git worktree list`. |
| **Review one goal at a time** | 🟢 | See checks and independent votes, answer each question, come back later or explicitly save unfinished work without unlocking a follow-up. |
| **Find the missing specialists** | 🟢 | See what each teacher adds. Invite either for free or skip both. Keep working with the same heroes and leave an independent reviewer available. |
| **Check the current draft** | 🟢 | Give each goal a separate result and repeat earlier command checks on retries. Conflicting results hold back the next quest. |
| **Suggest a pair in the War Room** | 🟢 | See why two recruited specialists fit this quest. Borrow their tactic, pick another or continue without one. |
| **Monster guide and specialist guests** | 🟢 | Three practice board pages cover 16 species. Browse Monsters to see an attack and a useful check. Each new fight clears old results. Meet six optional specialists at the Tavern and bring their questions to the Round Table. |
| **Meet the practice party** | 🟢 | See eight heroes in Setup and the Tavern. Add extra practice heroes one at a time. A fresh demo offers six different foes. |
| **Offline art pack** | 🟢 | Play with classic artwork or add detailed rooms and characters from a local file. Confirm the change in Settings and restart. [Build a pack and compare both versions](docs/OFFLINE_ART.md). |
| **Moonwatch after dark** | 🟢 | Watch the smith strike the blade, see your party in the hall and follow a spell in the arena. Use View scene where available, or turn on reduced motion for still artwork. |
| **First trip through the guild** | 🟢 | Try Beginner or Apprentice in English or Japanese. Ask for help in any room, practise with simulated heroes and review what happens before sharing or starting work. |
| **Moonwatch at night** | 🟢 | A moonlit Quest Board and Vault, a candlelit planning table, a route map and a working smithy introduce each activity. |
| **Return to the guild** | 🐗 | Receive findings with evidence, questions and quest ideas from an outside helper. Record a second opinion before keeping a private note. Review one edited follow-up before adding it unapproved. |
| **Guided choices** | 🐗 | Beginner and Apprentice get plain questions for sharing, replies and follow-ups, with shorter explanations across the quest list, Tavern, party, permissions and Vault. |
| ✅ Codex and Gemini gatekeepers via their hook systems | 🐗 | `src/hooks.ts`. Verify on real installs (see VERIFY notes) |
| Runtime adapters: wrap Claw Orchestrator or ORCH | 🐗 | Inherit their engines and cost ledgers |
| ✅ Quests from GitHub issues (`import github`) | 👺 | Linear, Notion and others through MCP connectors |
| Bosses with phases (epic → subtasks) | 🐗 | ✅ The battle moments are built: next form, heal, enrage, reinforcements. In a real guild they happen only when the work grows, a check fails twice or a turn errors; the buttons stay in the practice guild. Still open: a phase that is a real subtask, split by a Summoner (T4) |
| ✅ **Guild Setup**: find installed CLIs and keys, fix what's missing, start with a ready party | 🐗 | `fcrpg doctor`, `setup`, `test`, and a browser screen |
| ✅ **Tactical battles** and five knowledge levels | 🐲 | Combos, save-point commands, statuses, Rally. Levels: Beginner, Apprentice, Engineer, Veteran, Hardcore |
| ✅ **Raid Board**: share a boss by invite code or GitHub issue | 🐗 | Not live multiplayer: each guild keeps its own copy, and damage is self-reported |
| ✅ **Trophy Hall** and achievements | 🐗 | For show only: no Gold, XP or permissions |
| Equipment: system prompts, MCP servers, skills as tier-gated gear | 🐗 | ✅ Weapon, armour and accessory slots with starter guardrails and relics. ✅ Spells are working habits taught in the Library, not gear. Still open: MCP servers as gear |
| ✅ **Spells** in the Library: the master wizard, making a spell, and a constellation of versions | 🐲 | Shared Shelf is built and switched off (`SHARING_OPEN = false`) |
| ✅ **Sparring Ground**: try a hero or a spell where nothing counts | 🐗 | No XP, trust or trophies |
| ✅ **Page Check** and **Picture Notes** at the Treasure Vault | 🐗 | Heroes see the pages they make; you can write on the picture |
| ✅ Heroes can run a quest's own checks while working | 👺 | `fcrpg check 2`; the final check still decides |
| ✅ Mass-deletion alarm before Keep | 👺 | A second yes when a battle takes many files away |
| Guild pane beside the Claude Code chat | 👺 | Guild Setup explains which names and activity other games can see and what happens if you remove the pane. Shows up to three guilds without answering heroes. Keeps live guilds visible through upgrades, follows each game's language and restores updates after sleep. Supports separate settings, interrupted recovery and Japanese Windows paths. |
| ✅ Private GitHub home, and a failed GitHub check sent back to the hero | 🐗 | [docs/GITHUB_HOME.md](docs/GITHUB_HOME.md) |
| ✅ Windows desktop app | 🐗 | The start page fits at 768×432. Practice uses the start page language, and app notices follow the open guild’s language. Background checks preserve keyboard focus on recent projects. Repeated close requests share one battle decision and wait for cleanup. Notify-only updates until code-signed. [desktop/README.md](desktop/README.md), [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) |
| ✅ Comparison test kit: the game against Claude Code alone | 🐗 | [bench/README.md](bench/README.md). No results yet |
| Audit sampling at T4 | 👺 | 1-in-N victories go to a human judge |
| Scroll injection defences | 👺 | Treat scroll text as data; T3+ to write lore |

## Act IV — "The Airship" (v1.0): the full 90s experience

The full design is in **[docs/UX_PLAN.md](docs/UX_PLAN.md)**; its §11 "launch slice" is the first milestone.

| Quest | Size | Notes |
|---|---|---|
| ✅ `fcrpg play`: local web server + live game event stream (SSE) + first battle screen | 🐗 | Binds to 127.0.0.1 with a one-time token |
| Port the prototype Hero/Foe generators to `assets/` + a sprite-sheet compositor | 🐗 | ✅ The generators are in `assets/generators/`. The compositor isn't built |
| ✅ Launch slice: Title, Guild Town, Guild Counter, Quest Board, War Room, live battle, Treasure Vault, Tavern, Inn, Library, Settings (EN/JA) | 🐲 | Wait mode included |
| ✅ Gatekeeper **allow once / deny / hand off** (Wait mode) in all three CLIs | 👺 | Logged, no reliability penalty. Verified on a real Claude Code 2.1.309 install: ask → allow → victory, ask → deny → retreat, Tier 1 writes without asking. Heroes ask for one rank up only |
| ✅ **World Map** that grows from monsters met, quests cleared and forged art | 🐗 | `fcrpg play`, then World Map |
| World Map from the repo tree, with fog of war from agent reads | 🐗 | The original plan, not built. The map above doesn't read your project's folders yet |
| ✅ **Art Forge**: recipes first, a ready-made shelf, and optional online painters | 🐗 | Offline is the default. Online: Cloudflare with your own key, AI Horde behind its warning. See [docs/ART_FORGE.md](docs/ART_FORGE.md) |
| Atelier: AI-proposed parts + Style Gatekeeper + approval gallery | 🐲 | Still open: the approval gallery |
| ✅ Original chiptune sound effects and background music | 👺 | Made in the browser, no audio files. Composers still wanted for more tracks |
| ✅ Title screen, scene transitions, damage numbers, battle motion and a victory fanfare | 👺 | Effects never block the Gatekeeper's decision |

## Side quests — mechanics from the classics (see docs/EXPERIENCE.md)

| Quest | Size | What it proves |
|---|---|---|
| 🏅 **Gym Badges**: effective tier = min(character tier, project badge cap) | 👺 | Project safety rails gate autonomy |
| 🎛️ **Tactics presets** (Show No Mercy … Don't Use Magic) on a status-line key | 👺 | One-key cost/risk policy |
| ✅ 🔍 `fcrpg scan <hero>` with raw counts | 🟢 | Trust in the numbers |
| ⏪ **Chariot rule**: retries reuse seed, every retry is a trial | 🟢 | No save-scumming |
| ❤️ **Rolling HP** grace countdown before automatic rollback | 🐗 | A window to intervene |
| 🎁 **Blue chests**: only verified artifacts leave throwaway runs | 🐗 | A trustworthy Chronicle |
| ⚡ **Dual/Triple Techs** from measured pair lift | 🐗 | Which combos earn their cost |
| ✨ **Glimmer** skill sparks at matched difficulty | 🐗 | Learning without grinding |
| 🏠 EarthBound **Drift** status | 🟢 | Context drift |
| 📊 Learned type chart for routing | 🐗 | Evidence-based routing |
| 🏰 Suikoden-style HQ that grows with your infrastructure | 🐲 | Infrastructure maturity |
| Typewriter dialogue boxes for agent questions | 👺 | |
| End-of-chapter recap screen | 👺 | |

Design ideas from classic RPGs are collected in **[docs/EXPERIENCE.md](docs/EXPERIENCE.md)** — many become quests here.

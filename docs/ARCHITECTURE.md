# Architecture

## Shape of the system

```mermaid
flowchart LR
  subgraph You
    H[Human / Game Master]
  end
  subgraph Harness["Fantasy Code RPG harness"]
    R[Rules engine<br/>rules.ts]
    B[Battle loop<br/>battle.ts]
    J[Judge<br/>tests · other character · human]
    G[Permission gate<br/>permissionsFor tier]
    E[Economy<br/>Gold + MP]
  end
  subgraph Chronicle[".fcrpg/ — shared context"]
    W[world.json]
    L[lore.md]
    S[scrolls/*.md]
    X[log.jsonl]
  end
  subgraph Adapters
    CC[claude-code]
    CX[codex]
    GM[gemini-cli]
    AA[anthropic-api]
    OA[openai-compatible]
    SH[shell]
  end
  H -->|spawn enemies, recruit, battle| B
  B --> G --> Adapters
  Adapters -->|output + cost| B
  B --> J --> R
  R -->|XP, REL, promote/curse| W
  B <--> S
  Adapters -. read files .-> L
  Adapters -. read files .-> S
  B --> E
```

## Modules

| File | Responsibility | I/O? |
|---|---|---|
| `src/types.ts` | All shapes. JSON-serializable only. | no |
| `src/rules.ts` | Every number in WORLD.md: tiers, XP, REL, promotion, curses. | no — pure |
| `src/economy.ts` | Gold treasury, MP refill windows. | no — pure |
| `src/store.ts` | `.fcrpg/` files: world state + the Chronicle. | files |
| `src/adapters/*` | Turn "character + permissions + prompt" into a process or HTTP call. | processes, network |
| `src/capabilities.ts` | Intersect rank and adapter limits for the Tavern, party recommendations and handoffs. | pure |
| `src/gate.ts` | The Gatekeeper: classifies each tool call against the character's tier; read-only shell commands count as reading. A quest battlefield, when set, blocks writes outside its file globs. | no — pure |
| `src/quests.ts` | The six quest types and their defaults; the Law's keyword classifier. | no — pure |
| `src/council.ts` | The Council: decision cascade (Law → Ledger → Seer → Trial → You), decision records and outcomes, Thompson-sampling maths. | `chronicle/decisions.jsonl`, `outcomes.jsonl` |
| `src/shelf.ts` | The shared shelf: reads one public file of spells, only after a yes, and keeps a copy; Greek letters; the checks before a spell may become public. Sends nothing. | one public file on GitHub, the player's config folder |
| `src/wizard.ts` | The master wizard: helps a player put a habit into words. One AI run per answer, in an empty folder, and he only proposes: the player keeps, changes or throws away. | one read-only AI run |
| `src/ledger.ts` | Win records per quest type × hero, from battle reports. | no — pure |
| `src/enemies.ts` | Enemy states (lurking, engaged, review, defeated, enraged, escaped), read from battles, the Treasure Vault, retries and closes. | no — pure |
| `src/hooks.ts` | One rulebook for three CLIs: tool-name translation, reply formats, the "no proof, no victory" stop gate, hook settings for Claude Code, Codex and Gemini CLI. Also runs a quest's own check when a hero asks for it by number (`fcrpg check 2`). | checks run on stop |
| `src/pages.ts` | Page checks: opens the web pages a battle made in the player's own browser, over a private pipe, and takes a picture for the Treasure Vault. Turns the player's notes on a picture into words a hero can act on. | the player's browser, 127.0.0.1, `.fcrpg/pages/` |
| `src/check-ground.ts` | Tells whether a battle changed what a check starts from (scripts, build files, runner settings, a named script), so the player is asked before it runs. | reads git |
| `src/old-code.ts` | Tries a battle's new tests on the code from before it, and remarks when they pass there too. | runs the quest's checks in the battle's copy |
| `src/importers.ts` | GitHub Issues → quests through `gh`. | `gh` |
| `src/play.ts` | The browser game's server: 127.0.0.1 + one-time key, secret-free state snapshot, live events over SSE, every in-game command through the engine's own functions (serialized; one battle at a time). | http |
| `src/web/` | The browser game: `i18n.js` (English/Japanese), `engine-ja.js` (Japanese for what the server says), `ui.js` (stage, API, events, sprites, menus), `title.js`, `town.js` and `walk.js` (the painted town and walking in it), `scenes.js` (Counter, Board, War Room, Vault, Tavern, Inn, Library, Settings), `vault.js` (individual goals, rechecks and the final decision), `library.js` and `sky.js` (the wizard, his spells, their constellation and the guild's records), `spar.js` (the Sparring Ground), `battle.js` with `camera.js`, `formation.js` and `juice.js`, `world-map.js`, `raids.js`, `trophies.js`, `forge.js`, `card.js`, `home.js`, `snap.js`, `sfx.js` and `bgm.js`. No framework, no build step. | browser |
| `src/spar.ts` | The Sparring Ground: small quests from `assets/sparring`, fought in throwaway folders by copies of heroes. Only the cost comes back to the guild. | files, AI apps |
| `src/reassessment.ts` | A preview and single-use approval bind a reviewer panel to one combined copy. Rechecks participants, the draft and its prerequisites under the project writer. No worker turns or automatic Keep. | git, reviewer adapters, local receipts |
| `src/vault.ts` | The pending review. Binds each answer to one approach, goal list, project head and draft. A changed project requires a private combined copy and new checks before Keep. Only a kept victory with every required proof opens a dependency. | git, approved checks |
| `src/losses.ts` | The mass-deletion alarm: which files a battle's work deletes, empties or moves, when that is a lot, and the gate in front of Keep. | git |
| `src/pane.ts`, `claude-pane/` | Each game writes one display file while running. Games sharing a Claude Code installation use the same pane, even with separate `FCRPG_CONFIG` folders. During upgrades the reader also checks live older feeds listed in `feed.json`. Already-open readers see temporary display copies. Guild Setup adds or removes the pane for all games. | `skills/fcrpg-guild` under the Claude Code folder, with status files in `.fcrpg-feeds/` and older files in the game's `pane/` folder |
| `src/asks.ts` | Wait mode: questions from paused heroes as atomic files in `chronicle/asks/`, answered from the browser or the CLI; no answer in time means no. | files |
| `src/roster.ts` | Recruiting heroes (shared by the CLI and the browser). | no |
| `src/stages.ts` | Guild Counter (the Clerk), War Room (Scout, Planner), play-style settings. Desk jobs run read-only. | via adapters |
| `src/party.ts` | Recommended party and plain-language warnings; the lead is a Council decision. Combo eligibility is listed when jobs pair. | via council |
| `src/knowledge.ts` | Knowledge-level modes (Beginner, Apprentice, Engineer, Veteran, Hardcore): the same facts, told at five depths. The middle level is stored as `adventurer` and shown as Engineer. | no — pure |
| `src/combos.ts` | Cross-API combo tech registry (Contract Strike, Adversarial Cleanse). | no — pure |
| `src/affinities.ts` | Enemy affinities and telegraphs from repository signals. | files |
| `src/status.ts` | Live code-smell statuses and Clean Sweep targeting. | no — pure |
| `src/overdrive.ts` | Party Rally gauge and 3-API Council Pincer party pick. | no — pure |
| `src/gear.ts` | Weapons, armor, accessories and earned relics. | no — pure |
| `src/commands.ts` | Mid-battle save-point checkpoints (Tag-In, Guard, Rewind, Foresight, Clean Sweep). | files |
| `src/tactics.ts` | Foresight scouting, Guard locks, diff stats. | git, files |
| `src/threat.ts` | Enemy strength from task size, fleets, and boss moments (next form, heal, enrage, reinforcements). | no — pure |
| `src/world-map.ts` | The World Map: territories opened by monsters, quests and forged art. | `.fcrpg/world-map.json` |
| `src/raids.ts` | Raid Board: shared bosses, invite codes, optional GitHub issue sync. | `.fcrpg/raids.json`, `gh` |
| `src/achievements.ts` | Trophies, read from the guild's records. | `.fcrpg/achievements.json` |
| `src/forge/` | Art Forge: a recipe of the game's own parts first, then optional AI or online painters; fitted to the game's sizes and palette; share codes. Offline is the default. | network (AI or opted-in online painters), `.fcrpg/custom-art/` |
| `src/heroes.ts` | Hero cards and heroes who travel between guilds. | files |
| `src/spells.ts` | Spells: working habits a hero can keep ready, their versions, and each version's record. | files |
| `src/github.ts` | A private home on GitHub for a new project, through the player's own `gh`. | `gh`, git |
| `src/checks.ts` | A failed GitHub check, sent back as a quest to the hero whose kept work is newest in that upload. | `gh` |
| `src/trust.ts` | Trust this project: a project's own AI setup stays off until the player says so. | the player's config folder |
| `src/practice.ts` | Practice-guild mark: boss buttons and invented lands work only in `play --demo`. | files |
| `desktop/` | Windows desktop app: a thin window around the published game. Until it is code-signed, updates are a notice with a link. | GitHub releases |
| `src/instance.ts` | A git worktree per battle (one per approach in a Pincer, one per part in a Siege), save point commits, joining Siege parts, private combined copies, Keep (verified fast-forward) and Undo (discard). | git |
| `src/battle.ts` | Instance → turns with save points (Relay, Pincer or Siege) → judge → rewards → Treasure Vault → Debrief. | via the above |
| `src/render.ts` | Terminal windows and bars. | no |
| `src/providers.ts` | Discover CLIs and API keys, health-check them, OS install/login commands, local secrets, starter-party assembly, battle preflight. | processes, network, `.fcrpg/secrets.env` |
| `src/setup.ts` | Terminal doctor / setup / test. Non-interactive when stdin is not a TTY. | stdout |
| `src/cli.ts` | Commands. | stdout |

Keep `rules.ts` and `economy.ts` pure. Balance changes should be one-file PRs with a test.

## Who can update a project

The CLI and the game server claim the same writer in the project's `.fcrpg/` before loading a world to change. A battle holds it through the last save, including while the server responds to other requests. Another session can read the active quest, watch the event stream and answer checkpoints and permission questions. It must retry a conflicting change. This still lets several heroes work on one coordinated Siege or Pincer.

`src/project.ts` uses the local directory lock in `src/directory-lock.ts`. The guild pane uses the same mechanism with a separate lock in the Claude Code folder. Only a confirmed process exit allows recovery. This covers cooperating processes on one computer. It cannot coordinate older builds, other computers or manual edits. Recovery frees the writer without replaying an interrupted turn. Existing saved reviews remain available.

For review, `BattleReport.participants` records workers across revisions even when they receive no XP. Older reports fall back to their recorded party. A named judge stays off the bench for substitutions, handoffs and cleanup. The participants list is separate from `contributors`, which determines whose work was kept.

## How CLIs and APIs share context

The Chronicle is just files in `.fcrpg/chronicle/`. That's deliberate:

- `src/memory.ts` builds one brief for CLI and API heroes. Scout, planner and fighters share project lore. A fighter receives the current assignment, scope, player notes, recent revisions, file names, observed checks and separately labelled hero reports. Parallel copies share their starting context. Only selected or merged work feeds the final review.
- The scroll keeps original replies. `log.jsonl` records individual handoffs and the outcome. The saved battle report in `world.json` owns the current disposition, including later Vault decisions. Earlier saves without a handoff keep their history. No old transcript is promoted to verified evidence. A stopped process can leave historical notes, which cannot restore an unfinished turn.
- `fcrpg brief <quest>` shows the last saved result and open conditions. `--history` adds full lore and the original scroll, including rejected work. A player can supply missing detail. This grants no new file, tool or network privileges to agents.
- The engine budgets 12,000 UTF-16 code units for a brief before adapter options. This leaves room for Windows command lines. Long optional sections carry an omission marker. Oversized required instructions are rejected. No model call is needed to summarize a turn.
- Rewind removes later claims and rechecks the restored copy. Alternate selection switches to its own check results. A replacement draft gets a fresh debrief. Pending skills and lessons take effect on Keep of that draft, and are dropped on Undo or selection of the other approach. A battle with no pending review still debriefs immediately.

### The Tavern Round Table

The Tavern, Guild Counter and Quest Queue open the same optional planning scene. The Counter still takes a request directly. Five offline practice companions offer questions by role and topic, with editable suggestions and a local explanation level. No party, model, command, project scan or payment is needed. Players can select a brief for another specialist and paste outside advice back themselves.

`src/notebook.ts` keeps versioned plans in the player's configuration directory. Personal ideas are available across guilds on that profile, including a temporary practice guild. The regular guild notebook uses the real project path and guild ID together. A discussion started from the queue copies just the quest ID and name on creation. It changes no dependencies, work or approvals. Added turns persist. Unsubmitted text is temporary. Keep the profile private. Notes are local plaintext.

Only explicit player commands behind the game key access the notebook. The normal state, guild pane, hero brief and Chronicle never load it. A directory lock and atomic replacement serialize edits across windows and projects. Stale revisions are rejected. A revision keeps the old history and requires a fresh pin. Reload picks up another window's changes.

Review handoff includes only pinned entries in conversation order. A proposed check is plain text. Shorten an oversized draft explicitly. The player can open it at the Counter and edit the exact request. Send checks the plan revision again under the project writer before the ordinary Clerk and Council flow. That flow can use configured AI. It creates a new quest and all normal costs and review rules apply. No automatic dispatch.

#### Inviting a specialist

In a regular guild, open a plan and choose **Invite a specialist**. Pick one available API hero, enter a question and check any current notes or previous replies to include. Even pinned notes start unchecked. Choose the explanation level at the table. Fill in your prices in Gold per million tokens, a total limit for the plan and a reply length. **Review invitation** shows the exact message, recipient, model and reservation. Only **Send once** contacts the service. The manual copy and paste path remains available, including in Practice.

`src/consult.ts` allows text-only heroes with a recognized API connection and its matching configured key, or a keyless OpenAI-compatible server at `http://127.0.0.1:PORT/v1`. A local proxy could forward requests elsewhere. Trust the service before sending. The player supplies prices and can explicitly enter zero for a free local service. The role, language and detail instructions accompany the question and selected text. No automatic history, plan title, files, tools, lore, project path or other heroes travel with it. Nothing invites another hero automatically.

The server keeps single-use previews for up to five minutes. On send it checks the current notebook revision, recipient, connection, account, price estimate and limits again under the project and notebook writers. It saves a private pending receipt and reserves Gold before requesting a single capped response. Redirects and automatic retries are disabled. Treat advice as untrusted plain text. The notebook stores the question, selected entry IDs, recipient, estimate or metered charge and any complete reply. Only a separate pin adds text to a handoff.

The plan limit counts prior charges and outstanding reservations across the plan, even if a player switches guilds with a personal idea. The current guild also needs enough Gold. The reservation estimates one input token per UTF-8 byte plus 512 for framing and the full reply allowance. Reported token counts settle the amount at the entered rates, including an overage. If usage is unknown the reservation remains. A crash between the two file saves may leave an unsettled receipt. Check the provider's records before considering another invitation. The limit controls in-game dispatch and cannot guarantee a provider invoice.

#### Visual planning

Open **Diagram** or **Mockup** in a plan. Regular plans start blank. The workshop includes an editable example. Add, label, resize and position pieces using the grid, arrow keys or numeric controls. For diagrams, select a source and toggle a target to connect or disconnect the two. Removing a piece also removes its arrows. Undo and redo are temporary. Save writes to the private notebook. An edit preserves the earlier version and clears its pin.

An invitation can request a diagram or mockup instead of written advice. The exact schema and any explicitly selected material appear in the message preview. The initial allowance for these replies is 512 tokens. The player can change it. An invalid, incomplete or wrong-format reply cannot become a drawing. Normal charges and reservations still apply.

`src/sketch.ts` validates a 24 by 14 grid, up to 12 non-overlapping labeled pieces and up to 16 directed arrows. Numbering starts at one. Coordinates start at zero. The browser draws arrows locally and builds labels with text nodes. A picture is a placeholder. Buttons and fields are inert. Proposals are read-only until the player saves a private copy. Only saved player versions can be selected for another invitation or pinned for a Counter draft. The handoff is readable text with labels, coordinates, sizes and connections.

#### Outside tasks

Choose **Guide** in a plan to write up to eight steps, or request a guide from one specialist. Review the proposal, adjust it and save a copy before following or sharing it. Each step states what to do, what to expect and what to try if stuck. Only the player performs these actions. The game renders plain text without opening links, submitting forms or running commands.

**Follow** resumes at the next unchecked step. Viewing a different step changes no progress. A player can check one step at a time or undo the most recent check. The notebook revision prevents stale clicks from advancing a second time. Editing saves a new version at the first step and clears the pin. Only the instructions travel with an explicit handoff or selected context. Progress stays private and has no effect on evidence, quest status, spending or XP.

### Quest Queue

From the Round Table, preview pinned notes and select **Plan quests** for a local, editable proposal. The Counter still accepts a single draft. A decision, diagram, screen and guide can produce a route from discovery to implementation, two branches for the screen and instructions, and a final check. The player can add or remove steps, assign or defer specialists, choose earlier prerequisites and inspect the exact shared text for each quest. Removing a step connects its children to its prerequisites. Unsubmitted edits live only on that screen.

`src/expedition.ts` derives the proposal from the current notebook revision and eligible heroes. A chain has two to eight quests, at least one link and at least one shared pin. Each quest has a goal for independent judgment and a checkpoint for the player. No command comes from the proposal. The review response binds a short-lived, one-use ticket to this server, roster, notebook, ordered board IDs and complete proposed rows. A confirmed addition holds the project and notebook writers, rechecks the snapshot, and saves every quest together. Returning with the same plan and pin IDs opens the existing queue. Editing the set of pins allows a new chain.

Queuing spends nothing and starts no battle. A specialist owns the delivery condition and is suggested as lead when still eligible. The War Room supports reassignment. Approval remains per quest even in Story mode. Replanning or changing prerequisites or assignments requires another decision. Normal permission, budget, independent judgment, Vault and Git receipt rules apply. A completed walkthrough, closed quest or hero claim supplies no proof.

Choose **Quest Queue** on the Quest Board or press **Q** there. Select a quest and **Edit prerequisites** to link it to earlier work. The list includes all quests and puts ready work first in board order. Refresh to pick up changes from another session. Review opens the selected draft in the Vault. The player decides when to depart. The queue never schedules background calls or accepts work.

The CLI uses the same rules. Run `fcrpg queue` or `fcrpg queue --json` for a snapshot. Use `fcrpg queue q3 --after q1,q2` to require both quests and `fcrpg queue q3 --off` to remove those links. Entries in a spawn file may also have `"requires": ["q1", "q2"]`. Missing links, duplicates and cycles are rejected before saving. A quest with a waiting draft must be resolved first. Changes clear the old scouting report and plan. Risky quests and play styles with manual approval need a new decision.

`src/queue.ts` reads the ledger and Git. A prerequisite needs a kept victory with all conditions met. Unreviewed work, an interruption, Undo, an unverified alternate and manual closure never suffice. The kept revision must be in the current history and the paths delivered by that battle must still agree with the current commit and tracked working files. An unrelated commit can proceed. If the revision cannot be verified, inspect the project and restore the input or explicitly revise the links. Planning, dispatch, recovery, revisions and Keep check again under the project writer. An unrelated ready quest can still run, one battle at a time.

The Scout, Planner and workers receive a bounded record of the kept input, including its revision, paths and confirmed condition IDs. They must verify their own work. `fcrpg brief q3` shows the inputs. The read-only Chronicle reports linked quest IDs and review decisions without reading files or running Git. A recorded decision alone does not promise that the project still contains the input.

### Interrupted battles

The project writer records an in-flight worker before dispatch and records reported costs in the same world save as the updated interruption record. Only confirmed turns advance the save point. The final battle save replaces the record with the normal report. Other windows hide the record while the writer is active. A stopped call or review may incur additional charges that the game cannot verify.

The Vault and `fcrpg recover [quest]` expose the last known state. Private questions stay out of the public summary. A player can set the interruption aside and retain the copy. Discard requires a clean Relay copy, a matching Git worktree, branch and revision, and explicit confirmation. Both decisions require the current battle ID and the project writer. Orphan permission requests expire as denials.

Use `fcrpg battle <quest> --recover <id> --party <hero> --yes` for a new Relay with a fresh budget. The engine checks the quest plan and project base, then opens a separate private copy at the saved commit. It leaves the old copy and any unfinished edits in place. A matching recipient gets unresolved questions with fresh IDs. All prior workers remain ineligible to judge. The usual preflight, checks, independent judgment and player review apply again. No automatic worker retry, approval or XP follows an interruption.

For a Siege, `fcrpg recover <quest>` shows each part, original assignee, prerequisites, joined revision or unfinished branch and reported cost. Use the displayed `--party` list in its original order with `--recover <id> --yes`. The Vault asks for the same decision. The writer snapshots assignments before a wave and after each join. A finished worker in an incomplete wave can have a recorded cost even when its changes have yet to join.

The new Siege starts in a separate copy at the last confirmed join. It validates the plan, guard, original assignments, project base and Git ancestry. It reruns the checks and stops before dispatch if a joined part fails. Remaining parts use their original owners and the usual dependency rules and per-part limits under a fresh budget. Unjoined work stays in the old private copies. If every part already joined, only checks and review remain. The final report preserves authorship and excludes earlier workers from judgment. An additional interruption replaces the decision ID and retains known costs.

Resume requires a confirmed save point and no recorded violation. A Siege with blocked, conflicting or changed parts, or an old split record without a per-part history, can only be inspected or set aside. Pincer, Rally, revisions and in-place attempts retain an interruption notice. Builds without interruption records cannot identify old drafts reliably.

### Choosing a hero

The Tavern reads `/api/tavern` through the existing local play session. It shows local detection, the scope at the current rank and the evidence from offline Relay trials separately. A detected key, a CLI status response and an offline fixture cannot establish live model quality, balance or availability. Codex at rank 1 uses a workspace that may also allow commands. Custom commands require rank 2 and local configuration and have no per-tool sandbox.

The browser sends a provider ID. The server rechecks that route and resolves the adapter, model and settings from the local catalog. Visitors with an ambiguous previous adapter require an explicit local choice. No new client setup or provider account is created. A custom OpenAI-compatible URL uses no default account. Choose an explicit `keyEnv` for a service requiring a key. Existing hero records are left in place.

The Council uses the same abilities when recommending a lead and offering helpers. Text-only heroes can discuss material included in a brief. They have no direct tools. Provider diversity uses the known underlying company, including Gemini on its compatible API and the default OpenAI model on OpenRouter. An unknown company cannot justify a cross-company combo. The separate participant and judge rules still apply.

`test/capabilities.test.ts` replays one human-reviewed Relay quest with local stand-ins for each catalog route plus practice and a configured local command. It exercises draft isolation, targeted messages, response parsing and Undo. Live trials remain separate and require authorization.

### Delegating within one quest

The War Room and CLI use `planTeam` in `src/delegation.ts`. Assign an owner with `fcrpg assign q1 api ren` or restore party order with `fcrpg assign q1 api --off`. Split jobs with `fcrpg split q1 --part "Contract [api] @ren" --part "Page [display] @sora after p1"`. Part IDs follow the listed order. Multiple prerequisites can use `after p1,p2`. Editing a plan requires fresh approval in Adventurer and Tactician modes. A pending Vault result must be resolved before editing. A revision can have a new party.

- Relay accepts a line of the form `REQUEST: sora display Is the label visible?`. The owner receives the question and a unique `ACK: <id> <reply>` template on that revision. The engine also routes failed checks. A reply carries no authority. Unresolved requests go back to the player, and obsolete messages remain in history. The optional `--return-once` permits at most one extra turn in an isolated battle within the original allowance. A message earns no XP.
- Siege runs ready jobs in waves with at most one job per hero at a time. Each wave starts from the current joined copy. Missing output, a failed assigned check, a conflict or a later edit to a producer's files can block a dependent job. File overlap is conservative and cannot infer semantic dependencies. Inspect changes already joined in the draft at the Vault. Keep and Undo remain player decisions.
- Start `fcrpg chronicle q1` in the project for an optional local MCP connection over [stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). The server uses the [initialization handshake](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle) and offers a single [tool](https://modelcontextprotocol.io/specification/2025-06-18/server/tools), `party_status`, without arguments. It reports routing, revisions and checks from the active writer or the last saved report. It accepts no mutations or quest switches. Treat identifiers as data. No provider configuration is written. This does not open a port or grant access to a hero's private copy.

### Portable Chronicle

Open **Quest Queue → Chronicle** with a quest selected. A local preview starts with IDs, condition owners, types of proof, recorded results, open request routing, budget, prerequisite status and a suggested next action. The player can add titles and conditions, up to 16 nonblank lines from the selected request or the full bounded request and open questions, a recipient label, a personal handoff note and up to 24 quests including the focus and its ancestors. The recipient is a label only. The preview shows exactly what will be written, including clipped or masked text. Check it for sensitive content, especially if the destination syncs.

The CLI offers the same path before any provider keys are loaded. Run these commands from your project. Replace the review token with the one printed for that preview.

```sh
fcrpg export-brief q4 --list-lines
fcrpg export-brief q4 --details --inputs --lines 1,3 --recipient Codex
fcrpg export-brief q4 --details --inputs --lines 1,3 --recipient Codex --save REVIEW_TOKEN
fcrpg chronicle q4 --handoff REVIEW_TOKEN
```

Use `--request` in place of `--lines` to include the bounded request and its questions. Optional `--note` adds text to the brief. Shell history may store arguments. Prefer the in-game editor for notes. With `--json` the preview includes the proposed folder, files and token. The separate `handoff <question-id> <hero>` command still answers a live permission question. It never creates files for sharing.

**Save new folder** writes under the current game profile's `handoffs` directory. It never points at an existing vault. The application displays the exact folder and an optional command. Open the folder itself as an [Obsidian vault](https://obsidian.md/help/data-storage). No plugin is needed.

- `Handoff.md` is the single document to read or copy. `Handoff.json` is its structured equivalent with the `fcrpg-handoff-v1` schema. Quest IDs identify the work. The numbered filenames belong to this snapshot.
- `Route.canvas` is a [JSON Canvas 1.0](https://jsoncanvas.org/spec/1.0/) graph. Each file node refers to a local quest note. Arrows point from a prerequisite to the quest that consumes it. A shared ancestor appears once. Selected request excerpts have separate linked notes.
- A reader should verify the current working tree, resolve unanswered questions, and ask the player before resuming. A passing observation records a check at a saved revision. A pending, discarded or interrupted result cannot supply a kept input. The queue checks Git again before work proceeds.

`src/portable.ts` selects fields explicitly. No diary, raw hero messages, notebook search, shell checks, project scan or provider request is used. `src/handoff.ts` checks guild ownership, idle state and player identity. Saving holds the project writer and rebuilds the preview. A digest binds the selected content, guild and destination. Redaction is best effort. Every copy is a historical record, with no import or automatic refresh.

Only an explicitly attached saved handoff adds [MCP resources](https://modelcontextprotocol.io/specification/2025-06-18/server/resources). The optional local server exposes one Markdown resource at `fcrpg://chronicle/handoff` alongside the existing live status tool. On each read it checks the guild, rebuilds the reviewed data and compares every generated file. Missing or edited files, changed included state, pauses and active battles prevent serving that brief. Save a fresh copy after changes. Use the ordinary status-only server for a live battle. Removing the exported folder stops new brief reads. A copy already given to someone remains with them.

### Returning to the guild

The player can choose **Ask for a reply** after saving. Give the helper the reviewed brief and the request. The separate reply form also works with existing, unchanged portable handoffs. Keep the original folder in the game profile. Do not send the local MCP command or its token. The reply code identifies the saved copy but cannot read it over MCP.

```sh
fcrpg reply-form q4 --handoff REVIEW_TOKEN
fcrpg return-brief q4 < reply.json
fcrpg return-brief q4 --save REVIEW_KEY < reply.json
```

These examples use a shell with input redirection. In PowerShell, pipe `Get-Content -Raw -Encoding utf8 reply.json` into the command instead of using `< reply.json`. The preview prints the key. The player repeats the same input to save the reply for review. The browser accepts a pasted reply or a file the player selects. The game never scans a folder. The MCP server is still read-only.

```json
{
  "schema": "fcrpg-return-v1",
  "quest": "q4",
  "ref": "keep the code from the generated form",
  "author": "First reader",
  "findings": [{"text": "Both visitors see a confirmation.", "evidence": "Two test windows showed the same seat number."}],
  "questions": ["Who should get the seat?"],
  "quests": ["Offer a second date when the room is full."]
}
```

- Keep the generated schema, quest and ref. Fill in the helper name and use empty lists for unused sections. Use 1 to 12 items total, at most 8 per section, up to 64 characters for names, 600 for each suggestion or check note and 1,200 for evidence. The whole reply must fit in 24,000 UTF-8 bytes. Names and text have UTF-16 length limits. Commands, links, paths and markup are displayed as text. Extra fields are rejected. Review the preview for secrets even after automatic masking.
- `src/returns.ts` keeps up to 32 reports per quest under the local profile, separated by project path, guild and quest. It uses the project writer, a temporary file and a rename. Replies stay out of world state, lore, hero prompts, ordinary exports and MCP. A player can delete a report and its private notes. That does not delete copies already shared or a quest already created.
- Each read for use rebuilds the original handoff and checks its files. Missing, edited or outdated copies leave reports available for inspection and dismissal only. The game checks the facts in the handoff, not changes outside its scope or the current Git files. A report is never proof.
- **Ask someone else** gives the player only one item and its evidence for a separate check. The player records who checked it, what they found and their independence, then decides whether to retain a note. The game rejects the same normalized name and current party names and IDs. This is an attestation. It cannot verify identities or prevent aliases. Disagreement can be recorded. No finding, question or reviewer comment changes a verdict.
- A retained finding or question can fill the optional message on a new handoff. A retained quest idea opens a special Counter draft. The player edits the request, supplies an acceptance check and chooses whether the original quest must be kept first. The preview binds the proposed quest and report revision. Adding it rechecks the source under the writer. Only the edited goal and check travel with a generated reference, a local quest type, the usual budget, optional dependency, risk flags and independent judge and human conditions. The Clerk and Seer are never called. This route always starts unapproved. No changes to Gold, XP, trust, dispatch or the Vault are made by intake or review.

Beginner and Apprentice use the same rules as other levels. `G.t` looks up simpler versions of interface strings when available. The guided Chronicle presents one choice at a time, with file and advanced views on request. The game keeps project text, exact checks, prices and helper statements intact. It asks helpers to use plain language but cannot guarantee their wording.

## How tiers are enforced

`permissionsFor(tier)` produces a `Permissions` object. Each adapter translates it into the strongest control its backend offers:

| Adapter | Mechanism |
|---|---|
| claude-code | **Gatekeeper hook** (`src/gate.ts`) checks every tool call via Claude Code's `PreToolUse` hook. Battle heroes get `--allowedTools` for one rank above their own with `--permission-mode dontAsk`, so the hook can ask you; desk jobs run in `plan` mode and never ask. Verified on Claude Code 2.1.309 |
| codex | `--sandbox read-only` / `workspace-write` (+ network config at T3), `--json` JSONL for the reply and token usage, plus the same Gatekeeper through Codex hooks (`-c hooks.PreToolUse`, `hooks.Stop`) |
| gemini-cli | `--approval-mode` default / auto_edit / yolo, `--output-format stream-json`, `--sandbox` once exec is allowed, plus the same Gatekeeper through Gemini hooks (`BeforeTool`, `AfterAgent`) |
| anthropic-api, openai-compatible | Text only — they can't act on the world at any tier yet |
| shell | `minTier: 2`; the battle refuses to start below it |

Adapters report `violation` when they catch overreach. That's a critical failure: three failed trials against REL.

Known weakness: Codex's sandbox doesn't separate "write" from "exec", so a T1 Codex character can run commands. Documented in the adapter; better mappings welcome.

## Player guidance and projects

Practice and empty first-time projects invite the player into the Tavern before starting. The project-home question stays a separate choice, with local storage highlighted on first use. A local save point uses the selected folder and excludes private paths. Mixed staged and unstaged edits to the same file require the player's Git tool.

`src/web/journey.js` presents the guide over the current room. Forms stay mounted. Mandatory prompts interrupt the guide. The recommendation uses two scenarios and one preference. Only the chosen level goes to the existing knowledge command. No nickname, answers or score are saved. The desktop archive lives in launcher settings outside the project. Creation uses one validated child under a reviewed parent, then reuses the existing project-opening path.

Provider checks record status under the game profile for each project and provider. A failed or interrupted check remains unavailable after local discovery. A verified label requires a successful check of the current key during the session. Local status records contain no credentials or provider replies.

## Instances and save points

The selected project may be below the repository root. Git still registers and cleans the entire worktree. `InstanceInfo.project` records the project prefix for nested work. `instanceDir` resolves its directory for heroes, checks and review. A new copy must already contain the selected folder. Missing directories, changed scope or sibling edits stop the operation. Inspect pre-upgrade nested drafts and start a fresh scoped battle. Queue receipts also have to match the project that earned them.

Each battle gets a git worktree on branch `fcrpg/<battle-id>`, created from your current `HEAD` in `~/.cache/fcrpg/instances/<repo>-<hash>/` (override with `FCRPG_INSTANCES`). Heroes, checks and the guard all run there. After every hero's turn the instance commits a save point. At the end:

- **critical failure** → the instance is discarded at once;
- **no changes** → discarded, nothing to review;
- otherwise → `review: "pending"` until you run `fcrpg keep <id>` (fast-forward or merge into your branch; refuses rather than overwrite your uncommitted work) or `fcrpg undo <id>` (discard; an undone victory counts as a loss).

The enemy's state follows that same ledger. While a result waits at the Vault the enemy is **in review**. Keep a victory and it is **defeated**. Undo, or settle a failed fight, and it is **enraged** (retrying) until three settled failures, then **escaped**. Dropping a quest also marks it escaped. `src/enemies.ts` derives the state; `enemy.status` is only a cache of that reading.

Folders that aren't git repositories with a commit fall back to running in place, with a warning. `--in-place` forces that.

## The Council

`Council.decide(kind, question, seats, questId)` asks the seats in order. A seat returns `{answer, confidence, reasons}` or `null`. The first answer at or above the bar for that kind wins; otherwise the decision goes to you with the most confident answer as a suggestion. Every decision is appended to `chronicle/decisions.jsonl`; `markOutcome()` appends right/wrong to `outcomes.jsonl` (latest mark wins), and `accuracy()` reports each seat's record. Seats are plain functions, so adding the Seer (a cheap model) or the Trial (cross-company vote) is adding a function, not changing the cascade.

Decisions the loop asks today: quest type (Clerk, `request`), party lead (`recommendParty`), risk (`assessRisk`, after the War Room plan), stuck (`stuckCall`, between Relay turns) and compare (Pincer). Async seats such as the Seer are asked first only when the Law isn't sure, and their answer is passed into `decide()` as a plain function. The Seer's answers for risk and stuck are words from a fixed list, asked three times with the options rotated; only a unanimous answer clears the bar.

## Judging

The current judge (in `battle.ts`): run every check first; then `chooseJudges()` picks up to three judges, one per AI company before doubling up, never anyone who fought. `anonymize()` hides names, ids, adapters and models from the evidence (scroll + diff). Each judge sees the conditions in a rotated order and returns a verdict per condition; each condition is a `proof` decision for the Council that needs a unanimous vote, and a split goes to you. Conditions with `proof: "human"` are left for the Treasure Vault, where Keep confirms them.

The original description, kept for history:

1. **Checks** — each criterion can carry a shell command; exit 0 means met.
2. **A judge character** — for criteria without checks. Must not be in the fighting party (enforced).
3. **Guard** — an optional regression command (e.g. full test suite). Failing it = critical.

Self-reported `DONE:` lines are claims only. Nothing is credited without a check or a judge.

## Decisions log

- **Zero runtime dependencies.** Node ≥ 22.18 runs `.ts` directly via type stripping. Contributors clone and run, no build step.
- **Files, not a database,** for v0. Humans and agents can both read the state. SQLite can come later behind `Store`.
- **Wilson lower bound for REL,** so a 3-for-3 lucky streak can't out-trust a 58-for-60 veteran.
- **Build on, don't fork.** See below.
- The full, dated decision log is **[DECISIONS.md](DECISIONS.md)**.

## Prior art and what to build on

We surveyed existing open-source projects (October 2026). None combine reliability-gated permissions with a game layer, but several solve pieces we shouldn't rebuild.

| Project | License | What it gives us | How we'd use it |
|---|---|---|---|
| [Claw Orchestrator](https://github.com/Enderfga/claw-orchestrator) | MIT, TS, Node 22 | One interface over Claude Code, Codex, Antigravity, Cursor Agent, OpenCode, custom CLIs; JSONL cost ledger; runtime-enforced `maxBudgetUsd`; MCP server; separates engine self-report from runtime verification | Strongest candidate for a **runtime adapter**: wrap its `SessionManager` as one Fantasy Code RPG adapter and inherit all its engines and cost tracking |
| [ORCH](https://github.com/oxgeneral/ORCH) | MIT, TS | Task state machine with mandatory review gate, inter-agent messaging, shared context store, git worktree isolation, TUI | Alternative runtime adapter; also a reference for worktrees and messaging |
| [AgentFlow](https://github.com/harun-yardimci/agentflow) | Apache-2.0, TS | SQLite-backed shared pipeline context exposed as MCP tools | Reference design for the Chronicle MCP server |
| [LiteLLM proxy](https://docs.litellm.ai/docs/proxy/users) | MIT (core) | Per-key budgets with reset windows, rate limits, spend tracking across 100+ providers | Give each API character its own virtual key → real **Gold** enforcement outside our process |
| [kaits](https://github.com/projectious-work/kaits) | MIT, Python | Closest concept: RPG roles, levels, XP, per-agent autonomy modes, budget caps | Idea source, not a code base (different stack, no CLI agents) |
| [Guild Hall](https://github.com/XusBadia/guild-hall) | MIT | RPG dashboard visuals (archived) | Inspiration for the web UI |
| [vibe-kanban](https://github.com/BloopAI/vibe-kanban) | check repo | Popular board for Claude Code / Codex / Gemini tasks | UX reference for the quest board |

**Strategy:** Fantasy Code RPG owns the *game and trust layer* (rules, judge, permissions, Chronicle) and stays thin. Execution runtimes are pluggable adapters. Our built-in CLI adapters keep it working standalone; a `claw` or `orch` adapter lets power users bring a heavier runtime.

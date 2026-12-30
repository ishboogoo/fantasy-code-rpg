# Changelog

All notable changes, newest first. Versions follow [Semantic Versioning](https://semver.org/); until 1.0, a minor version may change how saved guilds or commands work, and the notes will say how.

## [0.5.0]

### Upgrading from 0.4.0
- Nothing to convert, and no new trust question for a guild that already works in 0.4.0, with one exception: if the project's own git settings name programs to run, the game says which ones and waits for `fcrpg trust`. Git LFS, a second GitHub key and git's own password helpers don't count.
- In a project you haven't trusted, its git hooks no longer run for the game's own save points or for heroes. Trust the project to use them.
- The five wording levels moved off the top bar. They are in Settings and Guild Setup. The middle one, Adventurer, is now called Engineer; your choice carries over, and the old word still works.
- Keep Claude Code at 2.1.295 or later. That is where the Gatekeeper's new refusal works in full.
- On Windows, a check that is a file in the project needs its folder in front while the project isn't trusted: `.\build.bat` instead of `build.bat`.
- `fcrpg keep` stops when the work takes many files away, lists them, and tells you the `--loses <number>` to add if that is what you want. A script that keeps results by itself needs to handle that.
- New commands: `fcrpg spells` and `fcrpg spar`. Existing commands keep working. New files appear in `.fcrpg/` as you play, such as `sparring.json` and the spells you keep.

### Not tried with real accounts yet
- The online painters, the private home on GitHub and the checks it reads back pass their tests against stand-ins only. Nobody has used them with a real Cloudflare, AI Horde or GitHub account yet. All three are optional: the game plays the same without them. If one misbehaves, please [open an issue](https://github.com/ishboogoo/fantasy-code-rpg/issues).

### Added
- **A Windows app.** One file to download and double-click. The game opens in its own window, shows what is missing for real battles and helps you get it. It isn't code-signed yet, so Windows may warn you, and a new release is only a notice with a link: the app never installs an update itself.
- **Spells.** A master wizard in the Library teaches your heroes ways of working, written as text they read before they act. Six lessons to start with, credited to their authors. A hero keeps up to three ready. Trade a spell with a friend by code or file. A spell that arrives with a project stays sealed until you have read it.
- **Make your own spells,** alone or with the wizard, who asks a few questions and writes a draft for you to change. It says how many AI runs it takes before you press.
- **A spell's constellation.** Every version of a spell is a star, linked to the one it came from, and brighter the better it has done in your own guild. A spell that keeps failing dims, and the wizard offers to mend it.
- **The Sparring Ground,** by the training dummy in town. One hero fights a small ready-made quest, two heroes are compared on it, or one hero fights it twice to try a spell. It shows how many AI runs a match takes before it starts, never touches your project, and gives no XP, trust or trophies. Practice heroes fight for free. Also `fcrpg spar`.
- **Heroes see the web pages they make.** The game opens a page in the browser you already have, shows the hero what is wrong with it, and leaves a picture for you at the Treasure Vault.
- **Write on that picture and send the heroes back.** Click a spot, say what to change, and the same heroes carry on from the work that is there.
- **A private home on GitHub.** A new project is asked once where it should live. One press makes a private repository with your own GitHub sign-in, and SEND LATEST sends what you have kept since. Your guild's own files and files that look like they hold a key stay on your computer.
- **A failed check on GitHub can go back to the hero who did the work,** as a quest with GitHub's log beside it. It waits for your approval like any other.
- **Your guild beside the Claude Code chat.** ADD THE PANE in Guild Setup shows the battle, each hero and what needs you, after `/guild`. It only shows things.
- **The Art Forge starts from parts.** One of your heroes, or your own words, picks from the game's own pieces, and you choose from three versions. A ready-made shelf has 24 heroes and 24 monsters.
- **Online painters for the Art Forge,** off until you turn them on: your own free Cloudflare account, or the volunteers of AI Horde. Each asks before it gets your words the first time.
- **Every hero can run its quest's own checks while working,** at any rank, by asking for `fcrpg check 2`. The game runs the check you approved and hands back the result.
- **A question before big losses.** When a battle deletes, empties or moves many files, Keep lists them first and waits for a second yes.
- **Tests that can't fail are pointed out.** The game tries a battle's new tests on the old code and says so if they still pass. It's a remark and never changes the result.
- **Guild Town shows what's waiting.** A "next step" line always names the one thing to do next, and Q (or a click) goes there. A new guild sees it as four first steps: form a party, ask, approve and depart, keep the result. A "!" stands over each door with something waiting inside, on the mini-map too.
- **Trophies in the terminal.** `fcrpg battle` and `fcrpg keep` record cleared lands and trophies too, and print the trophies you win.
- **For contributors:** `node scripts/speed.ts` compares speed and size with the version a pull request starts from, `bench/` holds a test of the game against Claude Code alone (no results yet), and part of the tests now runs on Windows.

### Changed
- **Each word means one thing.** Battles count Turns, faults in the work are Trouble, and a paused guild is simply paused.
- **Japanese throughout.** Battle results, Guild Setup, gear, traits and most messages read as Japanese. What stays in English is names, commands, and text that you or your heroes wrote.
- **The top bar opens the main loop:** Town, Quests, Party, Vault and Map with their counts, then Trophies and Raids. Battle appears while one is under way.
- The Guild Hall's menu shows the counts and opens on the room that waits. The Inn's turns and rest times are on each hero's line at the Tavern. The Library has its own door in town. The title screen has one entry, "Continue" or "New game", in place of two that did the same.
- **Judges know what they haven't seen.** On a big change every cut says how many lines are missing, small files are shown whole where they fit, and files left out are named. A judge gives a file and line with each "no", and you see it with the result at the Treasure Vault.
- **A Gatekeeper that can't do its job refuses.** The hero is told it was the guard and not the action, the battle log shows it, and it costs no trust.
- **The game uses the programs installed on your computer.** On Windows, Git, Claude Code and the rest are started from the PATH, never from a copy in the project folder.
- **Quicker screens.** The game reads your project once instead of for every quest on every screen, and the browser keeps the game's own files between visits. An update still shows at once.
- **Smaller pictures.** The finished pictures are packed more tightly, with every pixel the same.
- "Reduce motion" now stills the townsfolk too.

### Fixed
- In a terminal battle, the save-point question shows and takes the new words: `rewind`, `foresight` and `sweep`. In 0.4.0 they just continued the battle. The old words still work.
- Heroes can search for text that looks like a folder, such as `grep -n '/tmp' README.md`, without being told they left the project.
- If your answer at a save point doesn't reach the game, the window stays open so you can try again. A hero's question works the same way.
- In the Art Forge, Save keeps the exact version on screen. Before, it made the art again.
- In Japanese, the button that throws a result away no longer reads like "do it again".
- P takes a screenshot at the Raid Board too.
- The World Map and the trophies agree on which lands are cleared. A forged monster lives in its own land only.
- Esc closes the box you are reading in town, and Esc in the Guild Hall's menu no longer leaves the town. A trophy banner no longer covers the map's "new territory" line.

## [0.4.0]

### Upgrading from 0.3.0
- **Your guild asks you to trust it once.** Run `fcrpg trust` in the project, or turn on "Trust this project" in Settings. The game now keeps its own record of the guilds it made on your computer, and a guild from 0.3.0 isn't in it yet. A guild you move to another folder asks again.
- A project with its own setup for AI apps (`.claude/settings.json`, skills, `.mcp.json`, `.gemini/settings.json`) needs the same once, before heroes use that setup. Your own setup keeps loading as before.
- A hero that runs a shell command no longer gets the AI keys saved in Guild Setup, and neither do checks, guards and weapon tests. If one of them needs a key, export it yourself or keep it in the project's `.env`.
- Five battle names changed: Cura is now Mend, Esuna is Clean Sweep, Phoenix Down is Rewind, Libra is Foresight, and Overdrive is Rally. The old command words (`--overdrive`, `phoenix`, `libra`, `esuna`) still work.
- Heroes, quests, XP and gold carry over; there is nothing to convert. New files appear in `.fcrpg/` as you play: `achievements.json`, `world-map.json`, `raids.json`, and `custom-art/`.
- A quest's level now follows the size of the task, so an open quest can show a higher level than before and gain companions in its fleet. XP still follows the level the quest was given: retries, reinforcements and new forms never make a win pay more.
- New commands: `fcrpg trust`, `fcrpg forge` and `fcrpg raid`, plus `fcrpg reinforce`, `fcrpg evolve`, `fcrpg heal-boss` and `fcrpg enrage` in the practice guild. Existing commands keep working.

### Added
- **Trust this project.** A switch in Settings, in English and Japanese, and `fcrpg trust` (`--off` to undo). A project's own setup for Claude Code or Gemini CLI runs only once you say you trust the project. Your answer is kept in your own config folder, not in the project.
- **Ever-growing world map.** New enemy species, evolution stages, cleared territories, and custom-forged art in `.fcrpg/custom-art/` lift the fog of war and open the next 16-bit overworld level, from Starter Meadow through Dragon Caldera and into infinite Frontier Territories. The browser map pans and zooms, shows guardian sprites and a territory panel, and saves progress in `.fcrpg/world-map.json`.
- **Raid Bounties.** Post a tough issue as a shared Boss (`fcrpg raid post`), share a `FCRPG-RAID-...` invite, and let other players pitch in. Each strike lowers Boss HP, updates the contributor board, and marks the Boss defeated at 0. The Raid Board in `fcrpg play` works in English and Japanese; `.fcrpg/raids.json` keeps the fight local, with optional GitHub Issue markdown (`fcrpg-bounty` / `fcrpg-pitch`) when you want to sync. Players trade invite codes to share progress; it isn't live multiplayer yet.
- **Achievement Board & Trophy Hall.** Persistent 16-bit trophies unlock from real play: quests, evolved monsters, territories, party tactics, and forged card art. Each trophy checks the deed in its description, and banners take turns when several unlock at once. Progress lives in `.fcrpg/achievements.json` and is served at `/api/achievements`. The Trophy Hall is reachable from Guild Town and the top bar, in English and Japanese, with an unlock banner when a new trophy is earned.
- **Art Forge.** Forge your own 16-bit hero, or an enemy with three evolution stages, from a short description: `fcrpg forge hero|enemy "<description>"`, or the Art Forge in Guild Town. Offline Remix needs no key; AI mode uses your own OpenAI or Gemini image API key and falls back to Offline Remix when the API can't be used. Forged art is saved in `.fcrpg/custom-art/` and shared as `FCRPG-HERO-...` / `FCRPG-FOE-...` codes or `.fcrpg-art.json` files (`fcrpg forge export`, `fcrpg forge import`). Shared art is checked before anything is saved: only known sizes, colours, ids and levels get in.
- **Optional background music.** Guild Town and battles each have a looping chiptune, generated in the browser. It is off until you turn on Music in Settings, where it has its own volume.

### Changed
- **Heroes work inside the project.** They read and write in the project folder, with the file tools and with commands that only look. A hero that takes a wrong turn is told so and carries on, with no mark against it. From Tier 2 heroes may run programs, so rank and your approvals still matter there.
- **You approve what comes from outside.** A monster from a share code arrives with its picture and name and asks what it should stand for; you write that and approve the quest. Quests made from GitHub issues wait for your approval in every play style.
- **One rule for every battle.** A move the Gatekeeper turns down counts the same in a relay, a siege, a pincer and a council fight.
- **The game's own names.** Mend, Clean Sweep, Rewind, Foresight and Rally replace five borrowed names, in English and Japanese.
- **The save-point window explains each choice** in plain words, lets you pick which hero to tag in, and comes back after a page reload.
- **Every screen fits its frame** in both languages: quest names, buttons and the fourth hero are no longer cut off, and fast travel lists each building once.
- **A retreat says RETREAT.** A critical failure has its own heading too, and only a lost battle says DEFEAT.
- **Battle facing and diagonal echelons.** Every left-facing enemy sprite is mirrored so the fleet on the left looks right toward the heroes, while front-facing slime, golem, nurikabe, wisp, and phoenix stay unflipped. Heroes keep facing left. Parties and fleets stand in classic diagonal ranks so sprites and nameplates no longer stack in vertical columns, and the full-bleed camera still zooms out from those new bounds.
- **Title screen and Guild Town rebuilt from scratch.** The opening uses a full-bleed 16-bit vista painting with live sparkles and crystal motes, a gold/ivory title, and a lower-center command window (`NEW QUEST / ENTER GUILD TOWN`, Continue, World Map, Trophy Hall, Raid Board, Guild Setup, Settings) with EN/JA. Guild Town is a 960×540 scrollable JRPG map painting with camera follow, click-to-walk, sprite NPCs, district banners, dialogue, a mini-map, and landmarks for the Tavern, Art Forge, Guild Hall, Boss Gate, Trophy Hall, and Airship Wharf.
- **Title screen vista and emblem upgraded.** The opening now uses a more elaborate mythical vista — floating crystal citadel, airship, phoenix, celestial dragon, and sea leviathan — with an illustrated gold-and-silver `FANTASY CODE RPG` emblem, a slow float and gold glint, phoenix embers, crystal motes, and sea shimmer.
- Title screen, Guild Town, battle arena, and interior backdrops now use the same shaded 16-bit palette as the converted hero and monster sprites: night sky, cobblestone plaza, timber-and-stone guild buildings, and a moonlit courtyard.
- Windows, menus, the knowledge bar, and scene chrome now use royal indigo fills with ivory-and-gold pixel frames. Battle parties can field up to eight heroes in a staggered front/back formation, with stacked compact HP and MP bars.
- Enemy strength scales with task size, reinforcements can join a live fleet, enemy groups stand in a staggered formation, and the battle camera automatically zooms out to fit large parties and fleets.
- Mid-battle boss moments: Next Form, Mend, Enrage, and Reinforcements. In a real guild they happen only when a large task escalates, a check fails twice, or a turn errors. The practice guild (`fcrpg play --demo`) also has a button and a command for each, and "Scout the frontier" on its World Map.
- Trophy Hall, Raid Bounties, World Map, and Art Forge use the same royal-indigo and ivory/gold windows as the rest of the guild.
- World Map sits in the top nav beside Trophy Hall and Raid Board. The battle camera fills the arena edge-to-edge and reframes itself when the party or enemy fleet grows, and Guild Town keeps its top HUD in one non-overlapping row. The mid-battle action banner sits in its own strip above the sprites.
- Wyvern, golem, lich, and mimic evolution stages keep the shaded sprite's look and grow their own gear, so each stage is readable on the quest board and in battle.
- The Japanese battle screen translates the labels that were still in English.

## [0.3.0]

### Added
- **Battle Speed & Japanese Settings polish.** Settings can set battle pacing to `Normal` or `Fast`, stored in `localStorage`; Fast still yields to Reduce Motion. Japanese Knowledge-Level blurbs are translated, and `セーブポイント` stays on one line.
- **Chiptune sound effects and battle juice.** Menus, Guild Town footsteps and doors, and battle hits play original WebAudio square/triangle/noise effects, with On/Off and Low/Med/High in Settings (English and Japanese). Battle damage, heals, Combo Techs and Overdrive show floating pixel popups, hit flashes and knockback. Reduce motion keeps static HUD updates and turns those effects off.
- **Walk around Guild Town.** The party leader is a sprite you move with arrows, WASD, or a click. The rest of the party follows, doors open as you walk in, buildings that need you still glow, and Tab / Shift+Tab keeps the building cursor as the accessible shortcut. Reduce motion jumps from door to door.
- **Guild Setup.** `fcrpg doctor`, `fcrpg setup` and `fcrpg test` scan local coding CLIs and API keys, show Ready / needs login / missing / unreachable / quota / invalid key, and print copy-paste install or login commands for macOS, Linux and Windows. The browser game has the same Guild Setup screen, a Test Connection action, local key storage under `.fcrpg/` (never shown again), a starter party mapped to ready providers, and Practice Mode when nothing is wired yet. Battles fail fast with that same fix card when a hero's CLI or key is not ready.
- **Tactical battle layer.** Cross-API combo techs, save-point commands (Tag-In, Guard, Phoenix Down, Libra), enemy affinities and telegraphs, live code-smell statuses with Esuna, Overdrive / 3-API Council Pincer, equipment and relics, and knowledge-level modes from Beginner to Hardcore.
- **Enemy states.** A quest now moves lurking → engaged → review → defeated, or enraged when a fight can be retried, or escaped after you drop it or after three settled failures. The state is read from the battle ledger and the Treasure Vault, so a victory stays in review until you Keep it, and an undo counts as a retry.
- **Enemy evolution stages.** The quest board and the battle screen show stage 0, 1, or 2 from the same settled failures: none, one, or two. A result still at the Treasure Vault does not advance the stage.
- **Battlefield.** A quest can name the file globs a battle may change (`fcrpg spawn … --battlefield "src/**,test/**"`). The Gatekeeper blocks writes outside them, and a battle whose diff leaves the field is a critical failure. Quests without a battlefield still allow the whole project, as before. The check reads Git names without quoting, ignores the harness folder, and in an `--in-place` battle only counts files that changed after the fight started.
- Battle log lines in `.fcrpg/chronicle/log.jsonl` now record the model, tokens and duration of each fight, when the adapter knows them. Unknown values are left out.
- Japanese README (`README.ja.md`) covering install, the first quest, safety and how to contribute. Both READMEs link to each other.
- **Stop spell.** `fcrpg pause` writes a pause flag in the guild folder. While it is set, the Gatekeeper treats every hero as Tier 0, new battles refuse to start, and `fcrpg resume` lifts it.
- `fcrpg scan <hero>` prints the raw counts behind a rank: battles, successes, failures, victories, retreats, defeats, and what the next promotion needs.
- A contract test checks that every Claude Code flag the adapter passes still appears in `claude --help`, and skips when Claude Code isn't installed.
- Contract tests check that every Codex sandbox flag and Gemini CLI approval-mode flag the adapters pass still appears in those CLIs' `--help`, and skip when the CLI isn't installed.

### Changed
- **Codex CLI & Gemini CLI adapter hardening.** Codex `--json` and Gemini `--output-format stream-json` parsing tolerate chunked and malformed lines; hung processes time out and clean up; secret-looking values are redacted. `fcrpg doctor` and `fcrpg test` print actionable install and login guidance. Fixture tests cover both adapters, and `docs/CLI_VERIFICATION.md` is the real-install checklist.
- Party portraits for the demo heroes and for many other exact looks, plus every monster including the nurikabe wall, are pixel art converted from original drawings, closer to early-2000s RPG characters. Battle heroes, hero cards, the tavern recruit preview, and the title cover party use the same converted style. Idle, attack, and victory share one pixel scale. How the art was made is in `docs/character-art-journey.md`.
- Evolved monsters are easier to tell apart from a distance: stage 1 has an ember horn and spikes, and stage 2 has two gold horns and spikes. Slime stages change silhouette, height, and body color: stage 1 is a spiked olive slime, and stage 2 is a crowned teal slime. Goblin, orc, and dragon stages change body color and gear the same way: goblin raider and warlord, orc berserker and war-chief, dragon elder and ancient. The nurikabe stages differ by moss, cracks, and damage. Portraits that had no exact converted look, including dwarf women clerics and bards, now use a converted portrait of the same race, build, and job. How the art was judged is in `docs/character-art-journey.md`.
- **Diminishing XP for repeat Slimes**: fighting a Slime of the same quest type again within 24 hours pays half each time (1, ½, ¼, ...), but grinding never cuts an award below 1 XP. Other monsters pay full.
- Guild Town shows filled hills, a lit street and a glowing Battle Gate. The battle screen stands on a stone floor with a ridge behind it, instead of an empty grid.

### Fixed
- **Battle dialogue-box overflows & hero facing.** A compact 2×2 Battle party grid keeps 3–4 heroes inside the frame with zero clipping above the hint bar. Quest, Telegraph, Battle Log, War Room and Tavern boxes wrap or scroll. The 4-hero Victory XP/Gold overlay is readable. Battle now mirrors only right-facing hero sprites, so Aria and Cass face left toward the enemy.
- `fcrpg scan` still counts a critical failure as critical after its changes are thrown away.
- Leaving the party screen (S) returns to the exact screen you came from, such as the same hero card or the same quest's War Room.
- "Merlin couldn't answer: claude reported an error" now says what happened and what to do: ran out of turns (try again or split the quest), hit a Claude usage limit (wait), or stopped with an error (try again).
- A cut-off Claude Code reply is treated as that error, even when Claude Code leaves partial text and does not set its error flag, so the War Room never keeps an unfinished scouting report or plan.
- Scouts and planners get more turns for bigger quests (9 at Lv 1, up to 30), so a big quest no longer runs them out of turns before they finish.
- The Scout and the Planner no longer try to save their report to a file (blocked on read-only jobs, which showed up as "I couldn't save my notes…"); the whole report goes in their reply.

## [0.2.9]

### Added
- **Party screen.** Press **S** anywhere (or click the new PARTY box in Guild Town) to see every hero's level, EXP to the next level, trust, battles, what they may do now, and exactly what their next rank needs, with their current numbers beside it. Enter opens a hero's card.

### Changed
- Guild Town counts **quests done**: every quest that is finished, including one you closed as done, not only battles won.

## [0.2.8]

### Added
- **Close a quest** that was finished another way (for example, you kept a retreat's work), or drop one you no longer need: CLOSE QUEST in the War Room, or `fcrpg close <quest> [--drop]`. Nobody gains or loses trust.

### Fixed
- In a Siege, the enemy's HP now drops live as each part joins the main copy.
- A hero the Council calls in for help appears on the field and in the party panel.
- Asking for permission and being refused (or not answered in time) costs the hero 1 HP, like any other blocked try.
- Battle paths are shortened only when they are really inside the battle's copy ("/tmp/project" is not inside "/tmp/proj"); case is ignored only on Windows.
- The same-company judge warning considers exactly the heroes who could be picked as judges, and stays quiet for simulated heroes.

## [0.2.7]

### Added
- **Battles you can watch.** Heroes step up and lunge at the enemy on every move, sparks fly, the enemy shakes when hit, flashes when it takes damage, and flickers away when defeated. A "…" bubble shows over whoever is working (a "?" while they wait for your answer), so the screen never looks frozen.
- **Live enemy HP.** After each save point the automatic checks run, so the enemy's HP drops as conditions pass instead of all at the end. In a Pincer it shows whichever approach is ahead.
- **The enemy heals** when a condition that passed fails again, and **rallies** when the Council has to call for help and the fight runs longer.
- **HP and MP for every hero in battle.** HP is tries left (a Gatekeeper block or an error costs one); MP is turns left in this battle. Subscription heroes get bars too.
- Japanese for the War Room's warnings and the Council's risk reasons, by @yoreva-01 (#10).

### Changed
- A hero's portrait and battle sprite now share the same hair and skin colours (some heroes' colours change once).
- File paths in battle are shown inside the project ("README.md"), not as the long folder of the battle's copy.
- The War Room says plainly when every hero who could judge comes from the same AI company as the party.
- Screenshots and hero cards carry the community hashtag **#fcrpg**, and the save message suggests sharing with it.
- README: badges, a demo GIF of a whole quest, a guide to joining, and a Controls section written by the guild's own heroes.

### Fixed
- **Checks that ask "what changed?" work in battles.** Checks get `FCRPG_BASE`, the commit the battle started from; the Clerk is told to compare with it (a `git status` check could never pass once a save point committed the work) and to write checks that run on Windows.
- A README edit was flagged as risky ("touches security"): security words now match whole ideas (login, passwords, API tokens, OAuth), not lookalikes such as "author".
- In a Siege, a hero whose part changed nothing no longer earns proof on their card.

## [0.2.6]

### Fixed
- **Safer card import:** only the plain text chunk the game writes is read from a card PNG (a compressed one could have expanded without limit), and oversized hero data is refused.
- **Proof goes to the right heroes:** in a Pincer only the approach you keep earns proof, and in a Siege a part that clashed and was set aside earns none.
- `fcrpg art <hero> --off` works without an image argument.
- Recruiting from a card falls back to an available AI connection when the hero's old one isn't on this computer.

## [0.2.5]

### Added
- **Hero cards.** Click a hero in the Tavern to see their card: a shareable trading card with a big artwork window, rank frame, trust, wins by kind of quest, skills, and links to the real commits behind it all. SHARE CARD saves it as a PNG and copies it. `fcrpg card <hero>` shows it in the terminal and saves a `.hero.json`.
- **Card art.** Set your own artwork for a hero (SET CARD ART, or `fcrpg art <hero> <image>`). Community backgrounds and rank frames can ship in `assets/cards/` (see the art guide).
- **Skills.** After each battle the scribe may note up to two general working habits the heroes showed; they appear in the heroes' prompts as suggestions and travel with them.
- **Proof.** Keeping a battle records the commit, quest and repository on the heroes who did the work.
- **Travelling heroes.** The card PNG carries the hero inside it. RECRUIT FROM A CARD in the Tavern, or `fcrpg recruit --from <card.png|hero.json>`, brings that hero into your guild as a **veteran on probation**: level, title, career and skills come along; rank starts at 1 at most; their record elsewhere counts as a discounted head start (a quarter, at most 10 battles' worth) toward promotion. They run on your own AI connection. Shared files are read strictly and their text is shown as suggestions, never rules.

## [0.2.4]

### Fixed
- **Claude Code heroes on your plan can never bill API credits.** If `ANTHROPIC_API_KEY` is set on your computer, Claude Code could use it instead of your Claude plan. Heroes now run without it unless you recruited them with `--billing api`.

## [0.2.3]

### Changed
- **Guild Town arrows follow the map.** Left and Right move along a row of buildings; Up and Down jump to the nearest building in the other row. Tab and Shift+Tab still step through every building in order.

## [0.2.2]

### Added
- **Screenshots:** press **P** (or the 📷 button, top right) anywhere in the browser game to save the screen as a PNG and copy it, ready to share. The picture carries a small "Fantasy Code RPG" credit.

### Fixed
- **Windows support.** Victory-condition checks and guards now run through the system shell (cmd.exe on Windows); the game finds installed CLIs with `where`; npm-installed command wrappers (`codex.cmd`, `gemini.cmd`) are run through their script; hook commands use forward-slash paths; Windows file paths into the guild's records are still refused; Claude Code's PowerShell tool follows the same rules as Bash.

## [0.2.1]

### Added
- `fcrpg --version` (or `-v`) prints the installed version. ([#1](https://github.com/ishboogoo/fantasy-code-rpg/issues/1))

### Changed
- Releases now publish to npm from GitHub automatically, with a provenance badge showing which commit built each version.

## [0.2.0] — first public release

### The game
- **Guild Town in the browser** (`fcrpg play`): Title, Guild Town, Guild Counter, Quest Board, War Room, Battlefield, Treasure Vault, Tavern, Inn, Library and Settings, in English and Japanese. `fcrpg play --demo` opens a practice guild with simulated heroes.
- **The quest loop**: the Clerk turns plain words into a quest with victory conditions (`fcrpg request`), the Scout and Planner prepare it read-only (`fcrpg plan`), you approve, the party fights, you Keep or Undo at the Treasure Vault, and a scribe writes lessons into the guild's lore.
- **Six quest types** (build, fix, improve, explore, maintain, write), each with its own default party, budget and kind of proof.
- **Formations**: Relay (heroes take turns), Pincer (two approaches in two copies; the better one wins) and Siege (a quest split into parts fought at once, then joined).
- **Import GitHub issues** as quests (`fcrpg import github`).

### Trust and safety
- **Private copies**: every battle runs in its own git worktree with a save point after each turn. Nothing reaches your folder until you Keep it.
- **One rulebook across CLIs**: the Gatekeeper checks every tool call through Claude Code, Codex and Gemini CLI hooks. A hero reaching one rank above its own pauses and asks you (allow once, deny, or hand to another hero); forbidden actions are critical failures.
- **No proof, no victory**: a hero can't finish while a check still fails.
- **Fair judging**: checks first, then up to three judges from different AI companies, authors hidden, a unanimous vote per condition; a split goes to you.

### The Council
- Decisions (quest type, who leads, is it risky, is the party stuck, which approach is better) go to the cheapest seat that's sure enough: rules, then win records, then a Seer hero you seat (asked three times, unanimous only), then a vote, then you. Every decision and its outcome is recorded.
- Risky quests wait for your nod and suggest a Pincer. Between turns, the Council can carry on, retreat, or call a stronger hero. The party stands down once every check passes.

### Known limits
- Codex and Gemini CLI support hasn't been tested on real installs yet.
- Some messages from the engine (warnings, Council reasons) are English only.

## [0.1.0] — not published
The playable core: rules, Chronicle, battle loop, judge, Gatekeeper, seven adapters and the terminal UI.

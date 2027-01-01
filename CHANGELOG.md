# Changelog

All notable changes, newest first. Versions follow [Semantic Versioning](https://semver.org/); until 1.0, a minor version may change how saved guilds or commands work, and the notes will say how.

## [Unreleased]

## [0.5.2]

**This is a safety update. Please update from 0.5.1 or any earlier version.**

In earlier versions, a hero could run some commands without asking you. Using a project made by someone else could also start programs, use your painter choices, or send your API key to a server you didn't choose, before you had decided to trust that project. If you used the game with an API key in a project from someone you don't know, please replace that key.

### How to update

- **Browser and terminal:** run `npx fantasy-code-rpg@latest play`, or `npm install -g fantasy-code-rpg@latest` if you installed it.
- **Windows app:** the app shows a link to the new release when it's out. The installer may appear there a little later. The installer is unsigned. Keep Windows protections on.
- Finish active battles and close the game first. Saved guilds and drafts from 0.5.1 still open. Some older quest checks may require a new quest and approval before you can keep the draft. Coming from 0.5.0 or earlier? Read the [0.5.1 notes](https://github.com/ishboogoo/fantasy-code-rpg/blob/main/CHANGELOG.md#051) on older drafts before you update.
- **Can't update yet?** Use connected heroes only on projects and files you trust.

### What you will notice

- **Publishing and deploying always ask you**, whatever the hero's rank. The question shows the whole command and picks out the action, the package and the destination where the command names them plainly. Where the game can't be sure what a command names, it shows that command as it was typed. With several publishing steps in one command, it lists the first five and counts the rest. Each yes covers one command, and no answer means no. The game knows the common tools by name and can't catch every way to publish, so a script of your own with another name still counts as an ordinary command.
- **Online painters start switched off after this update.** Your previous permissions and custom limits are reset. If you enable online painters again, check your daily limit before using them. Painter preferences are stored separately for each project, while Cloudflare usage is counted across all projects on this computer. Pictures made before the update aren't in the new count. **Settings** can take back an "always".
- **Where it lives** says in words when a project waits for your trust, and opens Settings.
- **Foresight** leaves out the type check until you trust the project, including your own. From the Apprentice level up, its report says so. The quest's own checks still run.

### Also safer

- The check that lets a hero look around without asking is stricter.
- The Art Forge, old-code tries and finished-work numbers follow the same trust rules as battles.
- A saved spell keeps only text you can see. If that changes a spell you opened before, it's sealed again and your heroes leave it behind. The Library marks it. Read it and open it once more, and your heroes carry it as before.
- Several game windows can be open at once without losing each other's settings. The Library also keeps a spell that another window has changed since you opened its page, and shows you the new text first.
- Judges get a shorter list with a count when a change has very many files.

Found a safety problem? Please [report it privately](https://github.com/ishboogoo/fantasy-code-rpg/blob/main/SECURITY.md), not in a public issue.

### 日本語

**安全のための更新です。0.5.1 以前をお使いの方は、更新してください。**

以前のバージョンでは、仲間が確認なしで一部のコマンドを実行できることがありました。また、ほかの人が作ったプロジェクトを使うと、信頼するかどうかを決める前に、プログラムが動いたり、あなたの画家の設定が使われたり、API キーが意図しないサーバーに送られたりすることがありました。知らない人のプロジェクトで API キーを使ったことがある場合は、キーを新しいものに交換してください。

- **更新方法**　ブラウザー版とターミナル版は `npx fantasy-code-rpg@latest play`、インストール済みの場合は `npm install -g fantasy-code-rpg@latest` を実行します。Windows 版は、新しいリリースが公開されるとアプリにリンクが表示されます。インストーラーは少し遅れて追加されることがあります。Windows 版は未署名です。安全設定は変えないでください。
- 更新前に戦闘を終え、ゲームを閉じてください。0.5.1 のギルドと下書きは引き続き開けます。ただし、以前のクエストの確認内容によっては、下書きを採用する前に、新しいクエストを作成し、再度承認する必要があります。0.5.0 以前から更新する場合は、先に [0.5.1 の説明](https://github.com/ishboogoo/fantasy-code-rpg/blob/main/CHANGELOG.md#051)で以前の下書きの扱いを確認してください。
- **すぐに更新できない場合**は、実際の AI の仲間を、信頼できるプロジェクトとファイルだけで使ってください。
- **公開とデプロイは、どの階級でも毎回あなたに確認します。** 確認画面にはコマンドの全文が出ます。操作、パッケージ、公開先も、コマンドにはっきり書かれていれば分けて表示します。ゲームが確定できない場合は、そのコマンドを書かれたまま表示します。1つのコマンドに公開の操作がいくつもあれば、最初の5件を並べ、残りは件数を示します。「今回だけ許可」で進むのはそのコマンド1回だけで、返事がなければ実行しません。ゲームはよく使われる道具を名前で見分けるため、すべての公開方法は見つけられません。別の名前の自作スクリプトは、普通のコマンドとして扱います。
- **更新後、オンラインの画家はオフに戻ります。** 以前の許可と個別に設定した上限もリセットされます。再びオンにする場合は、使用前に1日の上限を確認してください。画家の設定はプロジェクトごとに保存されますが、Cloudflareの使用枚数は、このパソコンの全プロジェクトを合わせて数えます。更新前に描いた枚数は、新しい集計に入りません。「いつも」は設定で取り消せます。
- **プロジェクトの置き場所** の画面では、信頼の確認を待っている理由を説明し、設定を開けます。
- **先読み** は、自分のプロジェクトも含め、信頼するまで型チェックを行いません。アプレンティス以上の知識レベルでは、報告に英語で表示します。クエストの確認は行います。
- 仲間が確認なしで見て回れる範囲の判定を厳しくしました。アート工房、以前のコードでの試し、完了した仕事の数字も、戦闘と同じ信頼のルールに従います。保存した呪文には目に見える文字だけが残ります。そのために前に開いた呪文の文が変わった場合は、もう一度封印され、仲間は使いません。書庫に印が出るので、読んで封を解けば、また使えます。ゲームの画面をいくつか同時に開いていても、設定が互いに消えることはありません。ページを開いたあとに別の画面で変わった呪文も、書庫から消えません。先に新しい内容を表示します。変更したファイルがとても多いときは、審判に渡す一覧を短くし、残りの件数を示します。
- 安全上の問題は、公開の Issue ではなく[非公開の報告](https://github.com/ishboogoo/fantasy-code-rpg/blob/main/SECURITY.md)でお知らせください。

## [0.5.1]

### Your first quest

- Choose **Practice guild** on Windows or run `fcrpg play --demo`. Meet Mira, choose how much help you want or try three optional questions. Change the level later in Settings. Practice uses simulated heroes and needs no AI account.
- Open the Guide again during a quest. Visit Party and return to the quest you picked. In the Treasure Vault, **Yes** answers one question. Choose **Decide later** to leave the draft pending, or **Keep** when you are ready to apply the work.
- The Windows launcher lets you create a local project under a folder you choose. Search, pin, archive, restore or relocate a shortcut. Forgetting a shortcut leaves the files on disk.

### Existing projects

- **Working in a subfolder of a larger Git repository?** Before upgrading from 0.5.0, back up your work and review unfinished drafts in the old version, including changes outside that subfolder. Older drafts don't record the selected folder, so 0.5.1 may block review, resume or Keep. If blocked, leave both folders in place and ask for help. **Undo discards the draft.**
- Finish active battles and close the old game first. Back up the project and its hidden `.fcrpg/` folder privately. Keep draft worktrees in place. Open the same folder and review pending goals in the Vault. The usual commands still work.
- Quests and checks stay in the selected project inside a larger repository. If the original folder is missing or moved, check the draft's location before restarting. Saving work leaves unrelated staged changes alone.
- A failed tool check stays visible until a successful retry. Finding an installed tool does not mean it is ready. Real providers may charge for their work.

### Startup and Windows

- The title loads the guild and artwork together. With reduced motion, late artwork now appears without restarting.
- Our Windows installer tests check for leftover game processes after closing. A busy PC can take longer to finish. If the app is still running after 30 seconds, please share the version and timing in [#161](https://github.com/ishboogoo/fantasy-code-rpg/issues/161). Leave out personal paths and logs.
- The Windows installer is unsigned. Keep Windows protections on. The optional offline art pack is separate.

### 日本語

- **練習ギルド** または `fcrpg play --demo` で、ミラと最初のクエストを試せます。練習には AI アカウントは不要です。説明の詳しさを自分で選ぶか、任意の3問で決められます。設定でいつでも変更できます。
- 宝物庫の「はい」は一つの質問への回答です。「あとで決める」なら下書きのままです。変更を反映するときは「はい、受け取る」を選んでください。
- Windows では親フォルダーを選んでプロジェクトを作れます。一覧から外してもファイルは残ります。接続テストに失敗したツールは再確認までその状態を表示します。実際の AI の利用には料金がかかることがあります。
- **Git リポジトリ内のサブフォルダーで作業している場合**は、0.5.0 から更新する前にバックアップを取り、旧バージョンで下書きを確認してください。サブフォルダーの外の変更も確認します。以前の下書きには選んだフォルダーの記録がないため、0.5.1 では確認・再開・受け取りができない場合があります。フォルダーを動かさずに相談してください。**「取り消す」を選ぶと下書きが消えます。**
- 更新前に戦闘を終え、ゲームを閉じてプロジェクトと隠しフォルダー `.fcrpg/` をバックアップしてください。下書きの作業フォルダーは動かさず、同じプロジェクトを開いて宝物庫で目標ごとに確認してください。
- 動きを減らしたときも、読み込みが遅れた背景を表示します。Windows 版は未署名です。安全設定は変えないでください。絵パックは別です。

## [0.5.0]

Plan a change at the Tavern, send a team into battle and check each result in the Treasure Vault. To try it without an AI account, run `fcrpg play --demo` after installing the game.

### Upgrading an existing guild
- Finish active battles and close the game before switching versions. Back up your project and its hidden `.fcrpg/` folder privately. Leave any draft worktrees in place. Open the same project with `fcrpg play` and check the Treasure Vault for pending work.
- **Review each goal before keeping a draft**, including drafts saved by the previous version. In the terminal, run `fcrpg vault <battle-id>` and follow the commands it prints. Use the latest key after each answer. Saving unfinished work brings the changes into your project but keeps dependent quests locked.
- **Engineer** is the new display name for the middle knowledge level. Existing settings and the command word `adventurer` still work. The Adventurer play style keeps its name.
- If the game lists Git settings that start programs, inspect them in `.git/config` before deciding whether to run `fcrpg trust`. The game skips project Git hooks in untrusted projects. On Windows, give local checks an explicit path such as `.\build.bat`.
- Use Claude Code 2.1.295 or newer so the Gatekeeper can refuse a tool when a hook fails to start or times out.
- A large deletion requires an extra decision. Review the files before using the exact `--loses` count shown by `fcrpg keep`. Update any scripts that run Keep to wait for human decisions.

### Before connecting accounts
- This is an alpha. Connected assistants can use a subscription or incur charges. Live Codex and Gemini CLI battles and connected Sparring still need verification. We tested online painting, private GitHub project creation and feedback from GitHub checks with stand-ins.

### Added
- **Tavern Round Table.** Talk through an idea with specialists, sketch a screen or diagram, and turn an approved plan into linked quests. Choose what to share and review the cost before inviting a connected assistant.
- **Quest Queue and War Room.** See which quests can start, assign goals, and choose a specialist pair. Use `fcrpg queue`, `fcrpg assign` and `fcrpg brief` from the terminal. Heroes can pass evidence to the next worker and request help.
- **Portable Chronicle.** Export selected context as Markdown and a JSON Canvas map for Obsidian or another agent. Review returned evidence, open questions and suggested quests before accepting them.
- **Treasure Vault.** Check combined changes when the project moves on, request an independent review, and inspect interrupted battles. Page Check and Picture Notes let you point to a problem and send the party back.
- **Windows desktop app.** The installer is unsigned and Windows may show a warning. Play with practice heroes or open an existing project. The optional Claude Code guild pane shows activity across projects that share a Claude Code folder.
- **New scenes, heroes and enemies.** Battle sounds and animations follow the work. Source play includes the Moonwatch paintings. Packaged builds start with classic art and support a separate, optional offline art pack.
- **The Library and Art Forge.** Use the Library or `fcrpg spells` to teach heroes spells, share them by code, and use new recipes in the Forge. Online painters are optional.
- **The Sparring Ground**, by the training dummy in town. One hero fights a small ready-made quest, two heroes are compared on it, or one hero fights it twice to try a spell. It shows how many AI runs a match takes before it starts, never touches your project, and gives no XP, trust or trophies. Practice heroes fight for free. Also `fcrpg spar`.

### Fixed
- Updated the desktop build tools that unpack archives and select files for the installer. Added checks for both tasks.
- The Windows start screen fits at 768×432. Practice follows the launcher's language, and notices follow the open guild's language.
- If someone changes the plan in another window, the War Room asks you to review it again. Pending wins cannot grant extra permissions, and cleanup preserves draft copies with later edits, notes or commits.
- On Windows, the game takes Git, Claude Code and other programs from the PATH, never from a copy sitting in the project folder.

### Changed
- Beginner and Apprentice use shorter choices and offer room-by-room help in English and Japanese. If a draft removes many files, the Vault asks you to confirm a second time before Keep.
- The desktop app only notifies about a new GitHub release until it is code-signed. It shows the version and a link, and never downloads or installs the update itself.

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

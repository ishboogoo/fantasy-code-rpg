#!/usr/bin/env node
// fcrpg — command-line entry point.

import { parseArgs } from "node:util";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "./store.ts";
import { editProject } from "./project.ts";
import { dismissRecovery, inspectRecovery, recoveryText, recoveryWorkers, requireRecovery, visibleRecoveries } from "./recovery.ts";
import { prerequisiteContext, questQueue, queueText, setPrerequisites, validateQueue } from "./queue.ts";
import { lastHandoff, previousWork } from "./memory.ts";
import { coordinationText, planTeam } from "./delegation.ts";
import { previewAssessment, reassess } from "./reassessment.ts";
import { recheckBattle, reviewGoal, vaultView } from "./vault.ts";
import { MAX_SIEGE_PARTS, battle, keepBattle, undoBattle, type JudgeSpec } from "./battle.ts";
import { CheckpointBook, commandFrom, commandWord } from "./commands.ts";
import { attachAffinities } from "./affinities.ts";
import { eligibleCombos } from "./combos.ts";
import { addSpell, encodeSpell, findSpell, forget, openSpell, readSpellShare, removeSpell, setReady, spellHash, spellName, spellNotes, spellRecord, spellShelf, spellStamp, teach, writeSpell } from "./spells.ts";
import { payFor, planMatch, readyMatch, runMatch, sparQuests, type Corner } from "./spar.ts";
import { equip, gearCatalog, unequip, type GearSlot } from "./gear.ts";
import { explainAffinity, explainGear, knowledgeBanner, knowledgeOf, KNOWLEDGE_LABELS } from "./knowledge.ts";
import { overdriveBar, overdriveOf } from "./overdrive.ts";
import { setKnowledge } from "./stages.ts";
import { isOpenEnemy, syncEnemy } from "./enemies.ts";
import { Council } from "./council.ts";
import { QUEST_TYPES, classifyByRules, proofOf, questTypeOf } from "./quests.ts";
import { adventurerOffer, answer, needsApproval, parsePart, request, setPlayStyle, settings, warRoom } from "./stages.ts";
import { lastLeadSuggestion, recordChoice } from "./ledger.ts";
import { recommendParty, checkParty, type Role } from "./party.ts";
import { canUse } from "./capabilities.ts";
import { newCharacter, recruit } from "./roster.ts";
import { ADAPTERS } from "./adapters/index.ts";
import { JOB_TITLES } from "./rules.ts";
import { importGithub } from "./importers.ts";
import { describeHeroFile, exportHero, importHero, readHero, saveArt } from "./heroes.ts";
import { askLines, questionFor, readable } from "./question.ts";
import { AskBook, NEED_WORDS } from "./asks.ts";
import { allowOutput, decideTool, moveFor, denyOutput, guardFailure, keepGoingOutput, pageGate, stopGate, type HookCli, checkOutput, checkRequest, heroChecks, normalizeTool, runHeroCheck } from "./hooks.ts";
import { movedGround } from "./check-ground.ts";
import type { Battlefield, GateDecision } from "./gate.ts";
import { readRoots, type ReadScope } from "./reads.ts";
import { guildNotYours, isTrusted, projectSetup, setTrust } from "./trust.ts";
import { gitSetup } from "./git.ts";
import { useInstalledPrograms } from "./programs.ts";
import { permissionsFor, recordFor, reliability, tierFor, title } from "./rules.ts";
import { dirname } from "node:path";
import { box, enemiesScreen, partyScreen, reportScreen, scanScreen, characterLine } from "./render.ts";
import type { AdapterKind, Character, Enemy, EnemyKind, Formation, JobLine, QuestType, World } from "./types.ts";
import { discoverProviders, loadSecrets, preflightParty } from "./providers.ts";
import { practiceEnemies, practiceOnly } from "./practice.ts";
import { trophyLines } from "./achievements.ts";
import { MassLoss, lossLines } from "./losses.ts";
import { runDoctor, runSetup, runTest, setupHint } from "./setup.ts";
import { exportBountyMarkdown, inviteCode, joinRaid, leaderboard, listViews, loadRaids, pitchIn, postBounty, saveRaids, seedDemoRaids, shortCode } from "./raids.ts";

const HELP = `
Fantasy Code RPG — a 90s-RPG harness for AI agent teams

  fcrpg init                               Create .fcrpg/ in this folder
  fcrpg setup [--yes] [--practice]         Detect CLIs and APIs, then recruit a starter party
  fcrpg doctor [--json]                    Show every provider: Ready, needs login, missing, or broken
  fcrpg test [provider]                    Test Connection without spending model tokens
  fcrpg recruit <name> --adapter <kind> --job <job> [--model m] [--mp 100 --refill 5]
                     [--billing api|subscription] [--cmd "..."] [--base-url u] [--skill 0.8]
  fcrpg recruit --from <card.png|hero.json> [--adapter claude-code] [--yes]   Recruit a hero someone shared
  fcrpg card <hero>                        Show a hero's card and save <hero>.hero.json to share
  fcrpg art <hero> <image.png>             Set the artwork on a hero's card (--off to remove)
  fcrpg party                              Show the party
  fcrpg pause                              Pause the guild: no battles, and every hero only reads
  fcrpg resume                             Let the guild carry on
  fcrpg scan <hero>                        Show the raw numbers behind a hero's rank
  fcrpg spawn <id> --name "…" --kind orc --level 4 --criteria "a: desc" --criteria "b: desc"
                     [--type build|fix|improve|explore|maintain|write]
                     [--check "b=npm test"] [--guard "npm test"] [--gold 1] [--turns 20]
                     [--battlefield "src/**,test/**"]  files this battle may change
  fcrpg spawn --file quest.json            Spawn enemies from a JSON file
  fcrpg queue [--json]                    Show ready quests and what is blocking the others
  fcrpg queue <quest> --after q1,q2       Wait for kept victories on both quests
  fcrpg queue <quest> --off               Clear this quest's prerequisites
  fcrpg split <quest> --part "name: c1,c2" --part "…"   Split a quest into parts for a Siege (--off to undo)
                     --part "API [a] @ren" --part "Page [b] after p1"
  fcrpg assign <quest> <condition> <hero>  Set an owner (--off to clear)
  fcrpg battle <quest> --return-once       Allow one Relay correction within the remaining budget
  fcrpg enemies                            Show the bestiary

  The quest loop, in plain words:
  fcrpg request "<what you want>" [--id q7] Guild Counter: the Clerk turns it into a quest
  fcrpg import github [--label bug] [--limit 10] [--repo owner/name]   Open issues become quests
  fcrpg answer <quest> "<your answer>"     Answer the Clerk's or Scout's questions
  fcrpg plan <quest>                       War Room: read-only scouting report and plan
  fcrpg approve <quest>                    Approve the victory conditions and plan (Adventurer, Tactician)
  fcrpg close <quest> [--drop]             Mark a quest done (you finished it another way), or drop it
  fcrpg settings [--play-style story|adventurer|tactician] [--knowledge beginner|apprentice|engineer|veteran|hardcore] [--checkpoints on|off]
  fcrpg knowledge [beginner|apprentice|engineer|veteran|hardcore]
  fcrpg spells                             The master wizard's shelf: every spell, who knows it and how it has done
  fcrpg spells read <id>                   Read a spell
  fcrpg spells teach <hero> <id>           Teach a hero a spell (three ready at a time)
  fcrpg spells ready <hero> <id> [--off]   Make a known spell ready, or put it away
  fcrpg spells forget <hero> <id>          Forget a spell
  fcrpg spells share <id> [--file name.md] Print a share code, or write a spell file
  fcrpg spells add <code-or-file> [--yes]  Read a shared spell; --yes puts it on the shelf
  fcrpg spells open <id> [--yes]           Read a sealed spell that came with the project; --yes lets heroes learn it
  fcrpg spells remove <id>                 Take one of the guild's own spells off the shelf
  fcrpg spar                               The Sparring Ground: small practice quests with nothing at stake
  fcrpg spar <quest> [hero] [hero] [--spell id-or-file] [--against id-or-file] [--yes]
                     One hero, two to compare, or one with and without a spell (or with two spells). It says how many AI runs it takes; --yes starts it
  fcrpg gear [hero]                         Show equipment, inventory and relics
  fcrpg equip <hero> <item-id>              Equip a weapon, armor or accessory
  fcrpg unequip <hero> <weapon|armor|accessory>
  fcrpg relics                              List earned relics
  fcrpg suggest <enemy-id>                 Recommended party for a quest, with reasons

  For show, in the practice guild only (real bosses change by themselves):
  fcrpg reinforce <quest>                  Call reinforcements onto a quest's enemy fleet
  fcrpg evolve <quest>                     Reveal the enemy's next form (stage 0 → 1 → 2)
  fcrpg heal-boss <quest>                  The enemy casts Mend and refills HP
  fcrpg enrage <quest>                     Power-up: glowing aura and ATK/DEF buff

  fcrpg battle <enemy-id> [--party a,b] [--judge tests|auto|<character>]  (no --party = use the recommendation)
                     [--in-place]  run in your folder instead of a private copy (no undo)
                     [--formation pincer|siege]  pincer: two heroes each try their own approach; siege: the quest's parts are fought at once
                     [--interactive]  pause at each save point for Tag-In, Guard, Rewind, Foresight, Clean Sweep
                     [--rally]  spend a full Rally gauge on 3-API Council Pincer (bosses / high-level)
  fcrpg trust [--off]                      Let this project's own setup for AI apps run. Off until you say so
  fcrpg vault <battle-id> [--other] [--json]   Review goals, answers and the current review key
  fcrpg review <battle-id> <number> yes|no|later <key> [--other]   Save one answer
  fcrpg assess <battle-id> <key> [ticket] [--other]   Preview a fresh review, then approve it with its ticket
  fcrpg recheck <battle-id> <key> [--other]   Try the listed checks on an isolated combined copy
  fcrpg keep <battle-id> [key] [partial] [--other] [--loses n]  Treasure Vault: bring a battle's changes into your project (--other: the Pincer's other approach; --loses: your yes when it takes away n files)
  fcrpg undo <battle-id> [--why "..."]      Treasure Vault: throw a battle's changes away (counts as a loss); your reason becomes a house rule
  fcrpg seer <hero> | --off                Seat a hero as the Seer: a cheap, fast model the Council asks three times
  fcrpg council                            How each Council seat has decided, and how often it was right
  fcrpg asks                               Heroes waiting for your answer (Wait mode)
  fcrpg allow|deny <id> · handoff <id> <hero>  Answer them: allow once, deny, or hand the job to another hero
  fcrpg lore "<fact>"                      Add shared knowledge to the Chronicle
  fcrpg brief <quest> [--history]          Inspect the saved handoff or the unfiltered diary
  fcrpg recover [quest]                    List interrupted battles or inspect one draft
  fcrpg battle <quest> --recover <id> --party <hero> --yes   Start a new Relay from a save point
  fcrpg battle <quest> --recover <id> --party <original-party> --yes   Continue unfinished Siege parts
  fcrpg recover <quest> --aside <id> --yes     Leave its private copy and clear the notice
  fcrpg recover <quest> --discard <id> --yes   Delete a clean interrupted Relay copy
  fcrpg export-brief <quest> [--details] [--request|--lines 1,3] [--inputs] [--recipient name] [--note text]
                                           Use --list-lines to inspect numbered request excerpts.
                                           Preview a local brief. Repeat with --save <review token> to save a new vault.
  fcrpg reply-form <quest> --handoff token  Print the blank form for an outside helper
  fcrpg return-brief <quest> [--save key]  Preview a reply from stdin or save it for player review
  fcrpg chronicle <quest> [--handoff token]  Read-only local MCP server, optionally with a reviewed brief
  fcrpg fund <gold>                        Add gold to the treasury
  fcrpg demo [--battles 40]                Simulated campaign with mock characters
  fcrpg play [--port 4747] [--demo]        The game in your browser (local only). --demo: a practice guild with simulated heroes
  fcrpg raid list                          Raid Bounty Board: shared Boss fights
  fcrpg raid post "<title>" --hp <n> --bounty "<reward>" [--repo owner/name] [--desc "..."] [--kind dragon] [--stage 2] [--creator name]
  fcrpg raid join <code>                   Import a Raid Invite Code (FCRPG-RAID-...)
  fcrpg raid pitch <id> --by "<name>" --note "<contribution>" [--pr <url>] [--damage <n>] [--job fighter]
  fcrpg forge hero "<description>" [--mode guided|remix|ai] [--name ...]   A wired hero, your words or an image AI makes it
  fcrpg forge enemy "<description>" [--mode guided|remix|ai] [--name ...]
  fcrpg forge export <id> [--file name.fcrpg-art.json]   Print a share code, or write a .fcrpg-art.json file
  fcrpg forge import <code-or-file>        Validate and install shared art into .fcrpg/custom-art/
  fcrpg gate --cli claude|codex|gemini     Before-tool hook: one rulebook for all three CLIs (installed automatically)
  fcrpg stop-gate --cli claude|codex|gemini  Stop hook: no proof, no victory (installed automatically)
  fcrpg statusline                         One-line HUD for Claude Code's status line
  fcrpg --version                          Print the version

Adapters: ${Object.keys(ADAPTERS).join(", ")}
Jobs:     ${Object.keys(JOB_TITLES).join(", ")}
Enemies:  slime, goblin, orc, golem, wyvern, lich, mimic, dragon
`;

/** The Gatekeeper hook must never end in a way that lets an action through, whatever goes wrong, so this comes before everything else. */
const GUARD = process.argv[2] === "gate";
function guardFailed(e: unknown): never {
  const why = e instanceof Error ? e.message : String(e);
  try {
    if (process.env.FCRPG_HOME) {
      const s = new Store(dirname(process.env.FCRPG_HOME)), hero = process.env.FCRPG_CHARACTER || "unknown";
      s.recordGuardFailure(hero, "gate", why);
      s.event({ type: "action", hero, quest: process.env.FCRPG_QUEST || undefined, move: "GUARD", target: "", allowed: false, reason: `The Gatekeeper itself failed: ${why.split("\n")[0].slice(0, 200)}` });
    }
  } catch { /* the refusal below matters more than the record */ }
  writeSync(2, guardFailure(why) + "\n");
  process.exit(2);
}
if (GUARD) {
  process.on("uncaughtException", guardFailed);
  // A broken promise would otherwise end with exit 1, and the apps treat that as "no verdict".
  process.on("unhandledRejection", guardFailed);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    adapter: { type: "string" }, job: { type: "string" }, model: { type: "string" },
    mp: { type: "string" }, refill: { type: "string" }, billing: { type: "string" },
    cmd: { type: "string" }, "base-url": { type: "string" }, skill: { type: "string" },
    name: { type: "string" }, kind: { type: "string" }, level: { type: "string" },
    criteria: { type: "string", multiple: true }, check: { type: "string", multiple: true },
    guard: { type: "string" }, gold: { type: "string" }, turns: { type: "string" },
    battlefield: { type: "string" },
    file: { type: "string" }, party: { type: "string" }, judge: { type: "string" },
    battles: { type: "string" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
    type: { type: "string" }, "in-place": { type: "boolean" },
    port: { type: "string" }, demo: { type: "boolean" }, why: { type: "string" }, off: { type: "boolean" }, drop: { type: "boolean" }, formation: { type: "string" }, other: { type: "boolean" }, loses: { type: "string" },
    part: { type: "string", multiple: true }, from: { type: "string" }, yes: { type: "boolean" },
    id: { type: "string" }, label: { type: "string" }, limit: { type: "string" }, repo: { type: "string" }, "play-style": { type: "string" }, cli: { type: "string" },
    history: { type: "boolean" }, json: { type: "boolean" }, practice: { type: "boolean" }, key: { type: "string" }, provider: { type: "string" },
    "return-once": { type: "boolean" },
    details: { type: "boolean" }, request: { type: "boolean" }, inputs: { type: "boolean" },
    recipient: { type: "string" }, save: { type: "string" }, handoff: { type: "string" },
    lines: { type: "string" }, "list-lines": { type: "boolean" },
    recover: { type: "string" }, discard: { type: "string" }, aside: { type: "string" },
    after: { type: "string" },
    knowledge: { type: "string" }, checkpoints: { type: "string" }, interactive: { type: "boolean" }, overdrive: { type: "boolean" }, rally: { type: "boolean" },
    hp: { type: "string" }, bounty: { type: "string" }, by: { type: "string" }, note: { type: "string" },
    pr: { type: "string" }, damage: { type: "string" }, stage: { type: "string" }, desc: { type: "string" }, creator: { type: "string" },
    mode: { type: "string" }, spell: { type: "string" }, against: { type: "string" },
  },
});

// Windows looks in the current folder before the PATH. A project must never supply git or any other program.
if (process.platform === "win32") process.env.NoDefaultCurrentDirectoryInExePath = "1";

const cwd = process.cwd();
if (!isTrusted(cwd)) useInstalledPrograms(cwd);
const store = new Store(cwd);
const council = new Council(store.chronicleDir);
const [cmd, ...rest] = positionals;


function parseCriteria(list: string[] = [], checks: string[] = []): Enemy["criteria"] {
  const crit = list.map((s, i) => {
    const colon = s.indexOf(":");
    return { id: colon > 0 ? s.slice(0, colon).trim() : `c${i + 1}`, description: colon > 0 ? s.slice(colon + 1).trim() : s };
  });
  // "--check c1=cmd" names its condition; a bare "--check cmd" goes to the condition in the same position
  // (so "FOO=1 npm test" still works as a bare command).
  const byId = new Map<string, string>(), byPos: string[] = [];
  for (const c of checks) {
    const eq = c.indexOf("=");
    if (eq > 0 && crit.some((k) => k.id === c.slice(0, eq))) byId.set(c.slice(0, eq), c.slice(eq + 1));
    else byPos.push(c);
  }
  return crit.map((k, i) => ({ ...k, check: byId.get(k.id) ?? byPos[i], met: false }));
}

/** Comma-separated globs a battle may change. The harness's own records are never on the field. */
function parseBattlefield(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  const globs = raw.split(",").map((s) => s.trim().replace(/\\/g, "/")).filter(Boolean);
  if (!globs.length) throw new Error("A battlefield needs at least one file glob, such as src/**.");
  for (const g of globs) {
    if (g.includes(".fcrpg")) throw new Error("The battlefield can't include .fcrpg/: only the harness writes there.");
    if (g.startsWith("/") || /^[a-zA-Z]:/.test(g) || g.split("/").includes("..")) throw new Error(`Battlefield globs stay inside the project: ${g}`);
  }
  return globs;
}

/** The version in package.json, one folder up from this file (src/ when run from source, dist/ when installed). */
function version(): string {
  const pkg = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  return (JSON.parse(readFileSync(pkg, "utf8")) as { version: string }).version;
}

async function main(): Promise<void> {
  if (values.version) { console.log(`fcrpg ${version()}`); return; }
  if (!cmd || values.help) { console.log(HELP); return; }

  if (cmd === "chronicle") {
    const { chronicle } = await import("./chronicle.ts");
    return chronicle(store, rest[0], version(), values.handoff);
  }
  if (cmd === "reply-form" || cmd === "return-brief") {
    const { replyForm, previewReturn, receiveReturn } = await import("./returns.ts");
    if (cmd === "reply-form") {
      console.log(JSON.stringify(replyForm(store, rest[0], values.handoff ?? ""), null, 2));
      return;
    }
    if (process.stdin.isTTY) throw new Error("Pipe the completed reply form into return-brief.");
    let raw = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) {
      raw += chunk;
      if (raw.length > 24_000) throw new Error("The reply is too long.");
    }
    if (values.save !== undefined) {
      const result = await receiveReturn(store, rest[0], raw, values.save);
      console.log(values.json ? JSON.stringify(result) : "Saved for review. Open this quest’s reports in the game.");
    } else {
      const preview = previewReturn(store, rest[0], raw);
      console.log(JSON.stringify(preview, null, 2));
      if (!values.json) console.log("Unverified. To save for review, repeat with --save " + preview.key);
    }
    return;
  }
  if (cmd === "export-brief") {
    const { handoffLines, previewHandoff, saveHandoff } = await import("./handoff.ts");
    if (values["list-lines"]) {
      const lines = handoffLines(store, rest[0]);
      console.log(values.json ? JSON.stringify(lines) : lines.map((s, i) => (i + 1) + " · " + s).join("\n"));
      return;
    }
    const { details, request, inputs, recipient, note } = values;
    const options = { details, request, inputs, recipient, note, lines: values.lines?.split(",").map(Number) };
    if (values.save !== undefined) {
      const result = await saveHandoff(store, rest[0], options, values.save);
      console.log(values.json ? JSON.stringify(result) : result.folder + "\n" + result.command);
    } else {
      const result = previewHandoff(store, rest[0], options);
      if (values.json) console.log(JSON.stringify(result));
      else {
        for (const [name, text] of Object.entries(result.files)) console.log("\n--- " + name + " ---\n" + text);
        console.log("New local folder · " + result.folder);
        console.log("Review before sharing. To save, repeat the same command with --save " + result.token);
      }
    }
    return;
  }

  loadSecrets(cwd);
  if (cmd === "init") {
    store.init();
    const cards = await discoverProviders({ projectDir: cwd });
    console.log(box("NEW GAME", ["A new world was created in .fcrpg/", setupHint(cards), "Or open the browser: fcrpg play"]));
    return;
  }
  if (cmd === "demo") return demo(Number(values.battles ?? 40));
  if (cmd === "play") return play();
  if (cmd === "forge") {
    if (!store.exists()) store.init();
    return editProject(store.root, forgeCmd);
  }
  if (cmd === "doctor") { await runDoctor(cwd, !!values.json); return; }
  if (cmd === "setup") {
    if (!store.exists()) store.init();
    return editProject(store.root, async () => { await runSetup(store, cwd, { yes: !!values.yes, practice: !!values.practice, json: !!values.json, key: values.key, provider: values.provider }); });
  }
  if (cmd === "test") { await runTest(cwd, rest[0], !!values.json); return; }
  if (cmd === "gate") return gate();
  if (cmd === "stop-gate") return stopGateCmd();
  if (cmd === "trust") return trustCmd();
  if (cmd === "statusline") return statusline();

  // Readers and answers to an active battle must still work while its writer
  // is busy. All commands that can save the world claim it before loading.
  if (cmd === "queue" && !rest.length && values.after === undefined && !values.off) return guildCommand();
  if (["party", "enemies", "card", "gear", "relics", "council", "suggest", "asks", "allow", "deny", "handoff",
    "checkpoint", "pause", "resume", "raid", "brief"].includes(cmd)) return guildCommand();
  if (!store.exists()) throw new Error("No world here. Run `fcrpg init` first.");
  await editProject(store.root, guildCommand, cmd === "battle" ? rest[0] : undefined);
  if (cmd === "battle") store.event({ type: "idle" });
}

async function guildCommand(): Promise<void> {
  const world = store.load();
  const save = () => store.save(world);

  switch (cmd) {
    case "recruit": {
      // A hero someone shared: a .hero.json file or a hero card PNG.
      if (values.from) {
        const file = readHero(readFileSync(values.from));
        const adapter = (values.adapter ?? "claude-code") as AdapterKind;
        if (!ADAPTERS[adapter]) throw new Error(`Unknown adapter ${adapter}`);
        console.log(box("A TRAVELLER AT THE TAVERN", describeHeroFile(file)));
        if (!values.yes) { console.log(`They would run on your own ${adapter} connection. To recruit them: fcrpg recruit --from ${JSON.stringify(values.from)} --adapter ${adapter} --yes`); return; }
        const c = importHero(world, file, adapter);
        if (values.mp) c.mp = { max: Number(values.mp), current: Number(values.mp), refillHours: Number(values.refill ?? 5), lastRefill: new Date().toISOString() };
        save();
        console.log(`${c.name} joins the party as a veteran on probation (rank ${c.tier}).`);
        return;
      }
      const name = rest[0];
      const adapter = values.adapter as AdapterKind;
      const job = (values.job ?? "fighter") as JobLine;
      if (!name || !ADAPTERS[adapter]) throw new Error(`Usage: recruit <name> --adapter <${Object.keys(ADAPTERS).join("|")}> --job <job>`);
      if (!JOB_TITLES[job]) throw new Error(`Unknown job ${job}`);
      const config: Record<string, string> = {};
      if (values.billing) config.billing = values.billing;
      if (values.cmd) config.command = values.cmd;
      if (values["base-url"]) config.baseUrl = values["base-url"];
      if (values.skill) config.skill = values.skill;
      const c = recruit(world, name, adapter, job, {
        model: values.model, adapterConfig: config,
        mp: values.mp ? { max: Number(values.mp), current: Number(values.mp), refillHours: Number(values.refill ?? 5), lastRefill: new Date().toISOString() } : undefined,
      });
      save();
      console.log(box("TAVERN", [`${name} joins the party!`, characterLine(c), `Enforcement: ${ADAPTERS[adapter].enforcement}`]));
      return;
    }
    case "card": {
      const c = world.party.find((x) => x.id === rest[0] || x.name.toLowerCase() === String(rest[0] ?? "").toLowerCase());
      if (!c) throw new Error("Usage: card <hero>  (writes <hero>.hero.json; the picture card is in the Tavern in fcrpg play)");
      const data = exportHero(world, c);
      const out = values.file ?? `${c.id}.hero.json`;
      writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
      const k = data.career;
      console.log(box(`HERO CARD · ${c.name}`, [
        `${data.hero.title} · Lv ${c.level} · rank ${c.tier}${c.veteran ? " (veteran on probation)" : ""}`,
        `${k.wins} won · ${k.losses} lost · ${k.guilds} guild(s) · best rank ${k.bestTier}`,
        ...Object.entries(k.byType).map(([t, v]) => `  ${QUEST_TYPES[t as QuestType]?.label ?? t}: ${v!.won} won, ${v!.lost} lost`),
        ...(data.skills.length ? ["Skills:", ...data.skills.map((x) => `  • ${x}`)] : []),
        `${data.proof.length} piece(s) of kept work${data.proof[0]?.repo ? `, e.g. ${data.proof.at(-1)!.repo}/commit/${data.proof.at(-1)!.commit.slice(0, 7)}` : ""}`,
        `Saved ${out}. Anyone can recruit this hero with: fcrpg recruit --from ${out}`,
      ]));
      return;
    }
    case "art": {
      const c = world.party.find((x) => x.id === rest[0] || x.name.toLowerCase() === String(rest[0] ?? "").toLowerCase());
      if (c && values.off) { delete c.art; save(); console.log(`${c.name}'s card shows their sprite again.`); return; }
      if (!c || !rest[1]) throw new Error("Usage: art <hero> <image.png|jpg>  (or art <hero> --off to remove)");
      c.art = saveArt(store.root, c.id, readFileSync(rest[1]));
      save();
      console.log(`${c.name}'s card now shows your art. Open the Tavern in fcrpg play to see it.`);
      return;
    }
    case "party": console.log(partyScreen(world)); return;
    case "pause": {
      store.pause();
      console.log(box("GUILD PAUSED", ["The guild is paused.", "Every hero is a Novice (read-only) until fcrpg resume.", "New battles will not start."]));
      return;
    }
    case "resume": {
      if (!store.isPaused()) { console.log("The guild is not paused."); return; }
      store.resume();
      console.log(box("GUILD RESUMED", ["Heroes have their ranks back.", "Battles can start again."]));
      return;
    }
    case "scan": {
      if (!rest[0]) throw new Error("Usage: scan <hero>");
      console.log(scanScreen(world, rest[0]));
      return;
    }
    case "enemies": console.log(enemiesScreen(world)); return;
    case "queue": {
      if (rest.length || values.after !== undefined || values.off) {
        if (process.env.FCRPG_CHARACTER) throw new Error("Only the player can change quest prerequisites.");
        const q = world.enemies.find((e) => e.id === rest[0]);
        if (!q || rest.length !== 1 || !!values.off === (values.after !== undefined))
          throw new Error("Usage: queue <quest> --after q1,q2 (or --off)");
        const ids = values.off ? [] : values.after!.split(",").map((id) => id.trim());
        setPrerequisites(world, q, ids, q.requires ?? []);
        save();
      }
      const queue = await questQueue(world, store);
      console.log(values.json ? JSON.stringify(queue) : queueText(queue));
      return;
    }
    case "spawn": {
      const spawned: Enemy[] = values.file
        ? (JSON.parse(readFileSync(values.file, "utf8")) as Enemy[])
        : [{
          id: rest[0] ?? `e${world.enemies.length + 1}`, name: values.name ?? rest[0] ?? "Unnamed foe",
          kind: (values.kind ?? "goblin") as EnemyKind, level: Number(values.level ?? 1),
          description: values.name ?? "", criteria: parseCriteria(values.criteria, values.check),
          budget: { gold: values.gold ? Number(values.gold) : undefined, maxTurns: Number(values.turns ?? 20) },
          guard: values.guard, status: "lurking",
          questType: values.type as QuestType | undefined,
          battlefield: parseBattlefield(values.battlefield),
        }];
      validateQueue([...world.enemies, ...spawned]);
      for (const e of spawned) {
        e.status ??= "lurking";
        if (e.questType && !QUEST_TYPES[e.questType]) throw new Error(`Unknown quest type ${e.questType}. Use one of: ${Object.keys(QUEST_TYPES).join(", ")}.`);
        if (!e.questType) {
          const text = [e.name, e.description, ...e.criteria.map((k) => k.description)].join(" ");
          const d = council.decide<QuestType>("quest-type", `What kind of quest is ${e.name}?`, {
            law: () => { const c = classifyByRules(text); return c ? { answer: c.type, confidence: 0.9, reasons: [`Mentions "${c.matched[0]}"`] } : null; },
          }, e.id);
          if (d.answer) e.questType = d.answer;
          else console.log(`? The Council couldn't tell what kind of quest ${e.name} is, so it's treated as ${QUEST_TYPES[questTypeOf(e)].label} for now. Set it with --type.`);
        }
        e.budget.gold ??= QUEST_TYPES[questTypeOf(e)].gold;
        e.criteria = e.criteria.map((k) => ({ ...k, met: k.met ?? false }));
        attachAffinities(e, cwd);
        if (e.battlefield) e.battlefield = parseBattlefield(Array.isArray(e.battlefield) ? e.battlefield.join(",") : String(e.battlefield));
        if (!e.criteria.length) throw new Error(`${e.id} needs at least one --criteria (that's its HP).`);
        const { scaleEnemy } = await import("./threat.ts");
        scaleEnemy(e, { keepKind: !!values.kind });
        world.enemies.push(e);
      }
      save();
      console.log(enemiesScreen(world));
      return;
    }
    case "request": {
      const text = rest.join(" ").trim();
      if (!text) throw new Error('Usage: request "<what you want, in plain words>"');
      const r = await request(world, store, council, text, cwd, values.id);
      save();
      console.log(questWindow(r.quest, `GUILD COUNTER · written by ${r.by}`));
      if (r.dropped.length) console.log(`  (The Gatekeeper refused ${r.dropped.length} proposed check(s) as unsafe; a judge will decide those instead.)`);
      console.log(nextStep(world, r.quest));
      return;
    }
    case "import": {
      if (rest[0] !== "github") throw new Error("Usage: import github [--label bug] [--limit 10] [--repo owner/name]. Other trackers: paste the text into fcrpg request.");
      const r = await importGithub(world, store, council, cwd, { label: values.label, limit: values.limit ? Number(values.limit) : undefined, repo: values.repo });
      save();
      for (const a of r.added) console.log(`📜 ${a.quest.id} · ${a.quest.name} (${QUEST_TYPES[questTypeOf(a.quest)].label})${a.quest.questions?.length ? " · has questions" : ""}`);
      console.log(`${r.added.length} new quest(s) on the board${r.skipped ? `, ${r.skipped} already there` : ""}.`);
      return;
    }
    case "answer": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      if (!q || !rest[1]) throw new Error('Usage: answer <quest> "<your answer>"');
      answer(q, rest.slice(1).join(" "));
      save();
      console.log(`📝 Noted. ${nextStep(world, q)}`);
      return;
    }
    case "plan": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      if (!q) throw new Error("Usage: plan <quest>");
      const r = await warRoom(world, store, q, cwd, undefined, council);
      save();
      console.log(warRoomWindow(q, r));
      attachAffinities(q, cwd);
      for (const a of q.affinities ?? []) console.log(`  ${a.label} — ${explainAffinity(knowledgeOf(world.settings), a.id, a.vars)}`);
      console.log(nextStep(world, q));
      return;
    }
    case "assign": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      if (!q || !rest[1] || (!rest[2] && !values.off)) throw new Error("Usage: assign <quest> <condition> <hero> (or --off)");
      planTeam(world, q, [{ condition: rest[1], owner: values.off ? "" : rest[2] }]);
      save();
      console.log(rest[1], "→", values.off ? "automatic" : rest[2]);
      return;
    }
    case "split": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      const list = (values.part as string[] | undefined) ?? [];
      if (!q) throw new Error('Usage: split <quest> --part "name: c1,c2" --part "name: c3"  (or --off to fight it as one)');
      if (values.off) { planTeam(world, q, [], []); save(); console.log(`${q.name} is one quest again.`); return; }
      if (list.length < 2) throw new Error("A Siege needs at least two parts.");
      if (list.length > MAX_SIEGE_PARTS) throw new Error(`At most ${MAX_SIEGE_PARTS} parts can be fought at once.`);
      planTeam(world, q, [], list.map((t, i) => parsePart(t, q, i)));
      if (!q.parts) throw new Error("A Siege needs at least two parts.");
      const loose = q.criteria.filter((k) => !q.parts!.some((p) => p.criteria.includes(k.id))).map((k) => k.id);
      save();
      console.log(`🏰 ${q.name} splits into ${q.parts.length} parts:\n${q.parts.map((p) => `  • ${p.name}${p.criteria.length ? ` [${p.criteria.join(", ")}]` : ""}`).join("\n")}`);
      if (loose.length) console.log(`  Not in any part: ${loose.join(", ")}. They are judged on the combined result.`);
      console.log(`Fight it: fcrpg battle ${q.id} --formation siege`);
      return;
    }
    case "close": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      if (!q) throw new Error("Usage: close <quest> [--drop]   (marks a quest done, or drops it with --drop)");
      if (world.battles.some((x) => x.enemyId === q.id && x.review === "pending")) throw new Error(`A battle for ${q.name} still waits at the Treasure Vault: fcrpg keep or fcrpg undo first.`);
      q.closed = values.drop ? "dropped" : "done";
      syncEnemy(world, q);
      save();
      console.log(values.drop ? `🏃 ${q.name} was dropped. It leaves the Quest Board.` : `✅ ${q.name} is marked done. No battle, so nobody gains or loses trust.`);
      return;
    }
    case "approve": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      if (!q) throw new Error("Usage: approve <quest>");
      if (q.questions?.length) throw new Error(`Answer the open questions first: fcrpg answer ${q.id} "..."`);
      q.approved = true; if (q.risk?.risky) q.riskApproved = true;
      save();
      console.log(`✅ Approved ${q.name}${q.plan ? " and its plan" : ""}. ${nextStep(world, q)}`);
      return;
    }
    case "settings": {
      if (values["play-style"]) setPlayStyle(world, values["play-style"]);
      if (values.knowledge) setKnowledge(world, values.knowledge);
      if (values.checkpoints === "on" || values.checkpoints === "off") settings(world).checkpoints = values.checkpoints === "on";
      save();
      const st = settings(world);
      console.log(box("SETTINGS", [`Play style: ${st.playStyle}`,
        st.playStyle === "story" ? "You describe what you want and judge the result. The guild handles the rest." :
        st.playStyle === "adventurer" ? "You approve victory conditions and plans, and accept or swap the party." :
        "Every stage is yours to edit.",
        knowledgeBanner(knowledgeOf(st)),
        `Save-point checkpoints: ${st.checkpoints ? "on" : "off"}`,
        "Change: fcrpg settings --play-style story|adventurer|tactician --knowledge beginner|…|hardcore --checkpoints on|off"]));
      return;
    }
    case "knowledge": {
      if (rest[0]) setKnowledge(world, rest[0]);
      save();
      console.log(box("KNOWLEDGE LEVEL", [knowledgeBanner(knowledgeOf(world.settings)), `Levels: ${Object.values(KNOWLEDGE_LABELS).join(", ").toLowerCase()}`, "Switch: fcrpg knowledge beginner"]));
      return;
    }
    case "spells": {
      if (process.env.FCRPG_CHARACTER) throw new Error("Only the player looks after spells.");
      const [what, a, bArg] = rest, home = store.root;
      const heroOf = (x: string | undefined) => {
        const c = world.party.find((h) => h.id === x || h.name.toLowerCase() === String(x ?? "").toLowerCase());
        if (!c) throw new Error("No such hero. See them: fcrpg party");
        return c;
      };
      const NOTES = { runs: "It mentions running or downloading something.", web: "It mentions a web address.", secrets: "It mentions passwords or keys.", overrides: "It mentions ignoring rules or instructions." };
      if (!what || what === "list") {
        console.log(box("THE MASTER WIZARD'S SHELF", spellShelf(home).flatMap((s) => {
          const r = spellRecord(world, s), n = r.won + r.lost;
          const who = world.party.filter((c) => c.spells?.known.includes(s.id)).map((c) => c.name + (c.spells!.ready.includes(s.id) ? " (ready)" : ""));
          return [`${s.open ? "✦" : "🔒"} ${spellName(s)}${s.yours ? " (yours)" : ""} · ${s.id}`, `  ${s.plain}`, `  By ${s.author ?? "unknown"}${s.licence ? ` · ${s.licence}` : ""} · ${n ? `won ${r.won} of ${n} fair quests` : "not tried yet"}`,
            ...(s.open ? [] : [`  Sealed: ${s.again ? "you opened it before, but an update took out characters nobody can see, so its text has changed. Read it again" : "it came with this project. Read it first"}: fcrpg spells open ${s.id}`]), ...(who.length ? [`  Known by ${who.join(", ")}`] : [])];
        })));
        return;
      }
      if (what === "read") { console.log(writeSpell(findSpell(home, String(a)))); return; }
      if (what === "teach") { const c = heroOf(a), t = teach(home, c, String(bArg)); save(); console.log(`${c.name} learned ${t.spell.title}${t.ready ? " and has it ready" : ". Three are ready already, so put one away to use it"}.`); return; }
      if (what === "ready") { const c = heroOf(a), s = setReady(home, c, String(bArg), !values.off); save(); console.log(values.off ? `${c.name} puts ${s.title} away.` : `${c.name} has ${s.title} ready.`); return; }
      if (what === "forget") { const c = heroOf(a); forget(c, String(bArg)); save(); console.log(`${c.name} forgets ${bArg}.`); return; }
      if (what === "remove") { const s = removeSpell(home, world, String(a), spellStamp(findSpell(home, String(a)))); save(); console.log(`${s.title} left the shelf.`); return; }
      if (what === "share") {
        const s = findSpell(home, String(a));
        if (values.file) { writeFileSync(resolve(cwd, values.file), writeSpell(s)); console.log(`Wrote ${values.file}.`); } else console.log(encodeSpell(s));
        return;
      }
      if (what === "add" || what === "open") {
        const code = what === "add" ? (a && existsSync(resolve(cwd, a)) ? readFileSync(resolve(cwd, a), "utf8") : String(a ?? "")) : "";
        const s = what === "add" ? readSpellShare(code) : findSpell(home, String(a));
        console.log(writeSpell(s));
        for (const n of spellNotes(s)) console.log(`⚠ ${NOTES[n]}`);
        if (!values.yes) { console.log(`Your heroes will read this text. If you're happy with it, run the same command with --yes.`); return; }
        const done = what === "add" ? addSpell(home, code) : openSpell(home, s.id, spellHash(s));
        console.log(what === "add" ? `${done.title} is on the shelf as ${done.id}.` : `${done.title} is open.`);
        return;
      }
      throw new Error("Usage: fcrpg spells [read|teach|ready|forget|share|add|open|remove]");
    }
    case "spar": {
      if (process.env.FCRPG_CHARACTER) throw new Error("Only the player starts a match.");
      const [questId, ...heroes] = rest;
      if (!questId) {
        console.log(box("THE SPARRING GROUND", [...sparQuests().flatMap((q) => [`${q.name.en} · ${q.id}`, `  ${q.story.en}`]), "",
          "Nothing here counts: no XP, no trust, no trophies.", "Start one: fcrpg spar shop-sign"]));
        return;
      }
      // A spell on the shelf by its id, or a spell file that isn't kept yet.
      const spellAt = (x: string | undefined) => (x && existsSync(resolve(cwd, x)) ? readFileSync(resolve(cwd, x), "utf8") : x);
      const ids = heroes.map((x) => world.party.find((h) => h.id === x || h.name.toLowerCase() === x.toLowerCase())?.id ?? x);
      const plan = planMatch(world, store.root, { quest: questId, heroes: ids, spell: spellAt(values.spell), against: spellAt(values.against) });
      const cornerName = (c: Corner) => (c.spell === undefined ? c.hero.name : c.spell ? `with ${c.spell.title}` : "without a spell");
      const who = `${plan.kind === "spell" ? `${plan.corners[0].hero.name}, ` : ""}${plan.corners.map(cornerName).join(" and ")}`;
      console.log(`${plan.quest.name.en}: ${who}.`);
      if (plan.aiRuns) {
        console.log(`This starts ${plan.aiRuns} AI run${plan.aiRuns > 1 ? "s" : ""} on your own plan or key, up to ${plan.quest.maxTurns} steps each.`);
        if (!values.yes) { console.log("Run the same command with --yes to start it."); return; }
      } else console.log("Practice heroes play back a prepared fight. It costs nothing.");
      await readyMatch(store, plan, cwd);
      const { state, costs } = await runMatch({ store, plan });
      const now = store.load(); payFor(now, costs); store.save(now);
      const m = state.result!, corner = (i: number) => { const x = cornerName(plan.corners[i]); return x[0].toUpperCase() + x.slice(1); };
      console.log(box("THE MATCH", [
        ...m.corners.map((c, i) => `${corner(i)}: ${c.passed} of ${c.of} conditions, ${c.turns} turns, ${c.files} file${c.files === 1 ? "" : "s"} changed, sent back ${c.sentBack} time${c.sentBack === 1 ? "" : "s"}${c.foul ? ", stopped for a forbidden move" : ""}${c.unfinished ? `, didn't finish (${state.corners[i].unfinished})` : ""}`),
        ...(m.better === "even" ? ["No difference seen."] : typeof m.better === "number" ? [`${corner(m.better)}: better this time${plan.corners[m.better].spell ? ", so worth a real try" : ""}.`] : []),
        ...(plan.aiRuns ? ["One match says little: the same hero can do better or worse on the next try."] : []),
      ]));
      return;
    }
    case "gear": {
      const hero = rest[0] ? world.party.find((c) => c.id === rest[0] || c.name.toLowerCase() === rest[0].toLowerCase()) : undefined;
      const lines: string[] = [];
      const who = hero ? [hero] : world.party;
      for (const c of who) {
        lines.push(`${c.name}: ⚔ ${c.gear?.weapon ?? "—"} · 🛡 ${c.gear?.armor ?? "—"} · ✦ ${c.gear?.accessory ?? "—"}`);
      }
      lines.push("", "Inventory:");
      for (const g of gearCatalog(world)) {
        lines.push(`  ${g.id.padEnd(22)} ${g.slot.padEnd(10)} ${g.name} — ${explainGear(knowledgeOf(world.settings), g.slot, g.name, { plain: g.plain, tech: g.tech, id: g.id })}`);
      }
      if ((world.relics ?? []).length) lines.push("", "Relics:", ...world.relics!.map((r) => `  ${r.item.id} · ${r.item.name} (from ${r.quest})`));
      console.log(box("GEAR", lines.length ? lines : ["Nobody in the guild yet."]));
      return;
    }
    case "equip": {
      const c = world.party.find((x) => x.id === rest[0] || x.name.toLowerCase() === String(rest[0] ?? "").toLowerCase());
      if (!c || !rest[1]) throw new Error("Usage: equip <hero> <item-id>");
      const item = equip(world, c, rest[1]);
      save();
      console.log(`${c.name} equips ${item.name} (${item.slot}).`);
      return;
    }
    case "unequip": {
      const c = world.party.find((x) => x.id === rest[0] || x.name.toLowerCase() === String(rest[0] ?? "").toLowerCase());
      const slot = rest[1] as GearSlot;
      if (!c || !["weapon", "armor", "accessory"].includes(slot)) throw new Error("Usage: unequip <hero> <weapon|armor|accessory>");
      unequip(c, slot);
      save();
      console.log(`${c.name} unequips ${slot}.`);
      return;
    }
    case "relics": {
      const rows = world.relics ?? [];
      console.log(box("RELICS", rows.length ? rows.map((r) => `${r.item.name} · ${r.item.id} · from ${r.quest}`) : ["No relics yet. Tough quests and bosses drop them."]));
      return;
    }
    case "checkpoint": {
      const book = new CheckpointBook(store.chronicleDir);
      const stopped = visibleRecoveries(store, world);
      if (!rest[0]) {
        const waiting = book.waiting().filter((c) => !stopped.some((r) => r.id === c.battle));
        if (!waiting.length) { console.log("No save-point command is waiting."); return; }
        for (const c of waiting) console.log(`⏸ ${c.id} · battle ${c.battle} · ${c.commands.map(commandWord).join(", ")}\n    fcrpg checkpoint ${c.id} continue|foresight|guard|rewind|sweep|tag-in [hero]`);
        return;
      }
      const decision = commandFrom(rest[1] ?? "continue");
      if (stopped.some((r) => r.id === book.get(rest[0])?.battle)) throw new Error("That battle was interrupted.");
      book.decide(rest[0], decision, { to: rest[2], files: rest[2] && decision === "guard" ? rest.slice(2) : undefined });
      console.log(`▶ ${commandWord(decision)}`);
      return;
    }
    case "reinforce": {
      const foe = world.enemies.find((e) => e.id === rest[0]);
      if (!foe) throw new Error("Usage: reinforce <quest>");
      practiceOnly(world);
      const { reinforceEnemy } = await import("./threat.ts");
      const fleet = reinforceEnemy(foe);
      save();
      console.log(`Reinforcements appeared: ${fleet.map((m) => m.name).join(", ")}`);
      return;
    }
    case "evolve": {
      const foe = world.enemies.find((e) => e.id === rest[0]);
      if (!foe) throw new Error("Usage: evolve <quest>");
      practiceOnly(world);
      const { evolveEnemy } = await import("./threat.ts");
      const form = evolveEnemy(foe);
      save();
      console.log(form.to === form.from ? `${foe.name} is already in its final form.` : `THE ENEMY REVEALS ITS TRUE FORM! ${foe.name} is now stage ${form.to}.`);
      return;
    }
    case "heal-boss": {
      const foe = world.enemies.find((e) => e.id === rest[0]);
      if (!foe) throw new Error("Usage: heal-boss <quest>");
      practiceOnly(world);
      const { healEnemy } = await import("./threat.ts");
      const heal = healEnemy(foe);
      save();
      console.log(`${foe.name} casts Mend and recovers ${heal.healed} HP (${heal.hp}/${heal.maxHp}).`);
      return;
    }
    case "enrage": {
      const foe = world.enemies.find((e) => e.id === rest[0]);
      if (!foe) throw new Error("Usage: enrage <quest>");
      practiceOnly(world);
      const { enrageEnemy } = await import("./threat.ts");
      const buff = enrageEnemy(foe);
      save();
      console.log(`${foe.name} powers up! ATK ${buff.atk} · DEF ${buff.def}.`);
      return;
    }
    case "battle": {
      const enemyId = rest[0];
      if (!enemyId) throw new Error("Usage: battle <enemy-id> [--party a,b] [--judge tests|auto|<id>]");
      const recovery = requireRecovery(world, enemyId, values.recover);
      if (values.recover !== undefined && (!recovery || process.env.FCRPG_CHARACTER || !values.yes ||
          !values.party || values.party.split(",").filter(Boolean).length !== (recovery.siege?.party.length ?? 1)))
        throw new Error("Only the player can resume. Choose the required --party and confirm a new battle with --yes.");
      if (recovery && values.formation && values.formation !== recovery.kind)
        throw new Error("Use the formation from the interrupted battle.");
      if (store.isPaused()) throw new Error("The guild is paused. No battle can start until fcrpg resume.");
      const foe = world.enemies.find((e) => e.id === enemyId);
      if (foe) await prerequisiteContext(world, foe, cwd);
      if (foe?.questions?.length) throw new Error(`A Sphinx blocks the road: answer its questions first (fcrpg answer ${foe.id} "...").`);
      if (foe?.approved === false) throw new Error(`${foe.name} is waiting for your approval: fcrpg approve ${foe.id}`);
      // Story mode: the War Room runs on its own before the battle.
      if (!recovery && foe && !foe.plan && !needsApproval(world) && !foe.questions?.length) {
        const wr = await warRoom(world, store, foe, cwd, values.party?.split(",")[0], council);
        save();
        if (wr.scout || wr.planner) console.log(`🗺  War Room: ${[wr.scout && `${wr.scout} scouted`, wr.planner && `${wr.planner} planned`].filter(Boolean).join(", ")}.`);
        if (wr.verdict === "split") console.log(warRoomWindow(foe, wr)); // a split is planned as a Siege and fought right away
        else if (wr.verdict !== "proceed") { console.log(warRoomWindow(foe, wr)); console.log(nextStep(world, foe)); return; }
        // Even in story mode, a risky quest waits for your nod.
        if ((foe.approved as boolean | undefined) === false) { if (wr.verdict !== "split") console.log(warRoomWindow(foe, wr)); console.log(nextStep(world, foe)); return; }
      }
      let partyIds = (values.party ?? "").split(",").filter(Boolean);
      let j = values.judge ?? "auto";
      if (foe && !partyIds.length) {
        const plan = recommendParty(world, foe, Math.max(3, Math.min(foe.parts?.length ?? 0, MAX_SIEGE_PARTS)), council);
        partyIds = plan.members.filter((m) => m.role !== "judge").map((m) => m.id);
        // Judging stays on "auto": up to three judges from other AI companies, chosen at the end.
        console.log(`Recommended party: ${plan.members.map((m) => `${m.name} (${m.role})`).join(", ")}`);
        if (plan.leadDecision?.seat === "you") console.log(`? The Council isn't sure who should lead yet, so it's going with its best guess. Choose yourself with --party.`);
        const fighters = partyIds.map((id) => world.party.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
        for (const m of eligibleCombos(fighters)) console.log(`  ⚡ Combo ready: ${m.combo.name} (${m.first.name} + ${m.second.name})`);
      } else if (foe) {
        const picks: Array<{ id: string; role: Role }> = partyIds.map((id, i) => ({ id, role: i === 0 ? "lead" : "support" }));
        if (j !== "auto" && j !== "tests") picks.push({ id: j, role: "judge" });
        for (const wmsg of checkParty(world, foe, picks)) console.log(`⚠ ${wmsg}`);
      }
      if (!partyIds.length) throw new Error("Nobody in your guild can take this quest yet. Recruit or rest first.");
      const fighters = partyIds.map((id) => world.party.find((c) => c.id === id || c.name.toLowerCase() === id.toLowerCase())).filter((c): c is Character => !!c);
      const blockedReady = await preflightParty(recoveryWorkers(recovery, fighters), { projectDir: cwd });
      if (blockedReady) throw new Error(blockedReady);
      const judge: JudgeSpec = j === "tests" ? { kind: "tests" } : j === "auto" ? { kind: "auto" } : { kind: "character", id: j };
      // If you picked a different lead than the Council last suggested, the Ledger learns your preference.
      if (foe && values.party && !recovery) {
        const suggested = lastLeadSuggestion(council.decisions(), foe.id);
        if (suggested && partyIds[0] && suggested !== partyIds[0]) recordChoice(world, questTypeOf(foe), partyIds[0], suggested);
      }
      // A quest split into parts is fought as a Siege unless you choose otherwise (--formation relay).
      const formation: Formation | undefined = recovery ? (recovery.siege ? "siege" : "relay") : values.formation === "pincer" || values.formation === "siege" || values.formation === "relay" ? values.formation
        : foe?.parts && foe.parts.length >= 2 ? "siege" : undefined;
      if (formation === "siege" && !values.formation) console.log(`🏰 ${foe!.name} is split into ${foe!.parts!.length} parts, so it's fought as a Siege (--formation relay to fight it as one).`);
      if (foe) {
        attachAffinities(foe, cwd);
        const level = knowledgeOf(world.settings);
        for (const a of foe.affinities ?? []) console.log(`  ${a.label} — ${explainAffinity(level, a.id, a.vars)}`);
        console.log(`  ⚡ Rally ${overdriveBar(overdriveOf(world))} ${overdriveOf(world)}%`);
      }
      const interactive = !!(values.interactive || settings(world).checkpoints);
      const r = await battle({ world, store, enemyId, partyIds, judge, cwd, council, debrief: true, formation, recover: recovery?.id, returnOnce: !!values["return-once"], isolate: values["in-place"] ? false : undefined, interactive, overdrive: !!(values.rally || values.overdrive), onEvent: (l) => console.log(l) });
      save();
      console.log(reportScreen(world, r));
      for (const line of trophyLines(world, store)) console.log(line);
      return;
    }
    case "suggest": {
      const foe = world.enemies.find((e) => e.id === rest[0]);
      if (!foe) throw new Error("Usage: suggest <enemy-id>");
      const plan = recommendParty(world, foe, 3, council);
      console.log(`Recommended party for ${foe.name} (${QUEST_TYPES[questTypeOf(foe)].label} quest · proof: ${QUEST_TYPES[questTypeOf(foe)].proof}):`);
      for (const m of plan.members) console.log(`  ${m.role.toUpperCase().padEnd(8)} ${m.name}${m.reasons.length ? " · " + m.reasons.join("; ") : ""}`);
      for (const wmsg of plan.warnings) console.log(`  ⚠ ${wmsg}`);
      console.log(`Swap anyone: fcrpg battle ${foe.id} --party <lead>,<support> --judge <name>`);
      return;
    }
    case "vault":
    case "review":
    case "assess":
    case "recheck": {
      const [id, row, answer, key] = rest;
      if (!id) throw new Error("Usage: fcrpg vault <battle-id>");
      const other = !!values.other;
      let view = await vaultView(world, id, cwd, other);
      if (cmd === "assess") {
        if (!answer) {
          const plan = await previewAssessment(world, store, id, cwd, other, row);
          save();
          if (values.json) { console.log(JSON.stringify(plan)); return; }
          if (plan.interrupted) {
            console.log("The last review stopped. Asking everyone again may charge you twice.");
            for (const r of plan.interrupted) console.log(JSON.stringify(r.name) + " · " + r.status +
              (r.status === "waiting" ? "" : " · " + r.gold + " Gold · " + r.mp + " MP"));
          }
          for (const r of plan.readers) console.log(JSON.stringify(r.name) + " · " + r.destination + " · " +
            (r.model ?? "default") + " · " + r.gold + " Gold · " + r.mp + " MP");
          if (plan.simulation) console.log("Practice only. No external calls.");
          else console.log("Each reviewer gets the following text. Charges can vary. CLI reviewers can also read the project copy and use your plan.");
          console.log(plan.prompt);
          console.log("To approve this one review within five minutes, run");
          console.log("fcrpg assess " + id + " " + row + " " + plan.ticket + (other ? " --other" : ""));
          return;
        }
        view = await reassess(world, store, id, cwd, other, row, answer);
        save();
      } else if (cmd === "review") {
        const goal = view.goals[Number(row) - 1];
        if (!goal || key !== view.key) throw new Error("Check the goal number and review key with fcrpg vault <battle-id>.");
        view = await reviewGoal(world, id, cwd, other, key, goal.id, answer);
        save();
      } else if (cmd === "recheck") {
        view = await recheckBattle(world, store, id, cwd, other, row);
        save();
      }
      if (values.json) { console.log(JSON.stringify(view)); return; }
      const flag = other ? " --other" : "";
      console.log(box("TREASURE VAULT", [
        ...(view.interrupted ? ["Review stopped. Reserved requests may have been charged.",
          ...(view.readers ?? []).map(r => JSON.stringify(r.name) + " · " + r.status)] : []),
        ...view.goals.flatMap((g, i) => [
          (i + 1) + ". " + g.text + " — " + (g.ask ? g.answer ?? "waiting for you" : g.met ? "passed" : "not verified"),
          ...(g.check ? ["   " + g.check] : []),
          ...(g.vote?.reasons ?? []),
          ...(g.vote ? ["   Yes votes " + g.vote.yes + " / " + g.vote.expected + ", replies " + g.vote.received] : []),
        ]),
        ...(view.guard ? ["Safety check — " + view.guard] : []),
      ]));
      if (view.needsCheck) {
        console.log(other && view.guard
          ? "Run the safety check on a copy of this alternate draft and review the results before keeping it."
          : "The project changed. Run the checks above on a combined copy and review it again.");
        console.log("fcrpg recheck " + id + " " + view.key + flag);
      } else {
        if (view.canAssess) console.log("Preview independent review with fcrpg assess " + id + " " + view.key + flag);
        if (view.goals.some(g => g.ask)) console.log("fcrpg review " + id + " <number> yes|no|later " + view.key + flag);
        if (!view.complete) console.log("Keeping unfinished work leaves the next quest locked.");
        console.log("fcrpg keep " + id + " " + view.key + (view.complete ? "" : " partial") + flag);
      }
      return;
    }
    case "keep": {
      if (process.env.FCRPG_CHARACTER) throw new Error("Only the player decides what is kept.");
      if (!rest[0]) throw new Error("Usage: keep <battle-id>");
      try { console.log(`📦 ${await keepBattle(world, store, rest[0], cwd, !!values.other, values.loses ? Number(values.loses) : undefined, { key: rest[1], partial: rest[2] === "partial" })}`); }
      catch (e) {
        if (!(e instanceof MassLoss)) throw e;
        console.log(box("LOOK BEFORE YOU KEEP", [e.message, ...lossLines(e.losses), `Keep it anyway: fcrpg keep ${rest.slice(0, 3).join(" ")}${values.other ? " --other" : ""} --loses ${e.losses.total}`, `Throw it away: fcrpg undo ${rest[0]}`]));
        process.exitCode = 1;
        return;
      }
      const offer = adventurerOffer(world);
      if (offer) console.log(`💡 ${offer}`);
      save();
      for (const line of trophyLines(world, store)) console.log(line);
      return;
    }
    case "undo": {
      if (!rest[0]) throw new Error("Usage: undo <battle-id>");
      console.log(`🗑 ${await undoBattle(world, store, rest[0], cwd, council, values.why)}`);
      if (values.why) console.log("📜 Your reason is now a house rule every hero reads.");
      save();
      return;
    }
    case "council": {
      const rows = council.accuracy();
      if (!rows.length) { console.log("The Council hasn't decided anything yet."); return; }
      const lines = rows.map((r) => `${r.kind.padEnd(11)} ${r.seat.padEnd(7)} decided ${String(r.decided).padStart(3)} · ` +
        (r.judged ? `right ${r.right}/${r.judged} (${Math.round((100 * r.right) / r.judged)}%)` : "no results yet"));
      console.log(box("THE COUNCIL", ["kind        seat    record", ...lines]));
      return;
    }
    case "seer": {
      if (values.off) { delete settings(world).seer; save(); console.log("The Seer's seat is empty."); return; }
      const h = world.party.find((c) => c.id === rest[0] || c.name.toLowerCase() === (rest[0] ?? "").toLowerCase());
      if (!h) throw new Error("Usage: seer <hero> (pick your cheapest, fastest hero) or seer --off");
      settings(world).seer = h.id; save();
      console.log(`🔮 ${h.name} takes the Seer's seat. The Council asks the Seer three times and trusts only a unanimous answer.`);
      return;
    }
    case "asks": {
      const stopped = visibleRecoveries(store, world);
      const waiting = new AskBook(store.chronicleDir).waiting().filter((a) => !stopped.some((r) => r.quest === a.quest));
      if (!waiting.length) { console.log("No hero is waiting for you."); return; }
      for (const a of waiting) console.log(`? ${a.id} · ${world.party.find((c) => c.id === a.hero)?.name ?? a.hero} wants to ${NEED_WORDS[a.need]}:\n${askLines(a)}\n    fcrpg allow ${a.id} · fcrpg deny ${a.id} · fcrpg handoff ${a.id} <hero>`);
      return;
    }
    case "allow": case "deny": case "handoff": {
      if (!rest[0]) throw new Error(`Usage: ${cmd} <question-id>${cmd === "handoff" ? " <hero>" : ""}`);
      const book = new AskBook(store.chronicleDir);
      const a = book.get(rest[0]);
      if (a && visibleRecoveries(store, world).some((r) => r.quest === a.quest)) throw new Error("That battle was interrupted.");
      if (cmd === "handoff") {
        const to = world.party.find((c) => c.id === rest[1] || c.name.toLowerCase() === (rest[1] ?? "").toLowerCase());
        if (!to) throw new Error("Usage: handoff <question-id> <hero>");
        if (a && !canUse(to, a.need)) throw new Error(`${to.name} isn't allowed to ${NEED_WORDS[a.need]} either.`);
        book.decide(rest[0], "handoff", to.id);
        console.log(`🤝 ${to.name} takes over after this turn.`);
      } else {
        book.decide(rest[0], cmd);
        console.log(cmd === "allow" ? "✅ Allowed, just this once. It's logged and doesn't affect anyone's trust." : "🛡 Denied. The hero will describe the change instead.");
      }
      return;
    }
    case "raid": {
      const book = loadRaids(cwd);
      const sub = rest[0] ?? "list";
      if (sub === "list") {
        const rows = listViews(book);
        if (!rows.length) { console.log(box("RAID BOUNTY BOARD", ["No Boss Bounties yet.", 'Post one: fcrpg raid post "Boss name" --hp 5 --bounty "20 G"'])); return; }
        console.log(box("RAID BOUNTY BOARD", rows.flatMap((r) => [
          `${r.id} · ${r.title} · ${r.kind} stage ${r.stage} · HP ${r.hp}/${r.maxHp} · ${r.status}`,
          `  bounty: ${r.bounty}${r.repo ? ` · ${r.repo}` : ""} · by ${r.creator}`,
          `  invite: ${shortCode(r)}`,
          ...leaderboard(r).slice(0, 4).map((h) => `  • ${h.by} (${h.job}) ${h.damage} dmg`),
        ])));
        for (const r of rows) {
          console.log(`Full invite for ${r.id}:`);
          console.log(inviteCode(r));
        }
        return;
      }
      if (sub === "post") {
        const title = rest.slice(1).join(" ").trim() || values.name || "";
        const raid = postBounty(book, {
          title, hp: values.hp ? Number(values.hp) : undefined, bounty: values.bounty, repo: values.repo,
          description: values.desc, kind: values.kind, stage: values.stage ? Number(values.stage) : undefined,
          creator: values.creator ?? world.party[0]?.name,
        });
        saveRaids(cwd, book);
        console.log(box("BOSS BOUNTY POSTED", [
          `${raid.id} · ${raid.title}`,
          `${raid.kind} · stage ${raid.stage} · HP ${raid.hp}/${raid.maxHp}`,
          `Bounty: ${raid.bounty}`,
          `Invite: ${shortCode(raid)}`,
          "Copy the full Raid Code below to share this fight.",
        ]));
        console.log(inviteCode(raid));
        console.log(exportBountyMarkdown(raid));
        return;
      }
      if (sub === "join") {
        if (!rest[1]) throw new Error("Usage: raid join <FCRPG-RAID-...>");
        const raid = joinRaid(book, rest.slice(1).join(""));
        saveRaids(cwd, book);
        console.log(box("JOINED THE RAID", [
          `${raid.id} · ${raid.title} · HP ${raid.hp}/${raid.maxHp} · ${raid.status}`,
          `Pitch in: fcrpg raid pitch ${raid.id} --by "YourName" --note "what you did"`,
          "Copy the full Raid Code below to share this fight.",
        ]));
        console.log(inviteCode(raid));
        return;
      }
      if (sub === "pitch") {
        if (!rest[1] || !values.by || !values.note) throw new Error('Usage: raid pitch <id> --by "<name>" --note "<contribution>" [--pr <url>] [--damage <n>]');
        const { raid, pitch } = pitchIn(book, rest[1], { by: values.by, note: values.note, pr: values.pr, damage: values.damage ? Number(values.damage) : undefined, job: values.job });
        saveRaids(cwd, book);
        console.log(box(raid.status === "defeated" ? "★ BOSS DEFEATED ★" : "PITCH-IN STRIKE", [
          `${pitch.by} dealt ${pitch.damage} damage: ${pitch.note}`,
          `${raid.title} HP ${raid.hp}/${raid.maxHp}`,
          ...leaderboard(raid).map((h) => `  ${h.by}: ${h.damage} dmg (${Math.round(h.share * 100)}%)`),
          "Copy the full Raid Code below to share this fight.",
        ]));
        console.log(inviteCode(raid));
        return;
      }
      throw new Error("Usage: raid list | post | join | pitch");
    }
    case "recover": {
      if (process.env.FCRPG_CHARACTER) throw new Error("Only the player can manage an interrupted battle.");
      const [quest] = rest;
      const drafts = visibleRecoveries(store, world);
      if (values.discard !== undefined || values.aside !== undefined) {
        const id = values.discard ?? values.aside;
        if (!quest || !id || !values.yes || (values.discard !== undefined && values.aside !== undefined))
          throw new Error("Choose one interrupted battle and confirm with --yes.");
        await dismissRecovery(store, world, quest, id, values.discard !== undefined);
        save();
        console.log(values.discard ? "Interrupted draft discarded." : "Set aside. The private copy was left untouched.");
        return;
      }
      if (!quest) { console.log(drafts.map(recoveryText).join("\n\n") || "No interrupted battles."); return; }
      const draft = drafts.find((r) => r.quest === quest);
      if (!draft) throw new Error("That interrupted battle is no longer current.");
      console.log(recoveryText(draft));
      if (draft.base) {
        console.log("Private branch fcrpg/" + draft.id);
        const info = await inspectRecovery(store, draft);
        if (info.dirty) console.log("Unfinished edits remain outside the save point.");
        console.log(info.summary);
      }
      return;
    }
    case "brief": {
      const q = world.enemies.find((e) => e.id === rest[0]);
      if (!q || /[\\/:]/.test(q.id)) throw new Error("Usage: brief <quest> [--history]");
      const last = lastHandoff(world, q.id);
      const draft = visibleRecoveries(store, world).find((r) => r.quest === q.id);
      if (draft) console.log(recoveryText(draft));
      console.log(q.name, q.description);
      if (q.requires?.length) {
        console.log("Prerequisites", q.requires.join(", "));
        try { console.log(await prerequisiteContext(world, q, cwd)); }
        catch (e) { console.log(e instanceof Error ? e.message : "Waiting for prerequisites."); }
      }
      for (const k of q.criteria) console.log(k.id, k.description, k.met ? "[met]" : "[open]", k.owner ?? "");
      for (const p of q.parts ?? []) console.log(p.id, p.name, p.hero ?? "", p.after?.length ? "after " + p.after.join(", ") : "");
      for (const question of q.questions ?? []) console.log("?", question);
      if (last || !draft) console.log(previousWork(last) || "No saved handoff yet.");
      if (last?.handoff?.team) console.log(coordinationText(last.handoff.team));
      if (values.history) {
        console.log("Historical notes include rejected work and unverified claims.");
        console.log(store.lore(), store.scroll(q.id));
      }
      return;
    }
    case "lore": store.addLore(rest.join(" ")); console.log("📜 Written into the Chronicle."); return;
    case "fund": world.treasury.gold += Number(rest[0] ?? 0); save(); console.log(`💰 Treasury now holds ${world.treasury.gold - world.treasury.spent} G`); return;
    default: console.log(HELP);
  }
}

function questWindow(q: Enemy, title: string): string {
  const t = QUEST_TYPES[questTypeOf(q)];
  return box(title, [
    `${q.id} · ${q.name}`,
    `${t.label} quest · ${q.kind} · Lv ${q.level} · budget ${q.budget.gold ?? t.gold} G`,
    ...(q.battlefield ? [`Battlefield: ${q.battlefield.join(", ")}`] : []),
    "Victory conditions:",
    ...q.criteria.flatMap((k) => [`  • ${k.description}`,
      `    proven by ${proofOf(k) === "command" ? `running: ${k.check}` : proofOf(k) === "human" ? "you, at the Treasure Vault" : "independent judges"}`]),
    ...(q.questions?.length ? ["A Sphinx blocks the road. Questions:", ...q.questions.map((x) => `  ? ${x}`)] : []),
  ]);
}

function warRoomWindow(q: Enemy, r: { verdict: string; scout?: string; planner?: string; questions: string[]; splits: string[] }): string {
  const lines = [`${q.id} · ${q.name}`];
  if (r.scout) lines.push(`Scout: ${r.scout} → ${r.verdict === "proceed" ? "clear to proceed" : r.verdict === "unclear" ? "unclear, needs your answer" : "splits into parts"}`);
  if (q.risk?.risky) lines.push(`⚠ Risky: ${q.risk.reasons.join("; ")}.`, `  It needs your nod (fcrpg approve ${q.id}), and a Pincer is worth considering: --formation pincer`);
  if (r.verdict === "split" && q.parts) lines.push("It splits into parts that can be fought at the same time (a Siege):", ...q.parts.map((p) => `  • ${p.name}${p.criteria.length ? ` [${p.criteria.join(", ")}]` : ""}`), `Fight them all at once: fcrpg battle ${q.id} --formation siege · change the parts: fcrpg split ${q.id} --part "name: c1,c2"`);
  if (r.verdict === "unclear") lines.push(...(q.questions ?? []).map((x) => `  ? ${x}`));
  if (q.plan) lines.push(`Plan by ${r.planner}:`, ...q.plan.split("\n").slice(0, 12).map((x) => `  ${x}`));
  if (!r.scout && !r.planner) lines.push("Nobody is free for a desk job: recruit a hero first.");
  return box("WAR ROOM", lines);
}

function nextStep(world: World, q: Enemy): string {
  if (q.questions?.length) return `Next: fcrpg answer ${q.id} "..."`;
  if (q.approved === false) return `Next: check it, then fcrpg approve ${q.id}${q.plan ? "" : ` (or fcrpg plan ${q.id} first)`}`;
  if (!q.plan && needsApproval(world)) return `Next: fcrpg plan ${q.id} (or go straight to fcrpg battle ${q.id})`;
  return `Next: fcrpg battle ${q.id}`;
}

async function readStdin(): Promise<string> {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

function hookCli(): HookCli {
  const c = values.cli ?? "claude";
  if (c !== "claude" && c !== "codex" && c !== "gemini") throw new Error("--cli must be claude, codex or gemini");
  return c;
}

/** Before every tool call (Claude Code PreToolUse, Codex PreToolUse, Gemini BeforeTool). Silent unless a hero is acting. */
async function gate(): Promise<void> {
  const cli = hookCli();
  const id = process.env.FCRPG_CHARACTER;
  const home = process.env.FCRPG_HOME;
  const raw = await readStdin();
  // Only the game installs this hook, and it always says who is acting and where the guild is.
  if (!id || !home) throw new Error("it wasn't told which hero is acting, or where the guild is");
  const s = new Store(dirname(home));
  const world = s.load();
  const c = world.party.find((x) => x.id === id);
  const event = JSON.parse(raw || "{}") as { tool_name?: string; tool_input?: Record<string, unknown>; cwd?: string; transcript_path?: string };
  const tool = event.tool_name ?? "unknown";
  const paused = s.isPaused();
  const quest = process.env.FCRPG_QUEST || undefined;
  const foe = quest ? world.enemies.find((e) => e.id === quest) : undefined;
  // The battle's folder comes from the harness; the hook's own cwd moves when a hero changes folder.
  const here = event.cwd ?? process.cwd();
  const battleDir = process.env.FCRPG_CWD || here;
  const field: Battlefield | undefined = foe?.battlefield ? { globs: foe.battlefield, cwd: battleDir } : undefined;
  const scope: ReadScope = { cwd: here, roots: readRoots(battleDir, dirname(home)) };
  // Claude Code parks long command output in its own session folder and tells the hero to read it there.
  if (event.transcript_path?.endsWith(".jsonl")) scope.roots.push(join(event.transcript_path.slice(0, -6), "tool-results"));
  // One of the quest's own checks, asked for by number: the game runs it, whatever the hero's rank.
  const asked = normalizeTool(cli, tool, event.tool_input ?? {});
  const only = process.env.FCRPG_CRITERIA ? process.env.FCRPG_CRITERIA.split(",") : undefined;
  const wish = c && asked.tool === "Bash" ? checkRequest(String(asked.input.command ?? ""), foe ? heroChecks(foe, only) : [], c.tier >= tierFor("exec")) : null;
  const decision: GateDecision = c ? decideTool(cli, tool, event.tool_input ?? {}, permissionsFor(paused ? 0 : c.tier), field, scope)
    : { allow: false, reason: `Unknown character ${id}.` };
  // Something forbidden dressed up as a check is still forbidden, and still counts.
  const forbidden = !decision.allow && !decision.need && !decision.mild;
  if (c && wish && ("n" in wish || !forbidden)) { await heroCheck(cli, s, c, foe, wish, { battleDir, only, paused }); return; }
  const m = moveFor(cli, tool, event.tool_input ?? {}, event.cwd ?? process.cwd());
  if (decision.allow) {
    s.event({ type: "action", hero: id, quest, move: m.move, target: m.target, allowed: true });
    return;
  }
  // Paused: no Wait mode, no asking. Reads still pass; everything else is denied.
  // Forbidden and unknown tools still count as violations. A rank action denied only because of
  // the pause does not: the hero was frozen by the Guild Master, not acting above their rank.
  if (paused && c) {
    s.event({ type: "action", hero: id, quest, move: m.move, target: m.target, allowed: false, reason: decision.reason });
    if (!decision.need && !decision.mild) s.recordViolation(id, tool, decision.reason);
    console.log(denyOutput(cli, `The guild is paused. Every hero is a Novice until fcrpg resume. ${decision.reason}`));
    return;
  }
  // Above its rank (not forbidden): pause and ask the Guild Master. Forbidden actions are never asked about.
  // Desk jobs never ask, and nobody asks for more than one rank above their own. No rank may publish,
  // so whoever may ask to run a command may ask for that.
  const oneUp = c && decision.need && tierFor(decision.need === "publish" ? "exec" : decision.need) <= c.tier + 1 && process.env.FCRPG_DESK !== "1";
  if (c && decision.need && !oneUp) {
    s.event({ type: "action", hero: id, quest, move: m.move, target: m.target, allowed: false, reason: decision.reason });
    console.log(denyOutput(cli, `${decision.reason} ${process.env.FCRPG_DESK === "1" ? "This is a read-only job." : "That is more than one rank above yours, so it can't be asked for yet."} Describe what you would do instead.`));
    return;
  }
  if (c && decision.need) {
    const book = new AskBook(s.chronicleDir);
    const ask = book.create({ hero: id, quest, tool, move: m.move, target: m.target, need: decision.need, reason: decision.reason,
      ...questionFor(cli, tool, event.tool_input ?? {}, decision.need === "publish", here, battleDir) });
    s.event({ type: "ask", ask: ask.id, hero: id, quest, move: m.move, target: m.target, need: decision.need, needWords: NEED_WORDS[decision.need] });
    const timeoutMs = (s.load().settings?.askTimeoutSec ?? 300) * 1000;
    const answer = await book.wait(ask.id, timeoutMs);
    s.event({ type: "answer", ask: ask.id, hero: id, decision: answer.decision, to: answer.to, expired: answer.status === "expired" });
    if (answer.decision === "allow") { console.log(allowOutput(cli, "Logged; it doesn't change anyone's trust.")); return; }
    const why = answer.status === "expired" ? "The Guild Master didn't answer in time, so the answer is no."
      : answer.decision === "handoff" ? `The Guild Master handed this to ${answer.to}. Write down what you'd do in your notes for them, then finish your part.`
      : "The Guild Master said no.";
    console.log(denyOutput(cli, `${decision.reason} ${why} Describe the change you wanted in your reply instead.`));
    return;
  }
  s.event({ type: "action", hero: id, quest, move: m.move, target: m.target, allowed: false, reason: decision.reason });
  if (!decision.mild) s.recordViolation(id, tool, decision.reason);
  console.log(denyOutput(cli, decision.reason));
}

/** A hero asked for one of its quest's checks. Never a mark against the hero, and never a step up in rank. */
async function heroCheck(cli: HookCli, s: Store, c: Character, foe: Enemy | undefined, wish: { n: number } | { hint: string }, at: { battleDir: string; only?: string[]; paused: boolean }): Promise<void> {
  const no = (reason: string) => { console.log(checkOutput(cli, reason)); };
  if (process.env.FCRPG_DESK === "1") return no("This is a read-only job, so there are no checks to run.");
  if (at.paused) return no("The guild is paused, so no checks run until fcrpg resume.");
  if ("hint" in wish) return no(wish.hint);
  if (!foe || foe.approved === false || !process.env.FCRPG_CWD) return no("There are no approved checks to run here.");
  const check = heroChecks(foe, at.only).find((k) => k.n === wish.n)!;
  const target = `check ${check.n}: ${check.check}`.slice(0, 80);
  // The player is asked first in two cases: there is no private copy, so the check would run in their own folder;
  // or the hero may not run commands, and this battle has changed what the check starts from.
  const base = process.env.FCRPG_BASE;
  const moved = base && c.tier < tierFor("exec") ? await movedGround(at.battleDir, base, check.check) : { files: [], stamp: "" };
  const agreed = join(s.root, "hooks", `check-${foe.id}-${c.id}-${check.n}.agreed`);
  const settled = moved?.files.length && existsSync(agreed) && readFileSync(agreed, "utf8") === moved.stamp;
  if (!base || !moved || (moved.files.length && !settled)) {
    const why = !base ? "Runs one of this quest's checks in your own folder: this battle has no private copy."
      : moved ? `This battle changed what the check starts from (${moved.files.slice(0, 3).join(", ")}${moved.files.length > 3 ? ` and ${moved.files.length - 3} more` : ""}), so it may not do what you approved.`
      : "The game can't tell whether this battle changed what the check starts from.";
    const book = new AskBook(s.chronicleDir);
    const ask = book.create({ hero: c.id, quest: foe.id, tool: "check", move: "TRIAL", target, need: "exec", reason: why, full: readable(check.check) });
    s.event({ type: "ask", ask: ask.id, hero: c.id, quest: foe.id, move: "TRIAL", target, need: "exec", needWords: NEED_WORDS.exec });
    const answer = await book.wait(ask.id, (s.load().settings?.askTimeoutSec ?? 300) * 1000);
    s.event({ type: "answer", ask: ask.id, hero: c.id, decision: answer.decision, to: answer.to, expired: answer.status === "expired" });
    if (answer.decision !== "allow") return no("The Guild Master didn't allow that check just now. The game runs every check when you finish.");
    // The yes was for the files as they were when the question went up. A party member, or an edit sent along with
    // this request, may have changed them while you were reading.
    const nowMoved = base && moved ? await movedGround(at.battleDir, base, check.check) : null;
    if (moved && base && nowMoved?.stamp !== moved.stamp) return no(`What this check starts from changed again while the Guild Master was deciding, so it didn't run. Ask for it again: fcrpg check ${check.n}.`);
    // The same files, unchanged since this yes, don't need asking about again in this battle (battle() clears it).
    if (moved?.files.length) { mkdirSync(join(s.root, "hooks"), { recursive: true }); writeFileSync(agreed, moved.stamp); }
  }
  const r = await runHeroCheck({ home: s.root, quest: foe, characterId: c.id, cwd: at.battleDir, n: wish.n, only: at.only });
  if (r.ran) s.event({ type: "action", hero: c.id, quest: foe.id, move: "TRIAL", target, allowed: true, passed: r.passed });
  no(r.text);
}

/** Let this project's own setup for AI apps run (or stop letting it). Only the player decides this. */
async function trustCmd(): Promise<void> {
  if (process.env.FCRPG_CHARACTER) throw new Error("Only the player decides which projects are trusted.");
  if (values.off || rest[0] === "off") { setTrust(cwd, false); console.log("🔒 This project isn't trusted. Heroes ignore any setup it brings."); return; }
  const setup = [...projectSetup(cwd), ...(await gitSetup(cwd)).map((k) => `git: ${k}`)], guild = guildNotYours(cwd);
  if (isTrusted(cwd)) { console.log(`🔓 You already trust this project${setup.length ? ` (${setup.join(", ")})` : ""}. Undo: fcrpg trust --off`); return; }
  setTrust(cwd, true);
  console.log(box("TRUST", ["You trust this project.",
    setup.length ? `Heroes now use the setup it brings: ${setup.join(", ")}.` : "It brings no setup of its own right now. If it gains some, heroes will use it.",
    ...(guild ? ["The guild saved in its files can now fight."] : []),
    "Setup like this can run commands on your computer, so only trust projects you know.",
    "Undo: fcrpg trust --off"]));
}

/** When a hero tries to stop (Claude Code / Codex Stop, Gemini AfterAgent): no proof, no victory. */
async function stopGateCmd(): Promise<void> {
  const cli = hookCli();
  const id = process.env.FCRPG_CHARACTER, home = process.env.FCRPG_HOME, questId = process.env.FCRPG_QUEST;
  const raw = await readStdin();
  if (!id || !home || !questId || process.env.FCRPG_DESK === "1") { console.log("{}"); return; }
  const store = new Store(dirname(home));
  // Paused: the hero cannot finish the checks, so do not send them back.
  if (store.isPaused()) { console.log("{}"); return; }
  const w = store.load();
  const quest = w.enemies.find((e) => e.id === questId);
  const hero = w.party.find((c) => c.id === id);
  // Only send back a hero who can write, or can at least ask to: pushing anyone else just wastes turns.
  if (!quest || !hero || hero.tier + 1 < tierFor("write")) { console.log("{}"); return; }
  const event = JSON.parse(raw || "{}") as { cwd?: string };
  const only = process.env.FCRPG_CRITERIA ? process.env.FCRPG_CRITERIA.split(",") : undefined;
  const cwd = event.cwd ?? process.cwd();
  let r = await stopGate({ home, quest, characterId: id, cwd, only });
  if (!r.keepGoing) r = await pageGate({ home, quest, characterId: id, cwd, online: permissionsFor(hero.tier).network });
  console.log(r.keepGoing ? keepGoingOutput(cli, r.reason) : "{}");
}

/** Compact HUD: the acting character if known, otherwise the party. */
function statusline(): void {
  if (!store.exists()) return;
  const w = store.load();
  const who = process.env.FCRPG_CHARACTER;
  const list = who ? w.party.filter((c) => c.id === who) : w.party;
  const hud = list.map((c) => {
    const mp = c.mp ? ` MP${c.mp.current}/${c.mp.max}` : "";
    return `${c.name} Lv${c.level} ${title(c)} REL${reliability(recordFor(c)).toFixed(2)}${mp}`;
  });
  const foes = w.enemies.filter((e) => isOpenEnemy(e.status)).length;
  console.log(`💾 ${hud.join(" │ ")} │ 💰${(w.treasury.gold - w.treasury.spent).toFixed(2)}G │ 👾${foes} │ ⚡${overdriveOf(w)}% │ ${KNOWLEDGE_LABELS[knowledgeOf(w.settings)].toLowerCase()}${store.isPaused() ? " │ ⏸ PAUSED" : ""}`);
}

/** The browser game. With --demo, a simulated party fights a few quests in a scratch project so there is something to watch. */
async function forgeCmd(): Promise<void> {
  const { applyCustomArt, exportArt, forgeAndSave, importArt } = await import("./forge/index.ts");
  const world = store.load();
  const sub = rest[0];
  if (sub === "hero" || sub === "enemy") {
    const description = rest.slice(1).join(" ").trim();
    if (!description) throw new Error(`Usage: forge ${sub} "<description>" [--mode guided|remix|ai] [--name ...]`);
    const { artGuide } = await import("./forge/guide.ts");
    const preview = await forgeAndSave(store.root, sub, description, { mode: values.mode, name: values.name, world, guide: values.mode === "guided" ? artGuide(world, store) : undefined });
    store.save(world);
    const art = preview.hero ?? preview.enemy;
    console.log(box("ART FORGE", [preview.message, `${preview.name} (${art?.id})`, `Saved in .fcrpg/custom-art/`]));
    return;
  }
  if (sub === "export") {
    if (!rest[1]) throw new Error("Usage: forge export <id> [--file name.fcrpg-art.json]");
    const file = values.file ?? (values.json ? `${rest[1]}.fcrpg-art.json` : undefined);
    const out = exportArt(store.root, rest[1], file);
    if (file) console.log(`Wrote ${file}`);
    console.log(out.code);
    return;
  }
  if (sub === "import") {
    if (!rest[1]) throw new Error("Usage: forge import <code-or-file>");
    const art = importArt(store.root, rest.slice(1).join(""), world);
    applyCustomArt(world, store.root);
    store.save(world);
    console.log(box("ART FORGE", [`Imported ${art.kind} ${art.name} (${art.id})`, "Installed in .fcrpg/custom-art/"]));
    return;
  }
  throw new Error('Usage: forge hero|enemy "<description>"  ·  forge export <id>  ·  forge import <code-or-file>');
}

async function play(): Promise<void> {
  let dir = cwd;
  if (values.demo) {
    dir = mkdtempSync(join(tmpdir(), "fcrpg-play-"));
    // A tiny git project, so the demo battles run in their own copies like real ones.
    const { execFileSync } = await import("node:child_process");
    try {
      const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=Fantasy Code RPG", "-c", "user.email=fcrpg@localhost", ...a], { cwd: dir, stdio: "ignore" });
      g("init", "-q"); writeFileSync(join(dir, "README.md"), "# Demo project\n");
      mkdirSync(join(dir, "src"), { recursive: true }); mkdirSync(join(dir, "test"), { recursive: true });
      writeFileSync(join(dir, "src", "login.ts"), "export interface Login { email: string }\nexport function login(x: Login) { return x.email; }\n");
      writeFileSync(join(dir, "src", "app.ts"), "import { login } from './login.ts';\nexport const boot = () => login({ email: '' });\n");
      writeFileSync(join(dir, "src", "session.ts"), "import { login } from './login.ts';\nexport const s = login;\n");
      writeFileSync(join(dir, "test", "login.test.ts"), "import { login } from '../src/login.ts';\nif (!login({ email: 'a' })) throw new Error('fail');\n");
      g("add", "-A"); g("commit", "-q", "-m", "Demo project");
      // Warm the existing settings cache while the practice world and page load.
      // The first state request still checks trust and retries a failed lookup.
      void gitSetup(dir).catch(() => {});
    } catch { /* no git: the demo runs in place */ }
    const s = new Store(dir);
    s.init();
    const w = s.load();
    w.treasury.gold = 20;
    w.party.push(
      newCharacter("Aria", "mock", "fighter", { tier: 1, adapterConfig: { skill: "0.95", seed: "play", pace: "700" }, look: { race: "human", build: "feminine" },
        mp: { max: 100, current: 64, refillHours: 5, lastRefill: new Date().toISOString() } }),
      newCharacter("Rook", "mock", "thief", { tier: 1, adapterConfig: { skill: "0.8", seed: "play", pace: "700" }, look: { race: "beastkin", build: "masculine" },
        mp: { max: 60, current: 60, refillHours: 5, lastRefill: new Date().toISOString() } }),
      newCharacter("Mira", "mock", "mage", { tier: 1, adapterConfig: { skill: "0.9", seed: "play", pace: "700" }, look: { race: "elf", build: "feminine" } }),
      newCharacter("Cass", "mock", "cleric", { tier: 1, adapterConfig: { skill: "0.9", seed: "play", pace: "700" }, look: { race: "fae", build: "feminine" } }),
    );
    w.enemies.push(...practiceEnemies());
    w.practice = true;
    w.settings = { playStyle: "tactician", knowledge: "beginner", checkpoints: true };
    w.overdrive = 40;
    s.save(w);
    seedDemoRaids(dir);
  } else if (!store.exists()) {
    store.init();
    console.log("No world here yet, so a new guild was created. Guild Setup will scan your CLIs and APIs.");
  }
  loadSecrets(dir);
  const { startPlay } = await import("./play.ts");
  const server = await startPlay(dir, Number(values.port ?? 4747));
  console.log(box("FANTASY CODE RPG", ["Open this link in your browser (it only works on this computer):", server.url,
    "Ctrl+C to quit", ...(values.demo ? [`Practice guild folder: ${dir}`] : [])]));
}

/** A self-contained simulated campaign, so anyone can see the mechanics in 5 seconds. */
async function demo(n: number): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-demo-"));
  const s = new Store(dir);
  s.init();
  const world: World = s.load();
  world.treasury.gold = 100;
  world.party.push(
    newCharacter("Aria", "mock", "fighter", { adapterConfig: { skill: "0.92", seed: "demo" } }),
    newCharacter("Bram", "mock", "fighter", { adapterConfig: { skill: "0.55", seed: "demo" } }),
    newCharacter("Cass", "mock", "cleric", { adapterConfig: { skill: "0.85", seed: "demo" } }),
  );
  s.addLore("Tests live in test/. Run them with npm test.");
  const kinds: EnemyKind[] = ["slime", "goblin", "orc", "golem", "goblin", "wyvern", "lich", "mimic"];
  console.log(box("FANTASY CODE RPG DEMO", [
    "Two mock fighters: Aria (reliable) and Bram (sloppy).",
    "Cass the Cleric judges. Watch who earns promotions.",
  ]));
  for (let i = 0; i < n; i++) {
    const kind = kinds[i % kinds.length];
    const level = 1 + Math.floor(i / 3);
    const e: Enemy = {
      id: `q${i + 1}`, name: `${kind[0].toUpperCase()}${kind.slice(1)} #${i + 1}`, kind, level,
      description: `Quest ${i + 1}`, status: "lurking",
      criteria: Array.from({ length: 2 + (i % 3) }, (_, k) => ({ id: `c${k + 1}`, description: `criterion ${k + 1}`, met: false })),
      budget: { gold: 0.5, maxTurns: 10 },
    };
    world.enemies.push(e);
    const hero = i % 2 === 0 ? "aria" : "bram";
    const r = await battle({ world, store: s, enemyId: e.id, partyIds: [hero], judge: { kind: "character", id: "cass" }, cwd: dir,
      onEvent: (l) => { if (/promoted|cursed|reached Lv|⚠️/.test(l)) console.log(`[${e.id}] ${l.trim()}`); } });
    if (r.verdict.outcome === "critical") console.log(`[${e.id}] ✖ critical: ${r.verdict.notes.split(".")[0]}`);
  }
  s.save(world);
  console.log("\n" + partyScreen(world));
  console.log(`\nWorld saved in ${dir}/.fcrpg — open chronicle/ to see the shared context.`);
}

main().catch((e: unknown) => { if (GUARD) guardFailed(e); console.error(`✖ ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });

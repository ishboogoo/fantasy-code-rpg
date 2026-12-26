// `fcrpg play`: the game in your browser. A tiny local server (no
// dependencies) that serves the page (src/web), the art generators, the world
// state, a live stream of game events (Server-Sent Events), and the in-game
// commands. It binds to 127.0.0.1 only and every data request carries a
// one-time key.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { basename, dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { Store } from "./store.ts";
import { Council } from "./council.ts";
import { MAX_SIEGE_PARTS, battle, keepBattle, undoBattle } from "./battle.ts";
import { battleBlocked, enemyStage, syncEnemy } from "./enemies.ts";
import { absorbPhase, enemyHp, enemyMaxHp, enrageEnemy, evolveEnemy, healEnemy, reinforceEnemy, scaleEnemy } from "./threat.ts";
import { attachAffinities } from "./affinities.ts";
import { eligibleCombos } from "./combos.ts";
import { CheckpointBook, type BattleCommand } from "./commands.ts";
import {
  addSpell, encodeSpell, findSpell, forget, openSpell, readSpellShare, removeSpell, setReady, spellHash, spellNotes, spellRecord, spellShelf, teach,
  editSpell, familyOf, makeSpell, reportTrouble, spellPlace, troubleWith, type Spell, type SpellDraft,
} from "./spells.ts";
import { blocks, publicSpell, refreshShelf, reportLink, shareLink, shareProblems, SHARING_OPEN, shelfCopy, shelfOnline } from "./shelf.ts";
import { askWizard, wizardsVoice, type WizardAsk } from "./wizard.ts";
import { equip, gearCatalog, unequip, type GearSlot } from "./gear.ts";
import { explainAffinity, explainCombo, explainGear, knowledgeBanner, knowledgeOf } from "./knowledge.ts";
import { overdriveOf } from "./overdrive.ts";
import { setKnowledge } from "./stages.ts";
import { QUEST_TYPES, proofOf, questTypeOf } from "./quests.ts";
import { JOB_ROLE, permissionsFor, recordFor, reliability, title, xpToNext, TIER_RULES, promotionRecord } from "./rules.ts";
import { answer, request, setPlayStyle, settings, warRoom } from "./stages.ts";
import { isTrusted, projectSetup, setTrust } from "./trust.ts";
import { checkParty, recommendParty, vendor, type Role } from "./party.ts";
import { recruit } from "./roster.ts";
import { lastLeadSuggestion, recordChoice } from "./ledger.ts";
import { ADAPTERS } from "./adapters/index.ts";
import { applyStarterParty, connectionsFrom, discoverProviders, loadSecrets, preflightParty, proposeStarterParty, saveSecret, testProvider } from "./providers.ts";
import { career, describeHeroFile, exportHero, importHero, readHero, saveArt } from "./heroes.ts";
import { applyCustomArt, catalogForClient, decodeShareCode, exportArt, forgeAndSave, importArt, previewForge, readArtShare } from "./forge/index.ts";
import { refillMp } from "./economy.ts";
import { AskBook, NEED_WORDS } from "./asks.ts";
import { expandWorldMap, selectTerritory, syncWorldMap, worldMapView } from "./world-map.ts";
import { evaluateAchievements } from "./achievements.ts";
import { isPractice, practiceOnly } from "./practice.ts";
import type { AdapterKind, Formation, JobLine, Tier, World } from "./types.ts";
import { importInvite, listViews, loadRaids, pitchIn, postBounty, raidView, saveRaids, type PitchInput, type PostInput } from "./raids.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = join(ROOT, "src", "web");
const CARDS = join(ROOT, "assets", "cards");
const ASSETS: Record<string, string> = {
  "/gen/hero.js": join(ROOT, "assets", "generators", "hero.cjs"),
  "/gen/portrait.js": join(ROOT, "assets", "generators", "portrait.cjs"),
  "/gen/foe.js": join(ROOT, "assets", "generators", "foe.cjs"),
  "/brand/rain.png": join(ROOT, "assets", "brand", "rain.png"),
  "/brand/cover.png": join(ROOT, "assets", "brand", "cover.png"),
  "/scenes/title-vista.png": join(ROOT, "assets", "scenes", "title-vista.png"),
  "/scenes/title-logo.png": join(ROOT, "assets", "scenes", "title-logo.png"),
  "/scenes/town-map.png": join(ROOT, "assets", "scenes", "town-map.png"),
  "/sprites/npcs/npc-barkeep.png": join(ROOT, "assets", "sprites", "npcs", "npc-barkeep.png"),
  "/sprites/npcs/npc-blacksmith.png": join(ROOT, "assets", "sprites", "npcs", "npc-blacksmith.png"),
  "/sprites/npcs/npc-captain.png": join(ROOT, "assets", "sprites", "npcs", "npc-captain.png"),
  "/sprites/npcs/npc-archivist.png": join(ROOT, "assets", "sprites", "npcs", "npc-archivist.png"),
  "/sprites/npcs/npc-crier.png": join(ROOT, "assets", "sprites", "npcs", "npc-crier.png"),
  "/sprites/npcs/npc-bard.png": join(ROOT, "assets", "sprites", "npcs", "npc-bard.png"),
  "/sprites/town-library.png": join(ROOT, "assets", "sprites", "town-library.png"),
  "/sprites/npcs/npc-wizard.png": join(ROOT, "assets", "sprites", "npcs", "npc-wizard.png"),
};
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

const COMPANY: Record<string, string> = { anthropic: "Claude", openai: "OpenAI", google: "Gemini", mock: "Simulated", shell: "A command" };

/** A spell without its text, for the shelf. `words` is what a hero reads each turn while it is ready. */
function spellCard(s: Spell): Record<string, unknown> {
  const { body: text, ...rest } = s;
  return { ...rest, words: text.split(/\s+/).filter(Boolean).length };
}

/** Closed until sharing opens for everyone. The variable lets an invited player, or a test, look inside before that. */
function sharingOpen(): boolean { return SHARING_OPEN || process.env.FCRPG_SHARING === "open"; }

function draftOf(v: unknown): SpellDraft {
  const d = (v ?? {}) as Record<string, unknown>, text = (x: unknown): string => typeof x === "string" ? x : "";
  return { title: text(d.title), plain: text(d.plain), body: text(d.body), changes: text(d.changes) };
}

/** Everything the screens need, in plain words. No secrets: adapter settings and keys are never sent. */
export function snapshot(store: Store, council: Council, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const w = store.load();
  for (const c of w.party) refillMp(c);
  return {
    ...extra,
    settings: settings(w),
    trust: { on: isTrusted(dirname(store.root)), setup: projectSetup(dirname(store.root)) },
    treasury: { gold: +(w.treasury.gold - w.treasury.spent).toFixed(2) },
    party: w.party.map((c) => {
      const p = permissionsFor(c.tier);
      const rec = recordFor(c);
      return {
        id: c.id, name: c.name, job: c.job, tier: c.tier, title: title(c), level: c.level, xp: c.xp,
        trust: +reliability(rec).toFixed(2), battles: rec.battles, role: JOB_ROLE[c.job],
        adapter: c.adapter, company: COMPANY[vendor(c.adapter)] ?? c.adapter,
        mp: c.mp ? { current: c.mp.current, max: c.mp.max, refillHours: c.mp.refillHours, lastRefill: c.mp.lastRefill } : null,
        status: c.status, look: c.look ?? {}, custom: c.look?.custom ?? null,
        skills: c.skills ?? [], spells: c.spells ?? { known: [], ready: [] }, art: c.art ?? null, career: career(w, c), gear: c.gear ?? {},
        veteran: c.veteran ? { guilds: c.veteran.career.guilds, bestTier: c.veteran.career.bestTier } : null,
        proof: (c.proof ?? []).slice(-3).reverse(), proofCount: (c.proof ?? []).length,
        may: Object.entries(p).filter(([, v]) => v === true).map(([k]) => k),
        xpNext: xpToNext(c.level),
        // What the next rank asks for, next to what the hero has (the rules canPromote uses).
        next: c.tier < 4 ? (() => {
          const r = TIER_RULES[(c.tier + 1) as Tier], pr = promotionRecord(c);
          return { title: title({ job: c.job, tier: (c.tier + 1) as Tier }), level: r.minLevel, trust: r.minRel, battles: r.minBattles,
            have: { level: c.level, trust: +reliability(pr).toFixed(2), battles: pr.battles } };
        })() : null,
      };
    }),
    quests: w.enemies.map((e) => {
      if (!e.affinities) attachAffinities(e, dirname(store.root));
      const scaled = scaleEnemy({ ...e, criteria: e.criteria, fleet: e.fleet ? e.fleet.map((m) => ({ ...m })) : undefined }, { keepKind: true });
      const level = knowledgeOf(w.settings);
      return {
      id: e.id, name: e.name, kind: scaled.kind, custom: e.custom ?? null, type: QUEST_TYPES[questTypeOf(e)].label, proofRule: QUEST_TYPES[questTypeOf(e)].proof,
      level: scaled.level, status: e.status, stage: Math.max(enemyStage(w, e.id), e.stage ?? 0, (scaled.might ?? 0) >= 12 ? 2 : (scaled.might ?? 0) >= 7 ? 1 : 0), budget: e.budget.gold ?? QUEST_TYPES[questTypeOf(e)].gold,
      might: scaled.might ?? null, atk: scaled.atk ?? e.atk ?? null, def: e.def ?? 1, rage: !!e.rage,
      fleet: (scaled.fleet ?? []).map((m) => m.role === "boss" ? { ...m, stage: Math.max(m.stage, enemyStage(w, e.id), e.stage ?? 0) as 0 | 1 | 2 } : m),
      hp: enemyHp(e), maxHp: enemyMaxHp(e), approved: e.approved !== false,
      questions: e.questions ?? [], source: e.source, request: e.request ?? e.description,
      scouting: e.scouting ?? null, plan: e.plan ?? null, parts: e.parts ?? [], risk: e.risk ?? null,
      affinities: (e.affinities ?? []).map((a) => ({ ...a, text: explainAffinity(level, a.id, a.vars) })),
      conditions: e.criteria.map((k) => ({ id: k.id, text: k.description, met: k.met, proof: proofOf(k), check: k.check ?? null })),
    }; }),
    battles: w.battles.slice(-30).map((b) => ({
      id: b.id, quest: b.enemyId, outcome: b.verdict.outcome, review: b.review, awaitingYou: b.awaitingYou ?? [], hasAlternate: !!b.alternate, formation: b.formation ?? "relay",
      party: b.party.map((p) => p.characterId), xp: b.xpAwarded, at: b.at, notes: b.verdict.notes, judgedBy: b.verdict.judgedBy,
      promotions: b.promotions, curses: b.curses,
    })),
    council: council.accuracy(),
    asks: new AskBook(store.chronicleDir).waiting().map((a) => ({ ...a, needWords: NEED_WORDS[a.need],
      helpers: w.party.filter((c) => c.id !== a.hero && permissionsFor(c.tier)[a.need]).map((c) => ({ id: c.id, name: c.name })) })),
    lore: store.lore().split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)).slice(-12),
    overdrive: overdriveOf(w),
    practice: isPractice(w),
    relics: w.relics ?? [],
    inventory: gearCatalog(w).map((g) => ({ ...g, text: explainGear(knowledgeOf(w.settings), g.slot, g.name, { plain: g.plain, tech: g.tech, id: g.id }) })),
    wizardsVoice: wizardsVoice(w)?.name ?? null,
    sharing: { open: sharingOpen(), online: sharingOpen() && shelfCopy().online },
    spells: spellShelf(store.root).map((s, _i, shelf) => ({ ...spellCard(s), family: familyOf(s), ...spellPlace(shelf, s), record: spellRecord(w, s), trouble: troubleWith(w, s).map((x) => x.why).slice(-3) })),
    knowledge: knowledgeOf(w.settings),
    knowledgeBanner: knowledgeBanner(knowledgeOf(w.settings)),
    checkpoints: new CheckpointBook(store.chronicleDir).waiting(),
    worldMap: (() => { const m = syncWorldMap(store.root, w); return { current: m.current, unlocked: m.unlocked.length, pending: m.pendingUnlocks.length }; })(),
    combos: eligibleCombos(w.party).map((m) => ({ id: m.combo.id, name: m.combo.name, first: m.first.id, second: m.second.id, cross: m.cross,
      text: explainCombo(knowledgeOf(w.settings), m.combo.id, { a: m.first.name, b: m.second.name, cross: m.cross }) })),
    customArt: catalogForClient(store.root),
    forgeKeys: { openai: !!process.env.OPENAI_API_KEY, gemini: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY) },
    ...achievementSlice(store, w),
  };
}

function achievementSlice(store: Store, world: World): Record<string, unknown> {
  const board = evaluateAchievements(world, store.root);
  for (const trophy of board.newly) {
    store.event({ type: "achievement", id: trophy.id, title: trophy.title.en, titleJa: trophy.title.ja, tier: trophy.tier, sprite: trophy.sprite });
  }
  return {
    achievements: { unlocked: board.unlocked, total: board.total, percent: board.percent },
    achievementsNew: board.newly,
  };
}

function readFrom(file: string, offset: number): { text: string; size: number } {
  if (!existsSync(file)) return { text: "", size: 0 };
  const size = statSync(file).size;
  if (size <= offset) return { text: "", size };
  const fd = openSync(file, "r");
  const buf = Buffer.alloc(size - offset);
  readSync(fd, buf, 0, buf.length, offset);
  closeSync(fd);
  return { text: buf.toString("utf8"), size };
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let data = "";
  // Room for a hero card or card art (base64 images up to 2 MB); anything bigger is refused.
  for await (const chunk of req) { data += chunk; if (data.length > 3_000_000) throw new Error("That file is too large (2 MB at most)."); }
  try { return JSON.parse(data || "{}"); } catch { return {}; }
}

/** Which AI connections this computer has: ready CLIs and API keys (yes/no only, never the keys). */
async function connections(projectDir: string): Promise<Record<string, boolean>> {
  loadSecrets(projectDir);
  return connectionsFrom(await discoverProviders({ projectDir, live: false }));
}

export interface PlayServer { url: string; close(): void }

export function startPlay(projectDir: string, port = 0): Promise<PlayServer> {
  loadSecrets(projectDir);
  const store = new Store(projectDir);
  const council = new Council(store.chronicleDir);
  const token = randomBytes(16).toString("hex");
  let fighting: string | null = null; // one battle at a time from the browser
  let queue: Promise<unknown> = Promise.resolve();
  /** Changes to the world run one after another, so two clicks can't overwrite each other. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const p = queue.then(fn); queue = p.catch(() => undefined); return p; };
  const change = <T>(fn: (w: World) => Promise<T>): Promise<T> => serial(async () => {
    if (fighting) throw new Error("A battle is under way. Its results are saved when it ends; try again then.");
    const w = store.load();
    const out = await fn(w);
    store.save(w);
    return out;
  });

  async function command(b: Record<string, unknown>): Promise<Record<string, unknown>> {
    const id = String(b.id ?? "");
    const quest = (w: World) => { const q = w.enemies.find((e) => e.id === id); if (!q) throw new Error("No such quest."); return q; };
    switch (b.cmd) {
      // Answering a waiting hero never touches the world file, so it works while a battle runs.
      case "checkpoint": {
        const book = new CheckpointBook(store.chronicleDir);
        const decision = String(b.decision ?? "continue") as BattleCommand;
        book.decide(id, decision, { to: b.to ? String(b.to) : undefined, files: Array.isArray(b.files) ? b.files.map(String) : undefined });
        return { message: `Save-point command: ${decision}.` };
      }
      case "decide": {
        const book = new AskBook(store.chronicleDir);
        const a = book.get(id);
        if (!a) throw new Error("No such question.");
        const decision = String(b.decision);
        if (decision !== "allow" && decision !== "deny" && decision !== "handoff") throw new Error("Answer allow, deny or handoff.");
        if (decision === "handoff") {
          const to = store.load().party.find((c) => c.id === String(b.to ?? ""));
          if (!to || !permissionsFor(to.tier)[a.need]) throw new Error("That hero isn't allowed to do it either.");
        }
        book.decide(id, decision, decision === "handoff" ? String(b.to) : undefined);
        return { message: decision === "allow" ? "Allowed, just this once." : decision === "deny" ? "Denied." : "Handed over." };
      }
      case "reinforce": {
        const w = store.load();
        practiceOnly(w);
        const q = quest(w);
        const fleet = reinforceEnemy(q);
        store.save(w);
        store.event({ type: "reinforcements", quest: q.id, fleet, name: q.name });
        return { message: "Reinforcements appeared.", fleet };
      }
      case "evolve": {
        const w = store.load();
        practiceOnly(w);
        const q = quest(w);
        const form = evolveEnemy(q);
        store.save(w);
        store.event({ type: "evolution", quest: q.id, name: q.name, from: form.from, to: form.to, stage: form.to, kind: q.kind, fleet: q.fleet, atk: q.atk, might: q.might });
        return { message: form.to === form.from ? "The enemy is already in its final form." : "The enemy reveals its true form.", ...form, fleet: q.fleet };
      }
      case "healBoss": {
        const w = store.load();
        practiceOnly(w);
        const q = quest(w);
        const heal = healEnemy(q);
        store.save(w);
        store.event({ type: "enemy_heal", quest: q.id, name: q.name, hp: heal.hp, maxHp: heal.maxHp, healed: heal.healed, spell: "Mend" });
        return { message: `${q.name} casts Mend.`, ...heal };
      }
      case "enrage": {
        const w = store.load();
        practiceOnly(w);
        const q = quest(w);
        const buff = enrageEnemy(q);
        store.save(w);
        store.event({ type: "enrage", quest: q.id, name: q.name, atk: buff.atk, def: buff.def, rage: true });
        return { message: `${q.name} powers up.`, ...buff };
      }
      case "keep": return { message: await change((w) => keepBattle(w, store, id, projectDir, !!b.other)) };
      case "undo": return { message: await change((w) => undoBattle(w, store, id, projectDir, council, b.why ? String(b.why).slice(0, 300) : undefined)) };
      case "approve": return change(async (w) => {
        const q = quest(w);
        if (q.questions?.length) throw new Error("Answer its questions first.");
        q.approved = true; if (q.risk?.risky) q.riskApproved = true;
        return { message: `Approved ${q.name}.` };
      });
      case "closeQuest": return change(async (w) => {
        const q = quest(w); const done = b.how === "done";
        if (w.battles.some((x) => x.enemyId === q.id && x.review === "pending")) throw new Error("A battle for this quest still waits at the Treasure Vault. Keep or undo it first.");
        q.closed = done ? "done" : "dropped";
        syncEnemy(w, q);
        return { message: done ? `${q.name} is marked done.` : `${q.name} was dropped.` };
      });
      case "answer": return change(async (w) => { answer(quest(w), String(b.text ?? "").slice(0, 2000)); return { message: "Noted." }; });
      case "request": return change(async (w) => {
        const text = String(b.text ?? "").trim().slice(0, 4000);
        if (!text) throw new Error("Tell the Clerk what you want first.");
        const r = await request(w, store, council, text, projectDir);
        return { message: `Written by ${r.by}.`, quest: r.quest.id, dropped: r.dropped.length };
      });
      case "plan": return change(async (w) => {
        const r = await warRoom(w, store, quest(w), projectDir, undefined, council);
        return { message: r.verdict, ...r };
      });
      case "suggest": return serial(async () => {
        const w = store.load();
        const plan = recommendParty(w, quest(w), 3, council);
        store.save(w); // the Council's decision log is separate; nothing else changes
        return { members: plan.members, warnings: plan.warnings, councilSure: plan.leadDecision?.seat !== "you" };
      });
      case "check": return serial(async () => {
        const w = store.load();
        const picks = (Array.isArray(b.picks) ? b.picks : []) as Array<{ id: string; role: Role }>;
        return { warnings: checkParty(w, quest(w), picks) };
      });
      case "battle": {
        if (fighting) throw new Error("A battle is already under way.");
        const ids = (Array.isArray(b.party) ? b.party : []).map(String).filter(Boolean).slice(0, 8);
        const w0 = store.load();
        const q = quest(w0);
        if (q.questions?.length) throw new Error("A Sphinx blocks the road: answer its questions first.");
        if (q.approved === false) throw new Error("Approve its victory conditions first.");
        if (store.isPaused()) throw new Error("The guild is paused (Stop spell). No battle can start until fcrpg resume.");
        const blocked = battleBlocked(w0, q);
        if (blocked) throw new Error(blocked);
        await queue; // let any pending change land first
        fighting = id;
        const w = store.load();
        const q1 = quest(w);
        const partyIds = ids.length ? ids : recommendParty(w, q1, Math.max(3, Math.min(q1.parts?.length ?? 0, MAX_SIEGE_PARTS)), council).members.filter((m) => m.role !== "judge").map((m) => m.id);
        const fighters = partyIds.map((pid) => w.party.find((c) => c.id === pid)).filter((c): c is NonNullable<typeof c> => !!c);
        const notReady = await preflightParty(fighters, { projectDir });
        if (notReady) throw new Error(notReady);
        const suggested = lastLeadSuggestion(council.decisions(), id);
        if (ids.length && suggested && suggested !== ids[0]) { recordChoice(w, questTypeOf(quest(w)), ids[0], suggested); store.save(w); }
        // The battle runs on; its progress arrives over the event stream.
        // A quest split into parts is fought as a Siege unless the player picked another formation.
        const formation: Formation | undefined = b.formation === "pincer" || b.formation === "siege" || b.formation === "relay" ? b.formation
          : (q1.parts?.length ?? 0) >= 2 ? "siege" : undefined;
        const interactive = b.interactive === true || settings(w).checkpoints === true || settings(w).playStyle === "tactician";
        void battle({ world: w, store, enemyId: id, partyIds, judge: { kind: "auto" }, cwd: projectDir, council, debrief: true, formation, interactive, overdrive: !!b.overdrive, checkpointTimeoutMs: 180_000 })
          .then(() => {
            // A knowledge switch during the fight writes the guild file; keep that choice when the battle saves.
            const latest = store.load();
            if (latest.settings?.knowledge) settings(w).knowledge = latest.settings.knowledge;
            const live = w.enemies.find((e) => e.id === id);
            const stored = latest.enemies.find((e) => e.id === id);
            if (live && stored) absorbPhase(live, stored);
            store.save(w);
          })
          .catch((e: unknown) => store.event({ type: "say", text: `✖ ${e instanceof Error ? e.message : String(e)}` }))
          .finally(() => { fighting = null; store.event({ type: "idle" }); });
        return { message: "The party sets out.", party: partyIds };
      }
      case "recruit": return change(async (w) => {
        const c = recruit(w, String(b.name ?? ""), String(b.adapter ?? "") as AdapterKind, String(b.job ?? "") as JobLine,
          { look: { race: String(b.race ?? "human"), build: b.build === "masculine" ? "masculine" : "feminine" } });
        return { message: `${c.name} joins the guild!`, id: c.id };
      });
      case "heroExport": {
        const w = store.load();
        const c = w.party.find((x) => x.id === b.id);
        if (!c) throw new Error("No such hero.");
        return { hero: exportHero(w, c) };
      }
      case "heroPreview": {
        const file = readHero(Buffer.from(String(b.data ?? ""), "base64"));
        return { lines: describeHeroFile(file), name: file.hero.name, adapter: file.hero.adapter ?? null };
      }
      case "heroImport": return change(async (w) => {
        const file = readHero(Buffer.from(String(b.data ?? ""), "base64"));
        const adapter = String(b.adapter ?? "claude-code") as AdapterKind;
        if (!ADAPTERS[adapter]) throw new Error("Unknown AI connection.");
        const c = importHero(w, file, adapter);
        return { message: `${c.name} joins the guild as a veteran on probation.`, id: c.id };
      });
      case "setArt": return change(async (w) => {
        const c = w.party.find((x) => x.id === b.id);
        if (!c) throw new Error("No such hero.");
        if (b.off) { delete c.art; return { message: "The card shows the hero's sprite again." }; }
        c.art = saveArt(store.root, c.id, Buffer.from(String(b.data ?? ""), "base64"));
        return { message: "Card art set." };
      });
      case "testProvider": {
        const card = await testProvider(String(b.id ?? b.provider ?? ""), { projectDir, live: true });
        return { card, message: `${card.label}: ${card.status}. ${card.reason}` };
      }
      case "saveKey": {
        const id = String(b.provider ?? b.id ?? "");
        const cards = await discoverProviders({ projectDir, live: false });
        const spec = cards.find((c) => c.id === id || c.adapter === id);
        const envName = spec?.keyEnv ?? String(b.env ?? "");
        if (!envName) throw new Error("Pick an API provider first.");
        saveSecret(store, envName, String(b.key ?? ""));
        const card = await testProvider(spec?.id ?? id, { projectDir, live: true });
        return { card, message: `${envName} saved locally. The key is not shown again.` };
      }
      case "applyStarter": return change(async (w) => {
        loadSecrets(projectDir);
        const cards = await discoverProviders({ projectDir, live: false });
        const plan = proposeStarterParty(cards);
        const joined = applyStarterParty(w, plan);
        return { message: joined.length ? `${joined.map((c) => c.name).join(", ")} join the guild.` : "The starter heroes are already here.", heroes: joined.map((c) => c.id), practice: plan.practice, notes: plan.notes };
      });
      case "practiceParty": return change(async (w) => {
        const plan = proposeStarterParty([]);
        const joined = applyStarterParty(w, plan);
        if (w.treasury.gold < 5) w.treasury.gold = 5;
        return { message: joined.length ? "Practice Mode: simulated heroes join the guild." : "The practice heroes are already here.", heroes: joined.map((c) => c.id) };
      });
      case "knowledge": {
        // Switching explanation depth never touches the fight, so it works mid-battle.
        const w = store.load();
        setKnowledge(w, String(b.level ?? ""));
        store.save(w);
        return { message: knowledgeBanner(knowledgeOf(w.settings)), knowledge: knowledgeOf(w.settings) };
      }
      case "equip": return change(async (w) => {
        const c = w.party.find((x) => x.id === b.hero);
        if (!c) throw new Error("No such hero.");
        const item = equip(w, c, String(b.item ?? ""));
        return { message: `${c.name} equips ${item.name}.` };
      });
      case "unequip": return change(async (w) => {
        const c = w.party.find((x) => x.id === b.hero);
        const slot = String(b.slot ?? "") as GearSlot;
        if (!c) throw new Error("No such hero.");
        unequip(c, slot);
        return { message: `${c.name} unequips ${slot}.` };
      });
      case "readSpell": {
        const s = findSpell(store.root, String(b.spell ?? ""));
        return { spell: { ...spellCard(s), body: s.body }, hash: spellHash(s), notes: s.builtIn ? [] : spellNotes(s), message: s.title };
      }
      case "teachSpell": return change(async (w) => {
        const c = w.party.find((x) => x.id === b.hero);
        if (!c) throw new Error("No such hero.");
        const t = teach(store.root, c, String(b.spell ?? ""));
        return { message: `${c.name} learned ${t.spell.title}.`, ready: t.ready };
      });
      case "readySpell": return change(async (w) => {
        const c = w.party.find((x) => x.id === b.hero);
        if (!c) throw new Error("No such hero.");
        const s = setReady(store.root, c, String(b.spell ?? ""), b.on !== false);
        return { message: b.on !== false ? `${c.name} has ${s.title} ready.` : `${c.name} puts ${s.title} away.` };
      });
      case "forgetSpell": return change(async (w) => {
        const c = w.party.find((x) => x.id === b.hero);
        if (!c) throw new Error("No such hero.");
        forget(c, String(b.spell ?? ""));
        return { message: `${c.name} forgets the spell.` };
      });
      case "openSpell": {
        const s = openSpell(store.root, String(b.spell ?? ""), String(b.hash ?? ""));
        return { message: `${s.title} is open.` };
      }
      case "inspectSpell": {
        const s = readSpellShare(String(b.code ?? ""));
        return { spell: { ...spellCard(s), body: s.body }, notes: spellNotes(s), message: s.title };
      }
      case "addSpell": {
        const s = addSpell(store.root, String(b.code ?? ""));
        return { message: `${s.title} is on the shelf.`, id: s.id };
      }
      case "askWizard": return change(async (w) => {
        const a = (b.ask ?? {}) as Record<string, unknown>;
        const talk = (Array.isArray(a.talk) ? a.talk : []).slice(0, 3).map((x: { q?: unknown; a?: unknown }) => ({ q: String(x?.q ?? ""), a: String(x?.a ?? "") }));
        const what: WizardAsk = { wish: String(a.wish ?? ""), talk, from: a.from ? String(a.from) : undefined, fresh: a.fresh === true, language: settings(w).language === "ja" ? "ja" : "en",
          ...(a.draft ? { draft: draftOf(a.draft), change: String(a.change ?? "") } : {}) };
        return { reply: await askWizard(w, store, projectDir, what), message: "The wizard has answered." };
      });
      case "spellTrouble": return change(async (w) => {
        const s = findSpell(store.root, String(b.spell ?? "")), why = String(b.why ?? "").trim();
        if (!why) throw new Error("Say what went wrong.");
        reportTrouble(w, s, why);
        return { message: `Counted as a lost battle for ${s.title}.` };
      });
      case "makeSpell": {
        const s = b.edit ? editSpell(store.root, String(b.edit), draftOf(b.draft)) : makeSpell(store.root, draftOf(b.draft), b.from ? String(b.from) : undefined);
        return { message: `${s.title} is on the shelf.`, id: s.id, mark: s.mark ?? null };
      }
      case "shelfOnline": {
        if (!sharingOpen()) throw new Error("Sharing isn't open yet.");
        shelfOnline(b.on === true);
        return { message: b.on === true ? "The Library looks at the shared shelf." : "The Library stays offline." };
      }
      case "refreshShelf": return { changed: sharingOpen() && await refreshShelf(), message: "" };
      // What everyone would see, and what stands in the way. This sends nothing: the player presses Submit on GitHub.
      case "publicSpell": {
        if (!sharingOpen()) throw new Error("Sharing isn't open yet.");
        const mine = spellShelf(store.root), s = mine.find((x) => x.id === b.spell);
        if (!s?.yours) throw new Error("Only a spell you made can go on the shared shelf.");
        const { shelf } = shelfCopy(), out = publicSpell(mine, s, String(b.name ?? ""), shelf);
        const problems = shareProblems(out, shelf, [basename(projectDir)]);
        return { spell: { ...spellCard(out), body: out.body }, problems, blocked: blocks(problems), ...shareLink(out, b.hall === true ? out.author ?? "" : ""), message: "" };
      }
      case "reportSpell": return { url: reportLink(findSpell(store.root, String(b.spell ?? ""))), message: "" };
      case "shareSpell": {
        const s = findSpell(store.root, String(b.spell ?? ""));
        return { code: encodeSpell(s), message: "Share code ready." };
      }
      case "removeSpell": return change(async (w) => {
        const s = removeSpell(store.root, w, String(b.spell ?? ""));
        return { message: `${s.title} left the shelf.` };
      });
      case "forgePreview": {
        const kind = b.kind === "enemy" ? "enemy" : "hero";
        const preview = await previewForge(kind, String(b.description ?? ""), { mode: b.mode ? String(b.mode) : undefined, name: b.name ? String(b.name) : undefined });
        return { preview, message: preview.message };
      }
      case "forgeSave": return change(async (w) => {
        const kind = b.kind === "enemy" ? "enemy" : "hero";
        const preview = await forgeAndSave(store.root, kind, String(b.description ?? ""), {
          mode: b.mode ? String(b.mode) : undefined, name: b.name ? String(b.name) : undefined, world: w,
        });
        applyCustomArt(w, store.root);
        const art = preview.hero ?? preview.enemy;
        return { message: `${preview.name} is in the guild.`, preview, id: art?.id };
      });
      case "forgeExport": {
        const id = String(b.id ?? "");
        const out = exportArt(store.root, id);
        return { code: out.code, kind: out.art.kind, name: out.art.name, message: "Share code ready." };
      }
      case "forgeInspect": {
        const art = typeof b.code === "string" && (b.code.startsWith("FCRPG-") || b.code.trim().startsWith("{"))
          ? readArtShare(String(b.code))
          : decodeShareCode(String(b.code ?? ""));
        return { art, message: `${art.name} is ready to preview.` };
      }
      case "forgeImport": return change(async (w) => {
        const raw = String(b.code ?? b.data ?? "");
        const text = b.file === true || b.base64 ? Buffer.from(raw, "base64").toString("utf8") : raw;
        const art = importArt(store.root, text, w);
        applyCustomArt(w, store.root);
        return { message: art.kind === "enemy" ? `${art.name} arrived. Say what it stands for on the Quest Board.` : `${art.name} joined from a share.`, id: art.id, kind: art.kind };
      });
      case "trust": {
        setTrust(projectDir, b.on === true);
        return { message: b.on === true ? "You trust this project." : "This project isn't trusted." };
      }
      case "settings": return change(async (w) => {
        if (b.playStyle) setPlayStyle(w, String(b.playStyle));
        if (b.knowledge) setKnowledge(w, String(b.knowledge));
        if (b.checkpoints === true || b.checkpoints === false) settings(w).checkpoints = !!b.checkpoints;
        if (b.language === "en" || b.language === "ja") settings(w).language = b.language;
        if (b.seer !== undefined) {
          if (!b.seer) delete settings(w).seer;
          else if (w.party.some((c) => c.id === b.seer)) settings(w).seer = String(b.seer);
          else throw new Error("No such hero.");
        }
        return { message: "Saved.", settings: settings(w) };
      });
      default: throw new Error("Unknown command.");
    }
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const send = (code: number, type: string, data: string | Buffer) => {
      res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'" });
      res.end(data);
    };
    const authed = url.searchParams.get("t") === token || req.headers["x-fcrpg-token"] === token;
    try {
      if (url.pathname === "/favicon.ico") { res.writeHead(204); res.end(); return; }
      // Art, styles and scripts carry no project data. The page and the API need the key.
      if (url.pathname in ASSETS) return send(200, TYPES[extname(ASSETS[url.pathname])] ?? "application/octet-stream", readFileSync(ASSETS[url.pathname]));
      // Community card art that ships with the game (backgrounds and frames; see docs/ART_GUIDE.md).
      if (url.pathname.startsWith("/cards/")) {
        const file = normalize(join(CARDS, url.pathname.slice(7)));
        if (!file.startsWith(CARDS) || !existsSync(file)) return send(404, "text/plain", "Not found");
        return send(200, TYPES[extname(file)] ?? "application/octet-stream", readFileSync(file));
      }
      if (url.pathname.startsWith("/web/")) {
        const file = normalize(join(WEB, url.pathname.slice(5)));
        if (!file.startsWith(WEB) || !existsSync(file)) return send(404, "text/plain", "Not found");
        return send(200, TYPES[extname(file)] ?? "application/octet-stream", readFileSync(file));
      }
      if (!authed) return send(403, "text/plain", "Open the link printed by `fcrpg play` (it carries a one-time key).");
      if (url.pathname === "/") return send(200, TYPES[".html"], readFileSync(join(WEB, "index.html")));
      // A player's own card art, from .fcrpg/art/ (needs the key, like everything about the guild).
      if (url.pathname.startsWith("/api/art/")) {
        const dir = join(store.root, "art"), file = normalize(join(dir, url.pathname.slice(9)));
        if (!file.startsWith(dir) || !existsSync(file)) return send(404, "text/plain", "Not found");
        return send(200, TYPES[extname(file)] ?? "application/octet-stream", readFileSync(file));
      }
      if (url.pathname === "/api/state") return send(200, "application/json", JSON.stringify(snapshot(store, council, { fighting })));
      if (url.pathname === "/api/world-map") {
        const w = store.load();
        return send(200, "application/json", JSON.stringify(worldMapView(syncWorldMap(store.root, w))));
      }
      if (url.pathname === "/api/world-map/select" && req.method === "POST") {
        const b = await body(req);
        const w = store.load();
        return send(200, "application/json", JSON.stringify(worldMapView(selectTerritory(store.root, w, String(b.id ?? "")))));
      }
      if (url.pathname === "/api/world-map/expand" && req.method === "POST") {
        const b = await body(req);
        const w = store.load();
        if (b.frontier) practiceOnly(w);
        return send(200, "application/json", JSON.stringify(worldMapView(expandWorldMap(store.root, w, { ack: !!b.ack, frontier: !!b.frontier }))));
      }
      if (url.pathname === "/api/achievements") {
        const board = evaluateAchievements(store.load(), store.root);
        for (const trophy of board.newly) {
          store.event({ type: "achievement", id: trophy.id, title: trophy.title.en, titleJa: trophy.title.ja, tier: trophy.tier, sprite: trophy.sprite });
        }
        return send(200, "application/json", JSON.stringify(board));
      }
      if (url.pathname === "/api/connections") return send(200, "application/json", JSON.stringify(await connections(projectDir)));
      if (url.pathname === "/api/providers") {
        loadSecrets(projectDir);
        const cards = await discoverProviders({ projectDir, live: url.searchParams.get("live") === "1" });
        const starter = proposeStarterParty(cards);
        return send(200, "application/json", JSON.stringify({
          platform: process.platform, providers: cards, starter,
          ready: cards.filter((c) => c.status === "ready").length,
        }));
      }
      if (url.pathname === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        // Replay the last few events so a fresh page has context, then follow the file.
        const start = readFrom(store.eventsFile, 0);
        const lines = start.text.split("\n").filter(Boolean).slice(-60);
        for (const l of lines) res.write(`data: ${l}\n\n`);
        let offset = start.size, partial = "";
        const timer = setInterval(() => {
          const r = readFrom(store.eventsFile, offset);
          offset = r.size;
          if (!r.text) { res.write(": ping\n\n"); return; }
          const all = (partial + r.text).split("\n");
          partial = all.pop() ?? "";
          for (const l of all) if (l.trim()) res.write(`data: ${l}\n\n`);
        }, 400);
        req.on("close", () => clearInterval(timer));
        return;
      }
      if (url.pathname === "/api/cmd" && req.method === "POST") {
        const out = await command(await body(req));
        return send(200, "application/json", JSON.stringify({ ok: true, ...out }));
      }
      if (url.pathname === "/api/raids" && req.method === "GET") {
        return send(200, "application/json", JSON.stringify({ ok: true, raids: listViews(loadRaids(projectDir)) }));
      }
      if (url.pathname === "/api/raids" && req.method === "POST") {
        const b = await body(req);
        const raid = await serial(() => {
          const book = loadRaids(projectDir);
          const posted = postBounty(book, {
            title: String(b.title ?? ""), repo: b.repo ? String(b.repo) : undefined,
            description: b.description ? String(b.description) : undefined, kind: b.kind ? String(b.kind) : undefined,
            stage: b.stage !== undefined ? Number(b.stage) : undefined, hp: b.hp !== undefined ? Number(b.hp) : undefined,
            bounty: b.bounty ? String(b.bounty) : undefined, note: b.note ? String(b.note) : undefined,
            creator: b.creator ? String(b.creator) : undefined,
          } satisfies PostInput);
          saveRaids(projectDir, book);
          return Promise.resolve(posted);
        });
        return send(200, "application/json", JSON.stringify({ ok: true, raid: raidView(raid) }));
      }
      if (url.pathname === "/api/raids/import" && req.method === "POST") {
        const b = await body(req);
        const raid = await serial(() => {
          const book = loadRaids(projectDir);
          const joined = importInvite(book, String(b.code ?? b.invite ?? ""));
          saveRaids(projectDir, book);
          return Promise.resolve(joined);
        });
        return send(200, "application/json", JSON.stringify({ ok: true, raid: raidView(raid) }));
      }
      const pitchMatch = url.pathname.match(/^\/api\/raids\/([^/]+)\/pitch$/);
      if (pitchMatch && req.method === "POST") {
        const b = await body(req);
        const out = await serial(() => {
          const book = loadRaids(projectDir);
          const result = pitchIn(book, decodeURIComponent(pitchMatch[1]), {
            by: String(b.by ?? ""), job: b.job ? String(b.job) : undefined, note: String(b.note ?? ""),
            pr: b.pr ? String(b.pr) : undefined, damage: b.damage !== undefined ? Number(b.damage) : undefined,
            look: b.look && typeof b.look === "object" ? b.look as PitchInput["look"] : undefined,
          });
          saveRaids(projectDir, book);
          return Promise.resolve(result);
        });
        return send(200, "application/json", JSON.stringify({ ok: true, raid: raidView(out.raid), pitch: out.pitch }));
      }
      return send(404, "text/plain", "Not found");
    } catch (e) {
      return send(400, "application/json", JSON.stringify({ ok: false, message: e instanceof Error ? e.message : String(e) }));
    }
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const p = typeof addr === "object" && addr ? addr.port : port;
      resolve({ url: `http://127.0.0.1:${p}/?t=${token}`, close: () => server.close() });
    });
  });
}

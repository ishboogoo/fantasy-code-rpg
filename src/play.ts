// `fcrpg play`: the game in your browser. A tiny local server (no
// dependencies) that serves the page (src/web), the art generators, the world
// state, a live stream of game events (Server-Sent Events), and the in-game
// commands. It binds to 127.0.0.1 only and every data request carries a
// one-time key.

import { gunzipSync, gzipSync } from "node:zlib";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { basename, dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import { artwork, packBytes, packDigest } from "./art-pack.ts";
import { configDir } from "./trust.ts";
import { Store } from "./store.ts";
import { activeBattle, claimProject, editProject } from "./project.ts";
import { dismissRecovery, inspectRecovery, recoveryView, recoveryWorkers, requireRecovery, resumeSource, visibleRecoveries } from "./recovery.ts";
import { Council } from "./council.ts";
import { previewAssessment, reassess } from "./reassessment.ts";
import { recheckBattle, reviewGoal, vaultView } from "./vault.ts";
import { MAX_SIEGE_PARTS, battle, keepBattle, undoBattle } from "./battle.ts";
import { battleBlocked, enemyStage, keptVictory, syncEnemy } from "./enemies.ts";
import { prerequisiteContext, questQueue, setPrerequisites } from "./queue.ts";
import { absorbPhase, enemyHp, enemyMaxHp, enrageEnemy, evolveEnemy, healEnemy, reinforceEnemy, scaleEnemy } from "./threat.ts";
import { attachAffinities, recentScan } from "./affinities.ts";
import { eligibleCombos } from "./combos.ts";
import { CheckpointBook, type BattleCommand } from "./commands.ts";
import {
  addSpell, encodeSpell, findSpell, forget, openSpell, readSpellShare, removeSpell, setReady, spellHash, spellNotes, spellRecord, spellShelf, spellStamp, teach,
  editSpell, familyOf, makeSpell, reportTrouble, spellPlace, troubleWith, type ShelfSpell, type Spell, type SpellDraft,
} from "./spells.ts";
import { blocks, publicSpell, refreshShelf, reportLink, shareLink, shareProblems, sharingOpen, shelfCopy, shelfOnline } from "./shelf.ts";
import { askWizard, wizardsVoice, type WizardAsk } from "./wizard.ts";
import { notebook } from "./notebook.ts";
import { consultations } from "./consult.ts";
import { expeditions } from "./expedition.ts";
import { replyForm, previewReturn, receiveReturn, listReturns, openReturn, decideReturn } from "./returns.ts";
import { handoffLines, previewHandoff, saveHandoff } from "./handoff.ts";
import { equip, gearCatalog, unequip, type GearSlot } from "./gear.ts";
import { explainAffinity, explainCombo, explainGear, knowledgeBanner, knowledgeOf } from "./knowledge.ts";
import { overdriveOf } from "./overdrive.ts";
import { setKnowledge } from "./stages.ts";
import { QUEST_TYPES, proofOf, questTypeOf } from "./quests.ts";
import { JOB_ROLE, recordFor, reliability, title, xpToNext, TIER_RULES, promotionRecord } from "./rules.ts";
import { canUse, capabilities } from "./capabilities.ts";
import { answer, playLanguage, request, setPlayStyle, settings, warRoom } from "./stages.ts";
import { planTeam } from "./delegation.ts";
import { isTrusted, projectSetup, setTrust } from "./trust.ts";
import { gitSetup } from "./git.ts";
import { checkParty, recommendParty, vendor, type Role } from "./party.ts";
import { checkQuestId, lookAtChecks, readFailure, sendBack, whoseWork, type Checks } from "./checks.ts";
import { homeStatus, makeHome, sendHome, shouldAskHome, signIn } from "./github.ts";
import { recommendPair, recommendRecruits } from "./pair-advice.ts";
import { selectSynergy } from "./synergy.ts";
import { learnedTactic } from "./specialties.ts";
import { PRACTICE_SPECIALISTS, recruit, recruitPracticeSpecialist } from "./roster.ts";
import { lastLeadSuggestion, recordChoice } from "./ledger.ts";
import { applyStarterParty, clearSecret, connectionId, connectionsFrom, discoverProviders, loadSecrets,
  PRACTICE_HEROES, preflightParty, proposeStarterParty, saveSecret, tavernChoices, tavernRecruit, testProvider } from "./providers.ts";
import { career, describeHeroFile, exportHero, importHero, readHero, saveArt } from "./heroes.ts";
import {
  applyCustomArt, catalogForClient, decodeShareCode, exportArt, forgeAndSave, importArt, installArt, previewForge, previewPicture, readArtShare, shelf, styleNote,
  type CustomArt, type ForgePreview,
} from "./forge/index.ts";
import { CLOUDFLARE_KEY, cloudflareKeys, FREE_NAMES, localFreeList, paintFree, type ConsentAsk, type ConsentChoice, type FreeResult } from "./forge/free.ts";
import { cloudflareUsedToday, loadConsent, loadPrefs, savePrefs } from "./forge/online-store.ts";
import { artGuide, artHelper } from "./forge/guide.ts";
import { refillMp } from "./economy.ts";
import { AskBook, NEED_WORDS } from "./asks.ts";
import { expandWorldMap, selectTerritory, syncWorldMap, worldMapView } from "./world-map.ts";
import { evaluateAchievements } from "./achievements.ts";
import { isPractice, practiceOnly, translatePracticePoster } from "./practice.ts";
import { MassLoss } from "./losses.ts";
import { paneInstalled, setPane, startPaneFeed } from "./pane.ts";
import { readNotes } from "./pages.ts";
import type { Enemy, Formation, JobLine, Tier, World } from "./types.ts";
import { cantSpar, pastMatches, payFor, planMatch, readyMatch, runMatch, spellTally, sparQuests, PELL, type MatchPick, type MatchState } from "./spar.ts";
import { importInvite, listViews, loadRaids, pitchIn, postBounty, raidView, saveRaids, type PitchInput, type PostInput } from "./raids.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = join(dirname(fileURLToPath(import.meta.url)), "web");
const FONTS = join(ROOT, "src", "web", "fonts");
const CARDS = join(ROOT, "assets", "cards");
const ASSETS: Record<string, string> = {
  "/gen/hero.js": join(ROOT, "assets", "generators", "hero.cjs"),
  "/gen/portrait.js": join(ROOT, "assets", "generators", "portrait.cjs"),
  "/gen/foe.js": join(ROOT, "assets", "generators", "foe.cjs"),
  "/brand/rain.png": join(ROOT, "assets", "brand", "rain.png"),
  "/brand/cover.png": join(ROOT, "assets", "brand", "cover.png"),
  "/scenes/title-vista.webp": join(ROOT, "assets", "scenes", "title-vista.webp"),
  "/scenes/title-logo.webp": join(ROOT, "assets", "scenes", "title-logo.webp"),
  "/scenes/town-map.webp": join(ROOT, "assets", "scenes", "town-map.webp"),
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

/** From package.json, one folder up from here, whether run from source (src/) or installed (dist/). */
const VERSION = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }).version;

/** A spell without its text, for the shelf. `words` is what a hero reads each turn while it is ready. */
function spellCard(s: Spell): Record<string, unknown> {
  const { body: text, ...rest } = s;
  return { ...rest, words: text.split(/\s+/).filter(Boolean).length };
}

/** Everything the Library says about a spell, its place on this shelf and its record included. */
function libraryCard(w: World, s: ShelfSpell, shelf: ShelfSpell[]): Record<string, unknown> {
  return { ...spellCard(s), family: familyOf(s), ...spellPlace(shelf, s), record: spellRecord(w, s), trouble: troubleWith(w, s).map((x) => x.why).slice(-3) };
}

function draftOf(v: unknown): SpellDraft {
  const d = (v ?? {}) as Record<string, unknown>, text = (x: unknown): string => typeof x === "string" ? x : "";
  return { title: text(d.title), plain: text(d.plain), body: text(d.body), changes: text(d.changes) };
}

/** A spell in a request: its id, its text, or the spell itself. */
function spellIn(v: unknown): string | Spell | undefined { return !v ? undefined : typeof v === "object" ? v as Spell : String(v); }

// Bind each decision to the quest the player saw. Affinities are display hints
// calculated on read. Changes to a different quest should leave this one usable.
function planKey(w: World, q: Enemy): string {
  const { affinities, ...plan } = q;
  const last = w.battles.findLast(b => b.enemyId === q.id);
  return createHash("sha256").update(JSON.stringify([
    w.id, plan, w.settings?.playStyle ?? "story", !!w.settings?.checkpoints, last?.id, last?.review,
  ])).digest("base64url");
}

function requirePlan(w: World, q: Enemy, expected: unknown): void {
  if (expected !== planKey(w, q)) throw new Error("The plan changed. Reopen the War Room.");
}

/** Everything the screens need, in plain words. No secrets: adapter settings and keys are never sent. */
export function snapshot(store: Store, council: Council, extra: Record<string, unknown> = {}, gitSettings: string[] = [], w = store.load()) {
  const stopped = visibleRecoveries(store, w);
  for (const c of w.party) refillMp(c);
  return {
    ...extra,
    version: VERSION,
    recoveries: stopped.map((r) => ({ ...recoveryView(r), goldCap: w.enemies.find((q) => q.id === r.quest)?.budget.gold ?? 1 })),
    settings: { ...settings(w), language: playLanguage(w) },
    trust: { on: isTrusted(dirname(store.root)), setup: [...projectSetup(dirname(store.root)), ...gitSettings.map((k) => `git: ${k}`)] },
    pane: paneInstalled(),
    askHome: !isPractice(w) && shouldAskHome(dirname(store.root), settings(w).home, w.battles.length),
    treasury: { gold: +(w.treasury.gold - w.treasury.spent).toFixed(2) },
    party: w.party.map((c) => {
      const ability = capabilities(c);
      const rec = recordFor(c);
      return {
        id: c.id, name: c.name, job: c.job, specialty: c.specialty, tier: c.tier, title: title(c), level: c.level, xp: c.xp,
        trust: +reliability(rec).toFixed(2), battles: rec.battles, role: JOB_ROLE[c.job],
        adapter: c.adapter, company: COMPANY[vendor(c)] ?? c.adapter,
        connection: connectionId(c), mode: ability.mode,
        mp: c.mp ? { current: c.mp.current, max: c.mp.max, refillHours: c.mp.refillHours, lastRefill: c.mp.lastRefill } : null,
        status: c.status, look: c.look ?? {}, custom: c.look?.custom ?? null,
        skills: c.skills ?? [], spells: c.spells ?? { known: [], ready: [] }, art: c.art ?? null, career: career(w, c), gear: c.gear ?? {},
        veteran: c.veteran ? { guilds: c.veteran.career.guilds, bestTier: c.veteran.career.bestTier } : null,
        proof: (c.proof ?? []).slice(-3).reverse(), proofCount: (c.proof ?? []).length,
        may: ability.tools,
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
      if (!e.affinities) attachAffinities(e, dirname(store.root), recentScan(dirname(store.root)));
      const scaled = scaleEnemy({ ...e, criteria: e.criteria, fleet: e.fleet ? e.fleet.map((m) => ({ ...m })) : undefined }, { keepKind: true });
      const level = knowledgeOf(w.settings);
      return {
      id: e.id, name: e.name, kind: scaled.kind, custom: e.custom ?? null, type: QUEST_TYPES[questTypeOf(e)].label, proofRule: QUEST_TYPES[questTypeOf(e)].proof,
      level: scaled.level, status: e.status, stage: Math.max(enemyStage(w, e.id), e.stage ?? 0, (scaled.might ?? 0) >= 12 ? 2 : (scaled.might ?? 0) >= 7 ? 1 : 0), budget: e.budget.gold ?? QUEST_TYPES[questTypeOf(e)].gold,
      might: scaled.might ?? null, atk: scaled.atk ?? e.atk ?? null, def: e.def ?? 1, rage: !!e.rage,
      fleet: (scaled.fleet ?? []).map((m) => m.role === "boss" ? { ...m, stage: Math.max(m.stage, enemyStage(w, e.id), e.stage ?? 0) as 0 | 1 | 2 } : m),
      hp: enemyHp(e), maxHp: enemyMaxHp(e), approved: e.approved !== false, planKey: planKey(w, e),
      expedition: e.expedition ? { step: e.expedition.step, count: e.expedition.count } : undefined,
      hasInputs: !!e.requires?.length,
      questions: e.questions ?? [], source: e.source, request: e.request ?? e.description, outside: e.outside ?? null, sentBackTo: e.sentBackTo ?? null,
      scouting: e.scouting ?? null, plan: e.plan ?? null, parts: e.parts ?? [], risk: e.risk ?? null,
      affinities: (e.affinities ?? []).map((a) => ({ ...a, text: explainAffinity(level, a.id, a.vars) })),
      conditions: e.criteria.map((k) => ({ id: k.id, text: k.description, met: k.met, proof: proofOf(k), check: k.check ?? null, owner: k.owner })),
    }; }),
    battles: w.battles.filter((b, i) => b.review === "pending" || i >= w.battles.length - 30).map((b) => ({
      id: b.id, quest: b.enemyId, confirmed: b.review === "kept" && keptVictory(b), tactic: b.tactic, synergy: b.synergy, pairing: b.pairing, outcome: b.verdict.outcome, review: b.review, awaitingYou: b.awaitingYou ?? [], hasAlternate: !!b.alternate, pages: b.review === "pending" ? b.pages ?? [] : [], asked: b.review === "pending" ? b.notes ?? [] : [], round: b.round ?? 1, formation: b.formation ?? "relay",
      party: b.party.map((p) => p.characterId), xp: b.xpAwarded, at: b.at, notes: b.verdict.notes, judgedBy: b.verdict.judgedBy,
      handoff: b.review === "pending" && b.handoff ? {
        team: b.handoff.team,
        turns: b.handoff.turns.map((t) => ({ hero: t.hero, state: t.state, revision: t.revision.slice(0, 8), files: t.files })),
        passing: b.handoff.passing, failing: b.handoff.failing, lessons: b.proposed?.lessons.length ?? 0,
      } : undefined,
      promotions: b.promotions, curses: b.curses,
    })),
    council: council.accuracy(),
    asks: new AskBook(store.chronicleDir).waiting().filter((a) => !stopped.some((r) => r.quest === a.quest)).map((a) => ({ ...a, needWords: NEED_WORDS[a.need],
      helpers: w.party.filter((c) => c.id !== a.hero && canUse(c, a.need)).map((c) => ({ id: c.id, name: c.name })) })),
    lore: store.lore().split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)).slice(-12),
    overdrive: overdriveOf(w),
    practice: isPractice(w),
    practiceHeroes: PRACTICE_HEROES,
    practiceSpecialists: PRACTICE_SPECIALISTS,
    relics: w.relics ?? [],
    inventory: gearCatalog(w).map((g) => ({ ...g, text: explainGear(knowledgeOf(w.settings), g.slot, g.name, { plain: g.plain, tech: g.tech, id: g.id }) })),
    wizardsVoice: wizardsVoice(w)?.name ?? null,
    sharing: { open: sharingOpen(), online: sharingOpen() && shelfCopy().online },
    spells: spellShelf(store.root).map((s, _i, shelf) => libraryCard(w, s, shelf)),
    knowledge: knowledgeOf(w.settings),
    knowledgeBanner: knowledgeBanner(knowledgeOf(w.settings)),
    checkpoints: new CheckpointBook(store.chronicleDir).waiting().filter((c) => !stopped.some((r) => r.id === c.battle)),
    worldMap: (() => { const m = syncWorldMap(store.root, w); return { current: m.current, unlocked: m.unlocked.length, pending: m.pendingUnlocks.length }; })(),
    combos: eligibleCombos(w.party).map((m) => ({ id: m.combo.id, name: m.combo.name, first: m.first.id, second: m.second.id, cross: m.cross,
      text: explainCombo(knowledgeOf(w.settings), m.combo.id, { a: m.first.name, b: m.second.name, cross: m.cross }) })),
    customArt: catalogForClient(store.root),
    forgeKeys: { openai: !!process.env.OPENAI_API_KEY, gemini: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY) },
    forgeFreeKey: !!cloudflareKeys(process.env),
    forgeOnline: (() => {
      const packed = localFreeList();
      const prefs = loadPrefs(store.root, packed.cloudflareDailyCapMax);
      return {
        ...prefs,
        cloudflareCapMax: packed.cloudflareDailyCapMax,
        cloudflareUsed: cloudflareUsedToday(),
        always: loadConsent(store.root).always,
        hasCloudflareKey: !!cloudflareKeys(process.env),
      };
    })(),
    forgeHelper: artHelper(w)?.name ?? null,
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
  const gallery = artwork(WEB, configDir());
  const store = new Store(projectDir);
  const tavern = consultations(projectDir, store);
  const chains = expeditions(projectDir, store);
  /** Signing in to GitHub, one at a time. The page asks how it goes. */
  let signing: ReturnType<typeof signIn> | undefined;
  /** What GitHub's checks said last. Followed for a while after an upload, because they take minutes. */
  let checks: Checks | undefined, following: ReturnType<typeof setTimeout> | undefined;
  const look = async (url: string): Promise<Checks> => { checks = await lookAtChecks(projectDir, url); return checks; };
  const follow = (url: string, tries = 30): void => {
    clearTimeout(following);
    if (tries < 1) return;
    following = setTimeout(() => {
      look(url).then((c) => {
        if (c.state === "failed") store.event({ type: "checks", failed: c.failed.length });
        // GitHub needs a moment to start them, so "none" is asked again a few times.
        else if (c.state === "running" || (c.state === "none" && tries > 27)) follow(url, tries - 1);
      }).catch(() => follow(url, tries - 1));
    }, 60_000);
    following.unref();
  };
  const homeUrl = (): string => {
    const home = settings(store.load()).home;
    if (home?.on !== "github" || !home.url) throw new Error("This project has no home on GitHub that the game made.");
    return home.url;
  };
  const council = new Council(store.chronicleDir);
  const token = randomBytes(16).toString("hex");
  let fighting: string | null = null; // one battle at a time from the browser
  let match: MatchState | null = null; // the match on the Sparring Ground, or the last one fought there
  let sparring = false;
  let matchTrouble: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  /** Changes to the world run one after another, so two clicks can't overwrite each other. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const p = queue.then(fn); queue = p.catch(() => undefined); return p; };
  // Only this session's own job can absorb a live change on its final save.
  const liveChange = <T>(fn: () => Promise<T>) => serial(() => fighting || sparring ? fn() : editProject(store.root, fn));
  const change = <T>(fn: (w: World) => Promise<T>): Promise<T> => serial(async () => {
    if (fighting) throw new Error("A battle is under way. Its results are saved when it ends; try again then.");
    return editProject(store.root, async () => {
      const w = store.load();
      const out = await fn(w);
      store.save(w);
      return out;
    });
  });
  // Only the launch joins the click queue. Keep the project until the
  // background job has finished saving, even if its browser closes.
  type Launch = { finished: Promise<void>; reply: Record<string, unknown> };
  const launch = (questId: string | undefined, start: () => Promise<Launch>) => serial(async () => {
    if (fighting) throw new Error(questId ? "A battle is already under way." : "A battle is under way. The Sparring Ground opens again when it ends.");
    if (sparring) throw new Error(questId ? "A match is on at the Sparring Ground. Let it finish first." : "A match is already on.");
    const release = claimProject(store.root, questId);
    try {
      const { finished, reply } = await start();
      void finished.finally(release).catch((e: unknown) => {
        console.error(e instanceof Error ? e.message : String(e));
      });
      return reply;
    } catch (e) { release(); throw e; }
  });

  const pane = startPaneFeed(store, () => fighting);
  /** Art shown in the forge since the game started, so SAVE keeps the very piece you picked. */
  const forged = new Map<string, CustomArt>();
  const keepArt = (art: CustomArt) => {
    // A fresh key each time: two tabs can forge the same name and get different pictures.
    const preview = randomBytes(8).toString("hex");
    (art as CustomArt & { preview: string }).preview = preview;
    forged.set(preview, art);
    if (forged.size > 60) forged.delete(forged.keys().next().value!);
  };
  /** The free online picture being painted, one at a time. A volunteer service can take minutes, so the page asks how it goes. */
  let painting: {
    id: string; kind: "hero" | "enemy"; description: string; name?: string; note: string; stop: AbortController; result?: FreeResult;
    ask?: ConsentAsk; decide?: (choice: ConsentChoice) => void;
  } | undefined;
  const remember = (p: ForgePreview): ForgePreview => { p.takes.forEach(keepArt); return p; };
  /** What the Sparring Ground shows. Kept out of the big state, so no other screen pays for it. */
  function ground(): Record<string, unknown> {
    const w = store.load();
    const past = pastMatches(store);
    return {
      busy: sparring, match, trouble: matchTrouble,
      quests: sparQuests().map(({ practice, description: _told, ...q }) => ({ ...q, says: practice.says })),
      heroes: [...w.party, ...(w.party.some((c) => c.id === PELL.id) ? [] : [PELL])].map((c) => {
        const why = cantSpar(w, c);
        return {
          id: c.id, name: c.name, job: c.job, specialty: c.specialty, tier: c.tier, adapter: c.adapter, look: c.look ?? {}, status: c.status, company: COMPANY[vendor(c)] ?? c.adapter,
          practice: c.adapter === "mock", perUse: c.adapterConfig?.billing === "api", mp: c.mp ? c.mp.current : null, why,
        };
      }),
      spells: spellShelf(store.root).filter((s) => s.open).map((s) => ({ id: s.id, title: s.title, titleJa: s.titleJa, tally: spellTally(past, s) })),
      past: past.slice(-8).reverse(),
    };
  }

  async function command(b: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (["knowledge", "reinforce", "evolve", "healBoss", "enrage"].includes(String(b.cmd))) {
      return liveChange(() => dispatch(b));
    }
    return dispatch(b);
  }

  async function dispatch(b: Record<string, unknown>): Promise<Record<string, unknown>> {
    const id = String(b.id ?? "");
    const quest = (w: World) => { const q = w.enemies.find((e) => e.id === id); if (!q) throw new Error("No such quest."); return q; };
    switch (b.cmd) {
      // Answering a waiting hero never touches the world file, so it works while a battle runs.
      case "checkpoint": {
        const book = new CheckpointBook(store.chronicleDir);
        const cp = book.get(id);
        if (cp && visibleRecoveries(store, store.load()).some((r) => r.id === cp.battle)) throw new Error("That battle was interrupted.");
        const decision = String(b.decision ?? "continue") as BattleCommand;
        book.decide(id, decision, { to: b.to ? String(b.to) : undefined, files: Array.isArray(b.files) ? b.files.map(String) : undefined });
        return { message: `Save-point command: ${decision}.` };
      }
      case "decide": {
        const book = new AskBook(store.chronicleDir);
        const a = book.get(id);
        if (!a) throw new Error("No such question.");
        if (visibleRecoveries(store, store.load()).some((r) => r.quest === a.quest)) throw new Error("That battle was interrupted.");
        const decision = String(b.decision);
        if (decision !== "allow" && decision !== "deny" && decision !== "handoff") throw new Error("Answer allow, deny or handoff.");
        if (decision === "handoff") {
          const to = store.load().party.find((c) => c.id === String(b.to ?? ""));
          if (!to || !canUse(to, a.need)) throw new Error("That hero isn't allowed to do it either.");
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
      case "vault": return serial(async () => ({ view: await vaultView(store.load(), id, projectDir, b.other === true) }));
      case "reviewGoal": return { view: await change(w => reviewGoal(w, id, projectDir, b.other === true, b.key, b.goal, b.answer)) };
      case "reviewPreview": return change(w => previewAssessment(w, store, id, projectDir, b.other === true, b.key));
      case "reassess": return { view: await change(w => reassess(w, store, id, projectDir, b.other === true, b.key, b.ticket)) };
      case "recheck": return { view: await change(w => recheckBattle(w, store, id, projectDir, b.other === true, b.key)) };
      case "keep": {
        try { return { message: await change((w) => keepBattle(w, store, id, projectDir, b.other === true, typeof b.agreed === "number" ? b.agreed : undefined,
          { key: b.key, partial: b.partial === true })) }; }
        catch (e) { if (e instanceof MassLoss) return { message: e.message, losses: e.losses }; throw e; }
      }
      case "undo": return { message: await change((w) => undoBattle(w, store, id, projectDir, council, b.why ? String(b.why).slice(0, 300) : undefined)) };
      case "approve": return change(async (w) => {
        const q = quest(w);
        requirePlan(w, q, b.expectedPlan);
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
      case "advisors": return tavern.roster(store.load(), b);
      case "proposeQuests": return chains.propose(store.load(), b);
      case "replyForm": return replyForm(store, id, String(b.token ?? ""));
      case "previewReturn": return previewReturn(store, id, b.raw);
      case "listReturns": return listReturns(store, id);
      case "openReturn": return openReturn(store, id, b.key);
      case "receiveReturn":
      case "decideReturn": return serial(async () => {
        if (fighting || sparring) throw new Error("Finish the current battle or match first.");
        return b.cmd === "receiveReturn" ? receiveReturn(store, id, b.raw, b.key) : decideReturn(store, id, b);
      });
      case "previewHandoff": return previewHandoff(store, id, b.share);
      case "handoffLines": return { lines: handoffLines(store, id) };
      case "saveHandoff": return serial(async () => {
        if (fighting || sparring) throw new Error("Finish the current battle or match first.");
        return saveHandoff(store, id, b.share, b.token);
      });
      case "reviewQuests": return chains.review(store.load(), b);
      case "approveChain": return serial(async () => {
        if (fighting || sparring) throw new Error("Finish the current battle or match first.");
        return editProject(store.root, () => chains.approve(store.load(), b));
      });
      case "consultPreview": return tavern.review(store.load(), b);
      case "consultSend": return change(async w => {
        if (sparring) throw new Error("A match is already on.");
        return tavern.send(w, b.ticket);
      });
      case "notebook": {
        const world = store.load();
        return notebook(projectDir, world, b, playLanguage(world));
      }
      case "request": return change(async (w) => {
        if (b.plan) {
          // Recheck the revision after claiming the writer, before asking the Clerk.
          const plan = b.plan as Record<string, unknown>;
          notebook(projectDir, w, { ...plan, action: "draft" }, playLanguage(w));
          if (typeof b.text !== "string" || b.text.length > 4000) throw new Error("The draft is too long. Unpin a few notes first.");
        }
        const text = String(b.text ?? "").trim().slice(0, 4000);
        if (!text) throw new Error("Tell the Clerk what you want first.");
        const r = await request(w, store, council, text, projectDir);
        return { message: `Written by ${r.by}.`, quest: r.quest.id, dropped: r.dropped.length };
      });
      case "questLinks": return change(async (w) => {
        if (!Array.isArray(b.requires) || !Array.isArray(b.expected)) throw new Error("The quest queue changed. Reopen it and try again.");
        setPrerequisites(w, quest(w), b.requires, b.expected);
        return {};
      });
      case "teamPlan": return change(async (w) => {
        const q = quest(w);
        requirePlan(w, q, b.expectedPlan);
        const choices = Array.isArray(b.owners) ? b.owners : [];
        const links = Array.isArray(b.after) ? b.after : [];
        if (choices.length !== q.criteria.length || links.length !== (q.parts?.length ?? 0) ||
            choices.some((c, i) => c?.condition !== q.criteria[i].id || typeof c.owner !== "string") ||
            links.some((l, i) => l?.id !== q.parts?.[i].id || !Array.isArray(l.after) || l.after.length > MAX_SIEGE_PARTS))
          throw new Error("The plan changed. Reopen the War Room.");
        planTeam(w, q, choices, q.parts?.map((p, i) => ({ ...p, after: links[i].after })));
        return { ok: true };
      });
      case "plan": return change(async (w) => {
        const q = quest(w);
        requirePlan(w, q, b.expectedPlan);
        const r = await warRoom(w, store, q, projectDir, undefined, council);
        return { message: r.verdict, ...r };
      });
      case "suggest": return serial(async () => {
        const w = store.load();
        const target = quest(w);
        const plan = recommendParty(w, target, 3, council);
        const blocked = battleBlocked(w, target);
        const pairAdvice = blocked ? undefined : recommendPair(w, target);
        const recruitAdvice = !blocked && !pairAdvice ? recommendRecruits(w, target) : undefined;
        // Suggestions only append to the Council log. Never save a second snapshot here.
        return { pairAdvice, recruitAdvice, members: plan.members, warnings: plan.warnings, councilSure: plan.leadDecision?.seat !== "you" };
      });
      case "check": return serial(async () => {
        const w = store.load();
        const picks = (Array.isArray(b.picks) ? b.picks : []) as Array<{ id: string; role: Role }>;
        return { warnings: checkParty(w, quest(w), picks) };
      });
      case "recoveryInfo": {
        const r = visibleRecoveries(store, store.load()).find((r) => r.quest === id && r.id === b.battle);
        if (!r) throw new Error("That interrupted battle is no longer current.");
        return inspectRecovery(store, r);
      }
      case "dismissRecovery": return change(async (w) => {
        if (b.confirm !== true || (b.action !== "aside" && b.action !== "discard")) throw new Error("Confirm this recovery decision.");
        await dismissRecovery(store, w, id, String(b.battle ?? ""), b.action === "discard");
        return {};
      });
      case "pageNotes": case "battle": return launch(id, async () => {
        const ids = (Array.isArray(b.party) ? b.party : []).map(String).filter(Boolean).slice(0, 8);
        const w = store.load();
        const q = quest(w);
        const tactic = learnedTactic(w, b.tactic);
        const synergy = selectSynergy(w, b.synergy, b.party, b.formation,
          !!tactic || !!b.overdrive || b.cmd !== "battle" || b.recover !== undefined);
        if (tactic && (b.cmd !== "battle" || b.recover !== undefined)) throw new Error("Choose a tactic for a new battle.");
        const recovery = requireRecovery(w, id, typeof b.recover === "string" ? b.recover : undefined);
        if (b.recover !== undefined && (!recovery || b.cmd !== "battle" || b.confirm !== true ||
            ids.length !== (recovery.siege?.party.length ?? 1) || (b.formation && b.formation !== recovery.kind) ||
            b.overdrive || b.returnOnce)) throw new Error("Confirm this recovery decision.");
        if (recovery) await resumeSource(store, q, recovery);
        if (q.questions?.length) throw new Error("A Sphinx blocks the road: answer its questions first.");
        if (q.approved === false) throw new Error("Approve its victory conditions first.");
        if (store.isPaused()) throw new Error("The guild is paused. No battle can start until fcrpg resume.");
        if (b.cmd === "battle" && !recovery) requirePlan(w, q, b.expectedPlan);
        // Notes on a page's picture send the waiting result back to the heroes who made it.
        const sent = b.cmd === "pageNotes" ? w.battles.find((x) => x.id === b.battle && x.enemyId === q.id && x.review === "pending") : undefined;
        if (b.cmd === "pageNotes" && !sent) throw new Error("That result no longer waits at the Treasure Vault.");
        const again = sent ? { battle: sent.id, notes: readNotes(join(store.root, "pages"), sent.pages, b.notes) } : undefined;
        if (sent) ids.push(...(sent.contributors ?? sent.party.map((p) => p.characterId)).filter((x) => w.party.some((c) => c.id === x)));
        const blocked = sent ? null : battleBlocked(w, q);
        if (blocked) throw new Error(blocked);
        await prerequisiteContext(w, q, projectDir);
        const partyIds = ids.length ? ids : recommendParty(w, q, Math.max(3, Math.min(q.parts?.length ?? 0, MAX_SIEGE_PARTS)), council).members.filter((m) => m.role !== "judge").map((m) => m.id);
        const fighters = partyIds.map((pid) => w.party.find((c) => c.id === pid)).filter((c): c is NonNullable<typeof c> => !!c);
        if (fighters.length !== partyIds.length) throw new Error("A selected hero is no longer in this guild. Choose your party again.");
        const notReady = await preflightParty(recoveryWorkers(recovery, fighters), { projectDir });
        if (notReady) throw new Error(notReady);
        const suggested = lastLeadSuggestion(council.decisions(), id);
        if (!recovery && ids.length && suggested && suggested !== ids[0]) { recordChoice(w, questTypeOf(quest(w)), ids[0], suggested); store.save(w); }
        // The battle runs on; its progress arrives over the event stream.
        // A quest split into parts is fought as a Siege unless the player picked another formation.
        const formation: Formation | undefined = recovery ? (recovery.siege ? "siege" : "relay") : again ? undefined : b.formation === "pincer" || b.formation === "siege" || b.formation === "relay" ? b.formation
          : (q.parts?.length ?? 0) >= 2 ? "siege" : undefined;
        const interactive = b.interactive === true || settings(w).checkpoints === true || settings(w).playStyle === "tactician";
        fighting = id;
        const finished = battle({ world: w, store, enemyId: id, partyIds, tactic, synergy, judge: { kind: "auto" }, cwd: projectDir, council, debrief: true, formation, recover: recovery?.id, returnOnce: b.returnOnce === true, interactive, overdrive: !!b.overdrive, checkpointTimeoutMs: 180_000, again })
          .then(() => {
            // A knowledge switch or a GitHub home finished during the fight writes the guild file; keep those when the battle saves.
            const latest = store.load();
            if (latest.settings?.knowledge) settings(w).knowledge = latest.settings.knowledge;
            if (latest.settings?.home) settings(w).home = latest.settings.home;
            const live = w.enemies.find((e) => e.id === id);
            const stored = latest.enemies.find((e) => e.id === id);
            if (live && stored) absorbPhase(live, stored);
            store.save(w);
          })
          .catch((e: unknown) => store.event({ type: "say", text: `✖ ${e instanceof Error ? e.message : String(e)}` }))
          .finally(() => { fighting = null; store.event({ type: "idle" }); });
        return { finished, reply: { message: "The party sets out.", party: partyIds } };
      });
      case "spar": return launch(undefined, async () => {
        if (store.isPaused()) throw new Error("The guild is paused. No match can start until fcrpg resume.");
        const pick: MatchPick = { quest: String(b.quest ?? ""), heroes: (Array.isArray(b.heroes) ? b.heroes : []).map(String).slice(0, 3), spell: spellIn(b.spell), against: spellIn(b.against) };
        const plan = planMatch(store.load(), store.root, pick);
        // The player pressed start on a number of AI runs. If that number changed meanwhile, ask again instead.
        if (plan.aiRuns !== Number(b.aiRuns ?? 0)) throw new Error("This match takes a different number of AI runs than the screen said. Look again, then start it.");
        sparring = true;
        match = null; matchTrouble = null;
        try { await readyMatch(store, plan, projectDir); } catch (e) { sparring = false; throw e; }
        const finished = runMatch({ store, plan, onState: (s) => { match = s; } })
          .then(({ costs }) => serial(async () => { const w = store.load(); payFor(w, costs); store.save(w); }))
          .catch((e: unknown) => { match = null; matchTrouble = e instanceof Error ? e.message : String(e); })
          .finally(() => { sparring = false; });
        return { finished, reply: { message: "The match begins." } };
      });
      case "recruitPracticeSpecialist": return change(async (w) => {
        const c = recruitPracticeSpecialist(w, b.id);
        return { message: `${c.name} joins the guild!`, id: c.id };
      });
      case "recruit": return change(async (w) => {
        const choice = await tavernRecruit(String(b.provider ?? b.adapter ?? ""), { projectDir });
        const c = recruit(w, String(b.name ?? ""), choice.adapter, String(b.job ?? "") as JobLine,
          { ...choice, look: { race: String(b.race ?? "human"), build: b.build === "masculine" ? "masculine" : "feminine" } });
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
        const choice = await tavernRecruit(String(b.provider ?? b.adapter ?? ""), { projectDir });
        const c = importHero(w, file, choice.adapter);
        Object.assign(c, choice);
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
        const plan = proposeStarterParty(isPractice(w) ? [] : cards);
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
        // One reading of the shelf answers for the whole page, so the page never has to add to it from an earlier one.
        const shelf = spellShelf(store.root), s = findSpell(store.root, String(b.spell ?? ""), shelf);
        return { spell: { ...libraryCard(store.load(), s, shelf), body: s.body }, hash: spellHash(s), stamp: spellStamp(s), notes: s.builtIn ? [] : spellNotes(s), message: s.title };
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
        const what: WizardAsk = { wish: String(a.wish ?? ""), talk, from: a.from ? String(a.from) : undefined, fresh: a.fresh === true, language: playLanguage(w),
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
        const s = b.edit ? editSpell(store.root, String(b.edit), draftOf(b.draft), b.stamp ? String(b.stamp) : undefined) : makeSpell(store.root, draftOf(b.draft), b.from ? String(b.from) : undefined);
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
      case "reportSpell": {
        if (!sharingOpen()) throw new Error("Sharing isn't open yet.");
        return { url: reportLink(findSpell(store.root, String(b.spell ?? ""))), message: "" };
      }
      case "shareSpell": {
        const s = findSpell(store.root, String(b.spell ?? ""));
        return { code: encodeSpell(s), message: "Share code ready." };
      }
      case "removeSpell": return change(async (w) => {
        const s = removeSpell(store.root, w, String(b.spell ?? ""), String(b.stamp ?? ""));
        return { message: `${s.title} left the shelf.` };
      });
      case "forgePreview": {
        const kind = b.kind === "enemy" ? "enemy" : "hero";
        const opts = { mode: b.mode ? String(b.mode) : undefined, name: b.name ? String(b.name).slice(0, 40) : undefined };
        const description = String(b.description ?? "").slice(0, 600);
        // Asking a hero spends its mana, so that one runs as a change to the world.
        const preview = opts.mode === "guided"
          ? await change((w) => previewForge(kind, description, { ...opts, guide: artGuide(w, store) }))
          : await previewForge(kind, description, opts);
        return { preview: remember(preview), message: preview.message };
      }
      case "freePaint": {
        painting?.stop.abort();
        painting?.decide?.("cancel");
        const description = String(b.description ?? "").trim().slice(0, 600);
        if (!description) throw new Error("Describe it first.");
        const prefs = loadPrefs(store.root, localFreeList().cloudflareDailyCapMax);
        if (!prefs.online) throw new Error("Free online painters are off. Turn them on in Settings. The game's own art is the default.");
        const job: NonNullable<typeof painting> = {
          id: randomBytes(8).toString("hex"), kind: b.kind === "enemy" ? "enemy" : "hero", description,
          name: b.name ? String(b.name).slice(0, 40) : undefined, note: "", stop: new AbortController(),
        };
        painting = job;
        void paintFree(job.kind, description, {
          root: store.root, signal: job.stop.signal, say: (text) => { job.note = text; },
          askConsent: (ask) => new Promise((resolve) => {
            job.ask = ask;
            job.decide = (choice) => { job.ask = undefined; job.decide = undefined; resolve(choice); };
          }),
        }).then((r) => { job.result = r; job.ask = undefined; });
        return { job: job.id };
      }
      case "freeConsent": {
        if (!painting || painting.id !== b.job || !painting.decide) throw new Error("That request is gone. Forge it again.");
        const choice = b.choice === "always" || b.choice === "once" || b.choice === "cancel" ? b.choice : undefined;
        if (!choice) throw new Error("Choose once, always for this service, or cancel.");
        painting.decide(choice);
        return { message: choice === "cancel" ? "Stopped. Nothing was sent." : "Sending." };
      }
      case "freeStatus": {
        if (!painting || painting.id !== b.job) return { done: true, gone: true };
        if (painting.ask) return { done: false, needConsent: painting.ask, message: painting.note };
        const r = painting.result;
        if (!r) return { done: false, message: painting.note };
        // Services send JPEG or WebP. The browser already reads those, so it turns the picture into a PNG for the converter.
        if (r.picture) return { done: true, message: r.message, picture: `data:${r.picture.mime};base64,${r.picture.bytes.toString("base64")}` };
        const { kind, description, name } = painting;
        painting = undefined;
        return { done: true, message: r.message, preview: remember(previewPicture(kind, description, undefined, r.message, { name })) };
      }
      case "freeFinish": {
        if (!painting?.result?.service || painting.id !== b.job) throw new Error("That picture is gone. Forge it again.");
        const { kind, description, name, result } = painting;
        painting = undefined;
        const preview = previewPicture(kind, description, Buffer.from(String(b.png ?? ""), "base64"), FREE_NAMES[result.service!], { name });
        return { preview: remember(preview), message: preview.fallback ? preview.message : result.message };
      }
      case "freeStop": {
        painting?.stop.abort();
        painting?.decide?.("cancel");
        painting = undefined;
        return { message: "Stopped." };
      }
      case "freeKey": {
        if (b.remove === true) {
          clearSecret(store, CLOUDFLARE_KEY);
          return { message: "Cloudflare account removed from this computer." };
        }
        const key = `${String(b.account ?? "").trim()}:${String(b.token ?? "").trim()}`;
        if (!cloudflareKeys({ [CLOUDFLARE_KEY]: key })) throw new Error("That doesn't look right. The account ID has 32 letters and digits. Copy both values from Cloudflare's Workers AI page.");
        saveSecret(store, CLOUDFLARE_KEY, key);
        return { message: "Saved on this computer only. It is not shown again." };
      }
      case "freePrefs": {
        const packed = localFreeList();
        const patch: { online?: boolean; cloudflare?: boolean; horde?: boolean; cloudflareCap?: number } = {};
        if (b.online === true || b.online === false) patch.online = b.online;
        if (b.cloudflare === true || b.cloudflare === false) patch.cloudflare = b.cloudflare;
        if (b.horde === true || b.horde === false) patch.horde = b.horde;
        if (b.cloudflareCap !== undefined) patch.cloudflareCap = Number(b.cloudflareCap);
        const prefs = savePrefs(store.root, patch, packed.cloudflareDailyCapMax, b.askAgain === "cloudflare" || b.askAgain === "horde" ? b.askAgain : undefined);
        return { message: "Saved.", prefs: { ...prefs, cloudflareCapMax: packed.cloudflareDailyCapMax, cloudflareUsed: cloudflareUsedToday() } };
      }
      case "forgeShelf": {
        const w = store.load();
        const out = shelf(b.kind === "enemy" ? "enemy" : "hero", Number(b.page ?? 0), playLanguage(w));
        for (const art of out.arts) keepArt(art);
        return { ...out };
      }
      case "forgeSave": return change(async (w) => {
        // Save exactly what was on screen. Making it again would give different art, and pay twice for a painted one.
        const seen = b.id ? forged.get(String(b.id)) : undefined;
        if (b.id && !seen) throw new Error("That preview is gone. Forge it again, then save it.");
        if (seen) {
          installArt(store.root, seen, w);
          applyCustomArt(w, store.root);
          return { message: `${seen.name} is in the guild.`, id: seen.id, art: seen };
        }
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
        const rough = styleNote(art);
        return { art, message: rough ? `${art.name} is ready to preview, but it may look out of place: ${rough}.` : `${art.name} is ready to preview.` };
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
      case "pane": {
        await setPane(b.on === true);
        pane.tick();
        return { message: b.on === true ? "The guild pane is in Claude Code." : "The guild pane is gone from Claude Code." };
      }
      case "homeStatus": return { ...await homeStatus(projectDir) };
      case "homeHere": return change(async (w) => { settings(w).home = { on: "here" }; return { message: "Your project stays on this computer. You can change that in Settings." }; });
      case "homeSignIn": {
        signing?.stop();
        signing = signIn(projectDir);
        return {};
      }
      case "homeSignInStatus": return { ...(signing?.state ?? { done: true }) };
      case "homeSignInStop": { signing?.stop(); signing = undefined; return {}; }
      // An upload can take a while, so the rest of the game doesn't wait for it.
      case "homeMake": {
        if (isPractice(store.load())) throw new Error("A practice guild stays on this computer.");
        const r = await makeHome(projectDir, String(b.name ?? ""), b.looked === true);
        if (r.state === "made") await liveChange(async () => {
          const w = store.load();
          settings(w).home = { on: "github", url: r.url };
          store.save(w);
        });
        if (r.state === "made" && r.url) follow(r.url);
        return { ...r };
      }
      case "homeSend": {
        if (isPractice(store.load())) throw new Error("A practice guild stays on this computer.");
        const url = homeUrl(), r = await sendHome(projectDir, url, b.looked === true);
        if (r.state === "sent") { checks = undefined; follow(url); }
        return { ...r };
      }
      case "homeChecks": {
        const c = await look(homeUrl()), w = store.load();
        const by = c.state === "failed" && c.commit ? await whoseWork(w, projectDir, c.commit) : undefined;
        return { state: c.state, passed: c.passed, running: c.running,
          failed: c.failed.map((f) => ({ id: f.id, name: f.name, url: f.url, quest: w.enemies.some((e) => e.id === checkQuestId(f.id)) ? checkQuestId(f.id) : null })),
          hero: by ? { id: by.hero.id, name: by.hero.name, quest: by.quest } : null };
      }
      case "checkSendBack": {
        const failure = await readFailure(projectDir, homeUrl(), Number(b.id));
        return change(async (w) => {
          const by = await whoseWork(w, projectDir, failure.commit), q = await sendBack(w, failure, by?.hero);
          store.log({ type: "check-sent-back", quest: q.id, hero: by?.hero.id });
          return { message: "It's on the Quest Board. Nothing starts until you approve it.", quest: q.id };
        });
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
    const send = (code: number, type: string, data: string | Buffer, cache = "no-store") => {
      res.writeHead(code, { "content-type": type, "cache-control": cache, "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'" });
      res.end(data);
    };
    // The game's own files: the browser keeps them and asks each time whether they changed, so an update still shows at once.
    const sendFile = (file: string, packed = false, info?: import("node:fs").Stats) => {
      const storage = packed ? file + ".gz" : file;
      const st = info ?? statSync(storage), ext = extname(file);
      // Only public game scripts and styles. Never compress project data or the keyed page.
      const compressible = (packed || st.size >= 4096) && [".css", ".js", ".cjs"].includes(ext);
      if (compressible) res.setHeader("vary", "Accept-Encoding");
      // Opt in for an explicit full-quality gzip offer. Other clients keep the original bytes.
      const gzip = compressible && req.headers["accept-encoding"]?.split(",").some(
        (item) => /^gzip(?:\s*;\s*q\s*=\s*1(?:\.0{0,3})?)?$/i.test(item.trim()),
      );
      const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}${gzip ? "-gz" : ""}"`;
      res.setHeader("etag", tag);
      if (req.headers["if-none-match"] === tag) { res.writeHead(304, { "cache-control": "no-cache" }); res.end(); return; }
      let data: Buffer = readFileSync(storage);
      if (packed && !gzip) data = gunzipSync(data);
      if (!packed && gzip) data = gzipSync(data, { level: 1 });
      if (gzip) res.setHeader("content-encoding", "gzip");
      send(200, TYPES[ext] ?? "application/octet-stream", data, "no-cache");
    };
    const authed = url.searchParams.get("t") === token || req.headers["x-fcrpg-token"] === token;
    try {
      if (url.pathname === "/favicon.ico") { res.writeHead(204); res.end(); return; }
      // Art, styles and scripts carry no project data. The page and the API need the key.
      if (url.pathname in ASSETS) return sendFile(ASSETS[url.pathname]);
      // Community card art that ships with the game (backgrounds and frames; see docs/ART_GUIDE.md).
      if (url.pathname.startsWith("/cards/")) {
        const file = normalize(join(CARDS, url.pathname.slice(7)));
        if (!file.startsWith(CARDS) || !existsSync(file)) return send(404, "text/plain", "Not found");
        return sendFile(file);
      }
      if (url.pathname.startsWith("/web/")) {
        const image = gallery.image(url.pathname);
        if (image) {
          const tag = '"' + packDigest + '-' + basename(url.pathname) + '"';
          res.setHeader("etag", tag);
          if (req.headers["if-none-match"] === tag) return send(304, "image/webp", "", "no-cache");
          return send(200, "image/webp", image, "no-cache");
        }
        const fonts = url.pathname.startsWith("/web/fonts/");
        const folder = fonts ? FONTS : WEB;
        const file = normalize(join(folder, url.pathname.slice(fonts ? "/web/fonts/".length : "/web/".length)));
        if (file.startsWith(folder + sep) && !file.endsWith(".gz")) {
          const plain = statSync(file, { throwIfNoEntry: false });
          if (plain?.isFile()) return sendFile(file, false, plain);
          if (/\.(js|css)$/.test(file)) {
            const packed = statSync(file + ".gz", { throwIfNoEntry: false });
            if (packed?.isFile()) return sendFile(file, true, packed);
          }
        }
        return send(404, "text/plain", "Not found");
      }
      if (!authed) return send(403, "text/plain", "Open the link printed by `fcrpg play` (it carries a one-time key).");
      if (url.pathname === "/") {
        const page = readFileSync(join(WEB, "index.html"), "utf8");
        return send(200, TYPES[".html"], gallery.enabled ? page :
          page.replace("<head>", '<head><meta name="fcrpg-art" content="classic">'));
      }
      if (url.pathname === "/api/art-pack") {
        if (req.method === "GET") return send(200, "application/json", JSON.stringify(gallery.status()));
        if (req.method !== "POST") return send(405, "application/json", '{"ok":false}');
        if (req.headers["x-fcrpg-token"] !== token || req.headers["content-type"]?.split(";")[0] !== "application/json") {
          return send(403, "application/json", '{"ok":false}');
        }
        // Only this route accepts the larger art payload. Card limits stay unchanged.
        const limit = Math.ceil(packBytes / 3) * 4 + 128;
        const length = Number(req.headers["content-length"]);
        if (!Number.isSafeInteger(length) || length < 1 || length > limit) {
          return send(413, "application/json", '{"ok":false}');
        }
        let ok = false;
        try {
          const parts: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > limit) return send(413, "application/json", '{"ok":false}');
            parts.push(chunk);
          }
          ok = gallery.change(JSON.parse(Buffer.concat(parts).toString("utf8")));
        } catch { /* Keep paths and operating system errors out of player messages. */ }
        return send(ok ? 200 : 400, "application/json", JSON.stringify({ ok, ...gallery.status() }));
      }
      // A player's own card art, from .fcrpg/art/ (needs the key, like everything about the guild).
      if (url.pathname.startsWith("/api/art/")) {
        const dir = join(store.root, "art"), file = normalize(join(dir, url.pathname.slice(9)));
        if (!file.startsWith(dir) || !existsSync(file)) return send(404, "text/plain", "Not found");
        return send(200, TYPES[extname(file)] ?? "application/octet-stream", readFileSync(file));
      }
      // Pictures of the web pages a battle made, while they wait at the Treasure Vault.
      if (url.pathname.startsWith("/api/pages/")) {
        const name = url.pathname.slice(11), file = join(store.root, "pages", name);
        if (!/^[\w-]+\.jpg$/.test(name) || !existsSync(file)) return send(404, "text/plain", "Not found");
        return send(200, TYPES[".jpg"], readFileSync(file));
      }
      if (url.pathname === "/api/pane" && req.method === "GET") return send(200, "application/json", JSON.stringify({ installed: paneInstalled() }));
      // Closing the desktop app only needs the live job and project lock, not a world snapshot or Git checks.
      if (url.pathname === "/api/busy") {
        if (req.method !== "GET") return send(405, "application/json", '{"ok":false}');
        const busy = fighting !== null || sparring || activeBattle(store.root) !== null;
        return send(200, "application/json", JSON.stringify({ busy }));
      }
      if (url.pathname === "/api/state") {
        const w = store.load();
        const queue = url.searchParams.has("queue") ? await questQueue(w, store, !!fighting || sparring) : undefined;
        const state = snapshot(store, council, { queue, fighting: fighting ?? activeBattle(store.root), sparring, failedChecks: checks?.state === "failed" ? checks.failed.map((f) => checkQuestId(f.id)) : [] }, isTrusted(projectDir) ? [] : await gitSetup(projectDir).catch(() => []), w);
        if (state.practice && state.settings.language === "ja") {
          for (const q of state.quests) {
            const originalName = q.name;
            translatePracticePoster(q);
            if (q.name === originalName) continue;
            const row = queue?.rows.find((r) => r.id === q.id);
            if (row) row.name = q.name;
          }
        }
        res.setHeader("content-language", state.settings.language);
        return send(200, "application/json", JSON.stringify(state));
      }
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
      if (url.pathname === "/api/spar") return send(200, "application/json", JSON.stringify(ground()));
      if (url.pathname === "/api/connections") return send(200, "application/json", JSON.stringify(await connections(projectDir)));
      if (url.pathname === "/api/tavern") return send(200, "application/json", JSON.stringify(tavernChoices(await discoverProviders({ projectDir, live: false }))));
      if (url.pathname === "/api/providers") {
        loadSecrets(projectDir);
        const cards = await discoverProviders({ projectDir, live: url.searchParams.get("live") === "1" });
        const starter = proposeStarterParty(isPractice(store.load()) ? [] : cards);
        return send(200, "application/json", JSON.stringify({
          platform: process.platform, providers: cards, starter,
          ready: cards.filter((c) => c.status === "ready").length,
        }));
      }
      if (url.pathname === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        // Replay the last few events so a fresh page has context, then follow the file.
        const start = readFrom(store.eventsFile, 0);
        const lines = start.text.split("\n").filter(Boolean);
        // Mid-fight reconnects need the opening HP, roster and per-copy deltas.
        // Stop walking backwards at a completed fight outside the recent window.
        let first = Math.max(0, lines.length - 60);
        for (let i = lines.length - 1; i >= 0; --i) {
          if (!/"battle_(start|end)"/.test(lines[i])) continue;
          let type: string;
          try { type = JSON.parse(lines[i]).type; } catch { continue; }
          if (type === "battle_end" && i < first) break;
          if (type === "battle_start") { first = Math.min(i, first); break; }
        }
        for (const l of lines.slice(first)) res.write(`data: ${l}\n\n`);
        // Explicit boundary on every connection, including EventSource retries.
        res.write("event: live\ndata: {}\n\n");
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
      resolve({ url: `http://127.0.0.1:${p}/?t=${token}`, close: () => { signing?.stop(); pane.stop(); clearTimeout(following); server.close(); } });
    });
  });
}

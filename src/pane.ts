// The guild pane: your guild beside the Claude Code chat (claude-pane/).
//
// The pane never talks to the game's server, so the one-time key stays between the game and its own page.
// While the game runs, it writes one small file into the player's own config folder; the pane reads that file.
// The file holds what the pane draws and nothing else: no keys, prompts, commands, file names or AI settings.
//
// Claude Code loads a plugin folder it finds under ~/.claude/skills when a session starts, in the desktop app too
// (https://code.claude.com/docs/en/plugins/create). So adding the pane is one press in Guild Setup, with no terminal.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AskBook, NEED_WORDS } from "./asks.ts";
import { refillMp } from "./economy.ts";
import { CheckpointBook } from "./commands.ts";
import { title } from "./rules.ts";
import { configDir } from "./trust.ts";
import type { Need } from "./gate.ts";
import type { Store } from "./store.ts";
import type { Character } from "./types.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHIPPED = join(ROOT, "claude-pane");
const FILES = [".claude-plugin/plugin.json", "hooks/hooks.json", "hooks/register.js", "README.md"];
const NAME = "fcrpg-guild";
/** Written into the installed folder: where the feed is, and the mark that the game made this folder. */
const MARK = "feed.json";

// ---------- Adding and removing it ----------

/** Claude Code's own folder. It has the same name on Windows. */
export function claudeDir(env: NodeJS.ProcessEnv = process.env): string { return env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"); }
export function paneDir(): string { return join(claudeDir(), "skills", NAME); }
export function feedDir(): string { return join(configDir(), "pane"); }

function mark(): { madeBy?: string; feed?: string } | null {
  try {
    if (!lstatSync(paneDir()).isDirectory()) return null; // a link leads somewhere the game didn't make
    return JSON.parse(readFileSync(join(paneDir(), MARK), "utf8")) as { madeBy?: string; feed?: string };
  } catch { return null; }
}

export function paneInstalled(): boolean { return mark()?.madeBy === "fantasy-code-rpg"; }

function writePane(): void {
  for (const f of FILES) {
    mkdirSync(dirname(join(paneDir(), f)), { recursive: true });
    cpSync(join(SHIPPED, f), join(paneDir(), f));
  }
  // Forward slashes work in Claude Code on Windows too, and need no escaping.
  writeFileSync(join(paneDir(), MARK), JSON.stringify({ madeBy: "fantasy-code-rpg", feed: feedDir().replace(/\\/g, "/") }) + "\n");
}

/** Only ever on the player's own press in Guild Setup. */
export function setPane(on: boolean): void {
  if (on) {
    if (!existsSync(claudeDir())) throw new Error("Claude Code hasn't been opened on this computer yet. Open it once, then try again.");
    if (existsSync(paneDir()) && !paneInstalled()) throw new Error(`There is already a folder called ${NAME} in Claude Code's skills folder that the game didn't make, so nothing was changed.`);
    writePane();
  } else if (paneInstalled()) {
    rmSync(paneDir(), { recursive: true, force: true });
  }
}

/** A newer game brings a newer pane: bring an installed copy up to date. */
export function refreshPane(): void {
  if (!paneInstalled()) return;
  const same = mark()?.feed === feedDir().replace(/\\/g, "/")
    && FILES.every((f) => { try { return readFileSync(join(SHIPPED, f)).equals(readFileSync(join(paneDir(), f))); } catch { return false; } });
  if (!same) writePane();
}

// ---------- What it shows ----------

const JA_NEEDS: Record<Need, string> = { read: "ファイルを読む", write: "ファイルを変更する", exec: "コマンドを実行する", network: "インターネットを使う",
  openPr: "コードを送る、またはプルリクエストを開く", merge: "メインブランチに統合する", recruit: "助っ人を呼ぶ" };

const WORDS = {
  en: {
    needsYou: (n: number) => n === 1 ? "1 thing needs you" : `${n} things need you`, nobody: "Nothing needs you.",
    ask: (who: string, need: Need) => `${who} asks to ${NEED_WORDS[need]}`, save: (who: string) => `${who} waits at a save point`,
    vault: (q: string) => `Keep or undo: ${q}`, question: (q: string) => `Answer the Clerk: ${q}`, approve: (q: string) => `Approve: ${q}`, more: (n: number) => `and ${n} more`,
    asking: "asks you", saved: "at a save point", fighting: "fighting", inParty: "in the battle", cursed: "cursed", ready: "ready",
    lv: "Lv", empty: "No heroes yet. Recruit your first one in the game.", paused: "The guild is paused. No hero can change anything.",
  },
  ja: {
    needsYou: (n: number) => `あなたを待っているもの：${n}件`, nobody: "待っているものはありません。",
    ask: (who: string, need: Need) => `${who}が許可を求めています：${JA_NEEDS[need]}`, save: (who: string) => `${who}がセーブポイントで待っています`,
    vault: (q: string) => `受け取るか、元に戻す：${q}`, question: (q: string) => `受付係の質問に答える：${q}`, approve: (q: string) => `承認する：${q}`, more: (n: number) => `ほか${n}件`,
    asking: "許可待ち", saved: "セーブポイント", fighting: "戦闘中", inParty: "戦闘に参加中", cursed: "呪い", ready: "待機中",
    lv: "Lv", empty: "まだ仲間がいません。ゲームで最初の仲間を迎えましょう。", paused: "ギルドは停止中です。誰も何も変更できません。",
  },
};

export interface Art { w: number; h: number; paths: Array<[string, string]> }
export interface PaneState {
  v: 1; lang: "en" | "ja"; guild: string; needsTitle: string; needs: string[];
  battle: { name: string; hp: number; max: number } | null;
  heroes: Array<{ name: string; rank: string; doing: string; tone: "ask" | "busy" | "bad" | "ok"; mp: [number, number] | null; art: Art | null }>;
  note: string;
}

/** The battle as the event file tells it. */
export interface Live { name: string; hp: number; max: number; party: string[]; acting: string[]; at: number }

const str = (v: unknown): string => typeof v === "string" ? v : "";
const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;

/** Follow one event. Returns the battle after it, or null when none is running. */
export function follow(live: Live | null, e: Record<string, unknown>): Live | null {
  const at = Date.parse(str(e.at)) || 0;
  if (e.type === "battle_start") {
    const q = (e.quest ?? {}) as Record<string, unknown>;
    return { name: str(q.name), hp: num(q.hp), max: num(q.maxHp), party: (Array.isArray(e.party) ? e.party : []).map((p) => typeof p === "string" ? p : str((p as { id?: unknown })?.id)), acting: [], at };
  }
  if (!live) return null;
  if (e.type === "battle_end" || e.type === "idle") return null;
  const hero = str(e.hero);
  const next = { ...live, at: Math.max(live.at, at) };
  if (e.type === "turn") next.acting = [...live.acting.filter((x) => x !== hero), hero];
  if (e.type === "turn_end") next.acting = live.acting.filter((x) => x !== hero);
  if (typeof e.hp === "number" && typeof e.maxHp === "number") { next.hp = e.hp; next.max = e.maxHp; }
  return next;
}

export function paneState(store: Store, live: Live | null): PaneState {
  const w = store.load();
  // Same refill the browser shows. This look does not write the guild file.
  for (const c of w.party) refillMp(c);
  const lang = w.settings?.language === "ja" ? "ja" : "en";
  const t = WORDS[lang];
  const name = (id: string): string => w.party.find((c) => c.id === id)?.name ?? id;
  const asks = new AskBook(store.chronicleDir).waiting();
  const saves = new CheckpointBook(store.chronicleDir).waiting();
  const open = w.enemies.filter((q) => q.status !== "defeated" && q.status !== "escaped");
  // The most pressing first: a hero who has stopped, then work to look at, then quests that can't start.
  const needs = [
    ...asks.map((a) => t.ask(name(a.hero), a.need)),
    ...saves.map((c) => t.save(name(c.hero))),
    ...w.battles.filter((b) => b.review === "pending").map((b) => t.vault(w.enemies.find((q) => q.id === b.enemyId)?.name ?? b.enemyId)),
    ...open.filter((q) => q.questions?.length).map((q) => t.question(q.name)),
    ...open.filter((q) => !q.questions?.length && q.approved === false).map((q) => t.approve(q.name)),
  ];
  const doing = (c: Character): { doing: string; tone: PaneState["heroes"][number]["tone"] } => {
    if (asks.some((a) => a.hero === c.id)) return { doing: t.asking, tone: "ask" };
    if (saves.some((s) => s.hero === c.id)) return { doing: t.saved, tone: "ask" };
    if (live?.acting.includes(c.id)) return { doing: t.fighting, tone: "busy" };
    if (live?.party.includes(c.id)) return { doing: t.inParty, tone: "ok" };
    if (c.status.includes("cursed")) return { doing: t.cursed, tone: "bad" };
    return { doing: t.ready, tone: "ok" };
  };
  return {
    v: 1, lang, guild: basename(dirname(store.root)),
    needsTitle: needs.length ? t.needsYou(needs.length) : t.nobody,
    needs: needs.length > 7 ? [...needs.slice(0, 6), t.more(needs.length - 6)] : needs,
    battle: live ? { name: live.name, hp: live.hp, max: live.max } : null,
    // Heroes who need the player, then those who are fighting, then the rest in the guild's own order.
    heroes: w.party.map((c) => ({ name: c.name, rank: `${t.lv} ${c.level} · ${title(c)}`, ...doing(c),
      mp: c.mp ? [Math.floor(c.mp.current), c.mp.max] as [number, number] : null, art: heroArt(c) }))
      .sort((a, b) => order(a.tone) - order(b.tone)).slice(0, 8),
    note: store.isPaused() ? t.paused : w.party.length ? "" : t.empty,
  };
}
const order = (tone: string): number => tone === "ask" ? 0 : tone === "busy" ? 1 : 2;

// ---------- Hero pictures ----------

interface Sprite { W: number; H: number; grid: Array<Array<string | null>> }
let hero2: ((p: Record<string, unknown>) => Sprite) | undefined;
const drawn = new Map<string, Art>();

// The same choices the browser makes from a hero's id (G.look in web/ui.js; a test keeps the two alike).
const RACES = ["human", "elf", "dwarf", "beastkin", "lizardfolk", "demonkin", "automaton", "fae"];
const HAIRS: Record<string, string[]> = { fae: ["rose", "ocean", "arcane", "forest", "gold"], dwarf: ["ember", "earth", "steel", "gold"], automaton: ["steel"] };
const SKINS: Record<string, string[]> = { lizardfolk: ["forest", "ocean"], demonkin: ["demon"], automaton: ["steel"], fae: ["skin"] };
export function lookOf(c: Pick<Character, "id" | "look">): { race: string; build: string; hair: string; skin: string } {
  let h = 2166136261;
  for (let i = 0; i < c.id.length; i++) { h ^= c.id.charCodeAt(i); h = Math.imul(h, 16777619); }
  h >>>= 0;
  const race = c.look?.race || RACES[h % RACES.length];
  const hairs = HAIRS[race] ?? ["gold", "ember", "ink", "steel", "rose", "ocean", "arcane", "earth"];
  const skins = SKINS[race] ?? ["skin", "skin", "umber", "earth"];
  return { race, build: c.look?.build || ((h >> 3) % 2 ? "feminine" : "masculine"), hair: hairs[(h >>> 5) % hairs.length], skin: skins[(h >>> 9) % skins.length] };
}

/** A sprite as one path per colour. A hero wearing art of the player's own is shown without a picture. */
function heroArt(c: Character): Art | null {
  if (c.look?.custom) return null;
  const look = { job: c.job, tier: c.tier, seed: c.id, adapter: c.adapter, ...lookOf(c), pose: "idle", cursed: c.status.includes("cursed") };
  const key = JSON.stringify(look);
  const have = drawn.get(key);
  if (have) return have;
  try {
    hero2 ??= createRequire(import.meta.url)(join(ROOT, "assets", "generators", "hero.cjs")) as NonNullable<typeof hero2>;
    const s = hero2(look);
    const paths = new Map<string, string>();
    s.grid.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const colour = row[x];
        let n = 1;
        while (x + n < row.length && row[x + n] === colour) n++;
        if (colour) paths.set(colour, `${paths.get(colour) ?? ""}M${x} ${y}h${n}v1h-${n}z`);
        x += n;
      }
    });
    const art = { w: s.W, h: s.H, paths: [...paths] };
    drawn.set(key, art);
    return art;
  } catch { return null; } // a picture is never worth stopping for
}

// ---------- The feed ----------

const TICK_MS = 2000;
/** A battle fought from a terminal that ended badly leaves no last word, so one that has gone quiet is over. */
const QUIET_MS = 10 * 60_000;
/** Enough of the event file's end to find the battle that is running. */
const TAIL = 512 * 1024;

export interface PaneFeed { tick(): void; stop(): void }

/** Keep this game's file up to date while it runs. Without the pane installed, this writes nothing. */
export function startPaneFeed(store: Store, fighting: () => string | null): PaneFeed {
  const file = join(feedDir(), `${process.pid}-${Date.now().toString(36)}.json`);
  let offset = 0, partial = "", live: Live | null = null, last = "", stamp = "";

  const events = (): void => {
    if (!existsSync(store.eventsFile)) return;
    const size = statSync(store.eventsFile).size;
    if (size < offset) { offset = 0; partial = ""; live = null; }
    if (!offset && size > TAIL) offset = size - TAIL;
    if (size === offset) return;
    const fd = openSync(store.eventsFile, "r");
    const buf = Buffer.alloc(size - offset);
    try { readSync(fd, buf, 0, buf.length, offset); } finally { closeSync(fd); }
    offset = size;
    const lines = (partial + buf.toString("utf8")).split("\n");
    partial = lines.pop() ?? "";
    for (const l of lines) { try { live = follow(live, JSON.parse(l) as Record<string, unknown>); } catch { /* half a line at the cut */ } }
  };
  /** Changes when anything the pane shows may have changed, so the guild is only read then. */
  const now = (): string => [join(store.root, "world.json"), join(store.chronicleDir, "asks"), join(store.chronicleDir, "checkpoints"), store.pauseFile]
    .map((p) => { try { return statSync(p).mtimeMs; } catch { return 0; } }).join() + JSON.stringify(live)
    + store.load().party.map((c) => c.mp && Date.now() - new Date(c.mp.lastRefill).getTime() >= c.mp.refillHours * 3_600_000 ? "1" : "0").join();

  const drop = (): void => { try { unlinkSync(file); } catch { /* never written */ } last = stamp = ""; };
  const tick = (): void => {
    try {
      if (!paneInstalled() || !store.exists()) { if (last) drop(); return; }
      events();
      if (live && !fighting() && Date.now() - live.at > QUIET_MS) live = null;
      const s = now();
      if (s !== stamp) {
        const text = JSON.stringify(paneState(store, live));
        if (text !== last) {
          mkdirSync(feedDir(), { recursive: true, mode: 0o700 });
          writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
          renameSync(`${file}.tmp`, file); // the pane never sees half a file
          last = text;
        }
        stamp = s;
      }
      const t = new Date();
      utimesSync(file, t, t); // "still running"
    } catch { stamp = ""; } // a file being written or read right now: the next look, two seconds later, tries again
  };

  try {
    refreshPane();
    // Files left by a game that was closed abruptly.
    for (const f of existsSync(feedDir()) ? readdirSync(feedDir()) : []) {
      const p = join(feedDir(), f);
      if (/\.json(\.tmp)?$/.test(f) && Date.now() - statSync(p).mtimeMs > 60_000) unlinkSync(p);
    }
  } catch { /* the game matters more than its pane */ }
  tick();
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  return { tick, stop() { clearInterval(timer); if (last) drop(); } };
}

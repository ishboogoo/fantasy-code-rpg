// The guild pane: your guild beside the Claude Code chat (claude-pane/).
//
// The pane never talks to the game's server, so the one-time key stays between the game and its own page.
// Each game writes a small display file. During an upgrade, older games still use their own pane folders.
// The file holds what the pane draws and nothing else: no keys, prompts, commands, file names or AI settings.
//
// Claude Code loads a plugin folder it finds under ~/.claude/skills when a session starts, in the desktop app too
// (https://code.claude.com/docs/en/plugins/create). So adding the pane is one press in Guild Setup, with no terminal.

import { closeSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AskBook, NEED_WORDS } from "./asks.ts";
import { refillMp } from "./economy.ts";
import { CheckpointBook } from "./commands.ts";
import { title } from "./rules.ts";
import { playLanguage } from "./stages.ts";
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
// Only the display files are shared, even with a separate FCRPG_CONFIG per project.
export function feedDir(): string { return resolve(paneDir(), ".fcrpg-feeds"); }
function feedPath(): string { return feedDir().replace(/\\/g, "/"); }

interface PaneMark { madeBy?: string; feed?: string; legacy?: string[] }
function mark(): PaneMark | null {
  try {
    if (!lstatSync(paneDir()).isDirectory()) return null; // a link leads somewhere the game didn't make
    return JSON.parse(readFileSync(join(paneDir(), MARK), "utf8")) as PaneMark;
  } catch { return null; }
}

export function paneInstalled(): boolean { return mark()?.madeBy === "fantasy-code-rpg"; }

/** Earlier releases announced one absolute, local .../pane folder. Never use
 * a previous game's path as a destination for writes or cleanup. */
function oldFolders(m: PaneMark | null): string[] {
  if (m?.madeBy !== "fantasy-code-rpg") return [];
  const paths = [m.feed, ...(Array.isArray(m.legacy) ? m.legacy.slice(0, 3) : [])];
  return [...new Set(paths.filter((p): p is string => typeof p === "string" && isAbsolute(p)
    && !p.startsWith("//") && p.endsWith("/pane") && resolve(p).replace(/\\/g, "/") === p))].slice(0, 3);
}

function writeMark(stage: string, legacy: string[], feed = feedPath()): void {
  writeFileSync(join(stage, MARK), JSON.stringify({ madeBy: "fantasy-code-rpg", feed, legacy }) + "\n", { mode: 0o600 });
}

/** Assemble the files out of view. Publish a first install in one rename. On
 * refresh, replace only shipped files, leaving any other files alone. */
function writePane(stage: string): void {
  for (const f of FILES) {
    mkdirSync(dirname(join(stage, f)), { recursive: true });
    copyFileSync(join(SHIPPED, f), join(stage, f), constants.COPYFILE_EXCL);
  }
  // An explicit Add may reach this point before the next feed tick sees the
  // old marker. Carry over only folders that have a running game.
  writeMark(stage, activeFolders(olderGames(oldFolders(mark()))));
  if (!existsSync(paneDir())) {
    mkdirSync(dirname(paneDir()), { recursive: true });
    renameSync(stage, paneDir());
  } else {
    for (const f of [...FILES, MARK]) {
      mkdirSync(dirname(join(paneDir(), f)), { recursive: true });
      renameSync(join(stage, f), join(paneDir(), f));
    }
  }
}

interface PaneLock { stage: string; release(): void }
const OWNER = "fantasy-code-rpg";

/** Signal zero only checks existence. A permissions error is not evidence of an exit. */
function exited(pid: number): boolean {
  try { process.kill(pid, 0); return false; }
  catch (e) { return (e as NodeJS.ErrnoException).code === "ESRCH"; }
}

// A nonempty directory can be published atomically but cannot be replaced by
// another game. Its only entry names the process and holds that game's staging area.
function tryPaneLock(): PaneLock | undefined {
  const lock = join(claudeDir(), ".fcrpg-guild.lock");
  if (existsSync(lock)) {
    try {
      if (!lstatSync(lock).isDirectory()) return;
      const owners = readdirSync(lock);
      const owner = owners.length === 1 && /^fcrpg-([1-9]\d*)-([a-zA-Z0-9]{6})$/.exec(owners[0]!);
      if (!owner || !exited(Number(owner[1]))) return;
      // Claim this exact owner in place. If the recovering game also stops,
      // the next waiter must find a marked owner, never an empty lock.
      const abandoned = join(lock, owner[0]);
      if (!lstatSync(abandoned).isDirectory() || readFileSync(join(abandoned, "owner"), "utf8") !== OWNER) return;
      const retired = join(claudeDir(), "." + owner[0]);
      if (existsSync(retired)) return;
      const claimed = join(lock, `fcrpg-${process.pid}-${owner[2]}`);
      renameSync(abandoned, claimed);
      try { renameSync(lock, retired); }
      catch (e) {
        // A transient rename failure must not leave this live process as owner.
        renameSync(claimed, abandoned);
        throw e;
      }
      void rm(retired, { recursive: true, force: true }).catch(() => {});
    } catch { return; } // another game got there first
  }
  const pending = mkdtempSync(join(claudeDir(), ".fcrpg-pane-"));
  const owner = `fcrpg-${process.pid}-${pending.slice(-6)}`;
  const marker = join(pending, owner, "owner");
  function discard(): void {
    if (existsSync(marker)) unlinkSync(marker);
    if (existsSync(join(pending, owner))) rmdirSync(join(pending, owner));
    rmdirSync(pending);
  }
  try {
    mkdirSync(join(pending, owner));
    writeFileSync(marker, OWNER);
    renameSync(pending, lock);
  } catch (e) {
    discard();
    if (["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes((e as NodeJS.ErrnoException).code ?? "")) return;
    throw e;
  }
  return {
    stage: join(lock, owner, "files"),
    release() {
      // Move the lock away before emptying it. POSIX permits replacing an empty directory.
      renameSync(lock, pending);
      if (existsSync(join(pending, owner, "files"))) {
        void rm(pending, { recursive: true, force: true }).catch(() => {});
      } else discard();
    },
  };
}

// Within this process, keep requests in click order even while waiting for a different game.
let paneChanges = Promise.resolve();

/** Only ever on the player's own press in Guild Setup. */
export function setPane(on: boolean): Promise<void> {
  const change = paneChanges.then(() => applyPaneChange(on));
  paneChanges = change.catch(() => undefined); // report this error to its caller, then allow the next request
  return change;
}

async function applyPaneChange(on: boolean): Promise<void> {
  if (!existsSync(claudeDir())) {
    if (!on) return;
    throw new Error("Claude Code hasn't been opened on this computer yet. Open it once, then try again.");
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    const lock = tryPaneLock();
    if (!lock) { await delay(25); continue; }
    try {
      if (on) {
        if (existsSync(paneDir()) && !paneInstalled()) throw new Error(`There is already a folder called ${NAME} in Claude Code's skills folder that the game didn't make, so nothing was changed.`);
        if (!paneCurrent()) writePane(lock.stage);
      } else if (paneInstalled()) {
        // A game interrupted during cleanup must not leave a half-removed installation.
        renameSync(paneDir(), lock.stage);
        await rm(lock.stage, { recursive: true, force: true });
      }
      return;
    } finally { lock.release(); }
  }
  throw new Error("The guild pane is busy. Try again in a moment.");
}

function paneCurrent(): boolean {
  const installed = mark();
  return installed?.feed === feedPath() && Array.isArray(installed.legacy)
    && FILES.every((f) => { try { return readFileSync(join(SHIPPED, f)).equals(readFileSync(join(paneDir(), f))); } catch { return false; } });
}

/** A newer game brings a newer pane: bring an installed copy up to date. */
export function refreshPane(): void {
  if (!paneInstalled() || paneCurrent()) return;
  const lock = tryPaneLock();
  if (!lock) return; // the other writer is updating or removing it
  try {
    if (paneInstalled() && !paneCurrent()) writePane(lock.stage);
  } finally { lock.release(); }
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
  const lang = playLanguage(w);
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

// A session already open in Claude Code keeps the original, single-folder
// reader. Give it short-lived display copies, never the other game's settings.
const OLD_FILE = /^([1-9]\d*)-[a-z0-9]{8,10}\.json$/;
const DISPLAY_KEYS = ["v", "lang", "guild", "needsTitle", "needs", "battle", "name", "hp", "max", "heroes",
  "rank", "doing", "tone", "mp", "art", "w", "h", "paths", "note"];

interface OlderGame { folder: string; text: string; time: Date }
function activeFolders(games: Map<string, OlderGame>): string[] {
  return [...new Set([...games.values()].map((g) => g.folder))];
}

function olderGames(folders: string[]): Map<string, OlderGame> {
  const found = new Map<string, OlderGame>();
  for (const folder of folders) {
    try {
      if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
      for (const name of readdirSync(folder)) {
        const match = OLD_FILE.exec(name);
        if (!match || found.has(name) || exited(Number(match[1]))) continue;
        try {
          const path = join(folder, name), info = lstatSync(path);
          if (!info.isFile() || info.size > 512_000 || Date.now() - info.mtimeMs >= 15_000) continue;
          const state = JSON.parse(readFileSync(path, "utf8"));
          if (state?.v !== 1 || typeof state.guild !== "string" || !Array.isArray(state.heroes)) continue;
          found.set(name, { folder, text: JSON.stringify(state, DISPLAY_KEYS), time: info.mtime });
          if (found.size === 3) return found;
        } catch { /* closed or replaced during the read */ }
      }
    } catch { /* the previous game no longer has a feed */ }
  }
  return found;
}

/** Keep the original path available to newly loaded readers even if this
 * process stops abruptly. On the last normal exit, hand back the single
 * folder too, so sessions opened before the upgrade still get live updates. */
function syncOlderGames(dir: string, known: string[], closing: boolean): void {
  const installed = mark();
  if (installed?.madeBy !== "fantasy-code-rpg" || installed.feed !== feedPath() || !lstatSync(dir).isDirectory()) return;
  const local = resolve(configDir(), "pane").replace(/\\/g, "/");
  const sources = [...new Set([...oldFolders(installed), ...known, local])];
  const games = olderGames(sources);
  const active = activeFolders(games);
  const copies = readdirSync(dir).filter((name) => name.startsWith("old-") && OLD_FILE.test(name.slice(4)));
  if (!active.length && !copies.length && !installed.legacy?.length) return;
  const lock = tryPaneLock();
  if (!lock) return;
  try {
    const current = mark();
    if (current?.madeBy !== "fantasy-code-rpg" || current.feed !== feedPath() || !lstatSync(dir).isDirectory()) return;
    const last = closing && !readdirSync(dir).some((name) => /^[1-9]\d*-[a-f0-9]{32}\.json$/.test(name));
    for (const [name, game] of games) {
      if (last) break;
      const dest = join(dir, "old-" + name);
      const info = lstatSync(dest, { throwIfNoEntry: false });
      if (info && !info.isFile()) continue;
      if (!info || info.mtime.getTime() !== game.time.getTime() || readFileSync(dest, "utf8") !== game.text) {
        mkdirSync(lock.stage, { recursive: true });
        const tmp = join(lock.stage, name);
        writeFileSync(tmp, game.text, { mode: 0o600 });
        utimesSync(tmp, game.time, game.time);
        renameSync(tmp, dest);
      }
    }
    const target = last ? active[0] ?? feedPath() : feedPath();
    if (target !== current.feed || JSON.stringify(current.legacy) !== JSON.stringify(active)) {
      mkdirSync(lock.stage, { recursive: true });
      writeMark(lock.stage, active, target);
      renameSync(join(lock.stage, MARK), join(paneDir(), MARK));
    }
    for (const name of copies) {
      const file = join(dir, name);
      if ((last || !games.has(name.slice(4))) && lstatSync(file, { throwIfNoEntry: false })?.isFile()) unlinkSync(file);
    }
  } finally { lock.release(); }
}

/** A desktop game can be stopped without getting a chance to remove its feed.
 * A surviving game can retire it after a missed heartbeat and a confirmed exit. */
function tidyFeeds(dir: string, starting: boolean): void {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const name of readdirSync(dir)) {
    const owner = /^([1-9]\d*)-[a-z0-9]+\.json(\.tmp)?$/.exec(name);
    if (!owner || (!starting && (owner[2] || Number(owner[1]) === process.pid))) continue;
    try {
      const path = join(dir, name);
      const stat = lstatSync(path);
      if (!stat.isFile()) continue;
      const age = Date.now() - stat.mtimeMs;
      // Older writers only touch an unchanged file. Once deleted, a living
      // writer cannot restore it after waking up.
      if ((starting && age > 60_000 && !OLD_FILE.test(name)) || (age > TICK_MS && exited(Number(owner[1])))) unlinkSync(path);
    } catch { /* the other game may have removed it already */ }
  }
}

/** Keep this game's file up to date while it runs. Without the pane installed, this writes nothing. */
export function startPaneFeed(store: Store, fighting: () => string | null): PaneFeed {
  const dir = feedDir();
  // Keep the last announced folders in memory across a remove/add. Nothing
  // reads from them while the pane is off. Only live feeds go in the marker.
  let previous = oldFolders(mark());
  const file = join(dir, `${process.pid}-${randomUUID().replaceAll("-", "")}.json`);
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

  const drop = (): void => {
    try { if (paneInstalled() && lstatSync(dir).isDirectory()) unlinkSync(file); } catch { /* already removed */ }
    last = stamp = "";
  };
  const tick = (): void => {
    try {
      const installed = mark();
      if (installed?.madeBy !== "fantasy-code-rpg" || !store.exists()) { if (last) drop(); return; }
      previous = [...new Set([...oldFolders(installed), ...previous])].slice(0, 3);
      if (installed.feed !== feedPath() || !Array.isArray(installed.legacy)) refreshPane();
      // Another game may create the feed folder first. Never follow a link
      // or recreate the parent plugin if it was removed during this tick.
      if (!existsSync(dir)) {
        try { mkdirSync(dir, { mode: 0o700 }); }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
      }
      if (!lstatSync(dir).isDirectory()) return;
      events();
      if (live && !fighting() && Date.now() - live.at > QUIET_MS) live = null;
      // Another game may have cleaned up this file while our process was asleep.
      if (last && !existsSync(file)) last = stamp = "";
      const s = now();
      if (s !== stamp) {
        const text = JSON.stringify(paneState(store, live));
        if (text !== last) {
          writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
          renameSync(`${file}.tmp`, file); // the pane never sees half a file
          last = text;
        }
        stamp = s;
      }
      const t = new Date();
      utimesSync(file, t, t); // "still running"
      tidyFeeds(dir, false);
      syncOlderGames(dir, previous, false);
    } catch { stamp = ""; } // a file being written or read right now: the next look, two seconds later, tries again
  };

  try {
    refreshPane();
    if (paneInstalled()) tidyFeeds(dir, true);
    tidyFeeds(join(configDir(), "pane"), true); // files left by versions that used a per-game feed
  } catch { /* the game matters more than its pane */ }
  tick();
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  return { tick, stop() {
    clearInterval(timer);
    if (!last) return;
    drop();
    try { syncOlderGames(dir, previous, true); } catch { /* shutdown never waits for the pane */ }
  } };
}

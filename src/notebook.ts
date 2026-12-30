// Private planning notes never go through Store.save, world snapshots or the
// Chronicle. A personal idea may precede a project. Guild notes stay scoped.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renameWithRetry, tryDirectoryLock } from "./directory-lock.ts";
import { configDir } from "./trust.ts";
import { sketch, sketchText, type Sketch } from "./sketch.ts";
import { guideText, walkthrough, type Walkthrough } from "./walkthrough.ts";
import type { World } from "./types.ts";

const jobs = ["bard", "mage", "thief", "cleric", "fighter"] as const;
const kinds = ["note", "decision", "option", "question", "check", "advice"] as const;
type Seat = typeof jobs[number];
type Kind = typeof kinds[number];
type Topic = "people" | "choice" | "failure" | "scope" | "next";
export interface Line {
  id: string;
  text: string;
  job: Seat;
  kind: Kind;
  topic: Topic;
  asked?: number;
  pinned: boolean;
  replaces?: string;
  author?: string;
  sketch?: Sketch;
  guide?: Walkthrough;
  completed?: number;
  receipt?: {
    recipient: string;
    model: string;
    shared: string[];
    gold: number;
    limit: number;
    status: "reserved" | "unknown" | "answered" | "failed" | "invalidSketch" | "invalidGuide";
    tokens?: { input: number; output: number };
  };
}
export interface Plan {
  id: string;
  quest?: string;
  revision: number;
  title: string;
  lines: Line[];
  workshop?: boolean;
}
interface Notebook { version: 1; plans: Plan[] }
type Input = Record<string, unknown>;
const stale = "This plan changed. Reload the notebook before trying again.";
const invalid = "Check the length and type of the note.";
const overflow = "The draft is too long. Unpin a few notes first.";

function location(dir: string, world: World, scope: unknown) {
  if (process.env.FCRPG_CHARACTER || (scope !== "personal" && scope !== "guild"))
    throw new Error("Only the player can use the notebook.");
  const key = scope === "personal" ? "personal" : createHash("sha256")
    .update(realpathSync.native(dir) + "\0" + (world.id ?? "")).digest("hex");
  const folder = join(configDir(), "notebooks", key);
  return { folder, file: join(folder, "plans.json") };
}

function read(file: string): Notebook {
  if (!existsSync(file)) return { version: 1, plans: [] };
  let book: Notebook;
  try { book = JSON.parse(readFileSync(file, "utf8")) as Notebook; }
  catch { throw new Error("Cannot read this notebook."); }
  if (book?.version !== 1 || !Array.isArray(book.plans) || book.plans.some(p => !Array.isArray(p.lines)))
    throw new Error("Cannot read this notebook.");
  return book;
}

function words(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(invalid);
  return value.trim();
}

function current(book: Notebook, b: Input) {
  const plan = book.plans.find(p => p.id === b.id);
  if (!plan || plan.revision !== b.revision) throw new Error(stale);
  return plan;
}

// Each question is selected locally. Keep the topic, so switching languages
// or changing the explanation level never changes the player's own words.
function topic(plan: Plan, text: string, job: Seat): Topic {
  if (/\b(fail\w*|risk\w*|bug\w*|break\w*|wrong|stuck)\b|失敗|危険|不具合|エラー/i.test(text)) return "failure";
  if (/\b(or|versus|vs|instead|choose|either)\b|それとも|どちら|比較/i.test(text)) return "choice";
  if (/\b(too much|small\w*|first|later|simple|minimum)\b|最初|まず|後で|小さ/i.test(text)) return "scope";
  const turns = plan.lines.filter(l => l.job === job && !l.replaces).length;
  return (["people", "choice", "failure", "scope", "next"] as const)[turns % 5];
}

export function proposal(line: Line) {
  return !!(line.sketch || line.guide) && line.kind === "advice";
}

export function shareText(line: Line, lang: "en" | "ja") {
  if (line.guide) return guideText(line.guide, lang);
  return line.sketch ? sketchText(line.sketch, lang) : line.text;
}

function change(plan: Plan, b: Input, lang: "en" | "ja") {
  const prev = plan.lines.find(l => l.id === b.line);
  if (b.action === "walk") {
    if (!prev?.guide || proposal(prev) || plan.lines.some(l => l.replaces === prev.id)) throw new Error(stale);
    const done = (prev.completed ?? 0) + (b.step === "next" ? 1 : b.step === "back" ? -1 : NaN);
    if (!Number.isInteger(done) || done < 0 || done > prev.guide.steps.length) throw new Error(stale);
    prev.completed = done;
    return;
  }
  if (b.action === "draw" || b.action === "guide") {
    if (b.line !== undefined && (!prev || proposal(prev) || !(b.action === "draw" ? prev.sketch : prev.guide) ||
        plan.lines.some(l => l.replaces === prev.id)))
      throw new Error(stale);
    const line: Line = { id: randomUUID(), kind: "note", job: "cleric", topic: "next", pinned: false, text: "" };
    if (b.action === "draw") {
      line.sketch = sketch(b.sketch);
      line.job = line.sketch.kind === "diagram" ? "mage" : "bard";
    } else line.guide = walkthrough(b.guide);
    line.text = shareText(line, lang);
    if (prev) { line.replaces = prev.id; prev.pinned = false; }
    plan.lines.push(line);
    return;
  }
  if (b.action === "pin" || b.action === "replace") {
    if (!prev || plan.lines.some(l => l.replaces === prev.id)) throw new Error(stale);
    if ((prev.sketch || prev.guide) && (proposal(prev) || b.action === "replace"))
      throw new Error("Save an editable copy first.");
    if (b.action === "pin") {
      if (typeof b.pinned !== "boolean") throw new Error(invalid);
      prev.pinned = b.pinned;
      return;
    }
  } else if (b.action !== "add") throw new Error(invalid);
  const text = words(b.text, 1000);
  const job = jobs.find(j => j === b.job);
  const kind = kinds.find(k => k === b.kind);
  if (!job || !kind) throw new Error(invalid);
  const line: Line = { id: randomUUID(), text, job, kind, topic: topic(plan, text, job), pinned: false };
  if (typeof b.asked === "number" && Number.isInteger(b.asked) && b.asked >= 0 && b.asked <= 5)
    line.asked = b.asked;
  if (b.action === "replace" && prev) {
    line.replaces = prev.id;
    prev.pinned = false; // Reconsider changed wording before sharing it.
  }
  plan.lines.push(line);
}

export function pinnedDraft(plan: Plan, lang: "en" | "ja"): string {
  const labels = lang === "ja" ? ["メモ", "決定", "選択肢", "未解決の質問", "確認案", "助言"]
    : ["Note", "Decision", "Option", "Open question", "Proposed check", "Advice"];
  const text = plan.lines.filter(l => l.pinned && !proposal(l)).map(l =>
    l.sketch || l.guide ? shareText(l, lang) : labels[kinds.indexOf(l.kind)] + " — " + l.text).join("\n");
  if (!text) throw new Error("Pin a note before preparing a draft.");
  if (text.length > 4000) throw new Error(overflow);
  return text;
}

export function readPlan(dir: string, world: World, b: Input) {
  return current(read(location(dir, world, b.scope).file), b);
}

// Concurrent guilds may share one profile, so a project writer alone cannot
// protect this file. Hold this lock across reservation and settlement.
function writer({ folder, file }: ReturnType<typeof location>) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const lock = tryDirectoryLock(folder, "writer", ".new-");
  if (!lock) throw new Error(stale);
  const stage = lock.stage;
  function save(book: Notebook, headroom = 0) {
    const data = JSON.stringify(book);
    if (data.length + headroom > 2_000_000) throw new Error("Notebook full. Remove a plan to make room.");
    mkdirSync(stage, { recursive: true });
    const tmp = join(stage, "next");
    writeFileSync(tmp, data, { mode: 0o600 });
    renameWithRetry(tmp, file);
  }
  return { save, release: lock.release };
}

export async function withPlan<T>(dir: string, world: World, b: Input,
  edit: (plan: Plan, save: (headroom?: number) => void) => Promise<T>) {
  const loc = location(dir, world, b.scope);
  const lock = writer(loc);
  try {
    const book = read(loc.file);
    const plan = current(book, b);
    return await edit(plan, headroom => { plan.revision++; lock.save(book, headroom); });
  } finally { lock.release(); }
}

/** Called only for a deliberate notebook action. */
export function notebook(dir: string, world: World, b: Input, lang: "en" | "ja") {
  const loc = location(dir, world, b.scope);
  const { file } = loc;
  if (b.action === "read") return { book: read(file) };
  if (b.action === "draft") return { draft: pinnedDraft(current(read(file), b), lang) };
  const lock = writer(loc);
  try {
    const book = read(file);
    let plan: Plan;
    if (b.action === "create") {
      plan = { id: randomUUID(), revision: 1, title: words(b.title, 100), lines: [] };
      if (b.workshop === true) plan.workshop = true;
      if (b.quest !== undefined) {
        const q = world.enemies.find(e => e.id === b.quest);
        if (!q || b.scope !== "guild" || plan.workshop) throw new Error(stale);
        plan.quest = q.id;
        change(plan, { action: "add", text: q.id + " · " + q.name, job: "thief", kind: "note" }, lang);
      }
    } else {
      plan = current(book, b);
      if (b.action === "rename") plan.title = words(b.title, 100);
      else if (b.action !== "forget") change(plan, b, lang);
      plan.revision++;
      book.plans.splice(book.plans.indexOf(plan), 1);
    }
    if (b.action !== "forget") book.plans.unshift(plan);
    lock.save(book);
    return { book };
  } finally { lock.release(); }
}

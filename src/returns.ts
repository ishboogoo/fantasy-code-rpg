// Reports live only in the player's profile. Neither the reply nor a decision
// can edit a world, satisfy a condition, run a check or write to project lore.
import { createHash, randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renameWithRetry } from "./directory-lock.ts";
import { checkHandoff, checkReplySource, readHandoff, replyCode } from "./handoff.ts";
import { clean } from "./portable.ts";
import { QUEST_TYPES, classifyByRules } from "./quests.ts";
import { validateQueue } from "./queue.ts";
import { nextId, riskWords } from "./stages.ts";
import { scaleEnemy } from "./threat.ts";
import type { Enemy } from "./types.ts";
import { editProject } from "./project.ts";
import type { Store } from "./store.ts";
import { configDir } from "./trust.ts";

const invalid = "Check the reply form. Use short, plain text and include evidence for each finding.";
const stale = "The quest, saved copy or review changed. Open it again.";
const busy = "Cannot open the review notes. Check the game profile.";
const duplicate = "This reply is already in the guild.";
const full = "The inbox is full. Remove an old report before adding another.";
const independent = "Ask someone else to check this. Record who checked it and what they saw.";
const schema = "fcrpg-return-v1";
const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const now = () => new Date().toISOString();
const nameKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{Cf}]/gu, "");

// The template is separate so older exports still work. A reply code can
// identify a brief, but cannot be used to read it through the MCP server.
export function replyForm(store: Store, id: string, token: string) {
  readHandoff(store, id, token);
  return {
    schema, quest: id, ref: replyCode(token), author: "",
    findings: [{ text: "", evidence: "" }], questions: [], quests: [],
  };
}

function exact(value: unknown, keys: string) {
  const expected = keys.split(" ");
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== expected.length || !expected.every(k => Object.hasOwn(value, k))) throw new Error(invalid);
  return value as Record<string, unknown>;
}

function field(value: unknown, max = 600) {
  if (typeof value !== "string" || value.length > max || !value.trim() ||
      /[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)) throw new Error(invalid);
  const text = clean(value, max);
  if (!text) throw new Error(invalid);
  return text;
}

function label(value: unknown) {
  const name = field(value, 64);
  if (/[\r\n\t]/.test(name) || !nameKey(name)) throw new Error(invalid);
  return name;
}

function parse(id: string, raw: unknown) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 24_000) throw new Error(invalid);
  let input: unknown;
  try { input = JSON.parse(raw.replace(/^\uFEFF/, "")); } catch { throw new Error(invalid); }
  const r = exact(input, "author findings quest questions quests ref schema");
  if (r.schema !== schema || r.quest !== id || typeof r.ref !== "string" || !/^[a-f0-9]{48}$/.test(r.ref)) throw new Error(invalid);
  function group(items: unknown, kind: "finding" | "question" | "quest") {
    if (!Array.isArray(items) || items.length > 8) throw new Error(invalid);
    return items.map(item => {
      if (kind !== "finding") return { kind, text: field(item) };
      const pair = exact(item, "evidence text");
      return { kind, text: field(pair.text), evidence: field(pair.evidence, 1200) };
    });
  }
  const items = [...group(r.findings, "finding"), ...group(r.questions, "question"), ...group(r.quests, "quest")];
  if (!items.length || items.length > 12 || new Set(items.map(digest)).size !== items.length) throw new Error(invalid);
  return { ref: r.ref, author: label(r.author), items };
}

type Review = { reviewer: string; note: string; at: string };
type Decision = { check?: Review; outcome?: "kept" | "dismissed"; at?: string };
type Report = ReturnType<typeof parse> & { key: string; received: string; decisions: Decision[] };

function inbox(store: Store, id: string) {
  checkHandoff(store);
  const w = store.load();
  if (!w.id || !w.enemies.some(q => q.id === id)) throw new Error(stale);
  const scope = digest([realpathSync.native(store.root), w.id, id]);
  const dir = join(configDir(), "returns"), path = join(dir, scope + ".json");
  let reports: Report[] = [];
  try {
    const parent = lstatSync(dir, { throwIfNoEntry: false });
    if (parent && !parent.isDirectory()) throw new Error();
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat) {
      if (!stat.isFile() || stat.size > 2_000_000) throw new Error();
      const saved = JSON.parse(readFileSync(path, "utf8"));
      if (!Array.isArray(saved.reports) || saved.stamp !== digest([scope, saved.reports])) throw new Error();
      reports = saved.reports;
    }
  } catch { throw new Error(busy); }

  function write() {
    const temp = path + "." + randomBytes(12).toString("hex");
    let created = false;
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (!lstatSync(dir).isDirectory()) throw new Error();
      const data = JSON.stringify({ stamp: digest([scope, reports]), reports });
      if (Buffer.byteLength(data) > 2_000_000) throw new Error();
      writeFileSync(temp, data, { flag: "wx", mode: 0o600 });
      created = true;
      renameWithRetry(temp, path);
    } catch {
      if (created) try { unlinkSync(temp); } catch { /* never remove other files */ }
      throw new Error(busy);
    }
  }
  return { reports, write, party: w.party };
}

export function previewReturn(store: Store, id: string, raw: unknown) {
  const data = parse(id, raw);
  const { reports } = inbox(store, id);
  checkReplySource(store, id, data.ref);
  const key = digest(data);
  if (reports.some(r => r.key === key)) throw new Error(duplicate);
  if (reports.length >= 32) throw new Error(full);
  return { ...data, key };
}

export async function receiveReturn(store: Store, id: string, raw: unknown, expected: unknown) {
  checkHandoff(store);
  return editProject(store.root, async () => {
    const data = previewReturn(store, id, raw);
    if (data.key !== expected) throw new Error(stale);
    const book = inbox(store, id);
    book.reports.unshift({ ...data, received: now(), decisions: data.items.map(() => ({})) });
    book.write();
    return { key: data.key };
  });
}

export function listReturns(store: Store, id: string) {
  return { reports: inbox(store, id).reports.map(({ key, author, received, decisions }) =>
    ({ key, author, received, open: decisions.filter(d => !d.outcome).length, total: decisions.length })) };
}

export function openReturn(store: Store, id: string, key: unknown) {
  const report = inbox(store, id).reports.find(r => r.key === key);
  if (!report) throw new Error(stale);
  let current = true;
  try { checkReplySource(store, id, report.ref); } catch { current = false; }
  return { report, current, revision: digest(report) };
}

// This Counter path uses no Clerk, Seer or provider. The report contributes
// one editable suggestion, never an owner, budget, check, link or approval.
function followUp(store: Store, id: string, source: string, b: Record<string, unknown>) {
  const world = store.load();
  if (world.enemies.some(q => q.source === source)) throw new Error("This suggestion is already a quest.");
  if (typeof b.wait !== "boolean") throw new Error(invalid);
  const goal = field(b.goal), review = field(b.review);
  const type = classifyByRules(goal)?.type ?? "build";
  const rule = QUEST_TYPES[type];
  const quest: Enemy = {
    id: nextId(world), source, name: Array.from(goal.replace(/\s+/g, " ")).slice(0, 60).join(""),
    kind: rule.kinds[0], questType: type, level: 1, request: goal, description: goal,
    requires: b.wait ? [id] : [], status: "lurking", approved: false,
    budget: { gold: rule.gold, maxTurns: 20 },
    criteria: [
      { id: "deliver", description: goal, proof: "judge", met: false },
      { id: "review", description: review, proof: "human", met: false },
    ],
  };
  const risks = riskWords(goal + "\n" + review);
  if (risks.length) quest.risk = { risky: true, reasons: risks, seat: "law" };
  scaleEnemy(quest);
  validateQueue([...world.enemies, quest]);
  const expected = digest([world.id, quest, b.revision]);
  if (b.action === "propose") return { expected, goal, review, type, risky: !!risks.length, gold: quest.budget.gold };
  if (b.expected !== expected) throw new Error(stale);
  world.enemies.push(quest);
  store.save(world);
  return { added: quest.id };
}

// A player records a separate person's or agent's check. Names are attestations,
// never authenticated identities. Even a retained item stays a private note.
export async function decideReturn(store: Store, id: string, b: Record<string, unknown>) {
  checkHandoff(store);
  return editProject(store.root, async () => {
    const book = inbox(store, id);
    const r = book.reports.find(x => x.key === b.key);
    if (!r || b.revision !== digest(r)) throw new Error(stale);
    if (b.action === "remove") {
      book.reports.splice(book.reports.indexOf(r), 1);
      book.write();
      return { removed: true };
    }
    if (typeof b.index !== "number" || !Number.isInteger(b.index) || !r.items[b.index]) throw new Error(invalid);
    const d = r.decisions[b.index], item = r.items[b.index];
    if (b.action !== "dismiss") checkReplySource(store, id, r.ref);
    if (b.action === "draft" && d.outcome === "kept") return { draft: item.text, kind: item.kind };
    if ((b.action === "propose" || b.action === "queue") && d.outcome === "kept" && item.kind === "quest")
      return followUp(store, id, "chronicle/" + digest([r.key, b.index]), b);
    if (d.outcome) throw new Error(stale);
    if (b.action === "check" && !d.check) {
      const reviewer = label(b.reviewer), note = field(b.note);
      const who = nameKey(reviewer);
      if (b.independent !== true || who === nameKey(r.author) ||
          book.party.some(h => nameKey(h.id) === who || nameKey(h.name) === who)) throw new Error(independent);
      d.check = { reviewer, note, at: now() };
    } else if (b.action === "keep" && d.check) {
      d.outcome = "kept";
      d.at = now();
    } else if (b.action === "dismiss") {
      d.outcome = "dismissed";
      d.at = now();
    } else throw new Error(independent);
    book.write();
    return { key: r.key };
  });
}

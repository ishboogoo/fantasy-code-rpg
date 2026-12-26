// Raid Bounties: a tough project issue posted as a shared Boss. Other players
// pitch in with Raid Invite Codes. Everything lives in .fcrpg/raids.json so
// the board works offline; GitHub Issue markdown is optional sync, never required.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { runProcess } from "./adapters/adapter.ts";
import type { EnemyKind, JobLine } from "./types.ts";

export const RAID_FORMAT = "fantasy-code-rpg/raid";
export const RAID_PREFIX = "FCRPG-RAID-";
export const DEFAULT_KIND: EnemyKind = "dragon";
export const DEFAULT_STAGE = 2;
export const DEFAULT_HP = 5;
export const DEFAULT_DAMAGE = 1;
export const JOBS: JobLine[] = ["fighter", "mage", "cleric", "thief", "bard"];
export const KINDS: EnemyKind[] = ["slime", "goblin", "orc", "golem", "wyvern", "lich", "mimic", "dragon"];

export type RaidStatus = "open" | "defeated";

export interface PitchIn {
  id: string;
  by: string;
  job: JobLine;
  note: string;
  pr?: string;
  damage: number;
  at: string;
  look?: { race?: string; build?: "feminine" | "masculine" };
}

export interface RaidBounty {
  id: string;
  title: string;
  repo?: string;
  description: string;
  kind: EnemyKind;
  stage: number;
  maxHp: number;
  hp: number;
  bounty: string;
  note?: string;
  creator: string;
  status: RaidStatus;
  createdAt: string;
  defeatedAt?: string;
  pitches: PitchIn[];
  source?: string;
}

export interface RaidBook {
  version: 1;
  raids: RaidBounty[];
}

export interface LeaderboardRow {
  by: string;
  job: JobLine;
  damage: number;
  share: number;
  pitches: number;
  prs: string[];
}

export interface PostInput {
  title: string;
  repo?: string;
  description?: string;
  kind?: string;
  stage?: number;
  hp?: number;
  bounty?: string;
  note?: string;
  creator?: string;
  source?: string;
}

export interface PitchInput {
  by: string;
  job?: string;
  note: string;
  pr?: string;
  damage?: number;
  look?: { race?: string; build?: "feminine" | "masculine" };
}

const MAX_TITLE = 80;
const MAX_TEXT = 2000;
const MAX_NAME = 40;
const MAX_BOUNTY = 200;
const MAX_HP = 999;

export function raidsFile(projectDir: string): string {
  return join(projectDir, ".fcrpg", "raids.json");
}

export function emptyBook(): RaidBook {
  return { version: 1, raids: [] };
}

export function loadRaids(projectDir: string): RaidBook {
  const file = raidsFile(projectDir);
  if (!existsSync(file)) return emptyBook();
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as RaidBook;
    const raids = Array.isArray(raw.raids) ? raw.raids.map(normalizeRaid).filter((r): r is RaidBounty => !!r) : [];
    return { version: 1, raids };
  } catch {
    return emptyBook();
  }
}

export function saveRaids(projectDir: string, book: RaidBook): void {
  mkdirSync(join(projectDir, ".fcrpg"), { recursive: true });
  writeFileSync(raidsFile(projectDir), JSON.stringify({ version: 1, raids: book.raids }, null, 2) + "\n");
}

export function cleanLine(s: unknown, max = 200): string {
  return String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function cleanText(s: unknown, max = MAX_TEXT): string {
  return String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

export function asKind(value: unknown): EnemyKind {
  const k = String(value ?? "").toLowerCase();
  return (KINDS as string[]).includes(k) ? k as EnemyKind : DEFAULT_KIND;
}

export function asJob(value: unknown): JobLine {
  const j = String(value ?? "").toLowerCase();
  return (JOBS as string[]).includes(j) ? j as JobLine : "fighter";
}

export function asHp(value: unknown, fallback = DEFAULT_HP): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(MAX_HP, n);
}

export function asDamage(value: unknown, fallback = DEFAULT_DAMAGE): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(MAX_HP, n);
}

export function asStage(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_STAGE;
  return Math.max(0, Math.min(2, n));
}

/** https repo URL or owner/name; anything else is dropped. */
export function publicRepo(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const raw = url.trim();
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) return raw;
  const ssh = raw.match(/^git@([^:]+):(.+?)(\.git)?$/);
  const u = ssh ? `https://${ssh[1]}/${ssh[2]}` : raw.replace(/\.git$/, "");
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:") return undefined;
    return `https://${parsed.host}${parsed.pathname}`.replace(/\/$/, "");
  } catch { return undefined; }
}

export function publicUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    return parsed.toString();
  } catch { return undefined; }
}

function newId(prefix: string): string {
  return prefix + randomBytes(4).toString("hex");
}

function remainingHp(maxHp: number, pitches: PitchIn[]): number {
  const dealt = pitches.reduce((n, p) => n + p.damage, 0);
  return Math.max(0, maxHp - dealt);
}

function applyHp(raid: RaidBounty): RaidBounty {
  raid.hp = remainingHp(raid.maxHp, raid.pitches);
  if (raid.hp <= 0) {
    raid.status = "defeated";
    raid.defeatedAt ??= new Date().toISOString();
  } else {
    raid.status = "open";
    delete raid.defeatedAt;
  }
  return raid;
}

function normalizePitch(raw: unknown): PitchIn | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const by = cleanLine(p.by, MAX_NAME);
  const note = cleanText(p.note, 400);
  if (!by || !note) return null;
  const look = p.look && typeof p.look === "object" ? p.look as PitchIn["look"] : undefined;
  return {
    id: cleanLine(p.id, 24) || newId("p"),
    by,
    job: asJob(p.job),
    note,
    pr: publicUrl(typeof p.pr === "string" ? p.pr : undefined),
    damage: asDamage(p.damage),
    at: typeof p.at === "string" && p.at ? p.at : new Date().toISOString(),
    look: look ? { race: look.race, build: look.build === "masculine" ? "masculine" : look.build === "feminine" ? "feminine" : undefined } : undefined,
  };
}

function normalizeRaid(raw: unknown): RaidBounty | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = cleanLine(r.title, MAX_TITLE);
  if (!title) return null;
  const pitches = Array.isArray(r.pitches) ? r.pitches.map(normalizePitch).filter((p): p is PitchIn => !!p) : [];
  const maxHp = asHp(r.maxHp ?? r.hp);
  const raid: RaidBounty = {
    id: cleanLine(r.id, 24) || newId("r"),
    title,
    repo: publicRepo(typeof r.repo === "string" ? r.repo : undefined),
    description: cleanText(r.description ?? r.title),
    kind: asKind(r.kind),
    stage: asStage(r.stage ?? DEFAULT_STAGE),
    maxHp,
    hp: maxHp,
    bounty: cleanLine(r.bounty, MAX_BOUNTY) || "Glory and a share of the gold",
    note: cleanLine(r.note, MAX_BOUNTY) || undefined,
    creator: cleanLine(r.creator, MAX_NAME) || "Guild Master",
    status: "open",
    createdAt: typeof r.createdAt === "string" && r.createdAt ? r.createdAt : new Date().toISOString(),
    pitches,
    source: publicUrl(typeof r.source === "string" ? r.source : undefined),
  };
  return applyHp(raid);
}

export function findRaid(book: RaidBook, idOrCode: string): RaidBounty | undefined {
  const key = String(idOrCode ?? "").replace(/\s+/g, "").trim();
  if (!key) return undefined;
  const upper = key.toUpperCase();
  const short = upper.startsWith(RAID_PREFIX) ? key.slice(RAID_PREFIX.length) : key;
  return book.raids.find((r) =>
    r.id === key || r.id === short || r.id.toLowerCase() === short.toLowerCase()
    || shortCode(r) === upper || inviteCode(r) === key);
}

export function shortCode(raid: RaidBounty): string {
  return RAID_PREFIX + raid.id.toUpperCase();
}

function b64urlEncode(text: string): string {
  return Buffer.from(text, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlDecode(text: string): string {
  const pad = text.length % 4 === 0 ? "" : "=".repeat(4 - (text.length % 4));
  return Buffer.from(text.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
}

/** Compact share payload: enough to rebuild the boss and every pitch-in. */
export function invitePayload(raid: RaidBounty): Record<string, unknown> {
  return {
    v: 1,
    id: raid.id,
    t: raid.title,
    repo: raid.repo,
    d: raid.description,
    k: raid.kind,
    s: raid.stage,
    max: raid.maxHp,
    b: raid.bounty,
    n: raid.note,
    c: raid.creator,
    at: raid.createdAt,
    src: raid.source,
    p: raid.pitches.map((p) => ({ i: p.id, by: p.by, j: p.job, n: p.note, pr: p.pr, dmg: p.damage, at: p.at, look: p.look })),
  };
}

export function inviteCode(raid: RaidBounty): string {
  return RAID_PREFIX + b64urlEncode(JSON.stringify(invitePayload(raid)));
}

export function decodeInvite(code: string): RaidBounty {
  const raw = String(code ?? "").replace(/\s+/g, "").trim();
  if (!raw.toUpperCase().startsWith(RAID_PREFIX)) throw new Error("That is not a Raid Invite Code. It should start with FCRPG-RAID-.");
  const body = raw.slice(RAID_PREFIX.length);
  if (!body) throw new Error("That Raid Invite Code is empty.");
  // Short local codes (FCRPG-RAID-R1A2B3C4) are looked up, not decoded.
  if (body.length <= 16 && /^[A-Za-z0-9]+$/.test(body)) throw new Error("SHORT");
  let parsed: unknown;
  try { parsed = JSON.parse(b64urlDecode(body)); }
  catch { throw new Error("That Raid Invite Code could not be read."); }
  if (!parsed || typeof parsed !== "object") throw new Error("That Raid Invite Code could not be read.");
  const p = parsed as Record<string, unknown>;
  const pitches = Array.isArray(p.p) ? p.p.map((row) => {
    const x = row as Record<string, unknown>;
    return normalizePitch({ id: x.i, by: x.by, job: x.j, note: x.n, pr: x.pr, damage: x.dmg, at: x.at, look: x.look });
  }).filter((x): x is PitchIn => !!x) : [];
  const raid = normalizeRaid({
    id: p.id, title: p.t, repo: p.repo, description: p.d, kind: p.k, stage: p.s,
    maxHp: p.max, bounty: p.b, note: p.n, creator: p.c, createdAt: p.at, source: p.src, pitches,
  });
  if (!raid) throw new Error("That Raid Invite Code is missing a boss title.");
  return raid;
}

export function postBounty(book: RaidBook, input: PostInput): RaidBounty {
  const title = cleanLine(input.title, MAX_TITLE);
  if (!title) throw new Error("A Boss Bounty needs a title.");
  const raid = normalizeRaid({
    id: newId("r"),
    title,
    repo: input.repo,
    description: input.description || title,
    kind: input.kind ?? DEFAULT_KIND,
    stage: input.stage ?? DEFAULT_STAGE,
    maxHp: asHp(input.hp, DEFAULT_HP),
    bounty: input.bounty,
    note: input.note,
    creator: input.creator,
    source: input.source,
    createdAt: new Date().toISOString(),
    pitches: [],
  });
  if (!raid) throw new Error("A Boss Bounty needs a title.");
  book.raids.push(raid);
  return raid;
}

function mergeRaid(into: RaidBounty, incoming: RaidBounty): RaidBounty {
  const have = new Set(into.pitches.map((p) => p.id));
  for (const p of incoming.pitches) if (!have.has(p.id)) { into.pitches.push(p); have.add(p.id); }
  if (!into.repo && incoming.repo) into.repo = incoming.repo;
  if (!into.source && incoming.source) into.source = incoming.source;
  if (incoming.description.length > into.description.length) into.description = incoming.description;
  return applyHp(into);
}

export function importInvite(book: RaidBook, code: string): RaidBounty {
  const trimmed = String(code ?? "").replace(/\s+/g, "").trim();
  try {
    const decoded = decodeInvite(trimmed);
    const existing = book.raids.find((r) => r.id === decoded.id);
    if (existing) return mergeRaid(existing, decoded);
    book.raids.push(decoded);
    return decoded;
  } catch (e) {
    if (e instanceof Error && e.message === "SHORT") {
      const found = findRaid(book, trimmed);
      if (!found) throw new Error("No Raid Bounty matches that code on this board. Paste the full invite from the poster.");
      return found;
    }
    // Bare id
    const found = findRaid(book, trimmed);
    if (found) return found;
    throw e;
  }
}

export function joinRaid(book: RaidBook, code: string): RaidBounty {
  return importInvite(book, code);
}

export function pitchIn(book: RaidBook, idOrCode: string, input: PitchInput): { raid: RaidBounty; pitch: PitchIn } {
  const raid = findRaid(book, idOrCode) ?? (() => { throw new Error("No such Raid Bounty."); })();
  if (raid.status === "defeated" || raid.hp <= 0) throw new Error("That Boss is already defeated.");
  const by = cleanLine(input.by, MAX_NAME);
  const note = cleanText(input.note, 400);
  if (!by) throw new Error("A Pitch-In Strike needs a contributor name.");
  if (!note) throw new Error("A Pitch-In Strike needs a contribution summary.");
  const damage = Math.min(raid.hp, asDamage(input.damage));
  const pitch: PitchIn = {
    id: newId("p"),
    by,
    job: asJob(input.job),
    note,
    pr: publicUrl(input.pr),
    damage,
    at: new Date().toISOString(),
    look: input.look,
  };
  raid.pitches.push(pitch);
  applyHp(raid);
  return { raid, pitch };
}

export function leaderboard(raid: RaidBounty): LeaderboardRow[] {
  const rows = new Map<string, LeaderboardRow>();
  for (const p of raid.pitches) {
    const key = p.by.toLowerCase();
    const row = rows.get(key) ?? { by: p.by, job: p.job, damage: 0, share: 0, pitches: 0, prs: [] };
    row.damage += p.damage;
    row.pitches += 1;
    row.job = p.job;
    if (p.pr && !row.prs.includes(p.pr)) row.prs.push(p.pr);
    rows.set(key, row);
  }
  const credited = [...rows.values()].reduce((n, r) => n + r.damage, 0);
  const total = Math.max(1, credited);
  return [...rows.values()]
    .map((r) => ({ ...r, share: +(r.damage / total).toFixed(3) }))
    .sort((a, b) => b.damage - a.damage || a.by.localeCompare(b.by));
}

export function raidView(raid: RaidBounty): RaidBounty & { invite: string; short: string; board: LeaderboardRow[] } {
  return { ...raid, invite: inviteCode(raid), short: shortCode(raid), board: leaderboard(raid) };
}

export function listViews(book: RaidBook): Array<ReturnType<typeof raidView>> {
  return book.raids.map(raidView);
}

/** Structured GitHub Issue body other guilds can paste or sync. */
export function exportBountyMarkdown(raid: RaidBounty): string {
  const payload = {
    format: RAID_FORMAT,
    version: 1,
    invite: inviteCode(raid),
    raid: invitePayload(raid),
  };
  const lines = [
    `# Raid Boss Bounty: ${raid.title}`,
    "",
    `**Boss HP:** ${raid.hp}/${raid.maxHp}  `,
    `**Species:** ${raid.kind} · stage ${raid.stage}  `,
    `**Bounty:** ${raid.bounty}  `,
    raid.repo ? `**Repo:** ${raid.repo}  ` : "",
    `**Posted by:** ${raid.creator}  `,
    `**Invite:** \`${shortCode(raid)}\``,
    "",
    raid.description,
    "",
    raid.note ? `> ${raid.note}` : "",
    "",
    "## Pitch in",
    "",
    "Comment with a `fcrpg-pitch` block, or open a PR that mentions this issue.",
    "",
    "```fcrpg-pitch",
    JSON.stringify({ by: "your-handle", job: "fighter", note: "what you did", damage: 1 }, null, 2),
    "```",
    "",
    "```fcrpg-bounty",
    JSON.stringify(payload, null, 2),
    "```",
    "",
  ];
  return lines.filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n").trim() + "\n";
}

export function parseBountyMarkdown(text: string): RaidBounty | null {
  const fence = text.match(/```fcrpg-bounty\s*([\s\S]*?)```/i);
  const blob = fence?.[1] ?? (text.includes(RAID_FORMAT) ? text : "");
  if (!blob.trim()) return null;
  try {
    const parsed = JSON.parse(blob) as { raid?: Record<string, unknown>; invite?: string };
    if (parsed.invite) {
      try { return decodeInvite(parsed.invite); } catch { /* fall through to raid payload */ }
    }
    if (parsed.raid) {
      const r = parsed.raid;
      const pitches = Array.isArray(r.p) ? r.p.map((row) => {
        const x = row as Record<string, unknown>;
        return normalizePitch({ id: x.i ?? x.id, by: x.by, job: x.j ?? x.job, note: x.n ?? x.note, pr: x.pr, damage: x.dmg ?? x.damage, at: x.at, look: x.look });
      }).filter((x): x is PitchIn => !!x) : [];
      return normalizeRaid({
        id: r.id, title: r.t ?? r.title, repo: r.repo, description: r.d ?? r.description, kind: r.k ?? r.kind,
        stage: r.s ?? r.stage, maxHp: r.max ?? r.maxHp, bounty: r.b ?? r.bounty, note: r.n ?? r.note,
        creator: r.c ?? r.creator, createdAt: r.at ?? r.createdAt, source: r.src ?? r.source, pitches,
      });
    }
    return normalizeRaid(parsed as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function parsePitchMarkdown(text: string): PitchInput | null {
  const fence = text.match(/```fcrpg-pitch\s*([\s\S]*?)```/i);
  if (!fence) return null;
  try {
    const p = JSON.parse(fence[1]) as Record<string, unknown>;
    const by = cleanLine(p.by, MAX_NAME);
    const note = cleanText(p.note ?? p.contribution, 400);
    if (!by || !note) return null;
    return { by, job: typeof p.job === "string" ? p.job : undefined, note, pr: typeof p.pr === "string" ? p.pr : undefined, damage: p.damage !== undefined ? Number(p.damage) : undefined };
  } catch { return null; }
}

export function githubToken(): string | undefined {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || undefined;
}

export async function ghAvailable(cwd: string): Promise<boolean> {
  const r = await runProcess("gh", ["--version"], { cwd, timeoutMs: 8_000 });
  return r.code === 0;
}

interface GhComment { body?: string; author?: { login?: string }; url?: string }
interface GhIssue { number: number; title: string; body?: string; url: string; comments?: GhComment[] }
interface GhPr { number: number; title: string; url: string; author?: { login?: string }; body?: string }

/**
 * Pull contributor pitches from a GitHub issue (comments + linked PRs) when `gh`
 * or a token is available. Offline boards skip this and keep using raids.json.
 */
export async function syncRaidFromGithub(book: RaidBook, raidId: string, cwd: string, opts: { repo?: string; issue?: number } = {}): Promise<{ raid: RaidBounty; added: number }> {
  const raid = findRaid(book, raidId);
  if (!raid) throw new Error("No such Raid Bounty.");
  if (!(await ghAvailable(cwd)) && !githubToken()) {
    throw new Error("GitHub sync needs the gh CLI or a GITHUB_TOKEN. The Raid Board still works offline with invite codes.");
  }
  const repo = opts.repo ?? raid.repo;
  const issueNo = opts.issue ?? issueNumber(raid.source);
  if (!issueNo) throw new Error("This bounty has no GitHub issue to sync. Export it first, or pass the issue number.");
  const args = ["issue", "view", String(issueNo), "--json", "number,title,body,url,comments"];
  if (repo) args.push("--repo", repo.includes("github.com") ? repo.replace(/^https:\/\/github.com\//, "") : repo);
  const viewed = await runProcess("gh", args, { cwd, timeoutMs: 60_000 });
  if (viewed.code !== 0) throw new Error(`gh couldn't read the issue: ${viewed.stderr.trim() || viewed.stdout.trim()}`);
  const issue = JSON.parse(viewed.stdout || "{}") as GhIssue;
  raid.source = issue.url || raid.source;
  const fromBody = parseBountyMarkdown(issue.body ?? "");
  if (fromBody) mergeRaid(raid, fromBody);

  let added = 0;
  const seen = new Set(raid.pitches.map((p) => `${p.by.toLowerCase()}|${p.note}`));
  for (const c of issue.comments ?? []) {
    const pitch = parsePitchMarkdown(c.body ?? "");
    if (!pitch) continue;
    const key = `${pitch.by.toLowerCase()}|${pitch.note}`;
    if (seen.has(key) || raid.status === "defeated") continue;
    pitchIn(book, raid.id, pitch);
    seen.add(key);
    added++;
  }

  const prArgs = ["pr", "list", "--state", "all", "--json", "number,title,url,author,body", "--limit", "30", "--search", `${issueNo}`];
  if (repo) prArgs.push("--repo", repo.includes("github.com") ? repo.replace(/^https:\/\/github.com\//, "") : repo);
  const prs = await runProcess("gh", prArgs, { cwd, timeoutMs: 60_000 });
  if (prs.code === 0) {
    for (const pr of JSON.parse(prs.stdout || "[]") as GhPr[]) {
      const fromPr = parsePitchMarkdown(pr.body ?? "");
      const by = fromPr?.by || pr.author?.login || "contributor";
      const note = fromPr?.note || pr.title;
      const key = `${by.toLowerCase()}|${note}`;
      if (seen.has(key) || raid.status === "defeated") continue;
      pitchIn(book, raid.id, { by, job: fromPr?.job, note, pr: pr.url, damage: fromPr?.damage ?? 1 });
      seen.add(key);
      added++;
    }
  }
  applyHp(raid);
  return { raid, added };
}

function issueNumber(url: string | undefined): number | undefined {
  if (!url) return undefined;
  const m = url.match(/\/issues\/(\d+)/);
  return m ? Number(m[1]) : undefined;
}

/** Seed a lively practice raid so the demo board already shows a co-op fight. */
export function seedDemoRaids(projectDir: string): RaidBook {
  const book = loadRaids(projectDir);
  if (book.raids.length) return book;
  const raid = postBounty(book, {
    title: "Checkout fails for some users",
    repo: "fantasy-code-rpg/demo",
    description: "A hydra of checkout bugs: empty carts, tax rounding, and a stuck spinner. Split the work and strike together.",
    kind: "dragon",
    stage: 2,
    hp: 8,
    bounty: "40 G + credit in the changelog",
    note: "Open to any guild. Share the Raid Invite Code.",
    creator: "Aria",
  });
  pitchIn(book, raid.id, { by: "Rook", job: "thief", note: "Reproduced the empty-cart crash and added a failing test.", pr: "https://github.com/fantasy-code-rpg/demo/pull/12", damage: 2 });
  pitchIn(book, raid.id, { by: "Mira", job: "mage", note: "Mapped the tax rounding path and wrote the plan.", damage: 1 });
  pitchIn(book, raid.id, { by: "Cass", job: "cleric", note: "Reviewed the spinner timeout and listed remaining checks.", pr: "https://github.com/fantasy-code-rpg/demo/pull/14", damage: 2 });
  saveRaids(projectDir, book);
  return book;
}

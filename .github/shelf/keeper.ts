// The keeper of the shared shelf. GitHub runs it when somebody hands in a spell, reports one, or the owner decides.
//
// Everything a stranger wrote is data here. It is read over GitHub's API, parsed by the game's own reader, and
// shown inside a code block. None of it is ever part of a command, a file name or a program.
//
//   look     read a handed-in spell, check it, and answer with every word and a one-time approval word
//   report   hide a reported spell at once, until the owner has looked
//   decide   the owner typed approve-…, restore-… or withdraw-…; nobody else's word counts
//
// The shelf is one file, shelf.json, on a branch of its own called "shelf". This never writes anywhere else.

import { createHash, randomBytes } from "node:crypto";
import { cleanLine } from "../../src/heroes.ts";
import { blocks, emptyShelf, letter, nextLetter, parseShelf, shareProblems, type SharedShelf, type ShareProblem } from "../../src/shelf.ts";
import { familyOf, readSpellShare, writeSpell, type Spell } from "../../src/spells.ts";

const BRANCH = "shelf", FILE = "shelf.json";
/** GitHub's own account for a workflow's comments. */
const KEEPER_ID = 41898282;
/** Every edit of a form is another look, so there is an end to it. */
export const MAX_ANSWERS = 10;
/** Strangers can report, so they can't be allowed to empty the shelf: past this many, a report waits for the owner. */
export const MAX_HIDDEN = 3;

const WORDS: Record<ShareProblem, string> = {
  long: "It is over 6,000 characters.", plain: "It doesn't say in one line what it does.", same: "A shared spell already has this name.",
  changes: "It doesn't say what is different from the spell it came from.", licence: "It needs an open licence, and a version needs the licence of the spell it came from.",
  runs: "It talks about running or installing programs.", web: "It points to web addresses.", secrets: "It mentions passwords or keys.",
  overrides: "It talks about ignoring rules.", private: "Something in it looks private: a folder, a mail address or a long code.",
  parent: "The spell it came from isn't shared.", twin: "It is nearly the same as a shared spell.", here: "These words are shared already, or this spell was withdrawn.",
};

export interface Issue { number: number; title: string; body: string | null; state: string; user: { id: number; type: string }; pull_request?: unknown }
export interface Comment { id: number; body: string; user: { id: number; type: string }; performed_via_github_app?: unknown; issue_url: string }
/** What the keeper needs from GitHub, so a test can stand in for it. */
export interface Hub {
  issue(n: number): Promise<Issue>;
  comment(id: number): Promise<Comment>;
  comments(n: number): Promise<Comment[]>;
  say(n: number, text: string): Promise<void>;
  lock(n: number): Promise<void>;
  close(n: number, done: boolean): Promise<void>;
  ownerId(): Promise<number>;
  shelf(): Promise<{ text: string; sha?: string }>;
  /** Saves only if nobody else saved since `sha`. */
  save(text: string, sha: string | undefined, why: string): Promise<boolean>;
}

/** One field of a GitHub form, as it arrives in the issue's text. */
export function field(body: string | null, label: string): string {
  const parts = `\n${(body ?? "").replace(/\r\n?/g, "\n")}`.split(/\n### /);
  const hit = parts.find((p) => p.split("\n", 1)[0].trim() === label);
  const v = hit ? hit.slice(hit.indexOf("\n") + 1).trim() : "";
  return v === "_No response_" ? "" : v.replace(/^```\w*\n([\s\S]*?)\n```$/, "$1").trim();
}

const digest = (issue: Issue, what: string): string => createHash("sha256").update(`${issue.number}\0${issue.user.id}\0${what}`).digest("hex");
/** The last line of an offer. Only this line says which words work and for which text: the text above it is a stranger's. */
const seal = (hash: string, ...words: string[]): string => `\n\n<sub>Checked text: sha256 ${hash} for ${words.join(" ")}</sub>`;
const SEAL = /\n\n<sub>Checked text: sha256 ([0-9a-f]{64}) for ([a-z0-9 -]+)<\/sub>$/;
/** Shown whole, inside a fence that nothing in the text can close, so no word of it is a link, a mention or a heading. */
function fenced(text: string): string {
  const fence = "`".repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return `${fence}text\n${wrapped(text)}\n${fence}`;
}
/** Characters that take no space, turn the reading direction or look like nothing. A reader couldn't know they are there. */
const UNSEEN = /[\p{Cf}\p{Co}\p{Zl}\p{Zp}\u0000-\u0008\u000b-\u001f\u007f-\u009f\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\ufe00-\ufe0f\uffa0]/u;
const WIDTH = 88;
const wide = (s: string): number => [...s].reduce((n, c) => n + (c === "\t" ? 8 : /[\u1100-\uffdc]|[\u{1f000}-\u{3ffff}]/u.test(c) ? 2 : 1), 0);
/** GitHub doesn't wrap a code block, so a long line would run out of sight. Only line breaks are added, and a long gap is shortened. */
export function wrapped(text: string): string {
  return text.split("\n").flatMap((line) => {
    const out: string[] = [];
    let now = "";
    for (const part of line.match(/\s+|\S+/g) ?? []) {
      for (const bit of wide(part) < WIDTH - 2 ? [part] : /^\s/.test(part) ? ["    "] : [...part]) {
        if (wide(now) + wide(bit) > WIDTH) { out.push(now); now = "↪ "; }
        now += bit;
      }
    }
    return [...out, now];
  }).join("\n");
}
const oneTime = (): string => randomBytes(4).toString("hex");

interface HandedIn { spell: Spell; text: string; hall: boolean; hash: string; problems: ShareProblem[] }

function handedIn(issue: Issue, shelf: SharedShelf): HandedIn {
  // Where it came from and which numeral it had are the player's own business, and nobody picks their own letter.
  const { source: _s, mark: _m, ...spell } = readSpellShare(field(issue.body, "Spell code")), text = writeSpell(spell);
  if (UNSEEN.test(text)) throw new Error("It has characters in it that nobody can see.");
  const hall = Boolean(field(issue.body, "Name for the Hall of Helpers"));
  const problems = shareProblems(spell, shelf);
  // A small fix keeps its letter, but only its own author may make one.
  const old = shelf.spells.find((s) => s.key === spell.key);
  if (old && old.by !== issue.user.id && !problems.includes("here")) problems.push("here");
  return { spell, text, hall, problems, hash: digest(issue, `spell\0${hall}\0${text}`) };
}

/** Forms have a box to tick, but an issue can be opened without the form. */
const agreed = (issue: Issue): boolean => /^- \[x\] /i.test(field(issue.body, "Before you share"));
const mine = async (hub: Hub, n: number): Promise<Comment[]> => (await hub.comments(n)).filter((c) => c.user.id === KEEPER_ID);

async function read(hub: Hub): Promise<{ shelf: SharedShelf; sha?: string }> {
  const { text, sha } = await hub.shelf(), shelf = text ? parseShelf(text) : emptyShelf();
  // The game skips an entry it can't read. Saving that would lose it and free its letter, so the keeper stops instead.
  if (text && (JSON.parse(text) as SharedShelf).spells.length !== shelf.spells.length) throw new Error("Something in shelf.json can't be read. Fix it by hand first.");
  return { shelf, sha };
}

/** Change the shelf. If somebody else changed it meanwhile, look again and redo the decision on what is there now. */
async function change(hub: Hub, why: string, fn: (shelf: SharedShelf) => string): Promise<string> {
  for (let i = 0; i < 4; i++) {
    const { shelf, sha } = await read(hub), said = fn(shelf);
    if (await hub.save(`${JSON.stringify(shelf, null, 1)}\n`, sha, why)) return said;
  }
  throw new Error("The shelf kept changing. Run this again.");
}

export async function look(hub: Hub, n: number): Promise<void> {
  const issue = await hub.issue(n);
  if (issue.pull_request || issue.state !== "open") return;
  const before = (await mine(hub, n)).length;
  if (before >= MAX_ANSWERS) return;
  const say = (text: string): Promise<void> => hub.say(n, before === MAX_ANSWERS - 1 ? `This is my last look at this form. To change the spell after this, hand it in again as a new one.\n\n${text}` : text);
  if (!agreed(issue)) { await say("The box under “Before you share” isn't ticked, so I haven't looked at the spell. Tick it and I'll look by myself."); return; }
  let it: HandedIn;
  try { it = handedIn(issue, (await read(hub)).shelf); } catch (e) {
    await say(`I couldn't read a spell in this form. In the game, open the Library, pick your spell, then Share with everyone. Edit this issue to try again.\n\n${fenced(cleanLine(e instanceof Error ? e.message : e, 200))}`);
    return;
  }
  const list = it.problems.map((p) => `- ${WORDS[p]}`).join("\n");
  if (blocks(it.problems)) { await say(`Thank you! This can't go on the shelf yet:\n\n${list}\n\nChange it in the game and edit this issue with the new code. I'll look again by myself.`); return; }
  const word = `approve-${oneTime()}`;
  // From here on only people of this project can comment, so nobody can put a different text next to the word.
  await hub.lock(n);
  await say(`Thank you! The automatic check found ${it.problems.length ? `something to look at twice:\n\n${list}` : "nothing wrong"}${it.problems.length ? "" : "."}\n\nA person reads every word before it goes on the shelf. This is all of it. A line that starts with ↪ goes on from the line above.\n\n${fenced(it.text)}\n\n**For the owner:** to put exactly this text on the shelf, comment \`${word}\`. To say no, close the issue. If the text above changes, this word stops working.${seal(it.hash, word)}`);
}

export async function report(hub: Hub, n: number): Promise<void> {
  const issue = await hub.issue(n), key = field(issue.body, "Spell key");
  if (issue.pull_request || issue.state !== "open") return;
  const { shelf } = await read(hub), s = shelf.spells.find((x) => x.key === key && x.text);
  if (!s) { await hub.say(n, "I don't know a shared spell with that key. In the game, open the spell and pick Report."); return; }
  if ((await mine(hub, n)).length >= MAX_ANSWERS) return;
  // The owner has read these exact words after an earlier report, so one stranger's word no longer takes them away.
  const wait = s.hidden ? "" : s.cleared ? "The owner has read this spell after an earlier report and put it back, so it still shows until the owner has looked again." : shelf.spells.filter((x) => x.hidden).length >= MAX_HIDDEN ? `The spell still shows: ${MAX_HIDDEN} others are hidden already, so this one waits for the owner.` : "";
  if (!s.hidden && !wait) await change(hub, `Hide ${key}`, (now) => { const x = now.spells.find((y) => y.key === key && y.text); if (x) x.hidden = true; return ""; });
  const id = oneTime();
  await hub.lock(n);
  await hub.say(n, `Thank you for looking out for other players. ${wait || "The spell is hidden for everyone until the owner has looked."}\n\n${fenced(s.text!)}\n\n**For the owner:** \`restore-${id}\` shows it again. \`withdraw-${id}\` takes it off for good.${seal(digest(issue, `report\0${key}\0${s.text}`), `restore-${id}`, `withdraw-${id}`)}`);
}

/** The owner's word, and only theirs: typed by the person, not posted by an app, and naming the exact text the keeper showed. */
export async function decide(hub: Hub, n: number, commentId: number): Promise<void> {
  const [issue, c, owner] = [await hub.issue(n), await hub.comment(commentId), await hub.ownerId()];
  const m = /^(approve|restore|withdraw)-([0-9a-f]{8})$/.exec(c.body.trim());
  if (!m || issue.pull_request || issue.state !== "open" || !c.issue_url.endsWith(`/issues/${n}`)) return;
  if (c.user.id !== owner || c.user.type !== "User" || c.performed_via_github_app) return;
  const word = m[0], act = m[1];
  const hash = (await mine(hub, n)).map((x) => SEAL.exec(x.body)).filter((x) => x && x[2].split(" ").includes(word)).at(-1)?.[1];
  if (!hash) { await hub.say(n, "I never offered that word here. Copy it from my newest comment."); return; }

  const said = await (act === "approve"
    ? change(hub, `Share a spell from #${n}`, (shelf) => {
      const it = handedIn(issue, shelf);
      if (it.hash !== hash) throw new Refuse("The text changed after I showed it to you, so I didn't use your word. Read my newest comment.");
      if (blocks(it.problems)) throw new Refuse(`Something changed since I checked it:\n\n${it.problems.map((p) => `- ${WORDS[p]}`).join("\n")}`);
      const { spell } = it, family = familyOf(spell), old = shelf.spells.find((s) => s.key === spell.key);
      const mark = old ? old.letter : spell.parent ? nextLetter(shelf, family) : undefined;
      const next = { key: spell.key, family, ...(mark ? { letter: mark } : {}), text: it.text, by: issue.user.id, ...(it.hall ? { hall: true as const } : {}), at: new Date().toISOString().slice(0, 10) };
      if (old) shelf.spells[shelf.spells.indexOf(old)] = next; else shelf.spells.push(next);
      return `It's on the shelf${mark ? ` as **${letter(mark)}**` : ""}. Players see it the next time they open the Library. Thank you for sharing it!`;
    })
    : change(hub, `${act === "restore" ? "Show" : "Withdraw"} a reported spell`, (shelf) => {
      const key = field(issue.body, "Spell key"), s = shelf.spells.find((x) => x.key === key);
      if (!s?.text || digest(issue, `report\0${key}\0${s.text}`) !== hash) throw new Refuse("The report or the spell changed after I showed it to you. Read my newest comment.");
      delete s.hidden;
      if (act === "restore") s.cleared = true;
      // The letter stays taken, so it never comes to mean another spell.
      if (act === "withdraw") { delete s.text; delete s.hall; s.withdrawn = true; }
      return act === "restore" ? "It shows again." : "It's off the shelf for good. Heroes who carried it have lost it.";
    })).then((text) => ({ text, done: true }), (e: unknown) => { if (e instanceof Refuse) return { text: e.message, done: false }; throw e; });
  await hub.say(n, said.text);
  if (said.done) await hub.close(n, true);
}
class Refuse extends Error {}

// ---------- GitHub ----------

export function github(token: string, repo: string, get: typeof fetch = fetch): Hub {
  const call = async (method: string, path: string, body?: unknown, accept = "application/vnd.github+json"): Promise<Response> =>
    get(`https://api.github.com/repos/${repo}${path}`, { method, headers: { authorization: `Bearer ${token}`, accept, "x-github-api-version": "2022-11-28", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const ok = async (r: Response): Promise<Response> => { if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${new URL(r.url).pathname}`); return r; };
  const json = async <T>(r: Promise<Response>): Promise<T> => await (await ok(await r)).json() as T;
  return {
    issue: (n) => json(call("GET", `/issues/${n}`)),
    comment: (id) => json(call("GET", `/issues/comments/${id}`)),
    comments: async (n) => {
      const all: Comment[] = [];
      for (let page = 1; page <= 10; page++) { const some = await json<Comment[]>(call("GET", `/issues/${n}/comments?per_page=100&page=${page}`)); all.push(...some); if (some.length < 100) break; }
      return all;
    },
    say: async (n, text) => { await ok(await call("POST", `/issues/${n}/comments`, { body: text })); },
    lock: async (n) => { await ok(await call("PUT", `/issues/${n}/lock`, { lock_reason: "resolved" })); },
    close: async (n, done) => { await ok(await call("PATCH", `/issues/${n}`, { state: "closed", state_reason: done ? "completed" : "not_planned" })); },
    ownerId: async () => (await json<{ owner: { id: number } }>(call("GET", ""))).owner.id,
    shelf: async () => {
      const files = await json<Array<{ name: string; sha: string }>>(call("GET", `/contents/?ref=${BRANCH}`)), f = files.find((x) => x.name === FILE);
      if (!f) return { text: "" };
      return { sha: f.sha, text: Buffer.from((await json<{ content: string }>(call("GET", `/git/blobs/${f.sha}`))).content, "base64").toString("utf8") };
    },
    save: async (text, sha, why) => {
      const r = await call("PUT", `/contents/${FILE}`, { message: why, branch: BRANCH, content: Buffer.from(text).toString("base64"), ...(sha ? { sha } : {}) });
      if (r.status === 409 || r.status === 422) return false;
      await ok(r); return true;
    },
  };
}

if (import.meta.main ?? process.argv[1]?.endsWith("keeper.ts")) {
  const { GITHUB_TOKEN = "", GITHUB_REPOSITORY = "", ISSUE = "", COMMENT = "" } = process.env, n = Number(ISSUE), hub = github(GITHUB_TOKEN, GITHUB_REPOSITORY);
  if (!Number.isInteger(n) || n < 1) throw new Error("No issue to look at.");
  const what = process.argv[2];
  if (what === "look") await look(hub, n);
  else if (what === "report") await report(hub, n);
  else if (what === "decide") await decide(hub, n, Number(COMMENT));
  else throw new Error("Usage: keeper.ts look|report|decide");
}

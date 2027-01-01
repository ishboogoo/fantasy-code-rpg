// What a question to the player shows. The battle screen's label is short because it moves; a yes or no needs the
// whole request. Nothing is cut without saying so, and nothing invisible can hide or push away what matters.

import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { normalizeTool, type HookCli } from "./hooks.ts";
import { publishSteps } from "./publishes.ts";

/** One publishing command: the action, what it acts on and where it goes. An empty list means the game found none. */
export interface AskStep {
  does: string; what: string[]; where: string[];
  /** The folder it runs in, when the command says so without any doubt. */
  folder?: string;
  /** The command as it was typed, when the game can't say for sure what it names. */
  written?: string;
}
export interface Question {
  /** The whole request, as the player reads it. */
  full: string;
  /** For publishing: what each command does, at most five of them. */
  steps?: AskStep[];
  /** How many more publishing commands there are. */
  more?: number;
  /** Something in it publishes that the game can't take apart. */
  unclear?: boolean;
}

/** Characters a reader can't see or can't tell from a plain space. */
const UNSEEN = "[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u034f\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u2028\\u2029\\u2800\\u3164\\ufe00-\\ufe0f\\uffa0]|[\\u{e0000}-\\u{e0fff}]|\\p{Cf}|\\p{Co}|\\p{Cs}|(?! )\\p{Zs}";
const MANY = new RegExp(`(?:${UNSEEN}){4,}`, "gu"), ONE = new RegExp(UNSEEN, "gu");

/** Text as the player can check it: every unseen character gets a name, and long gaps become a short note. */
export function readable(text: string): string {
  const named = text.replace(/\r\n/g, "\n").replace(MANY, (m) => `[${[...m].length} invisible characters]`)
    .replace(ONE, (c) => `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`);
  const out: string[] = [];
  let empty = 0;
  const gap = (): void => { out.push(...(empty > 2 ? [`[${empty} empty lines]`] : Array<string>(empty).fill(""))); empty = 0; };
  for (const l of named.split("\n")) { if (!l.trim()) { empty++; continue; } gap(); out.push(l); }
  gap();
  return out.join("\n").replace(/[ \t]{30,}/g, (m) => ` [${m.length} spaces] `);
}

/** One short line. A long one keeps both ends, because two of them may differ only at the end. */
function line(text: string): string {
  const s = readable(text).replace(/\s*\n\s*/g, " ↵ ");
  return s.length <= 300 ? s : `${s.slice(0, 180)} [… ${s.length - 280} more characters …] ${s.slice(-100)}`;
}

/** The package a plain `npm publish` in this folder would send, as its package.json says. */
function packageIn(folder: string, root: string): string | undefined {
  try {
    const p = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown; version?: unknown };
    const at = relative(root, folder).replace(/\\/g, "/");
    return typeof p.name === "string" && p.name ? `${p.name}${typeof p.version === "string" ? `@${p.version}` : ""} (${at && !at.startsWith("..") ? `${at}/` : ""}package.json)` : undefined;
  } catch { return undefined; }
}

/** The question for one tool call. `cwd` is where the hero stands, `root` the battle's own copy of the project. */
export function questionFor(cli: HookCli, toolName: string, input: Record<string, unknown>, publishing = false, cwd = process.cwd(), root = cwd): Question {
  const n = normalizeTool(cli, toolName, input);
  if (n.tool === "Bash") {
    const command = String(n.input.command ?? ""), q: Question = { full: readable(command) };
    if (!publishing) return q;
    // On Windows, Codex and Gemini run their commands in PowerShell. Claude Code says which shell it means.
    const { steps, unclear } = publishSteps(command, toolName === "PowerShell" || cli !== "claude" && process.platform === "win32");
    for (const s of steps) if (s.plain && !s.what.length && /^(?:npm|pnpm|yarn|bun) (?:npm )?publish$/.test(s.does)) {
      const here = packageIn(resolve(cwd, s.folder ?? "."), root);
      if (here) s.what.push(here);
    }
    q.steps = steps.slice(0, 5).map((s) => ({ does: line(s.does), ...(s.folder ? { folder: line(s.folder) } : {}), ...(s.written !== undefined ? { written: line(s.written) } : {}), what: s.what.slice(0, 6).map(line).concat(s.what.length > 6 ? [`+${s.what.length - 6}`] : []), where: s.where.slice(0, 6).map(line).concat(s.where.length > 6 ? [`+${s.where.length - 6}`] : []) }));
    if (steps.length > 5) q.more = steps.length - 5;
    if (unclear) q.unclear = true;
    return q;
  }
  const path = String(n.input.file_path ?? n.input.path ?? n.input.notebook_path ?? "");
  if (/^(?:Edit|Write|MultiEdit|NotebookEdit)$/.test(n.tool)) return { full: readable([...path.matchAll(/^\*\*\* (?:(?:Update|Add|Delete) File|Move to): .+$/gm)].map((m) => m[0].slice(4)).join("\n") || path) };
  if (/^(?:WebFetch|WebSearch)$/.test(n.tool)) return { full: readable([n.input.url, n.input.query, n.input.prompt].filter((x) => typeof x === "string" && x).join("\n")) };
  return { full: readable(`${n.tool.replace(/^mcp__/, "").replace(/__/g, " · ")}\n${JSON.stringify(n.input, null, 2)}`) };
}

/** The question in a terminal. */
export function askLines(a: { target: string; reason?: string; tool?: string } & Partial<Question>): string {
  const found = (of: string[]): string => of.join(", ") || "not found in the command; read it below";
  return [...(a.steps ?? []).flatMap((s) => [`Action: ${s.does}`, ...(s.folder ? [`  Folder: ${s.folder}`] : []),
    ...(s.written !== undefined ? ["  The game can't tell for sure what this names. As written:", `  ${s.written}`] : [`  Package or target: ${found(s.what)}`, `  Destination: ${found(s.where)}`])]),
    ...(a.unclear ? ["Part of this command publishes in a way the game can't take apart. Read all of it."] : []),
    ...(a.more ? [`And ${a.more} more publishing command(s).`] : []), ...(a.tool === "check" && a.reason ? [a.reason] : []),
    ...(a.steps ? ["Whole command:"] : []), ...(a.full ?? readable(a.target)).split("\n").map((l) => `  ${l}`)].map((l) => `    ${l}`).join("\n");
}

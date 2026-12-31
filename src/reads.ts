// Where a hero may look: inside the project, and nowhere else on your computer.
//
// The file tools name one path, which is easy to check. Shell commands need a little reading:
// this file splits a command into its parts the way a shell would, says which parts only look,
// and finds paths that lead outside the project (through "..", "~", wildcards or links too).
//
// This covers commands that only look. From Tier 2 a hero may run programs, and a program can
// open any file you can; only a sandbox changes that.

import { existsSync, lstatSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, matchesGlob, parse, relative, resolve } from "node:path";
import { homedir } from "node:os";

/** Where a hero stands and which folders it may look in. */
export interface ReadScope {
  /** The folder relative paths start from. */
  cwd: string;
  /** Folders a hero may read. The first one is the battle's own folder, the only one it may write in. */
  roots: string[];
  home?: string;
}

interface Word {
  /** The word as a Unix shell reads it. */
  text: string;
  /** The same word with its backslashes kept as folder separators (Windows). */
  win: string;
  /** Holds a variable whose value we don't know. */
  open: boolean;
  wild: boolean;
}

/**
 * Split a command into parts (`a | b && c` has three) made of words. `plain` is false when the command
 * does more than run its parts in order: writes to a file, runs a command inside another, and so on.
 */
export function shellParts(command: string, cwd = "", home = homedir()): { parts: Word[][]; plain: boolean } {
  const s = command.replace(/2>\s*\/dev\/null(?=[\s;&|)]|$)/g, " ");
  const known: Record<string, string> = { PWD: cwd, HOME: home, USERPROFILE: home, FCRPG_BASE: "" };
  const parts: Word[][] = [];
  let part: Word[] = [], word: Word | null = null, plain = true;
  const w = (): Word => (word ??= { text: "", win: "", open: false, wild: false });
  const add = (t: string, win = t) => { w().text += t; w().win += win; };
  const endWord = () => { if (word) part.push(word); word = null; };
  const endPart = () => { endWord(); if (part.length) parts.push(part); part = []; };
  /** Read a `$…` at i; returns the index after it. */
  const variable = (i: number): number => {
    const rest = s.slice(i);
    const m = rest.match(/^\$(?:env:)?([A-Za-z_]\w*)/i) ?? rest.match(/^\$\{(?:env:)?([A-Za-z_]\w*)\}/i);
    if (m) { if (m[1] in known) add(known[m[1]]); else w().open = true; return i + m[0].length; }
    if (rest.startsWith("$(") || rest.startsWith("${")) { plain = false; w().open = true; return i + 2; }
    if (/^\$[\w@*#?!$'"-]/.test(rest)) { w().open = true; return i + 1; }
    add("$"); return i + 1;
  };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) { plain = false; add(s.slice(i + 1)); break; }
      add(s.slice(i + 1, end)); i = end + 1;
    } else if (c === '"') {
      w();
      for (i++; i < s.length && s[i] !== '"';) {
        if (s[i] === "\\" && s[i + 1] === "\n") i += 2;
        else if (s[i] === "\\" && /["$`\\]/.test(s[i + 1] ?? "")) { add(s[i + 1], s[i + 1] === "\\" ? "\\" : s[i + 1]); i += 2; }
        else if (s[i] === "`") { plain = false; w().open = true; i++; }
        // A $ right before the closing quote is only a dollar sign ("^end$").
        else if (s[i] === "$" && s[i + 1] !== '"') i = variable(i);
        else { add(s[i]); i++; }
      }
      if (i >= s.length) plain = false;
      i++;
    } else if (c === "\\" && s[i + 1] === "\n") i += 2; // the line goes on
    else if (c === "\\") { add(s[i + 1] ?? "", /[\s"'$`|&;<>()*?[\]{}]/.test(s[i + 1] ?? " ") ? s[i + 1] ?? "" : `\\${s[i + 1]}`); i += 2; }
    else if (c === "$") i = variable(i);
    else if (/[\n;&|]/.test(c)) { endPart(); i++; }
    else if (/\s/.test(c)) { endWord(); i++; }
    else if (c === "<") { if (/[<(]/.test(s[i + 1] ?? "")) plain = false; endWord(); i++; }
    else if (/[>()`]/.test(c)) { plain = false; if (c === ">") endWord(); else endPart(); i++; }
    else if (c === "#" && !word) { while (i < s.length && s[i] !== "\n") i++; }
    else { if (/[*?[]/.test(c)) w().wild = true; add(c); i++; }
  }
  endPart();
  return { parts, plain };
}

const LOOKERS = /^(git\s+(log|status|diff|show|branch|ls-files|rev-parse|blame|grep)|ls|cat|head|tail|wc|grep|rg|find|pwd|echo|tree|file|stat|du|which|basename|dirname|sort|uniq|cut|sed|Get-ChildItem|Get-Content|Get-Location|Select-String|Get-Item|Test-Path|Resolve-Path|dir|type)(\s|$)/i;
/** These print their own words and open no file. */
const NO_FILES = /^(pwd|echo|which|basename|dirname|Get-Location)$/i;

/** Options that make a looking command write a file or run another program. */
function onlyLooks(part: Word[]): boolean {
  if (part.some((x) => x.open)) return false; // a variable we can't read could hold anything, a saved key included
  const words = part.map((x) => x.text);
  if (!LOOKERS.test(words.join(" "))) return false;
  const git = words[0].toLowerCase() === "git";
  const prog = git ? `git ${words[1]}` : words[0].toLowerCase();
  const args = words.slice(git ? 2 : 1);
  const plainArgs = args.filter((a) => !a.startsWith("-"));
  if (args.some((a) => a.length > 4 && "--output".startsWith(a.split("=")[0]))) return false;
  switch (prog) {
    case "find": return !args.some((a) => /^-(exec|execdir|ok|okdir|delete|fprint\w*|fls)$/.test(a));
    case "sort": return !args.some((a) => /^-[a-z]*o/i.test(a) || a.startsWith("--comp"));
    case "tree": return !args.some((a) => /^-\w*[oR]/.test(a));
    case "uniq": return plainArgs.length < 2;
    case "rg": return !args.some((a) => /^--(pre|hostname-bin)/.test(a));
    case "git grep": return !args.some((a) => /^-\w*O/.test(a) || a.startsWith("--op"));
    case "git branch": return !args.some((a) => /^-\w*[dDmMcCfu]/.test(a) || /^--(delete|move|copy|force|set-|unset-|edit-|track|create-)/.test(a))
      && (!plainArgs.length || args.some((a) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at)/.test(a)));
    // sed can write files and run commands from inside its script, so only plain "print these lines" scripts count.
    case "sed": return /^-n[Er]?$/.test(args[0] ?? "") && /^(\d+|\$|\/[^/]*\/)?(,(\d+|\$|\/[^/]*\/))?p$/.test(args[1] ?? "") && !args.slice(2).some((a) => a.startsWith("-"));
    default: return true;
  }
}

/** True for a command made only of parts that look: nothing written, nothing else run. */
export function isReadOnlyCommand(command: string): boolean {
  const { parts, plain } = shellParts(command);
  return plain && parts.length > 0 && parts.every(onlyLooks);
}

// ---------- Paths ----------

function real(p: string): string {
  try { return realpathSync.native(p); } catch { return resolve(p); }
}

/** Where a path really leads, with links followed, even when its last part doesn't exist yet. */
function lands(p: string): string {
  let head = resolve(p);
  const tail: string[] = [];
  while (!existsSync(head) && dirname(head) !== head) { tail.unshift(basename(head)); head = dirname(head); }
  return join(real(head), ...tail);
}

function within(p: string, root: string): boolean {
  const rel = relative(real(root), p);
  return rel === "" || (!/^\.\.([\\/]|$)/.test(rel) && !isAbsolute(rel));
}

function absolute(p: string, scope: ReadScope): string {
  let s = p.replace(/\\/g, "/");
  // Git Bash on Windows writes C:\Users as /c/Users.
  if (process.platform === "win32") s = s.replace(/^\/([a-z])(?=\/|$)/i, "$1:/");
  if (s === "~" || s.startsWith("~/")) return join(scope.home ?? homedir(), s.slice(1));
  return resolve(scope.cwd, s);
}

const SAVED_KEYS = /(^|[\\/])\.fcrpg[\\/]secrets\.env$/i;

/** True when a hero may look at this path. The guild's saved keys are off limits even inside the project. */
export function mayRead(p: string, scope: ReadScope): boolean {
  const at = lands(absolute(p, scope));
  return !SAVED_KEYS.test(at) && scope.roots.some((r) => within(at, r));
}

/** Git's own records (.git), however the name is spelled. Git writes them, never a file tool. */
const GIT_RECORDS = /(^|[\\/])(\.git|git~\d+)[ .]*(::[^\\/]*)?([\\/]|$)/i;

/** True when a hero may write this path: only the battle's own folder, and not git's records in it. */
export function mayWrite(p: string, scope: ReadScope): boolean {
  if (!scope.roots.length) return true;
  const root = real(scope.roots[0]);
  return [lands(absolute(p, scope)), resolve(real(scope.cwd), p)].every((at) => !within(at, root) || !GIT_RECORDS.test(relative(root, at))) && within(lands(absolute(p, scope)), root);
}

/** The folder a wildcard pattern starts from. */
function patternBase(pattern: string): string {
  const parts = pattern.replace(/\\/g, "/").split("/");
  const at = parts.findIndex((x) => /[*?[\]{}]/.test(x));
  return (at < 0 ? parts : parts.slice(0, at)).join("/") || (pattern.startsWith("/") ? "/" : ".");
}

/** The first place a file tool (Read, Grep, Glob, LS) would look that it may not, or null. */
export function toolReadsOutside(toolName: string, input: Record<string, unknown>, scope: ReadScope): string | null {
  const str = (v: unknown): string[] => (typeof v === "string" && v ? [v] : Array.isArray(v) ? v.flatMap(str) : []);
  const base = str(input.file_path ?? input.path)[0];
  const patterns = [...str(input.paths), ...(toolName === "Glob" ? str(input.pattern) : [])];
  if (base && !mayRead(base, scope)) return base;
  const from = base ? { ...scope, cwd: absolute(base, scope) } : scope;
  for (const p of patterns) {
    const start = patternBase(p), climbs = /(^|[\\/{,])\.\.([\\/},]|$)/.test(p.slice(start.length));
    if (climbs || !mayRead(start, from)) return p;
  }
  return [...patterns, ...str(input.glob)].find((p) => /secrets\.env/i.test(p)) ?? null;
}

/** `src/{a,b}.ts` → both names. A range such as {a..z} counts as a wildcard. */
function braces(text: string): string[] {
  const m = text.match(/^(.*?)\{([^{}]*)\}(.*)$/s);
  if (!m || text.length > 2000) return [text];
  const [, before, inside, after] = m;
  if (/^\S+\.\.\S+$/.test(inside) && !inside.includes(",")) return braces(`${before}*${after}`);
  if (!inside.includes(",")) return [text];
  return inside.split(",").slice(0, 50).flatMap((x) => braces(before + x + after)).slice(0, 200);
}

/** Real paths a wildcard word stands for: every link and saved-key file it reaches, and one ordinary match. */
function matches(abs: string): string[] {
  const { root } = parse(abs);
  let found = [root];
  for (const seg of abs.slice(root.length).split(/[\\/]/).filter(Boolean)) {
    const next: string[] = [];
    for (const dir of found) {
      if (!/[*?[]/.test(seg)) { const p = join(dir, seg); if (existsSync(p)) next.push(p); continue; }
      let names: string[] = [];
      try { names = readdirSync(dir); } catch { /* not a folder */ }
      next.push(...names.filter((n) => matchesGlob(n, seg) || (seg.startsWith(".") && matchesGlob(n.slice(1), seg.slice(1)) && n.startsWith("."))).map((n) => join(dir, n)));
    }
    found = next.slice(0, 5000);
  }
  return found;
}

/** Does any link under this folder lead out of the allowed folders? Too many files to tell counts as yes. */
function linksOut(dir: string, scope: ReadScope): boolean {
  let budget = 20_000;
  const queue = [dir];
  while (queue.length) {
    const d = queue.pop()!;
    let names: string[] = [];
    try { names = readdirSync(d); } catch { continue; }
    for (const n of names) {
      if (n === ".git") continue;
      if (--budget < 0) return true;
      const p = join(d, n);
      const st = lstatSync(p, { throwIfNoEntry: false });
      if (st?.isSymbolicLink()) { if (existsSync(p) && !scope.roots.some((r) => within(real(p), r))) return true; }
      else if (st?.isDirectory()) queue.push(p);
    }
  }
  return false;
}

/** Options of grep and rg that neither bring the search text themselves nor read a file. */
const SEARCH_FLAGS = /^(-[chHiIlLnoqrRsvwxEF]+|--(line-number|ignore-case|recursive|count|word-regexp|fixed-strings)|--(include|exclude|exclude-dir)=.*)$/;

/**
 * The search text of a simple grep or rg: the first word after its options, which may look like a path
 * (`grep -n '/tmp' README.md`) without being one. Null whenever the command leaves any doubt, and then
 * every word is checked as a path: an option not listed above, a redirect, a variable, a wildcard or braces.
 */
function searchText(part: Word[], simple: boolean): Word | null {
  if (!simple || !/^(grep|rg)$/i.test(part[0].text)) return null;
  const args = part.slice(1), option = (x: Word) => x.text.startsWith("-") || x.win.startsWith("-");
  if (args.some((x) => x.open || x.wild || /[{}]/.test(x.text) || (option(x) && !SEARCH_FLAGS.test(x.text)))) return null;
  return args.find((x) => !option(x)) ?? null;
}

/** The first path a looking command names that a hero may not read, or null. Words that name no real file (a search pattern) are left alone. */
export function commandReadsOutside(command: string, scope: ReadScope): string | null {
  let cwd = scope.cwd;
  const { parts, plain } = shellParts(command, scope.cwd, scope.home);
  const simple = plain && !/[<>]|\$[\w{]/.test(command.replace(/2>\s*\/dev\/null/g, " "));
  for (const part of parts) {
    const here = { ...scope, cwd };
    const prog = part[0].text;
    const moves = /^(cd|chdir|pushd|Set-Location|sl)$/i.test(prog);
    if (!moves && (!LOOKERS.test(part.map((x) => x.text).join(" ")) || NO_FILES.test(prog))) continue;
    const dirs: string[] = [];
    const text = searchText(part, simple);
    for (const word of part.slice(1)) {
      if (word === text) continue;
      for (const t of new Set([word.text, word.win.replace(/\\/g, "/")])) {
        const names = [t, t.match(/^--?[\w-]+[=:](.+)$/s)?.[1], t.match(/^-\w(.+)$/s)?.[1]].filter((x): x is string => !!x);
        for (const name of names.flatMap(braces)) {
          if (name === "/dev/null" || name.length > 4000) continue;
          const abs = absolute(name, here);
          for (const p of /[*?[]/.test(name) ? matches(abs) : [abs]) {
            if (!existsSync(p)) continue;
            if (!mayRead(p, here)) return name;
            if (!name.startsWith("-")) dirs.push(p);
          }
        }
      }
    }
    if (moves) { if (dirs[0]) cwd = dirs[0]; continue; }
    // Searching a whole folder: no following links out of the project, and not through the guild's saved keys.
    const opts = part.slice(1).map((x) => x.text).filter((x) => x.startsWith("-"));
    const has = (re: RegExp) => opts.some((o) => re.test(o));
    const git = /^git$/i.test(prog);
    const grep = /^grep$/i.test(prog) || (git && has(/^--no-index$/));
    const searched = dirs.length ? dirs : [cwd];
    if ((/^grep$/i.test(prog) && has(/^-\w*R|^--deref/)) || (/^rg$/i.test(prog) && has(/^-\w*L|^--follow/)) || (/^find$/i.test(prog) && has(/^-(L|follow)$/)) || (/^ls$/i.test(prog) && has(/^-\w*L/) && has(/^-\w*R/))) {
      const out = searched.find((d) => linksOut(d, here));
      if (out) return `a link in ${relative(cwd, out) || "this folder"}`;
    }
    const everything = (grep && (git || has(/^-\w*[rR]|^--(recursive|deref)/)) && !has(/^--exclude-dir=['"]?\.fcrpg/)) || (/^rg$/i.test(prog) && has(/^-\w*[ug]|^--(no-ignore|unrestricted|i?glob)/));
    if (everything && searched.some((d) => existsSync(join(d, ".fcrpg", "secrets.env")) || SAVED_KEYS.test(join(d, "secrets.env")) && existsSync(join(d, "secrets.env")))) {
      return "the guild's saved keys (.fcrpg). Leave that folder out, for example with --exclude-dir=.fcrpg";
    }
  }
  return null;
}

/** The folders a hero may read: the battle's folder (its whole git project) and the project the guild belongs to. */
export function readRoots(battleDir: string, projectDir?: string, home = homedir()): string[] {
  const whole = (dir: string): string => {
    for (let d = real(dir); ; d = dirname(d)) {
      // A git project that holds the whole home folder (dotfiles) is not a project to open up.
      if (within(real(home), d)) return dir;
      if (existsSync(join(d, ".git"))) return d;
      if (dirname(d) === d) return dir;
    }
  };
  return [...new Set([whole(battleDir), ...(projectDir ? [whole(projectDir)] : [])])];
}

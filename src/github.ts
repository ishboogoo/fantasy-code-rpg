// A home on GitHub for a project: private, made only when the player presses the button, through GitHub's own `gh`
// program and the player's own account. The game never sees a password or a token, and it never makes anything public.

import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { ProcResult } from "./adapters/adapter.ts";
import { runInProject } from "./git.ts";
import { withoutSavedKeys } from "./keys.ts";
import { gitNotYours } from "./git.ts";

export type Run = (cmd: string, args: string[], opts: { cwd: string; timeoutMs?: number; env?: NodeJS.ProcessEnv }) => Promise<ProcResult>;

/** Used when the player hasn't told Git their name. The same one the game's save points use. */
const GIT_ID = ["-c", "user.name=Fantasy Code RPG", "-c", "user.email=fcrpg@localhost"];
/** GitHub refuses a file over 100 MB, and one refused file stops the whole upload. */
const BIG = 95 * 1024 * 1024;
const MANY = 20_000;

export interface HomeStatus {
  /** ready: one press makes the home. Otherwise what is missing, in the order the player has to fix it. */
  step: "needs-trust" | "has-home" | "wrong-folder" | "needs-git" | "needs-gh" | "needs-sign-in" | "ready";
  message: string;
  /** Where the project already lives, when it has a home. */
  url?: string;
  account?: string;
  name?: string;
}

/** The web address of a project from its Git remote. Undefined for anything that isn't GitHub. */
export function githubUrl(remote: string): string | undefined {
  const m = /^(?:https:\/\/(?:[^/@]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(remote.trim());
  return m ? `https://github.com/${m[1]}/${m[2]}` : undefined;
}

/** A name GitHub accepts. It changes other characters to dashes anyway, so do it where the player can see it. */
export function repoName(folder: string): string {
  return folder.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 80) || "my-project";
}

/** The Git folder this project is in, if any. A cheap look at the disk, so the title screen can use it. */
function gitRoot(dir: string): string | undefined {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return d;
    if (dirname(d) === d) return undefined;
  }
}

/** Ask a new project where it should live: only once, and never when it already has a place. */
export function shouldAskHome(dir: string, chosen: unknown, battles: number): boolean {
  if (chosen || battles > 0) return false;
  const root = gitRoot(dir);
  if (!root) return true;
  if (root !== resolve(dir)) return false;
  try { return !/^\s*\[remote "/m.test(readFileSync(join(root, ".git", "config"), "utf8")); } catch { return false; }
}

export const quiet = (): NodeJS.ProcessEnv => ({ ...withoutSavedKeys(process.env), GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" });

export async function homeStatus(dir: string, run: Run = runInProject): Promise<HomeStatus> {
  const cwd = resolve(dir), at = { cwd, timeoutMs: 20_000, env: quiet() };
  const wait = await gitNotYours(cwd);
  if (wait) return { step: "needs-trust", message: wait };
  if ((await run("git", ["--version"], at)).code !== 0) return { step: "needs-git", message: "Git isn't installed yet. GitHub needs it, and so do battles." };
  const top = await run("git", ["rev-parse", "--show-toplevel"], at);
  if (top.code === 0) {
    const remote = (await run("git", ["config", "--get", "remote.origin.url"], at)).stdout.trim() || (await run("git", ["remote"], at)).stdout.trim();
    if (remote) return { step: "has-home", message: "This project already has a home.", url: githubUrl(remote) };
    // --show-prefix is empty at the top of the project, whatever way the system writes its paths.
    if ((await run("git", ["rev-parse", "--show-prefix"], at)).stdout.trim()) return { step: "wrong-folder", message: "This folder is part of a bigger project. Open the game in that project's main folder to give it a home." };
  }
  if (cwd === resolve(homedir()) || dirname(cwd) === cwd) return { step: "wrong-folder", message: "This is your whole home folder, not a project. Open the game in a project's own folder first." };
  if ((await run("gh", ["--version"], at)).code !== 0) return { step: "needs-gh", message: "GitHub's own program isn't installed yet." };
  const who = await run("gh", ["api", "user", "--jq", ".login"], at);
  const account = who.stdout.trim();
  if (who.code !== 0 || !/^[A-Za-z0-9-]{1,39}$/.test(account)) return { step: "needs-sign-in", message: "You aren't signed in to GitHub on this computer, or it can't be reached." };
  return { step: "ready", message: `Signed in as ${account}.`, account, name: repoName(basename(cwd)) };
}

const KEY_FILES = /(^|\/)(\.env(\.(?!example$|sample$|template$|dist$)[^/]*)?|secrets\.env|\.npmrc|\.pypirc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)|[^/]*\.(pem|key|p12|pfx|keystore|jks)|credentials(\.json)?|service[-_]?account[^/]*\.json)$/i;
const KEY_TEXT = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-(ant-|proj-)?[A-Za-z0-9_-]{24,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}|\bxox[abprs]-[A-Za-z0-9-]{20,}|\bnpm_[A-Za-z0-9]{36}\b|\b[sr]k_live_[A-Za-z0-9]{20,}/;

/** Take anything shaped like a key out of a text that is about to be shown or handed on. */
export function hideKeys(text: string): string {
  return text.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[hidden]")
    .replace(new RegExp(KEY_TEXT.source, "g"), "[hidden]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, "[hidden]")
    .replace(/(:\/\/)[^\s/:@]+:[^\s/@]+@/g, "$1[hidden]@")
    .replace(/\b(authorization:\s*(?:bearer|basic|token)\s+)\S+/gi, "$1[hidden]")
    .replace(/((?:api[_-]?key|token|secret|passw(?:or)?d)["']?\s*[=:]\s*["']?)[^\s"',;]{8,}/gi, "$1[hidden]");
}

/** Which of these files look like they hold a key or are too big for GitHub. A guess by name and by the shape of the text. */
export function heldBack(dir: string, files: string[]): { keys: string[]; big: string[] } {
  const keys: string[] = [], big: string[] = [];
  for (const file of files) {
    let size = 0;
    try { const s = statSync(join(dir, file)); if (!s.isFile()) continue; size = s.size; } catch { continue; }
    if (KEY_FILES.test(file)) keys.push(file);
    else if (size > BIG) big.push(file);
    else if (size < 1024 * 1024) { try { if (KEY_TEXT.test(readFileSync(join(dir, file), "latin1"))) keys.push(file); } catch { /* unreadable: Git will say so */ } }
  }
  return { keys, big };
}

export interface HomeResult {
  /** made: it is there and GitHub says it is private. look: something needs the player's eyes before anything leaves. */
  state: "made" | "sent" | "look";
  message: string;
  url?: string;
  /** Files that stay on this computer, or, with `look`, the ones to look at. */
  files?: string[];
}

const listed = (r: ProcResult) => r.stdout.split("\0").filter(Boolean);
const some = (files: string[]) => files.slice(0, 5).join(", ") + (files.length > 5 ? ` and ${files.length - 5} more` : "");

async function ok(run: Run, cmd: string, args: string[], at: { cwd: string; timeoutMs?: number; env?: NodeJS.ProcessEnv }, what: string): Promise<string> {
  const r = await run(cmd, args, at);
  if (r.code !== 0) throw new Error(`${what} ${(r.stderr.trim() || r.stdout.trim()).split("\n").slice(-2).join(" ").slice(0, 300)}`.trim());
  return r.stdout.trim();
}

/** Keep names out of Git on this computer only, without touching the player's own .gitignore. */
function exclude(gitDir: string, names: string[]): void {
  const file = join(gitDir, "info", "exclude");
  mkdirSync(join(gitDir, "info"), { recursive: true });
  const cur = existsSync(file) ? readFileSync(file, "utf8") : "";
  const have = new Set(cur.split(/\r?\n/));
  const add = names.filter((n) => !have.has(n));
  if (add.length) appendFileSync(file, `${cur && !cur.endsWith("\n") ? "\n" : ""}${add.join("\n")}\n`);
}
/** A file name as a Git ignore rule for exactly that file. */
const rule = (file: string) => `/${file.replace(/[\\*?[\]!#]/g, "\\$&").replace(/ $/, "\\ ")}`;

/** The same key shapes in the plain regular expressions Git understands on every system. */
const KEY_TEXT_GIT = "-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-(ant-|proj-)?[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abprs]-[A-Za-z0-9-]{20,}|npm_[A-Za-z0-9]{36}|[sr]k_live_[A-Za-z0-9]{20,}";

/**
 * What is wrong with the save points on their way to GitHub, in words, with the files. An upload carries every version
 * that was ever saved, so a key that was deleted later still counts. `since` is what GitHub already has.
 */
async function warnings(cwd: string, run: Run, since?: string): Promise<{ words: string[]; files: string[] }> {
  const at = { cwd, timeoutMs: 120_000, env: quiet() }, range = since ? `${since}..HEAD` : "HEAD";
  // -m looks inside merges too, where a change can hide.
  const log = (...args: string[]) => run("git", ["log", range, "-m", "--format=", "--name-only", "-z", "--no-renames", ...args], at);
  const [every, texts, here] = await Promise.all([log("--diff-filter=AM"), log("-G", KEY_TEXT_GIT), run("git", ["ls-files", "-z"], at)]);
  const words: string[] = [], now = new Set(listed(here));
  if (every.code !== 0 || texts.code !== 0) words.push("This project's older save points couldn't be searched for keys.");
  const names = [...new Set(listed(every).map((f) => f.trim()).filter(Boolean))];
  const guild = names.some((f) => /(^|\/)\.fcrpg\//.test(f));
  const keys = [...new Set([...names.filter((f) => KEY_FILES.test(f) && !/(^|\/)\.fcrpg\//.test(f)), ...listed(texts).map((f) => f.trim()).filter(Boolean)])];
  const today = keys.filter((f) => now.has(f)), older = keys.filter((f) => !now.has(f));
  if (today.length) words.push(`These files look like they hold a key, now or in an older save point: ${some(today)}.`);
  if (older.length) words.push(`These files are gone, but older save points still hold them, and they look like keys: ${some(older)}.`);
  if (guild) words.push("Your guild's own files (.fcrpg) are in this project's save points, so your party, spending and quests would go too.");
  return { words, files: keys };
}

/**
 * Make a private home on GitHub and put the project there. A project with no history gets its first save point, without
 * the files that look like keys. `looked` means the player has seen the warning about what is already in the history.
 */
export async function makeHome(dir: string, wanted: string, looked = false, run: Run = runInProject): Promise<HomeResult> {
  const status = await homeStatus(dir, run);
  if (status.step !== "ready") throw new Error(status.message);
  const name = wanted.trim();
  if (!name || repoName(name) !== name) throw new Error("Use letters, numbers, dots and dashes for the name.");
  const cwd = resolve(dir), at = { cwd, timeoutMs: 60_000, env: quiet() };

  if ((await run("git", ["rev-parse", "--git-dir"], at)).code !== 0) await ok(run, "git", ["init", "-q", "-b", "main"], at, "Git couldn't start here.");
  const gitDir = resolve(cwd, await ok(run, "git", ["rev-parse", "--absolute-git-dir"], at, "Git couldn't start here."));
  // The guild's own folder (party, spending, saved keys) stays on this computer.
  exclude(gitDir, [".fcrpg/"]);

  let stayed: string[] = [];
  if ((await run("git", ["rev-parse", "--verify", "-q", "HEAD"], at)).code !== 0) {
    const files = listed(await run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], at));
    if (files.length > MANY) throw new Error(`There are ${files.length} files here. That looks like more than one project, so nothing was sent.`);
    const held = heldBack(cwd, files);
    stayed = [...held.keys, ...held.big];
    if (stayed.length) {
      exclude(gitDir, stayed.map(rule));
      // --force: a file staged and then edited would otherwise stay in the index, and git add -A would keep it.
      await ok(run, "git", ["rm", "-q", "--cached", "--force", "--ignore-unmatch", "--", ...stayed], at, "Git couldn't keep the held-back files out of the first save point, so nothing was sent.");
    }
    await ok(run, "git", ["add", "-A"], at, "Git couldn't gather the files.");
    const tracked = listed(await run("git", ["ls-files", "-z"], at));
    const leaked = stayed.filter((f) => tracked.includes(f));
    if (leaked.length) throw new Error(`These files look like they should stay on this computer, but Git still has them, so nothing was sent: ${some(leaked)}.`);
    const named = (await run("git", ["config", "user.email"], at)).stdout.trim();
    await ok(run, "git", [...(named ? [] : GIT_ID), "commit", "-q", "--allow-empty", "-m", "First save point"], at, "Git couldn't save the project.");
  } else if (!looked) {
    const w = await warnings(cwd, run);
    if (w.words.length) return { state: "look", files: w.files, message: `Nothing was sent yet. ${w.words.join(" ")} An upload includes every older save point. If a real key is in there, replace it where you got it first.` };
  }

  // Private is written here and nowhere else decides it.
  const made = await run("gh", ["repo", "create", name, "--private", "--source", ".", "--remote", "origin"], { ...at, timeoutMs: 120_000 });
  if (made.code !== 0) {
    const said = made.stderr.trim() || made.stdout.trim();
    throw new Error(/already exists/i.test(said) ? `You already have a project called ${name} on GitHub. Choose another name.` : `GitHub didn't make it. ${said.split("\n").at(-1)!.slice(0, 300)}`);
  }
  const full = `${status.account}/${name}`, url = `https://github.com/${full}`;
  // Look before anything is uploaded: an organization's rules or a changed program must not make it public by surprise.
  if (await visibility(cwd, full, run) !== "PRIVATE") {
    await run("git", ["remote", "remove", "origin"], at);
    throw new Error(`GitHub doesn't show ${full} as private, so none of your files were sent. Look at it on GitHub.`);
  }
  // The home exists now, so a failed upload is something to try again, not a failed home.
  try { await push(cwd, run); } catch (e) { return { state: "made", url, files: stayed, message: e instanceof Error ? e.message : String(e) }; }
  const kept = stayed.length ? ` These stay on this computer only: ${some(stayed)}.` : "";
  return { state: "made", url, files: stayed, message: `Your project has a private home. Only you can see it.${kept}` };
}

async function visibility(cwd: string, full: string, run: Run): Promise<string> {
  return (await run("gh", ["repo", "view", full, "--json", "visibility", "--jq", ".visibility"], { cwd, timeoutMs: 30_000, env: quiet() })).stdout.trim().toUpperCase();
}

/** Send the current branch, using gh's sign-in for this one command. Never forced: if GitHub has something newer, it stops. */
async function push(cwd: string, run: Run): Promise<void> {
  const at = { cwd, timeoutMs: 10 * 60_000, env: quiet() };
  const branch = await ok(run, "git", ["symbolic-ref", "--short", "HEAD"], at, "This project isn't on a branch right now.");
  await ok(run, "git", ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "push", "-u", "origin", `HEAD:refs/heads/${branch}`], at, "The home is there, but the files didn't arrive. Try SEND LATEST.");
}

/** Send what has been kept since last time. Only for a home this game made, and only while it is what the player thinks it is. */
export async function sendHome(dir: string, url: string, looked = false, run: Run = runInProject): Promise<HomeResult> {
  const cwd = resolve(dir), at = { cwd, timeoutMs: 30_000, env: quiet() };
  const remote = githubUrl((await run("git", ["config", "--get", "remote.origin.url"], at)).stdout);
  if (!remote || remote.toLowerCase() !== url.toLowerCase()) throw new Error("This project now points somewhere else, so nothing was sent.");
  const seen = await visibility(cwd, remote.replace("https://github.com/", ""), run);
  if (!seen) throw new Error("GitHub can't be reached, or you aren't signed in.");
  const branch = (await run("git", ["symbolic-ref", "--short", "HEAD"], at)).stdout.trim();
  const last = `refs/remotes/origin/${branch}`;
  const known = (await run("git", ["rev-parse", "--verify", "-q", last], at)).code === 0;
  const warn: string[] = [];
  if (seen !== "PRIVATE") warn.push("Other people can see this project on GitHub now.");
  const w = await warnings(cwd, run, known ? last : undefined);
  warn.push(...w.words);
  if (warn.length && !looked) return { state: "look", files: w.files, url: remote, message: `Nothing was sent yet. ${warn.join(" ")}` };
  await push(cwd, run);
  const loose = listed(await run("git", ["status", "--porcelain", "-z"], at)).length;
  const left = !loose ? "" : loose === 1 ? " 1 changed file is not in a save point yet, so it stays here." : ` ${loose} changed files are not in a save point yet, so they stay here.`;
  return { state: "sent", url: remote, message: `GitHub has your latest save point.${left}` };
}

export interface SignIn { code?: string; done?: boolean; failed?: string }

/**
 * Sign in through GitHub's own page. `gh` shows a one-time code, the player types it at github.com/login/device, and `gh`
 * keeps the sign-in in the computer's own safe place. The game only passes the code on.
 */
export function signIn(cwd: string, start: typeof spawn = spawn): { state: SignIn; stop(): void } {
  const state: SignIn = {};
  const child: ChildProcess = start("gh", ["auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web"], { cwd, env: quiet(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let said = "";
  const read = (d: Buffer | string) => { said = (said + String(d)).slice(-4000); state.code ??= /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/.exec(said)?.[1]; };
  child.stdout?.on("data", read);
  child.stderr?.on("data", read);
  // The code itself lasts 15 minutes.
  const timer = setTimeout(() => child.kill(), 15 * 60_000);
  timer.unref();
  const end = (good: boolean) => { clearTimeout(timer); state.done = true; if (!good) state.failed = "The sign-in didn't finish. Try again, or run `gh auth login` yourself."; };
  child.on("error", () => end(false));
  child.on("close", (code) => { if (!state.done) end(code === 0); });
  return { state, stop: () => { child.kill(); } };
}

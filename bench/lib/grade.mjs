// Lay out a task's starting code, and score a finished folder against checks the workers never see.
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { copyTree, git, run, wipe } from "./tools.mjs";

/** The starting code as a new project with one commit and no history. */
export async function layOut(task, game, dest) {
  if (task.source === "game") {
    mkdirSync(dest, { recursive: true });
    const tar = join(dirname(dest), `${task.id}-start.tar`);
    await git(game, "archive", "--format=tar", "-o", tar, task.start);
    // Names without folders: some versions of tar read "C:" in a Windows path as another computer.
    const r = await run("tar", ["-xf", basename(tar), "-C", basename(dest)], { cwd: dirname(dest) });
    if (r.code !== 0) throw new Error(`Couldn't unpack the starting code: ${r.err.trim()}`);
    wipe(tar);
  } else copyTree(join(task.dir, "start"), dest);
  await git(dest, "init", "-q");
  await git(dest, "add", "-A");
  await git(dest, "commit", "-q", "-m", "Start");
}

const testFiles = (dir) => (existsSync(join(dir, "test")) ? readdirSync(join(dir, "test")).filter((f) => /\.test\.(ts|js|mjs)$/.test(f)).sort() : []);

/** Run test files with Node and return { name: passed }. */
async function runTests(cwd, files) {
  if (!files.length) return {};
  const env = { ...process.env };
  // The game's own tests must not think a hero is acting, and scoring must never start a signed-in Claude.
  for (const k of Object.keys(env)) if (/^(FCRPG_|ANTHROPIC_|CLAUDE_CODE_OAUTH|NODE_TEST_CONTEXT$)/.test(k)) delete env[k];
  env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), "fcrpg-no-claude-"));
  const r = await run(process.execPath, ["--test", "--test-reporter=tap", `--test-concurrency=${Math.max(2, availableParallelism() - 1)}`, ...files], { cwd, env, timeoutMs: 6 * 60_000 });
  wipe(env.CLAUDE_CONFIG_DIR);
  const got = {};
  for (const m of r.out.matchAll(/^(not )?ok \d+ - (.*?)(?: # (SKIP|TODO).*)?$/gm)) if (!m[3]) got[m[2]] = !m[1] && got[m[2]] !== false;
  if (r.timedOut) got["the tests finished in time"] = false;
  return got;
}

/** Which of the starting code's own tests pass before anyone touches it, on this computer. */
export async function baseline(startDir) {
  return runTests(startDir, testFiles(startDir).map((f) => join("test", f)));
}

/** Score a finished folder. Work happens in a copy, with the original tests put back. */
export async function grade(task, finishedDir, startDir, before, scratch) {
  wipe(scratch);
  copyTree(finishedDir, scratch);
  const old = testFiles(startDir);
  mkdirSync(join(scratch, "test"), { recursive: true });
  for (const f of old) copyFileSync(join(startDir, "test", f), join(scratch, "test", f));
  cpSync(join(task.dir, "hidden"), join(scratch, "__check__"), { recursive: true });
  // The two sets are separate folders' worth of files, so they can run at the same time.
  const [hidden, visible] = await Promise.all([runTests(scratch, ["__check__/check.test.mjs"]), runTests(scratch, old.map((f) => join("test", f)))]);
  let broke = Object.keys(before).filter((n) => before[n] && visible[n] !== true);
  if (broke.length) { // Give a shaky test a second chance, on its own.
    const again = await runTests(scratch, old.map((f) => join("test", f)));
    broke = broke.filter((n) => again[n] !== true);
  }
  const wanted = [...readFileSync(join(task.dir, "hidden", "check.test.mjs"), "utf8").matchAll(/test\(\s*["`](core|edge): /g)].map((m) => m[1]);
  const names = Object.keys(hidden), pick = (k) => names.filter((n) => n.startsWith(k + ": "));
  const core = pick("core"), edge = pick("edge");
  // If the file itself couldn't load (a missing export, say), nothing ran, so nothing passed.
  const loaded = core.length > 0 && core.length + edge.length >= wanted.length;
  const result = {
    worked: loaded && core.every((n) => hidden[n]) && !broke.length,
    core: { passed: core.filter((n) => hidden[n]).length, of: loaded ? core.length : wanted.filter((k) => k === "core").length, failed: core.filter((n) => !hidden[n]) },
    edge: { passed: edge.filter((n) => hidden[n]).length, of: loaded ? edge.length : wanted.filter((k) => k === "edge").length, failed: edge.filter((n) => !hidden[n]) },
    brokeOldTests: broke, loaded,
  };
  wipe(scratch);
  return result;
}

/** Put a known answer on top of the starting code: whole files from a commit or the solution folder, then small edits. */
export async function applyAnswer(task, game, dest, answer = task.solution, edits = []) {
  if (answer?.commit) for (const p of answer.paths) writeFileSync(join(dest, p), await showFile(game, answer.commit, p));
  else if (answer?.files) cpSync(join(task.dir, "solution"), dest, { recursive: true });
  for (const e of edits) {
    const f = join(dest, e.file), text = readFileSync(f, "utf8");
    if (!text.includes(e.find)) throw new Error(`${task.id}: the text to change isn't in ${e.file}`);
    writeFileSync(f, text.replaceAll(e.find, e.replace));
  }
}
async function showFile(game, commit, path) {
  const r = await run("git", ["show", `${commit}:${path}`], { cwd: game });
  if (r.code !== 0) throw new Error(r.err.trim());
  return r.out;
}

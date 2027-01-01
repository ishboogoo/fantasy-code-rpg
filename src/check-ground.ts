// What a check starts from: the scripts in package.json, a Makefile, the test runner's settings, or the
// script the check names. A check you approved means something else once these have changed, so a hero who
// may not run commands can't change one and then have the game run it without asking you.
//
// What this can't see: code inside a changed test or source file, which every check runs by design, and
// changes inside folders git ignores, such as node_modules.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { runGit } from "./git.ts";

/** Files that decide what a test, build or lint command does, by name, in any folder. */
const SETTINGS = new RegExp("^(?:" + [
  "(?:gnu)?makefile", ".*\\.mk", "\\.?justfile", "taskfile\\.ya?ml", "rakefile", "gemfile", "\\.rspec", "cmakelists\\.txt",
  "(?:vite|vitest|jest|playwright|cypress|karma|ava|babel|webpack|rollup|eslint|wdio|nightwatch|tap|c8|nyc|tsup|esbuild|biome|turbo|nx|lerna)(?:\\.[\\w-]+)*\\.(?:[cm]?[jt]sx?|jsonc?)",
  "\\.(?:mocharc|babelrc|eslintrc|taprc|nycrc|swcrc|npmrc|yarnrc|pnpmfile)(?:\\.\\w+)?", "tsconfig.*\\.json", "deno\\.jsonc?", "bunfig\\.toml", "pnpm-workspace\\.yaml",
  "conftest\\.py", "pytest\\.ini", "tox\\.ini", "setup\\.(?:cfg|py)", "pyproject\\.toml", "noxfile\\.py", "manage\\.py",
  "cargo\\.toml", "build\\.rs", "build\\.gradle(?:\\.kts)?", "settings\\.gradle(?:\\.kts)?", "gradle\\.properties", "gradlew(?:\\.bat)?", "mvnw(?:\\.cmd)?", "pom\\.xml",
  "phpunit\\.xml(?:\\.dist)?", "composer\\.json", "\\.gitignore", "\\.env.*",
].join("|") + ")$", "i");
const TEST = /(^|\/)(tests?|__tests__|__snapshots__|spec)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]*\.py$/i, TEST_CLASS = /Tests?\.(java|kt|cs|swift|php|scala)$/;
/** A test, or something that belongs to tests, by the names projects give them. */
export const isTestFile = (path: string): boolean => TEST.test(path) || TEST_CLASS.test(path);

interface Pkg { scripts?: Record<string, string>; [k: string]: unknown }
const parse = (text: string): Pkg => { try { const j = JSON.parse(text) as unknown; return j && typeof j === "object" ? j as Pkg : {}; } catch { return {}; } };
/** The parts of package.json that decide what runs: scripts, and settings that tools keep there. A new version or dependency isn't one. */
const running = (p: Pkg): string => JSON.stringify([p.scripts ?? {}, p.jest, p.vitest, p.ava, p.mocha, p.tap, p.c8, p.nyc, p.babel, p.eslintConfig, p.type, p.workspaces, p.imports]);

/** The check's command, with the package scripts it leads to written out. */
function spelledOut(check: string, scripts: Record<string, string>): string {
  let text = check;
  const seen = new Set<string>();
  for (let depth = 0; depth < 4; depth++) for (const [name, body] of Object.entries(scripts)) {
    if (seen.has(name) || !text.split(/[\s"'&|;()]+/).includes(name)) continue;
    seen.add(name); text += ` ${body}`;
  }
  return text;
}

/**
 * The files this check starts from that changed since the battle began, and a stamp of how they look now.
 * `null` means it can't be told (no git, no such commit), which callers must treat as changed.
 */
export async function movedGround(cwd: string, base: string, check: string): Promise<{ files: string[]; stamp: string } | null> {
  const git = (...args: string[]) => runGit(args, { cwd, timeoutMs: 30_000 }).catch(() => ({ code: 1, stdout: "" }));
  const [diff, fresh] = await Promise.all([git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--relative", "--name-only", "-z", base, "--"), git("ls-files", "--others", "--exclude-standard", "-z")]);
  if (diff.code !== 0 || fresh.code !== 0) return null;
  const changed = [...new Set((diff.stdout + fresh.stdout).split("\0").filter(Boolean))];
  const now = (f: string) => { try { return readFileSync(join(cwd, f), "utf8"); } catch { return ""; } };
  const words = new Set(spelledOut(check, existsSync(join(cwd, "package.json")) ? parse(now("package.json")).scripts ?? {} : {})
    .split(/[\s"'&|;()=]+/).map((w) => w.replace(/\\/g, "/").replace(/^\.\//, "")).filter(Boolean));
  const files: string[] = [];
  for (const f of changed) {
    if (basename(f) === "package.json") {
      const was = await git("show", `${base}:./${f}`);
      if (running(parse(was.code === 0 ? was.stdout : "{}")) !== running(parse(now(f)))) files.push(f);
    } else if (SETTINGS.test(basename(f)) || (!isTestFile(f) && [...words].some((w) => w === f || f.replace(/\.\w+$/, "") === w || (/[*?]|\/$/.test(w) && f.startsWith(w.replace(/[*?].*$/, "")) && w.replace(/[*?].*$/, "") !== "")))) files.push(f);
  }
  files.sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update("\0").update(now(f)).update("\0");
  return { files, stamp: hash.digest("hex") };
}

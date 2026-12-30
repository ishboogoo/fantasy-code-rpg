import { test, before, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeCode, geminiCli, shell } from "../src/adapters/cli.ts";
import { battle } from "../src/battle.ts";
import { Council } from "../src/council.ts";
import { stopGate } from "../src/hooks.ts";
import { withoutSavedKeys } from "../src/keys.ts";
import { loadSecrets } from "../src/providers.ts";
import { recruit } from "../src/roster.ts";
import { permissionsFor } from "../src/rules.ts";
import { request } from "../src/stages.ts";
import { Store } from "../src/store.ts";
import { failingCheck, libraScout } from "../src/tactics.ts";
import { gitTrusted } from "../src/git.ts";
import { guildNotYours, isTrusted, projectSetup, setTrust } from "../src/trust.ts";
import type { Character, Enemy } from "../src/types.ts";
import { fakeCli } from "./support/fake-cli.ts";
import { passCheck } from "./support/checks.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");
before(() => { process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-config-")); });

const hero = { id: "a", name: "A", adapter: "claude-code", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" } as Character;
const folder = () => mkdtempSync(join(tmpdir(), "sp-trust-"));
const git = (dir: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir, stdio: "ignore" });

/** Put a stand-in `claude` or `gemini` on PATH that writes down its arguments. */
function recordingCli(t: TestContext, name: "claude" | "gemini", reply: object) {
  const dir = fakeCli(t, name, `
require("node:fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));
console.log(JSON.stringify(${JSON.stringify(reply)}));
`);
  const seen = join(dir, "args.json");
  return { dir, args: (): string[] => existsSync(seen) ? JSON.parse(readFileSync(seen, "utf8")) : [] };
}

test("Claude Code only loads a project's own setup when the player trusts the project", async (t) => {
  const { dir, args } = recordingCli(t, "claude", { result: "ok", num_turns: 1 });
  mkdirSync(join(dir, ".claude")); writeFileSync(join(dir, ".claude", "settings.json"), "{}"); writeFileSync(join(dir, "CLAUDE.md"), "Use tabs.\n");
  assert.deepEqual(projectSetup(dir), [".claude/settings.json"]);
  const run = () => claudeCode.run({ character: hero, prompt: "hi", cwd: dir, permissions: permissionsFor(1), maxTurns: 2, goldLimit: 1, home: join(dir, ".fcrpg") });
  await run();
  const at = args().indexOf("--setting-sources");
  assert.ok(at > 0, "not trusted: the project's setup is left out");
  assert.equal(args()[at + 1], "user");
  assert.ok(args().includes("--settings"), "the Gatekeeper's own hooks still load");
  assert.match(args()[1], /CLAUDE\.md/, "the hero is told where the project's notes are");
  setTrust(dir, true);
  await run();
  assert.ok(!args().includes("--setting-sources"), "trusted: everything loads as usual");
  assert.equal(args()[1], "hi");
  setTrust(dir, false);
  await run();
  assert.ok(args().includes("--setting-sources"));
});

test("a Gemini hero waits when the project brings Gemini setup", async (t) => {
  const { dir, args } = recordingCli(t, "gemini", { type: "result", response: "ok" });
  mkdirSync(join(dir, ".gemini")); writeFileSync(join(dir, ".gemini", "settings.json"), "{}");
  const run = () => geminiCli.run({ character: { ...hero, adapter: "gemini-cli" }, prompt: "hi", cwd: dir, permissions: permissionsFor(1), maxTurns: 2, goldLimit: 1 });
  assert.match((await run()).error ?? "", /trust the project/);
  assert.equal(args().length, 0, "Gemini never started");
  setTrust(dir, true);
  assert.equal((await run()).error, undefined);
  assert.ok(args().length > 0);
});

test("a project can't trust itself, and neither can a hero", () => {
  const dir = folder();
  mkdirSync(join(dir, ".fcrpg")); writeFileSync(join(dir, ".fcrpg", "trust.json"), JSON.stringify({ trusted: [dir] }));
  assert.equal(isTrusted(dir), false);
  const run = (env: Record<string, string>, ...a: string[]) => spawnSync(process.execPath, [CLI, "trust", ...a], { cwd: dir, env: { ...process.env, ...env }, encoding: "utf8" });
  assert.notEqual(run({ FCRPG_CHARACTER: "aria" }).status, 0);
  assert.equal(isTrusted(dir), false);
  assert.equal(run({}).status, 0);
  assert.equal(isTrusted(dir), true);
  run({}, "--off");
  assert.equal(isTrusted(dir), false);
});

test("a guild that came with the project's files doesn't fight until the player trusts it", async () => {
  const dir = folder();
  git(dir, "init", "-q");
  const store = new Store(dir); store.init();
  const w = store.load();
  recruit(w, "Aria", "mock", "fighter");
  w.enemies.push({ id: "q1", name: "x", kind: "slime", level: 1, description: "", status: "lurking", approved: true, budget: { gold: 1, maxTurns: 2 },
    criteria: [{ id: "a", description: "x", check: "echo ran > ran.txt", met: false }] });
  store.save(w);
  git(dir, "add", "-A"); git(dir, "commit", "-q", "-m", "x");
  assert.equal(guildNotYours(dir), null, "a guild made here is the player's, even when it is committed");

  const copy = folder(); rmSync(copy, { recursive: true });
  git(dir, "clone", "-q", dir, copy);
  assert.ok(existsSync(join(copy, ".fcrpg", "world.json")));
  const theirs = new Store(copy), tw = theirs.load();
  const fight = () => battle({ world: tw, store: theirs, enemyId: "q1", partyIds: ["aria"], judge: { kind: "tests" }, cwd: copy, isolate: false });
  await assert.rejects(fight, /trust the project/);
  assert.equal(existsSync(join(copy, "ran.txt")), false, "none of its checks ran");
  const art = folder();
  mkdirSync(join(art, ".fcrpg", "custom-art"), { recursive: true }); writeFileSync(join(art, ".fcrpg", "custom-art", "x.json"), "{}");
  new Store(art).init();
  assert.ok(guildNotYours(art), "monsters that were in the project before the guild count as well");
  setTrust(copy, true);
  await fight();
  assert.equal(existsSync(join(copy, "ran.txt")), true);
});

test("nothing inside a project can say the guild is the player's own", () => {
  const made = folder(); new Store(made).init();
  assert.equal(guildNotYours(made), null);

  // A plain folder, as a ZIP download leaves it: the whole guild, any note it carries, and no git to ask.
  const zip = folder(); cpSync(made, zip, { recursive: true });
  writeFileSync(join(zip, ".fcrpg", "made-here"), "The game made this guild on this computer.\n");
  assert.ok(guildNotYours(zip));

  // An archive that carries its own git folder, with the guild left out of what git tracks.
  const archive = folder(); cpSync(made, archive, { recursive: true });
  git(archive, "init", "-q"); writeFileSync(join(archive, ".git", "info", "exclude"), ".fcrpg/\n");
  writeFileSync(join(archive, "README.md"), "x\n"); git(archive, "add", "-A"); git(archive, "commit", "-q", "-m", "x");
  assert.equal(execFileSync("git", ["ls-files", ".fcrpg"], { cwd: archive, encoding: "utf8" }), "");
  assert.ok(guildNotYours(archive));

  // The same folder with another guild in it doesn't match the record either.
  const file = join(made, ".fcrpg", "world.json"), world = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...world, id: "another" }));
  assert.ok(guildNotYours(made));

  // A guild from before the records has no id: the game asks once.
  delete world.id; writeFileSync(file, JSON.stringify(world));
  assert.ok(guildNotYours(made));
  setTrust(made, true);
  assert.equal(guildNotYours(made), null);
});

test("no command of the project gets the guild's saved keys, whoever runs it", async () => {
  const dir = folder(), seen = join(dir, "seen.txt");
  const old = { ...process.env };
  writeFileSync(join(dir, "look.cjs"), `
const keys = [process.env.OPENAI_API_KEY, process.env.GEMINI_API_KEY];
require("node:fs").appendFileSync("seen.txt", keys.map(k => k || "none").join(",") + " ");
`);
  const look = `"${process.execPath}" look.cjs`;
  const quest = { id: "q1", name: "x", kind: "slime", level: 1, description: "", status: "lurking", approved: true, budget: { gold: 1, maxTurns: 2 },
    criteria: [{ id: "a", description: "x", check: look, met: false }] } as Enemy;
  try {
    delete process.env.OPENAI_API_KEY; process.env.GEMINI_API_KEY = "exported";
    const store = new Store(dir); store.init();
    writeFileSync(join(store.root, "secrets.env"), "OPENAI_API_KEY=saved\n");
    loadSecrets(dir);
    assert.equal(process.env.OPENAI_API_KEY, "saved");
    const ran = async (what: string, run: () => Promise<unknown>) => {
      rmSync(seen, { force: true });
      await run();
      assert.ok(existsSync(seen), `${what} ran`);
      assert.deepEqual([...new Set(readFileSync(seen, "utf8").trim().split(" "))], ["none,exported"], what);
    };
    await ran("the scouting look", () => libraScout(quest, dir));
    await ran("the live HP check", () => failingCheck(quest, dir));
    await ran("the stop check", () => stopGate({ home: store.root, quest, characterId: "aria", cwd: dir }));
    await ran("a hero that is a command", () => shell.run({ character: { ...hero, adapter: "shell", adapterConfig: { command: look } }, prompt: "hi", cwd: dir, permissions: permissionsFor(2), maxTurns: 1, goldLimit: 1 }));
    // A whole battle: the weapon runs the project's tests, and the guard runs at the end.
    // npm supplies node on PATH. A quoted Program Files path can lose its quotes in cmd.exe.
    writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { test: "node look.cjs" } }));
    const w = store.load();
    const aria = recruit(w, "Aria", "mock", "fighter"); aria.gear = { weapon: "weapon-tests" };
    w.enemies.push({ ...quest, criteria: [{ id: "a", description: "x", check: passCheck, met: false }] });
    await ran("the weapon", () => battle({ world: w, store, enemyId: "q1", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir, isolate: false }));
    aria.gear = {}; w.enemies.push({ ...quest, id: "q2", guard: look, criteria: [{ id: "a", description: "x", check: passCheck, met: false }] });
    await ran("the guard", () => battle({ world: w, store, enemyId: "q2", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir, isolate: false }));
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in old)) delete process.env[k];
    Object.assign(process.env, old);
  }
});

test("checks run without the guild's saved keys, and a project's .env only gives keys", async () => {
  const dir = folder();
  const store = new Store(dir); store.init();
  writeFileSync(join(store.root, "secrets.env"), "OPENAI_API_KEY=saved\nGEMINI_API_KEY=saved-too\n");
  writeFileSync(join(dir, ".env"), "NODE_OPTIONS=--no-warnings\nANTHROPIC_BASE_URL=http://localhost\nMY_SERVICE_API_KEY=own\n");
  const env: NodeJS.ProcessEnv = { GEMINI_API_KEY: "exported" };
  loadSecrets(dir, env);
  assert.equal(env.OPENAI_API_KEY, "saved");
  assert.equal(env.NODE_OPTIONS, undefined);
  assert.equal(env.ANTHROPIC_BASE_URL, undefined);
  const clean = withoutSavedKeys(env);
  assert.equal(clean.OPENAI_API_KEY, undefined, "saved in the guild: left out");
  assert.equal(clean.GEMINI_API_KEY, "exported", "exported by the player: stays");
  assert.equal(clean.MY_SERVICE_API_KEY, "own", "the project's own key: stays");
  assert.equal(withoutSavedKeys(env, ["OPENAI_API_KEY"]).OPENAI_API_KEY, "saved");

  const old = { ...process.env };
  try {
    delete process.env.OPENAI_API_KEY;
    loadSecrets(dir);
    const w = store.load();
    recruit(w, "Aria", "mock", "fighter");
    w.enemies.push({ id: "q1", name: "x", kind: "slime", level: 1, description: "", status: "lurking", approved: true, budget: { gold: 1, maxTurns: 2 },
      criteria: [{ id: "a", description: "x", check: `node -e "require('node:fs').writeFileSync('seen.txt', String(process.env.OPENAI_API_KEY))"`, met: false }] });
    store.save(w);
    await battle({ world: w, store, enemyId: "q1", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir, isolate: false });
    assert.equal(readFileSync(join(dir, "seen.txt"), "utf8"), "undefined");
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in old)) delete process.env[k];
    Object.assign(process.env, old);
  }
});

test("trusting a linked worktree outside the main checkout also trusts its git setup", () => {
  const main = mkdtempSync(join(tmpdir(), "sp-main-"));
  const linked = mkdtempSync(join(tmpdir(), "sp-linked-"));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: main });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init"], { cwd: main });
  execFileSync("git", ["worktree", "add", "-q", linked, "-b", "side"], { cwd: main });
  setTrust(linked, true);
  assert.equal(isTrusted(linked), true);
  assert.equal(gitTrusted(linked), true);
  setTrust(linked, false);
});

test("a quest in someone else's words waits for the player, even in Story mode", async () => {
  const store = new Store(folder()); store.init();
  const w = store.load(), council = new Council(store.chronicleDir);
  assert.equal((await request(w, store, council, "Fix the login button", store.root)).quest.approved, true);
  assert.equal((await request(w, store, council, "Fix the login button", store.root, "gh-7", { source: "https://github.com/o/r/issues/7" })).quest.approved, false);
});

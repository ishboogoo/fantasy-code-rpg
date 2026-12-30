import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { claudeHooks, codexHookArgs } from "../src/hooks.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");

function guild(): { store: Store; ask: (env?: Record<string, string>, input?: string, cli?: string) => { code: number | null; out: string; err: string } } {
  const store = new Store(mkdtempSync(join(tmpdir(), "sp-guard-")));
  store.init();
  const w = store.load();
  w.party.push(newCharacter("Aria", "mock", "fighter", { tier: 1 }));
  store.save(w);
  const dir = join(store.root, "..");
  return { store, ask: (env = {}, input = JSON.stringify({ tool_name: "Read", tool_input: { file_path: "a.txt" }, cwd: dir }), cli = "claude") => {
    const r = spawnSync(process.execPath, [CLI, "gate", "--cli", cli], { cwd: dir, input, encoding: "utf8", env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: store.root, FCRPG_CWD: dir, ...env } });
    return { code: r.status, out: r.stdout, err: r.stderr };
  } };
}

test("the Gatekeeper refuses when it can't do its job, and says it was the guard", () => {
  const { store, ask } = guild();
  assert.deepEqual(ask(), { code: 0, out: "", err: "" }, "a working guard lets a read through");
  const refused = (r: ReturnType<typeof ask>, what: string) => { assert.equal(r.code, 2, what); assert.equal(r.out, "", what); assert.match(r.err, /Gatekeeper itself failed.*trying again won't help/, what); };
  refused(ask({ FCRPG_HOME: "" }), "no guild folder");
  refused(ask({ FCRPG_CHARACTER: "" }), "no hero");
  refused(ask({}, "{not json"), "an event it can't read");
  refused(ask({}, undefined, "other"), "an unknown app");
  writeFileSync(join(store.root, "world.json"), "{broken");
  for (const cli of ["claude", "codex", "gemini"]) refused(ask({}, undefined, cli), `a broken world file, ${cli}`);
  assert.equal(store.violationCount("aria"), 0, "it costs the hero nothing");
  assert.ok(store.guardFailures().length >= 4, "and the player can see it");
});

test("apps that can are told that no verdict means no", () => {
  const c = { gate: "g", stop: "s" };
  assert.match(JSON.stringify(claudeHooks(c)), /"PreToolUse":.*"onFailure":"block".*"Stop"/);
  assert.match(codexHookArgs(c)[1], /onFailure="block"/);
});

test("the Gatekeeper refuses when a promise breaks, not only when it throws", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-guard-reject-"));
  const inject = join(dir, "reject.mjs");
  writeFileSync(inject, "setTimeout(() => { Promise.reject(new Error('boom')); }, 30);\n");
  const r = spawnSync(process.execPath, ["--import", pathToFileURL(inject).href, CLI, "gate", "--cli", "claude"], {
    encoding: "utf8",
    input: JSON.stringify({ tool_name: "Read", tool_input: { file_path: "a.txt" } }),
    env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: join(dir, "missing"), FCRPG_CWD: dir },
  });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /Gatekeeper itself failed.*boom/);
  assert.equal(readFileSync(CLI, "utf8").includes('process.on("unhandledRejection", guardFailed)'), true);
});

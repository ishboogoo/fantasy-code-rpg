import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AskBook } from "../src/asks.ts";
import { previewHandoff, readHandoff, saveHandoff } from "../src/handoff.ts";
import { startPlay } from "../src/play.ts";
import { claimProject } from "../src/project.ts";
import { recruit } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import type { BattleReport, Enemy } from "../src/types.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

const share = { details: true, request: true, inputs: true, recipient: "Claude", note: "Try the last seat" };
const revision = "a".repeat(40);

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-handoff-"));
  const profile = join(root, "設定"), dir = join(root, "陶芸 club");
  testEnv(t, "FCRPG_CONFIG", profile);
  const store = new Store(dir);
  store.init();
  const w = store.load();
  recruit(w, "Ren", "mock", "fighter", { tier: 2 });
  function add(id: string, requires: string[] = []) {
    const q: Enemy = { id, name: "Workshop " + id, level: 1, kind: "golem", requires, approved: false,
      request: "Request for " + id, description: "PRIVATE original", plan: "PRIVATE scout",
      budget: { gold: 2 }, status: "lurking", criteria: [
        { id: "cap", owner: "ren", proof: "command", description: "Capacity", check: "PRIVATE command", met: false },
        { id: "screen", proof: "human", description: "Check the screen", met: false },
      ] };
    w.enemies.push(q);
    return q;
  }
  add("start");
  add("api", ["start"]);
  add("screen", ["start"]);
  const focus = add("trial", ["api", "screen"]);
  add("unrelated");
  store.save(w);
  const cli = (...args: string[]) => execFileSync(process.execPath, [join(import.meta.dirname, "../src/cli.ts"), ...args],
    { cwd: dir, encoding: "utf8", windowsHide: true });
  return { store, w, dir, profile, focus, add, cli };
}

function report(enemyId: string): BattleReport {
  return {
    id: "b1", enemyId, kind: "golem", review: "pending", party: [], costGold: 0, costMp: 0, turns: 1,
    xpAwarded: {}, promotions: [], curses: [], at: new Date().toISOString(), awaitingYou: ["screen"],
    instance: { base: "b".repeat(40), savePoints: [revision], path: "PRIVATE path", branch: "PRIVATE branch" },
    verdict: { correctness: 1, quality: 1, notes: "PRIVATE verdict", outcome: "victory", judgedBy: "tests" },
    handoff: { base: revision, revision, passing: ["cap"], failing: [], decisions: ["PRIVATE diary"], turns: [],
      team: { owners: [], assignments: [], requests: [
        { id: "r", from: "ren", to: "lee", condition: "screen", question: "PRIVATE question", reply: "PRIVATE reply", revision, status: "player" },
      ] } },
  };
}

test("a player can preview one scoped handoff, including its exact Markdown, structured data and Canvas, with no writes", t => {
  const { store, profile, focus, w } = setup(t);
  focus.questions = ["Which device?"];
  store.save(w);
  const before = store.load();
  const minimal = previewHandoff(store, "trial");
  assert.doesNotMatch(JSON.stringify(minimal.files), /Workshop|Capacity|Request for|Which device|PRIVATE|unrelated/);
  assert.match(minimal.files["Handoff.md"], /ren/);
  assert.match(minimal.files["Handoff.md"], /blocked/);
  const preview = previewHandoff(store, "trial", share);
  assert.doesNotMatch(JSON.stringify(preview.files), /PRIVATE|unrelated|Request for api|Request for start/);
  assert.match(preview.files["Handoff.md"], /Request for trial/);
  assert.match(preview.files["Handoff.md"], /Which device/);
  assert.match(preview.files["Handoff.md"], /Try the last seat/);
  assert.equal(existsSync(join(profile, "handoffs")), false);
  assert.deepEqual(store.load(), before);
  assert.throws(() => previewHandoff(store, "trial", { inputs: "true" }), /options/);
  assert.throws(() => previewHandoff(store, "trial", { folder: "../elsewhere" }), /options/);
  assert.throws(() => previewHandoff(store, "trial", { note: "x".repeat(601) }), /options/);
});

test("Obsidian vault files are self-contained, UTF-8 and non-overwriting across a diamond and repeated exports", async t => {
  const { store, w, focus } = setup(t);
  w.settings = { playStyle: "story", language: "ja" };
  focus.name = "空席確認 ../賊";
  focus.request = "token=ABCDEFGHIJKLMNOPQRSTUVWXYZ\n```\n![[private]]\n<img src=x>\n```";
  store.save(w);
  const preview = previewHandoff(store, "trial", share);
  const result = await saveHandoff(store, "trial", share, preview.token);
  assert.equal(result.folder, preview.folder);
  assert.deepEqual(readdirSync(result.folder).sort(), Object.keys(preview.files).sort());
  for (const [name, text] of Object.entries(preview.files)) {
    assert.equal(readFileSync(join(result.folder, name), "utf8"), text);
    assert.doesNotMatch(text, /ABCDEFGHIJKLMNOPQRSTUVWXYZ|PRIVATE/);
    if (name.endsWith(".md")) {
      for (const [, target] of text.matchAll(/\]\(([^)]+\.md)\)/g)) assert.ok(preview.files[target]);
    }
  }
  assert.match(preview.files["Handoff.md"], /年代記.*引き継ぎ/);
  assert.match(preview.files["Handoff.md"], /空席確認/);
  assert.doesNotMatch(preview.files["Handoff.md"], /\n!\[\[|```/);
  const map = JSON.parse(preview.files["Route.canvas"]);
  const ids = new Set<string>(), positions = new Set<string>();
  assert.equal(map.nodes.length, 4);
  assert.equal(map.edges.length, 4);
  for (const node of map.nodes) {
    ids.add(node.id); positions.add([node.x, node.y].join(","));
    assert.equal(node.type, "file");
    assert.match(node.file, /^Quest-\d\d\.md$/);
    assert.ok(preview.files[node.file].startsWith("---\n"));
    for (const d of [node.width, node.height, node.x, node.y]) assert.ok(Number.isInteger(d));
  }
  assert.equal(ids.size, 4); assert.equal(positions.size, 4);
  for (const edge of map.edges) assert.ok(ids.has(edge.fromNode) && ids.has(edge.toNode));
  assert.deepEqual(map.edges.map((e: { fromNode: string; toNode: string }) => [e.fromNode, e.toNode]),
    [["q1", "q0"], ["q2", "q0"], ["q3", "q1"], ["q3", "q2"]]);
  assert.equal(readHandoff(store, "trial", result.token), preview.files["Handoff.md"]);
  writeFileSync(join(result.folder, "Quest-01.md"), "player edit");
  assert.throws(() => readHandoff(store, "trial", result.token), /unavailable/);
  await assert.rejects(saveHandoff(store, "trial", share, result.token), /folder/);
  const next = previewHandoff(store, "trial", share);
  assert.notEqual((await saveHandoff(store, "trial", share, next.token)).folder, result.folder);
  assert.equal(readFileSync(join(result.folder, "Quest-01.md"), "utf8"), "player edit");
});

test("only kept work unblocks the ledger, with separate evidence for checks, player review and discarded work", t => {
  const { store, w } = setup(t);
  const first = w.enemies[0], b = report(first.id);
  w.battles.push(b);
  function view() {
    store.save(w);
    const { files } = previewHandoff(store, "api", share);
    assert.doesNotMatch(JSON.stringify(files), /PRIVATE/);
    return JSON.parse(files["Handoff.json"]).cards;
  }
  let [target, input] = view();
  assert.equal(target.state, "blocked");
  assert.equal(input.state, "review");
  assert.equal(input.revision, revision);
  assert.equal(input.goals[0].observation, "passed");
  assert.equal(input.goals[1].observation, "unknown");
  assert.equal(input.needsReply[0].to, "lee");
  b.handoff!.passing = []; b.handoff!.failing = ["cap"];
  assert.equal(view()[1].goals[0].observation, "failed");
  b.handoff!.failing = []; b.handoff!.passing = ["cap"];
  b.review = "kept"; first.criteria.forEach(g => { g.met = true; });
  [target, input] = view();
  assert.equal(target.state, "approval");
  assert.equal(input.state, "kept");
  assert.equal(input.goals[1].observation, "confirmed");
  b.handoff!.needsVerification = true;
  assert.equal(view()[0].state, "blocked");
  assert.equal(view()[1].revision, undefined);
  b.handoff!.needsVerification = false; b.review = "undone";
  assert.equal(view()[1].goals[0].observation, "unknown");
  assert.equal(view()[1].needsReply, undefined);
  first.closed = "done";
  assert.equal(view()[0].state, "blocked");
});

test("preview confirmation rejects changed material, an occupied folder, another project and concurrent writers", async t => {
  const { store, w, focus, profile } = setup(t);
  const preview = previewHandoff(store, "trial", share);
  const save = () => saveHandoff(store, "trial", share, preview.token);
  await assert.rejects(saveHandoff(store, "trial", { ...share, recipient: "Grok" }, preview.token), /changed/);
  await assert.rejects(saveHandoff(store, "trial", share, "../other"), /changed/);
  await assert.rejects(saveHandoff(store, "api", share, preview.token), /changed/);
  const other = new Store(join(profile, "other"));
  other.init(); other.save({ ...w, id: other.load().id });
  await assert.rejects(saveHandoff(other, "trial", share, preview.token), /changed/);
  focus.criteria[0].owner = "new";
  store.save(w);
  await assert.rejects(save(), /changed/);
  assert.ok(!existsSync(preview.folder));
  focus.criteria[0].owner = "ren"; store.save(w);
  const release = claimProject(store.root, "api");
  try { await assert.rejects(save(), /idle/); } finally { release(); }
  mkdirSync(preview.folder, { recursive: true });
  writeFileSync(join(preview.folder, "player.md"), "mine");
  await assert.rejects(save(), /folder/);
  assert.deepEqual(readdirSync(preview.folder), ["player.md"]);
  const p = previewHandoff(store, "trial");
  const pair = await Promise.allSettled([0, 1].map(() => saveHandoff(store, "trial", {}, p.token)));
  assert.equal(pair.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(readHandoff(store, "trial", p.token), p.files["Handoff.md"]);
  assert.throws(() => readHandoff(other, "trial", p.token), /unavailable/);
  store.pause();
  assert.throws(() => readHandoff(store, "trial", p.token), /unavailable/);
  assert.throws(() => previewHandoff(store, "trial"), /idle/);
});

test("a hero, an oversized dependency set and a redirected export folder fail closed", async t => {
  const { store, w, add, profile } = setup(t);
  let prev = "trial";
  for (let i = 0; i < 25; i++) { const id = "q" + i; add(id, [prev]); prev = id; }
  store.save(w);
  assert.throws(() => previewHandoff(store, prev, share), /large/);
  const p = previewHandoff(store, prev);
  const { symlinkSync } = await import("node:fs");
  const other = join(profile, "untouched");
  mkdirSync(other);
  symlinkSync(other, join(profile, "handoffs"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(saveHandoff(store, prev, {}, p.token), /folder/);
  assert.deepEqual(readdirSync(other), []);
  const character = t.mock.method(store, "load", store.load.bind(store));
  testEnv(t, "FCRPG_CHARACTER", "ren");
  assert.throws(() => previewHandoff(store, prev), /idle/);
  await assert.rejects(saveHandoff(store, prev, {}, p.token), /idle/);
  assert.equal(character.mock.callCount(), 0);
});

test("a shared decision has a separate note and omits the surrounding discussion and other quests", async t => {
  const { store, w, focus, cli } = setup(t);
  focus.request = "PRIVATE discussion\n\n決定 · 保存は一度だけ\nPRIVATE alternative";
  focus.questions = ["PRIVATE open question"];
  store.save(w);
  const lines = JSON.parse(cli("export-brief", "trial", "--list-lines", "--json"));
  assert.equal(lines[1], "決定 · 保存は一度だけ");
  const p = JSON.parse(cli("export-brief", "trial", "--lines", "2", "--inputs", "--json"));
  assert.doesNotMatch(JSON.stringify(p.files), /PRIVATE|unrelated/);
  assert.match(p.files["Excerpt-2.md"], /保存は一度だけ/);
  assert.match(p.files["Handoff.md"], /Excerpt-2.md/);
  for (const bad of [[0], [4], [2, 2], ["2"], Array.from({ length: 17 }, (_, n) => n + 1)])
    assert.throws(() => previewHandoff(store, "trial", { lines: bad }), /options/);
  assert.throws(() => previewHandoff(store, "trial", { lines: [2], request: true }), /options/);
  focus.request = "PRIVATE discussion\nDifferent decision";
  store.save(w);
  await assert.rejects(saveHandoff(store, "trial", { inputs: true, lines: [2] }, p.token), /changed/);
  assert.equal(existsSync(p.folder), false);
});

test("export-brief leaves permission handoff intact and the Chronicle serves exactly one reviewed resource on request", async t => {
  const { dir, cli, store, w } = setup(t);
  const asks = new AskBook(store.chronicleDir);
  const ask = asks.create({ hero: "new", need: "write", tool: "Write", move: "WRITE", target: "file", reason: "test" });
  const args = ["export-brief", "trial", "--inputs", "--details", "--recipient", "Codex", "--json"];
  const p = JSON.parse(cli(...args));
  const result = JSON.parse(cli(...args, "--save", p.token));
  assert.equal(asks.get(ask.id)?.status, "waiting");
  cli("handoff", ask.id, "ren");
  assert.equal(asks.get(ask.id)?.to, "ren");
  const uri = "fcrpg://chronicle/handoff";
  const input = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    { method: "notifications/initialized" },
    { id: 2, method: "resources/list" },
    { id: 3, method: "resources/read", params: { uri } },
    { id: 4, method: "resources/read", params: { uri: uri + "/api" } },
    { id: 5, method: "tools/call", params: { name: "approve" } },
  ].map(m => JSON.stringify({ jsonrpc: "2.0", ...m })).join("\n") + "\n";
  const call = (...extra: string[]) => execFileSync(process.execPath,
    [join(import.meta.dirname, "../src/cli.ts"), "chronicle", "trial", ...extra], { cwd: dir, encoding: "utf8", windowsHide: true, input })
    .trim().split("\n").map(s => JSON.parse(s));
  assert.equal(call()[1].error.code, -32601);
  const [init, list, read, bad, mutate] = call("--handoff", result.token);
  assert.deepEqual(init.result.capabilities.resources, {});
  assert.deepEqual(list.result.resources.map((r: { uri: string }) => r.uri), [uri]);
  assert.equal(read.result.contents[0].text, p.files["Handoff.md"]);
  assert.equal(bad.error.code, -32002);
  assert.equal(mutate.error.code, -32602);
  assert.equal(store.load().battles.length, 0);
  w.enemies[3].approved = true; store.save(w);
  assert.throws(() => readHandoff(store, "trial", result.token), /unavailable/);
});

test("the queue previews the route and each file, keeps the draft on Back, and saves only after confirmation", { skip: skipBrowser }, async t => {
  const { store, dir, profile, focus, w } = setup(t);
  focus.request = "PRIVATE planning\nOne seat";
  store.save(w);
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page("!!(" + s + ")"), 15000, s);
    async function click(selector: string) {
      const s = `document.querySelector('${selector}:not(:disabled)')`;
      await wait(s); await page(s + ".click()");
    }
    await page("G.go('queue', {id:'trial'}).then(()=>true)");
    await click(".queue-chronicle");
    await wait("document.querySelector('.port-map')");
    await click("input[name=inputs]");
    await wait("document.querySelectorAll('.port-node').length===4");
    await click("[data-act=lines]");
    await click(".port-lines label:nth-child(2) input");
    await click("[data-act=done]");
    await page("(()=>{const e=document.querySelector('textarea[name=note]');e.value='Next hero';e.dispatchEvent(new Event('input'))})()");
    await click("[data-act=review]");
    await wait("document.querySelector('.port-text')");
    const brief = await page("document.querySelector('.port-text').value");
    assert.match(String(brief), /Next hero/);
    assert.match(String(brief), /One seat/);
    assert.doesNotMatch(String(brief), /Workshop|PRIVATE|Request for/);
    await click(".port-files button:nth-child(2)");
    assert.equal(await page("JSON.parse(document.querySelector('.port-text').value).nodes.length"), 4);
    await click("[data-act=edit]");
    assert.equal(await page("document.querySelector('textarea[name=note]').value"), "Next hero");
    assert.equal(existsSync(join(profile, "handoffs")), false);
    await click("[data-act=review]");
    await click("[data-act=save]");
    await wait("document.querySelector('.port-command')");
    const folder = String(await page("document.querySelector('.port-path').value"));
    assert.equal(readFileSync(join(folder, "Handoff.md"), "utf8"), brief);
    assert.equal(store.load().battles.length, 0);
    assert.equal(store.load().enemies[3].approved, false);
    renameSync(join(folder, "Route.canvas"), join(folder, "Edited.canvas"));
    const token = String(await page("document.querySelector('.port-command').value")).split(" ").at(-1)!;
    assert.throws(() => readHandoff(store, "trial", token), /unavailable/);
  });
});

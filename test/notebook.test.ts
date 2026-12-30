import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import { notebook } from "../src/notebook.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { testEnv } from "./support/fake-cli.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-table-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "Willow 夢");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const run = (action: string, extra: object = {}) => notebook(dir, w, { action, scope: "guild", ...extra }, "en");
  const first = () => run("read").book!.plans[0];
  const ref = () => ({ id: first().id, revision: first().revision });
  const add = (text: string, kind = "note", job = "bard") => run("add", { ...ref(), text, kind, job });
  const pin = () => run("pin", { ...ref(), line: first().lines.at(-1)!.id, pinned: true });
  const create = () => run("create", { title: "Personal title" });
  return { store, dir, root, w, run, first, ref, add, pin, create };
}

test("the Round Table keeps a private conversation and sends only deliberate pins in order", t => {
  const { store, dir, w, run, first, ref, add, pin, create } = setup(t);
  const file = join(store.root, "world.json"), before = readFileSync(file);
  const mock = t.mock.method(ADAPTERS.mock, "run", () => { throw Error("unexpected dispatch"); });
  create();
  add("Private alternative", "option");
  assert.throws(() => run("draft", ref()), /Pin a note/);
  add("Only the teacher confirms", "decision"); pin();
  add("Two requests, one seat", "check", "cleric"); pin();
  add("Unreviewed claim", "advice", "mage");
  const english = run("draft", ref());
  assert.equal(english.draft, "Decision — Only the teacher confirms\nProposed check — Two requests, one seat");
  const reopened = notebook(dir, new Store(dir).load(), { action: "draft", scope: "guild", ...ref() }, "ja");
  assert.equal(reopened.draft, "決定 — Only the teacher confirms\n確認案 — Two requests, one seat");
  assert.equal(first().lines[2].job, "cleric");
  assert.deepEqual(readFileSync(file), before);
  assert.deepEqual(store.load(), w);
  assert.equal(mock.mock.callCount(), 0);
});

test("discussing a quest opens a private thread without changing its dependencies, evidence or approvals", t => {
  const { store, w, first, run, ref } = setup(t);
  w.enemies.push({ id: "q1", kind: "golem", status: "lurking", level: 1, name: "Restore the party",
    description: "Private details", approved: false, budget: { gold: 1 }, criteria: [] });
  store.save(w);
  const before = structuredClone(w);
  const opt = { quest: "q1", title: "New question" };
  assert.throws(() => run("create", { ...opt, scope: "personal" }), /changed/);
  assert.throws(() => run("create", { ...opt, quest: "missing" }), /changed/);
  run("create", opt);
  assert.equal(first().quest, "q1");
  assert.equal(first().lines[0].text, "q1 · Restore the party");
  assert.throws(() => run("draft", ref()), /Pin/);
  assert.deepEqual(store.load(), before);
});

test("revision conflicts cannot repin superseded text or delete another plan", t => {
  const { run, first, ref, add, pin, create } = setup(t);
  create(); add("A", "decision"); pin();
  const old = ref(), line = first().lines[0].id;
  run("replace", { ...old, line, text: "B", job: "bard", kind: "decision" });
  assert.equal(first().lines[1].replaces, line);
  assert.deepEqual(first().lines.map(l => [l.text, l.pinned]), [["A", false], ["B", false]]);
  for (const action of ["draft", "rename", "forget"]) assert.throws(() => run(action, old), /changed/);
  assert.throws(() => run("pin", { ...ref(), line, pinned: true }), /changed/);
  pin();
  const newer = ref();
  create();
  assert.notEqual(first().id, old.id);
  run("forget", ref());
  assert.equal(run("draft", newer).draft, "Decision — B");
});

test("same-name projects stay separate, personal ideas follow the profile and a hero cannot read either", t => {
  const { dir, root, w, create, run, add, first } = setup(t);
  const other = join(root, "second", "Willow 夢");
  mkdirSync(other, { recursive: true });
  create(); add("Only here");
  run("create", { scope: "personal", title: "Carry across" });
  assert.equal(notebook(other, w, { action: "read", scope: "guild" }, "en").book!.plans.length, 0);
  assert.equal(notebook(other, w, { action: "read", scope: "personal" }, "en").book!.plans[0].title, "Carry across");
  assert.equal(notebook(dir, { ...w, id: "different" }, { action: "read", scope: "guild" }, "en").book!.plans.length, 0);
  assert.equal(first().lines[0].text, "Only here");
  testEnv(t, "FCRPG_CONFIG", join(root, "different profile"));
  assert.equal(run("read", { scope: "personal" }).book!.plans.length, 0);
  testEnv(t, "FCRPG_CHARACTER", "mage");
  assert.throws(() => run("read"), /player/);
  assert.throws(() => run("create", { scope: "personal", title: "X" }), /player/);
});

test("malformed notes fail closed and oversized handoffs are never silently cut", t => {
  const { run, first, ref, create, add, pin } = setup(t);
  create();
  for (const bad of ["", " ", "x".repeat(1001)]) assert.throws(() => add(bad), /length/);
  assert.throws(() => add("No", "instruction"));
  assert.throws(() => add("No", "note", "other"));
  assert.throws(() => run("read", { scope: "../../" }));
  assert.equal(first().revision, 1);
  for (let i = 0; i < 4; i++) { add("x".repeat(1000)); pin(); }
  assert.throws(() => run("draft", ref()), /too long/);
  assert.equal(first().lines.length, 4);
});

test("two play windows reject an outdated Counter draft before a hero is asked", async t => {
  const { dir, store, run, create, add, ref, pin } = setup(t);
  const world = store.load();
  world.settings = { playStyle: "tactician" };
  store.save(world);
  create(); add("PRIVATE"); add("Only the host confirms", "decision"); pin();
  const a = await startPlay(dir, 0), b = await startPlay(dir, 0);
  t.after(() => { a.close(); b.close(); });
  async function send(address: string, command?: object, auth = true) {
    const url = new URL(address);
    const res = await fetch(url.origin + (command ? "/api/cmd" : "/api/state?queue=1"), {
      method: command ? "POST" : "GET",
      headers: auth ? { "x-fcrpg-token": url.searchParams.get("t")! } : {},
      body: command ? JSON.stringify(command) : undefined,
    });
    if (!auth) return res.status;
    return res.json();
  }
  const plan = { scope: "guild", ...ref() };
  assert.equal(await send(a.url, { cmd: "notebook", action: "read", scope: "guild" }, false), 403);
  assert.ok(!JSON.stringify(await send(a.url)).includes("PRIVATE"));
  const result = await send(a.url, { cmd: "notebook", ...plan, action: "draft" });
  assert.equal(result.draft, "Decision — Only the host confirms");
  assert.equal((await send(b.url, { cmd: "notebook", ...plan, action: "rename", title: "Revision" })).ok, true);
  assert.equal((await send(a.url, { cmd: "request", plan, text: result.draft })).ok, false);
  assert.equal(store.load().enemies.length, 0);
  const text = run("draft", ref()).draft + " (one class)";
  assert.equal((await send(a.url, { cmd: "request", plan: { ...plan, ...ref() }, text })).ok, true);
  const after = store.load();
  assert.equal(after.enemies[0].approved, false);
  assert.equal(after.enemies[0].request, text);
  assert.equal(after.battles.length, 0);
  assert.ok(!JSON.stringify(after).includes("PRIVATE"));
});

test("Tavern to Counter in both languages keeps the player in control of a saved draft", { skip: skipBrowser }, async t => {
  const { dir, store, run } = setup(t);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const sit = async (from: string) => {
      await page(`G.go('${from}').then(() => document.querySelector('.table-open').click())`);
      await waitFor(async () => Boolean(await page("document.querySelector('[data-act=create]')")), 10000, "notebook");
    };
    const click = async (key: string) => {
      await page(`document.querySelector('[data-act="${key}"]').click()`);
      await waitFor(async () => Boolean(await page("!document.querySelector('.rt-head[aria-busy]')")), 8000, key);
    };
    await sit("tavern");
    await click("sample");
    await click("add");
    await click("cleric");
    await click("tryIdea");
    await click("add");
    await click("pin");
    const plan = run("read").book!.plans[0];
    assert.equal(plan.lines[1].job, "cleric");
    assert.equal(plan.lines[1].kind, "check");
    assert.equal(plan.lines[1].asked, 5);
    await page("G.cmd('settings',{language:'ja'})");
    await sit("counter");
    await click("resume");
    await click("preview");
    assert.equal(await page("document.querySelector('.rt-right textarea').value"), "確認案 — " + plan.lines[1].text);
    await click("exchange");
    await page("document.querySelector('.rt-left textarea').value = 'PRIVATE reply <b>not markup</b>'");
    await click("add");
    assert.equal(await page("document.querySelectorAll('.rt-message b').length"), 0);
    await click("preview");
    await click("counter");
    await waitFor(async () => Boolean(await page("G.current()==='counter' && document.querySelector('#scene textarea')")), 5000, "Counter");
    assert.equal(await page("document.querySelector('#scene textarea').value"), "確認案 — " + plan.lines[1].text);
    assert.equal(store.load().enemies.length, 0);
    assert.equal(run("read").book!.plans[0].lines[2].kind, "advice");
  });
});

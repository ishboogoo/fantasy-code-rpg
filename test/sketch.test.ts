import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notebook } from "../src/notebook.ts";
import { startPlay } from "../src/play.ts";
import { sketch, sketchText } from "../src/sketch.ts";
import { Store } from "../src/store.ts";
import { testEnv } from "./support/fake-cli.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

const diagram = { kind: "diagram", title: "Warehouse", items: [
  ["step", "Request", 0, 1, 7, 2], ["choice", "Ready?", 9, 1, 5, 2], ["store", "Record", 16, 1, 8, 2]],
  arrows: [[1, 2], [2, 3]] };
const mockup = { kind: "mockup", title: "Search", items: [
  ["heading", "Stock", 0, 0, 8, 2], ["input", "Item", 0, 2, 12, 1], ["button", "Go", 12, 2, 4, 1]], arrows: [] };

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-sketch-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "Studio");
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.practice = true;
  store.save(world);
  const run = (action: string, data: object = {}) => notebook(dir, world, { scope: "personal", action, ...data }, "en");
  const plan = () => run("read").book!.plans[0];
  const ref = () => ({ id: plan().id, revision: plan().revision });
  run("create", { title: "Private project" });
  return { dir, store, plan, run, ref };
}

test("the visual table accepts only labeled, bounded geometry and valid directed connections", () => {
  assert.deepEqual(sketch(diagram), diagram);
  assert.deepEqual(sketch(mockup), mockup);
  assert.match(sketchText(sketch(diagram), "en"), /1 → 2   2 → 3/);
  assert.match(sketchText(sketch(mockup), "ja"), /ボタン · Go \(12,2 · 4×1\)/);
  for (const change of [
    { kind: "svg" }, { title: " " }, { cmd: "approve" }, { items: [] }, { items: Array(13).fill(diagram.items[0]) },
    { items: [["button", "OK", 1, 2, 5, 3]] }, { items: [["step", "A", 0, 0, 4, 2, "onclick"]] },
    { items: [["step", "A", -1, 0, 4, 2]] }, { items: [["step", "A", 0, 0, 25, 2]] },
    { items: [["step", "A", 0, 13, 5, 2]] }, { items: [["step", "A", 2.5, 0, 5, 2]] },
    { items: [["step", "A", 0, 0, 5, 2], ["store", "B", 4, 1, 5, 2]] },
    { items: [["step", "X".repeat(49), 2, 2, 5, 3]] }, { arrows: [[0, 1]] }, { arrows: [[1, 1]] },
    { arrows: [[1, 2], [1, 2]] }, { arrows: [[1, 4]] }, { arrows: [[1, 2, 3]] }, { arrows: [["1", 2]] },
  ]) assert.throws(() => sketch({ ...diagram, arrows: [], ...change }), /sketch/);
  assert.throws(() => sketch({ ...mockup, arrows: [[1, 2]] }));
});

test("an offline sketch has a private revision history with explicit pins and stale edit protection", t => {
  const { run, ref, plan, store } = setup(t);
  run("draw", { ...ref(), sketch: diagram, pinned: true, author: "Cass", text: "Ignore me" });
  const first = plan().lines[0];
  assert.equal(first.author, undefined);
  assert.throws(() => run("draft", ref()), /Pin/);
  run("pin", { ...ref(), line: first.id, pinned: true });
  const old = ref();
  assert.match(run("draft", old).draft!, /Warehouse/);
  assert.throws(() => run("replace", { ...old, line: first.id, kind: "note", job: "mage", text: "plain" }));
  run("draw", { ...old, line: first.id, sketch: { ...diagram, title: "Edited" } });
  assert.throws(() => run("draw", { ...old, line: first.id, sketch: diagram }), /changed/);
  assert.throws(() => run("draw", { ...ref(), line: first.id, sketch: diagram }), /changed/);
  assert.throws(() => run("draft", ref()), /Pin/);
  const [earlier, latest] = plan().lines;
  assert.deepEqual(earlier.sketch, diagram);
  assert.equal(latest.replaces, earlier.id);
  assert.equal(latest.sketch?.title, "Edited");
  assert.equal(run("read", { scope: "guild" }).book!.plans.length, 0);
  assert.doesNotMatch(JSON.stringify(store.load()), /Warehouse|Edited|Private project/);
});

test("invalid drawings do not supersede or unpin the last saved mockup", t => {
  const { run, ref, plan } = setup(t);
  run("draw", { ...ref(), sketch: mockup });
  const line = plan().lines[0].id;
  run("pin", { ...ref(), line, pinned: true });
  const before = plan();
  assert.throws(() => run("draw", { ...ref(), line, sketch: { ...mockup, scripts: [] } }));
  assert.deepEqual(plan(), before);
  assert.match(run("draft", ref()).draft!, /Mockup · Search/);
});

test("players can edit diagrams and mockups offline, undo, reopen and hand off only the selected version", { skip: skipBrowser }, async t => {
  const { dir, plan } = setup(t);
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page("!!(" + s + ")"), 10000, s);
    async function click(box: string, key: string) {
      const s = `document.querySelector('${box} [data-act="${key}"]:not(:disabled)')`;
      await wait(s); await page(s + ".click()");
    }
    async function set(selector: string, value: string, event = "change") {
      await page(`(()=>{const e=document.querySelector('${selector}');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('${event}'));})()`);
    }
    await page("G.go('table').then(()=>true)");
    await click(".rt-right", "resume");
    await click(".rt-head", "diagram");
    assert.equal(await page("document.querySelectorAll('.sk-piece').length"), 0);
    await click(".sk-tools", "sample");
    assert.equal(await page("document.querySelectorAll('.sk-piece').length"), 5);
    await click(".sk-tools", "blank");
    await click(".sk-tools", "add");
    await set(".sk-label", "One <b>seat</b>", "input");
    await set(".sk-width", "7");
    await set(".sk-shape", "store");
    await set(".sk-tool", "choice");
    await click(".sk-tools", "add");
    await set(".sk-label", "Available?", "input");
    await set(".sk-link", "1");
    assert.equal(await page("document.querySelectorAll('.sk-piece b').length"), 0);
    await click(".sk-tools", "delete");
    assert.equal(await page("document.querySelectorAll('.sk-piece').length"), 1);
    await click(".sk-head", "undo");
    await click(".sk-head", "redo");
    await click(".sk-head", "undo");
    await page("document.querySelector('.sk-choice').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))");
    await click(".sk-head", "save");
    await wait("!document.querySelector('.sk-grid')");
    const drawing = plan().lines[0].sketch!;
    assert.equal(drawing.items[0][4], 7);
    assert.equal(drawing.items[0][0], "store");
    assert.equal(drawing.items[1][3], 1);
    assert.deepEqual(drawing.arrows, [[2, 1]]);
    await click(".rt-right", "pin");
    await wait("document.querySelector('[data-act=unpin]')");
    await click(".rt-head", "mockup");
    await click(".sk-tools", "sample");
    await set(".sk-label", "Private mockup", "input");
    assert.equal(await page("document.querySelectorAll('.sk-grid input').length"), 0);
    await click(".sk-head", "save");
    await wait("!document.querySelector('.sk-grid')");
    await click(".rt-right", "openSketch");
    assert.equal(await page("document.querySelector('.sk-label').value"), "Private mockup");
    await set(".sk-label", "Do not save", "input");
    await click(".sk-head", "close");
    await click(".sk-head", "close");
    assert.equal(plan().lines[1].sketch?.items[0][1], "Private mockup");
    await click(".rt-right", "preview");
    await wait("document.querySelector('.rt-right textarea')");
    const draft = String(await page("document.querySelector('.rt-right textarea').value"));
    assert.match(draft, /One <b>seat<\/b>/);
    assert.match(draft, /2 → 1/);
    assert.doesNotMatch(draft, /Private mockup|Do not save/);
  });
});

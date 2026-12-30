import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notebook } from "../src/notebook.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { guideText, walkthrough } from "../src/walkthrough.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

const guide = { title: "Test the screen", steps: [
  { action: "Open the browser", expect: "A window", stuck: "Look in the task bar" },
  { action: "Choose the preview", expect: "A form", stuck: "Ask the owner where it is" },
] };

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-guide-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "Project"), store = new Store(dir);
  store.init();
  const w = store.load();
  w.practice = true;
  store.save(w);
  const run = (action: string, data: object = {}) => notebook(dir, w, { scope: "personal", action, ...data }, "en");
  const plan = () => run("read").book!.plans[0];
  const ref = () => ({ id: plan().id, revision: plan().revision });
  run("create", { title: "Personal" });
  return { dir, store, w, run, ref, plan };
}

test("an outside guide holds only bounded text with a visible result and a fallback for each step", () => {
  assert.deepEqual(walkthrough(guide), guide);
  assert.match(guideText(guide, "ja"), /困ったら · Look in the task bar/);
  for (const s of [{ title: " " }, { completed: 2 }, { steps: [] }, { steps: Array(9).fill(guide.steps[0]) },
    { steps: [{ ...guide.steps[0], run: true }] }, { steps: [{ ...guide.steps[0], expect: "" }] },
    { steps: [{ ...guide.steps[0], stuck: "x".repeat(141) }] }]) assert.throws(() => walkthrough({ ...guide, ...s }));
});

test("walkthrough progress is private, sequential, reversible and invalidated by a new version", t => {
  const { store, w, run, ref, plan } = setup(t);
  run("guide", { ...ref(), guide });
  const line = plan().lines[0].id;
  const walk = (step: string) => run("walk", { ...ref(), step, line });
  assert.throws(() => walk("back"));
  assert.throws(() => walk("complete"));
  run("pin", { ...ref(), line, pinned: true });
  const before = run("draft", ref()).draft, stale = ref();
  walk("next");
  assert.throws(() => run("walk", { ...stale, line, step: "next" }), /changed/);
  assert.equal(plan().lines[0].completed, 1);
  walk("next");
  assert.throws(() => walk("next"));
  assert.equal(run("draft", ref()).draft, before);
  assert.deepEqual(store.load(), w);
  walk("back");
  assert.equal(plan().lines[0].completed, 1);
  run("guide", { ...ref(), line, guide: { ...guide, title: "New route" } });
  assert.throws(() => walk("next"));
  assert.throws(() => run("draft", ref()), /Pin/);
  const [old, current] = plan().lines;
  assert.equal(old.completed, 1);
  assert.equal(current.completed, undefined);
  assert.equal(current.replaces, line);
});

test("the player builds a guide offline, sees the fallback and resumes at the next unchecked step", { skip: skipBrowser }, async t => {
  const { dir, plan, store } = setup(t);
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (expr: string) => waitFor(async () => !!await page("!!(" + expr + ")"), 12000, expr);
    async function click(css: string) {
      const q = "document.querySelector(" + JSON.stringify(css) + ")";
      await wait(q); await page(q + ".click()");
    }
    async function type(key: string, value: string) {
      await page(`(()=>{const el=document.querySelector(".guide-${key}");el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input'))})()`);
    }
    await page("G.go('table').then(()=>true)");
    await click("[data-act=resume]");
    await click(".rt-head [data-act=guide]");
    await type("name", guide.title);
    for (const [i, step] of guide.steps.entries()) {
      if (i) await click(".guide-left [data-act=add]");
      for (const [key, value] of Object.entries(step)) await type(key, value);
    }
    await click(".guide-left [data-act=up]");
    await click(".guide-left [data-act=down]");
    await click(".guide-head [data-act=save]:enabled");
    await click(".guide-help summary");
    assert.equal(await page("document.querySelector('.guide-step').firstChild.nodeName"), "SPAN");
    assert.equal(await page("document.querySelector('.guide-help div').textContent"), guide.steps[0].stuck);
    await click(".guide-right [data-act=saw]");
    await wait("document.querySelector('.guide-action-text').textContent.includes('preview')");
    await click(".guide-head [data-act=back]");
    await click("[data-act=openGuide]");
    assert.equal(await page("document.querySelector('.guide-action-text').textContent"), guide.steps[1].action);
    assert.equal(await page("document.querySelector('.guide-right [data-act=saw]').textContent"), "I see it · Finish");
    await click(".guide-right [data-act=saw]");
    await wait("!document.querySelector('.guide-right [data-act=saw]')");
    assert.equal(plan().lines[0].completed, 2);
    assert.equal(store.load().enemies.length, 0);
    assert.equal(store.load().battles.length, 0);
  });
});

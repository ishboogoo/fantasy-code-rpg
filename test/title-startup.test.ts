import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

test("title reuses the first world once, then live prompts and later scenes get fresh state", async () => {
  const requests: string[] = [], shown: string[] = [];
  const prompts: [string, boolean][] = [];
  let live!: () => void;
  const node = {
    style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    getContext: () => ({ clearRect() {}, fillRect() {} }),
  };
  // Use the real scene router, refresh and event stream. Hold back the live
  // marker to distinguish opening the title from reconciling permissions.
  const page = createContext({
    innerWidth: 1152, innerHeight: 648, URLSearchParams, location: { search: "" },
    document: { documentElement: {}, body: node, getElementById: () => node, addEventListener() {} },
    addEventListener() {}, requestAnimationFrame() {}, matchMedia: () => ({ matches: false }),
    EventSource: class {
      addEventListener(type: string, fn: () => void) { if (type === "live") live = fn; }
    },
    async fetch(path: string) {
      requests.push(path);
      const n = requests.length;
      return { json: () => ({ n, settings: { language: "ja" }, asks: [{ id: "ask-" + n }] }) };
    },
  });
  page.window = page;
  const load = (name: string) => runInContext(readFileSync(new URL(`../src/web/${name}.js`, import.meta.url), "utf8"), page);
  load("ui");
  const G = page.G;
  Object.assign(G, {
    closeGuide() {}, loadCompanions() {}, drawBar() {}, closeAsk() {}, closeCheckpoint() {},
    showAsk(ask: { id: string }, heard: boolean) { prompts.push([ask.id, heard]); },
    scenes: { title() { shown.push("title-" + G.state.n); }, town() { shown.push("town-" + G.state.n); } },
  });
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  load("main");
  await flush();
  assert.deepEqual(requests, ["/api/state"]);
  assert.deepEqual(shown, ["title-1"]);
  assert.equal(page.document.documentElement.lang, "ja");
  assert.deepEqual(prompts, []);
  live();
  await flush();
  live();
  await flush();
  assert.deepEqual(prompts, [["ask-2", false], ["ask-3", false]]);
  await G.go("town");
  await G.go("title");
  assert.deepEqual(shown, ["title-1", "town-4", "title-5"]);
  assert.deepEqual(requests, ["/api/state", "/api/state", "/api/state", "/api/state?queue=1", "/api/state"]);
});

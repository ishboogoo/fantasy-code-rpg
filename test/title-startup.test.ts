import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

test("title reuses the first world once, then live prompts and later scenes get fresh state", async () => {
  const requests: string[] = [], shown: string[] = [];
  const prompts: [string, boolean][] = [];
  let live!: () => void;
  let ready!: () => void;
  let keydown!: (event: { key: string }) => void;
  const trophies: string[] = [];
  const sprites: string[] = [];
  const node = {
    style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    getContext: () => ({ clearRect() {}, fillRect() {} }),
  };
  // Use the real scene router, refresh and event stream. Hold back the live
  // marker to distinguish opening the title from reconciling permissions.
  const page = createContext({
    innerWidth: 1152, innerHeight: 648, URLSearchParams, location: { search: "" },
    document: { readyState: "loading", documentElement: {}, body: node, getElementById: () => node,
      addEventListener(type: string, fn: () => void) { if (type === "DOMContentLoaded") ready = fn; } },
    addEventListener(type: string, fn: typeof keydown) { if (type === "keydown") keydown = fn; },
    requestAnimationFrame() {}, matchMedia: () => ({ matches: false }),
    EventSource: class {
      addEventListener(type: string, fn: () => void) { if (type === "live") live = fn; }
    },
    async fetch(path: string) {
      requests.push(path);
      const n = requests.length;
      return { json: () => ({ n, settings: { language: "ja" }, asks: [{ id: "ask-" + n }],
        party: [{}], achievementsNew: n === 1 ? [{ id: "guild-founder" }] : [] }) };
    },
  });
  page.window = page;
  const load = (name: string) => runInContext(readFileSync(new URL(`../src/web/${name}.js`, import.meta.url), "utf8"), page);
  load("ui");
  const G = page.G;
  Object.assign(G, {
    closeGuide() {}, loadCompanions() { sprites.push(G.current()); }, drawBar() {}, closeAsk() {}, closeCheckpoint() {},
    showAsk(ask: { id: string }, heard: boolean) { prompts.push([ask.id, heard]); },
    scenes: { title() { shown.push("title-" + G.state.n); }, town() { shown.push("town-" + G.state.n); } },
  });
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  load("main");
  await flush();
  assert.deepEqual(requests, ["/api/state"]);
  assert.deepEqual(shown, []);
  assert.equal(typeof live, "undefined");
  assert.ok(!G.state);
  keydown({ key: "s" });
  keydown({ key: "b" });
  assert.equal(G.current(), null);
  G.showAchievementToast = (tr: { id: string }) => trophies.push(tr.id);
  ready();
  await flush();
  assert.deepEqual(trophies, ["guild-founder"]);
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
  assert.deepEqual(sprites, ["town"]);
  assert.deepEqual(requests, ["/api/state", "/api/state", "/api/state", "/api/state?queue=1", "/api/state"]);
});

test("the static title repaints late artwork once and releases its listener on departure", () => {
  const image = Object.assign(new EventTarget(), { complete: false });
  const cleanup: (() => void)[] = [];
  let paints = 0;
  const node = { style: {}, classList: { add() {} }, getContext() {}, setAttribute() {}, appendChild() {}, addEventListener() {} };
  const scenes = {} as { title(): void };
  const G = {
    scenes, sceneEl: node, el: () => node, t() {}, win: () => node, addJourney() {}, menu() {},
    reduceMotion: () => true, guided: () => true, state: { party: [] }, cleanup(fn: () => void) { cleanup.push(fn); },
  };
  const Title = { image, paint() { paints++; } };
  runInContext(readFileSync(new URL("../src/web/scenes.js", import.meta.url), "utf8"),
    createContext({ G, Title, cancelAnimationFrame() {} }));
  scenes.title();
  assert.equal(paints, 1);
  image.dispatchEvent(new Event("load"));
  image.dispatchEvent(new Event("load"));
  assert.equal(paints, 2);
  cleanup.splice(0).forEach(fn => fn());
  scenes.title();
  cleanup.splice(0).forEach(fn => fn());
  image.dispatchEvent(new Event("load"));
  assert.equal(paints, 3);
});

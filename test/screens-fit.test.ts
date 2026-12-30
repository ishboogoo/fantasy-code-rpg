import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { refreshShelf, shelfOnline } from "../src/shelf.ts";
import { findSpell, makeSpell, parseSpell, writeSpell } from "../src/spells.ts";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { letterId } from "../src/thanks.ts";
import { CheckpointBook } from "../src/commands.ts";
import { chromeBin, waitFor, withGame } from "./support/browser.ts";

/** A guild with four heroes and quests that carry weak and armor lines, for checks on layout. */
function fullGuild(prefix: string): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, name, job] of [["aria", "Aria", "fighter"], ["rook", "Rook", "thief"], ["mira", "Mira", "mage"], ["cass", "Cass", "cleric"]] as const) {
    w.party.push({ id, name, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  for (const [id, name] of [["q1", "Login page crashes on empty email"], ["q2", "Checkout fails for some users"]] as const) {
    w.enemies.push({ id, name, kind: "goblin", level: 2, description: name, status: "lurking", budget: { gold: 1, maxTurns: 4 }, approved: true,
      affinities: [{ id: "weak-tests", kind: "weakness", label: "Weak: Tests", vars: {} }, { id: "armor-coupling", kind: "resistance", label: "Armor: High-Coupling", vars: {} }] as never,
      criteria: [{ id: "works", description: "it works", met: false }] });
  }
  store.save(w);
  return { dir, store };
}

test("every screen keeps its windows, buttons and quest names in view, in both languages", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const { dir, store } = fullGuild("sp-screens-fit-");
  for (const word of ["pages", "tests", "words"]) makeSpell(store.root, { title: "", plain: "", body: `Only for ${word}.`, changes: `Only for ${word}` }, "feather-step");
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      for (const language of ["en", "ja"]) {
        await evalPage(`G.cmd('settings', { language: '${language}' })`);
        for (const scene of ["title", "town", "counter", "board", "warroom", "vault", "tavern", "party", "card", "gear", "library", "library:records", "library:bring", "library:make", "library:sky", "library:trouble", "library:shared", "library:share", "library:feather-step", "spar", "spar:past", "settings", "forge", "home", "worldmap", "trophies", "raids", "battle"]) {
          const [name, part] = scene.split(":");
          const params = { id: name === "card" ? "aria" : "", ...(part === "feather-step" ? { spell: part } : part ? { page: part, code: "x".repeat(900), spell: "feather-step" } : {}) };
          await evalPage(`G.go('${name}', ${JSON.stringify(params)})`);
          await waitFor(async () => Boolean(await evalPage(`G.current() === '${name}' && document.querySelector('#scene .win')`)), 5000, scene);
          await new Promise((r) => setTimeout(r, 250));
          const bad = await evalPage(`(() => {
            const stage = document.getElementById('stage').getBoundingClientRect(), out = [];
            const shown = (n) => { const r = n.getBoundingClientRect(), c = getComputedStyle(n); return r.width > 0 && c.display !== 'none' && Number(c.opacity) > 0.05; };
            for (const w of [...document.querySelectorAll('#scene .win')].filter(shown)) {
              const r = w.getBoundingClientRect(), name = w.innerText.slice(0, 24);
              if (r.right > stage.right + 1 || r.bottom > stage.bottom + 1 || r.left < stage.left - 1) out.push('off the stage: ' + name);
              if (!/auto|scroll/.test(getComputedStyle(w).overflowY) && w.scrollHeight > w.clientHeight + 6) out.push('cut off: ' + name + ' ' + w.scrollHeight + '>' + w.clientHeight);
            }
            for (const b of [...document.querySelectorAll('#scene .menu.row button')].filter(shown)) {
              const r = b.getBoundingClientRect(), w = b.closest('.win').getBoundingClientRect();
              if (r.bottom > w.bottom + 4 || r.right > w.right + 1) out.push('button out of its window: ' + b.textContent);
            }
            const sky = document.querySelector('.sky'); // every name stays in the night window, on one line of its own
            if (sky) { const s = sky.getBoundingClientRect(), names = [...sky.querySelectorAll('.sky-star')].map((n) => n.getBoundingClientRect());
              if (names.length !== 4 || names.some((r) => r.left < s.left || r.right > s.right || r.top < s.top - 30 || r.bottom > s.bottom)) out.push('a star outside the window'); }
            for (const q of document.querySelectorAll('.poster .qname')) if (q.getBoundingClientRect().height < 10) out.push('hidden quest name: ' + q.textContent);
            return out;
          })()`) as string[];
          assert.deepEqual(bad, [], `${scene} (${language})`);
        }
      }
      // A trophy banner on the title screen leaves the menu alone.
      await evalPage("G.go('title').then(() => G.showAchievementToast({ id: 'fit', title: { en: 'Fit' }, tier: 'gold' }))");
      assert.equal(await evalPage(`(() => {
        const a = document.getElementById('ach-toast').getBoundingClientRect(), m = document.querySelector('.title-menu').getBoundingClientRect();
        return a.right <= m.left || a.left >= m.right || a.bottom <= m.top || a.top >= m.bottom;
      })()`), true, "the banner sits beside the title menu");
    });
  } finally {
    server.close();
  }
});

test("the pages for shared spells and thank-you letters fit too, once sharing is open", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const { dir, store } = fullGuild("sp-screens-shared-"), config = process.env.FCRPG_CONFIG;
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-shared-config-"));
  process.env.FCRPG_SHARING = "open";
  const base = findSpell(store.root, "feather-step"), ref = "feather-step-kenji@1";
  const spell = parseSpell(writeSpell({ id: "k", key: "feather-step-kenji", title: base.title, plain: "Small steps for pages.", changes: "For pages", author: "Kenji", licence: base.licence, parent: { key: base.key, version: base.version }, root: base.key, version: "1", body: "Change one line, then look." }));
  const thanks = Array.from({ length: 12 }, (_, i) => ({ id: letterId(20 + i, ref), kind: "spell", from: { name: i % 3 ? `Player ${i}` : "", by: 20 + i }, to: { name: "Kenji", by: 7 }, for: { title: "Feather Step Alpha", ref }, words: "My hero stopped changing files I never mentioned. ".repeat(1 + i % 5).trim(), at: "2027-02-03" }));
  shelfOnline(true);
  await refreshShelf((async () => new Response(JSON.stringify({ fcrpg: "shelf/1", spells: [{ key: spell.key, family: base.key, letter: 1, text: writeSpell(spell), by: 7, hall: true, at: "2027-01-01" }], thanks }))) as unknown as typeof fetch);
  const w = store.load();
  w.battles.push({ id: "b", enemyId: "q1", at: "2027-01-02", review: "kept", party: [], xpAwarded: {}, promotions: [], curses: [], verdict: { outcome: "victory", notes: "", judgedBy: [] }, spells: { aria: [{ key: spell.key, version: spell.version, text: "x" }] } } as never);
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      for (const language of ["en", "ja"]) {
        await evalPage(`G.cmd('settings', { language: '${language}' })`);
        for (const [scene, params, wait] of [["library", {}, ".lib-spell"], ["library", { page: "shared" }, "#scene .menu"], ["library", { page: "thanks", spell: "shared-feather-step-kenji" }, ".lib-gist"], ["trophies", {}, ".trophy-card"], ["trophies", { page: "helpers" }, ".letter"]] as const) {
          await evalPage(`G.go('${scene}', ${JSON.stringify(params)})`);
          await waitFor(async () => Boolean(await evalPage(`document.querySelector('${wait}') && document.querySelector('${wait}').textContent`)), 5000, `${scene} ${wait}`);
          const bad = await evalPage(`[...document.querySelectorAll('#scene .win')].flatMap((n) => {
            const stage = document.getElementById('stage').getBoundingClientRect(), r = n.getBoundingClientRect(), out = [], name = n.innerText.slice(0, 24);
            if (r.right > stage.right + 1 || r.bottom > stage.bottom + 1 || r.left < stage.left - 1) out.push('off the stage: ' + name);
            if (n.scrollWidth > n.clientWidth + 6) out.push('too wide: ' + name);
            if (!/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 6) out.push('cut off: ' + name);
            return out;
          })`);
          assert.deepEqual(bad, [], `${scene} ${JSON.stringify(params)} (${language})`);
        }
      }
      assert.equal(await evalPage("document.querySelectorAll('.letter').length"), 12);
    });
  } finally { server.close(); delete process.env.FCRPG_SHARING; process.env.FCRPG_CONFIG = config; }
});

test("two quick key presses open one screen, and a save point keeps the keyboard on any screen", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const { dir, store } = fullGuild("sp-screens-keys-");
  const server = await startPlay(dir, 0);
  const press = (key: string) => `window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`;
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("Promise.all([G.go('party'), G.go('board')])");
      assert.equal(await evalPage("G.current()"), "board");
      assert.equal(await evalPage("document.querySelectorAll('.party-list').length"), 0, "the first screen isn't drawn under the second");

      await new Promise((r) => setTimeout(r, 700)); // the page treats its first moments of events as history
      const book = new CheckpointBook(store.chronicleDir);
      const cp = book.create({ battle: "b1", quest: "q1", turn: 1, hero: "aria", sha: "abcdef1234", commands: ["continue", "libra", "tag-in"], bench: [{ id: "mira", name: "Mira" }, { id: "cass", name: "Cass" }], lockable: [], statuses: [] });
      store.event({ type: "checkpoint", id: cp.id, hero: "aria", sha: cp.sha, commands: cp.commands, bench: cp.bench });
      const panel = "(document.querySelector('[role=alertdialog]') || {}).innerText || ''";
      await waitFor(async () => /Cass/.test(String(await evalPage(panel))), 8000, "the save-point window");
      const text = String(await evalPage(panel));
      assert.match(text, /TAG-IN · Mira/i);
      assert.doesNotMatch(text, /continue, libra/, "no raw command list");

      await evalPage("G.go('library')");
      await evalPage(press("ArrowDown")); await evalPage(press("ArrowDown")); await evalPage(press("ArrowDown"));
      await evalPage(press("Enter"));
      await waitFor(async () => book.get(cp.id)?.status === "decided", 5000, "the answer");
      assert.equal(book.get(cp.id)?.decision, "tag-in");
      assert.equal(book.get(cp.id)?.to, "cass", "the hero that was picked, not the first on the bench");
      await waitFor(async () => !(await evalPage("Boolean(document.querySelector('[role=alertdialog]'))")), 5000, "the window to close");
      // The Library's own menu answers the keyboard again.
      await evalPage(press("Enter"));
      await waitFor(async () => Boolean(await evalPage("document.querySelector('.lib-body')")), 5000, "the first spell's page");
      await evalPage(press("Escape"));
      await waitFor(async () => Boolean(await evalPage("document.querySelector('.lib-spell')")), 5000, "back to the shelf");
      await evalPage(press("Escape"));
      await waitFor(async () => (await evalPage("G.current()")) === "town", 5000, "back to town");
    });
  } finally {
    server.close();
  }
});

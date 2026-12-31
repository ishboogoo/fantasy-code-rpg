import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

test("a new player is led from an empty guild to a kept result, one step at a time", { skip: skipBrowser }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-first-steps-"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const press = (key: string) => evalPage(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`);
      const box = async () => String(await evalPage("(document.querySelector('.town-next') || {}).innerText || ''"));
      const bar = async () => String(await evalPage("[...document.querySelectorAll('#kbar button')].map((b) => b.textContent).join('|')"));
      const at = (scene: string) => waitFor(async () => (await evalPage("G.current()")) === scene && Boolean(await evalPage("document.querySelector('#scene .win')")), 5000, scene);
      const town = async (step: RegExp) => { await evalPage("G.go('town')"); await waitFor(async () => step.test(await box()), 5000, String(step)); };
      const next = async (scene: string) => { await press("q"); await at(scene); };

      assert.match(String(await evalPage("document.querySelector('.title-menu').innerText")), /NEW GAME/i);
      await press("Enter");
      assert.match(String(await evalPage("document.querySelector('.journey-body').innerText")), /private copy on GitHub/);
      assert.equal(await evalPage("G.state.askHome"), true);
      await evalPage("document.querySelector('[data-lesson=begin]').click()");
      // A new project is asked where it should live, once, before the town.
      await at("home");
      await evalPage("G.cmd('homeHere').then(() => G.go('town'))");
      await waitFor(async () => /1 of 4[\s\S]*Form your party/.test(await box()), 5000, "the first step");
      assert.equal(await bar(), "Town|Quests|Party|Vault|Map|Trophies|Raids|Guide", "the main loop is on the bar");
      await next("setup");
      await evalPage("G.cmd('practiceParty')");
      await evalPage("G.cmd('settings', { playStyle: 'adventurer' })"); // the style that approves each quest

      await town(/2 of 4[\s\S]*Tell the Clerk/);
      await next("counter");
      // Too short a request: the Clerk asks, and the town says so.
      const asked = await evalPage("G.cmd('request', { text: 'Fix login' }).then((r) => r.quest)") as string;
      await town(/2 of 4[\s\S]*question about "/);
      assert.match(await bar(), /Quests 1/);
      await next("counter");
      await evalPage(`G.cmd('answer', { id: '${asked}', text: 'The login page must accept an empty name without crashing' })`);
      await town(/3 of 4[\s\S]*approve it/);
      await next("warroom");
      await evalPage(`G.cmd('approve', { id: '${asked}', expectedPlan: G.quest('${asked}').planKey })`);
      await town(/3 of 4[\s\S]*depart/);

      // A finished fight leaves a result at the Vault, and the bar says so on any screen.
      await evalPage("G.go('library')"); await at("library");
      const w = store.load();
      const q = w.enemies.find((e) => e.id === asked)!;
      q.status = "review";
      w.battles.push({ id: "b1", enemyId: asked, party: [], review: "pending", awaitingYou: [], xpAwarded: {}, promotions: [], curses: [], at: new Date().toISOString(),
        verdict: { outcome: "victory", judgedBy: "checks", notes: "" } } as never);
      store.save(w);
      store.event({ type: "idle" });
      await waitFor(async () => /Vault 1/.test(await bar()), 5000, "the Vault's count on the bar");
      await town(/4 of 4[\s\S]*Treasure Vault/);

      // The Guild Hall opens on the room that waits, and Esc closes its menu without leaving town.
      // The fight's news can redraw the town at any moment, so jump and open in one go, and again if it was just redrawn.
      const room = () => evalPage("(() => { if (!G.townJump) return ''; G.townJump(748, 300); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })); const sel = document.querySelector('.talk-box .sel'); return sel ? sel.textContent : ''; })()");
      await waitFor(async () => /Treasure Vault \(1\)/.test(String(await room())), 5000, "the Guild Hall's menu");
      // Another fight may end while the menu is open: the menu stays.
      store.event({ type: "idle" });
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(await evalPage("document.querySelector('.talk-box').style.display !== 'none'"), true, "the open menu stays");
      await press("Escape");
      assert.equal(await evalPage("G.current() + ' ' + document.querySelector('.talk-box').style.display"), "town none");
      await next("vault");

      const done = store.load();
      done.battles[0]!.review = "kept";
      done.enemies.find((e) => e.id === asked)!.status = "defeated";
      store.save(done);
      await town(/^Next[\s\S]*Tell the Clerk/);
    });
  } finally {
    server.close();
  }
});

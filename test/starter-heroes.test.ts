import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyStarterParty, PRACTICE_HEROES, proposeStarterParty } from "../src/providers.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { newCharacter } from "../src/roster.ts";
import type { World } from "../src/types.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("the practice lineup covers every race and job without replacing a player's heroes", () => {
  const world: World = { version: 1, party: [], enemies: [], treasury: { gold: 5, spent: 0 }, battles: [] };
  assert.equal(new Set(PRACTICE_HEROES.map(h => h.race)).size, 8);
  assert.equal(new Set(PRACTICE_HEROES.map(h => h.job)).size, 5);
  const plan = proposeStarterParty([]);
  const team = applyStarterParty(world, plan);
  assert.equal(team.length, 4);
  assert.deepEqual(team.map(c => ({ name: c.name, job: c.job, ...c.look, starter: true })),
    PRACTICE_HEROES.filter(h => h.starter));
  assert.ok(team.every(c => c.adapter === "mock" && c.tier === 0));
  const original = newCharacter("Aria", "codex", "bard", { level: 7, look: { race: "elf", custom: "saved" } });
  world.party = [structuredClone(original)];
  assert.equal(applyStarterParty(world, plan).length, 3);
  assert.deepEqual(world.party[0], original);
  assert.equal(applyStarterParty(world, plan).length, 0);
});

test("a Beginner can preview eight heroes, decline, then add one practice companion without losing a Tavern draft", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "guild-starters-")), dir = join(root, "project");
  testEnv(t, "FCRPG_CONFIG", join(root, "game"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "cli"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    // A second viewport at the minimum game size. No provider discovery or external connections.
    await page("window.view=document.createElement('iframe');view.width=768;view.height=432;view.src=location.href;document.body.append(view)");
    const run = (s: string) => page("((G,document)=>" + s + ")(view.contentWindow.G,view.contentDocument)");
    const wait = (s: string) => waitFor(async () => !!await run(s), 10000, s);
    await wait("G && G.state && G.current()==='title'");
    await run(`(()=>{
      const api = G.api;
      G.api = (path,data) => path==='/api/providers' ? Promise.resolve({providers:[]}) :
        path==='/api/tavern' ? Promise.resolve([{id:'mock',adapter:'mock',mode:'practice',status:'ready'}]) : api(path,data);
      return G.cmd('knowledge',{level:'beginner'}).then(()=>true);
    })()`);
    for (const language of ["en", "ja"]) {
      await run(`G.cmd('settings',{language:'${language}'}).then(()=>G.go('setup')).then(()=>true)`);
      await wait("document.querySelectorAll('.practice-cards canvas').length===8");
      assert.deepEqual(await run(`(()=>{
        const box=document.querySelector('.practice-cards'), bottom=box.closest('.win').getBoundingClientRect().bottom;
        return [G.guided(),G.lang(),new Set([...box.querySelectorAll('canvas')].map(c=>c.toDataURL())).size,
          [...box.querySelectorAll('[data-practice-hero]')].filter(c=>c.getBoundingClientRect().bottom>bottom || c.scrollWidth>c.clientWidth+1).map(c=>c.dataset.practiceHero)];
      })()`), [true,language,8,[]]);
      await run("document.querySelector('[data-practice-hero=lute]').click()");
      assert.equal(await run("document.activeElement===document.querySelector('dialog [data-close]')"), true);
      await run("document.querySelector('dialog [data-close]').click()");
      assert.equal(store.load().party.length, 0);
      await run("G.go('tavern').then(()=>true)");
      assert.equal(await run(`(()=>{
        const box=document.querySelector('.practice-cards');
        return box.getBoundingClientRect().bottom<=box.closest('.win').getBoundingClientRect().bottom;
      })()`), true, "the full lineup fits below the Tavern painting");
    }
    await run("G.cmd('practiceParty').then(()=>G.go('tavern')).then(()=>true)");
    assert.equal(await run("document.querySelectorAll('button[data-practice-hero]').length"), 4);
    await run("document.querySelector('.tavern-form input').value='My hero'");
    await run("document.querySelector('[data-practice-hero=lute]').click()");
    await run("document.querySelector('dialog [data-proceed]').click()");
    await wait("G.hero('lute') && !document.querySelector('[data-practice-hero=lute]')");
    assert.equal(await run("document.querySelector('.tavern-form input').value"), "My hero");
    const party = store.load().party;
    assert.equal(party.length, 5);
    assert.ok(party.every(c => c.adapter === "mock"));
    assert.equal(party[4].job, "bard");
    assert.deepEqual(party[4].look, { race: "dwarf", build: "masculine" });
  });
});

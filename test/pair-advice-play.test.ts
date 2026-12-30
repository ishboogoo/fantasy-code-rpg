import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPlay } from "../src/play.ts";
import { practiceEnemies } from "../src/practice.ts";
import { applyStarterParty, proposeStarterParty } from "../src/providers.ts";
import { recruit, recruitPracticeSpecialist } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("War Room pair advice is optional, survives approval and stays with its quest", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "pair-advice-")), dir = join(root, "project");
  for (const key of ["FCRPG_CONFIG", "FCRPG_INSTANCES", "CLAUDE_CONFIG_DIR", "GH_CONFIG_DIR"]) testEnv(t, key, join(root, key));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.practice = true;
  world.settings = { language: "en", knowledge: "beginner", playStyle: "story" };
  applyStarterParty(world, proposeStarterParty([]));
  for (const id of ["nix", "sol", "sable", "bront"]) recruitPracticeSpecialist(world, id);
  world.enemies = practiceEnemies().filter(q => q.id === "q1" || q.id === "q4");
  world.enemies.find(q => q.id === "q1")!.approved = false;
  store.save(world);
  const before = store.load();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page(s), 10000, s);
    const button = (key: string) => page(`[...document.querySelectorAll('button')].find(b=>b.textContent===G.t('${key}')).click()`);
    const select = (kind: string, value: string) => page(`(()=>{
      const el=document.querySelector('.${kind}-picker'); el.value='${value}'; el.dispatchEvent(new Event('change'));
    })()`);
    const choices = () => page("[document.querySelector('.tactic-picker').value,document.querySelector('.synergy-picker').value]");
    const team = () => page("[...document.querySelectorAll('.slot')].map(el=>el.textContent)");
    const offer = ".pair-advice[data-pair=regression]";
    const noOffer = async () => assert.equal(await page(
      "[...document.querySelectorAll('button.use-pair:enabled')].some(b=>b.getClientRects().length>0)"), false);
    const open = async (id: string, pair: string) => {
      await page(`G.go('warroom',{id:'${id}'}).then(()=>true)`);
      await button("relay");
      await wait(`document.querySelector('.pair-advice[data-pair=${pair}] button.use-pair:enabled')?.getClientRects().length`);
      assert.deepEqual(await choices(), ["", ""]);
    };

    // Keep the workers distinct from their teachers. Count even a dispatch
    // that the server would refuse, without ever starting a battle.
    await page(`(()=>{
      const cmd=G.cmd;
      G.dispatches=0;
      G.cmd=(name,args)=>{
        if(name==='battle'){ G.dispatches++; return Promise.resolve({}); }
        if(name==='suggest') return cmd(name,args).then(r=>({...r,members:[{id:'aria',role:'lead'},{id:'rook',role:'support'}]}));
        return cmd(name,args);
      };
    })()`);
    await open("q1", "regression");
    const reason = () => page(`document.querySelector('${offer} .pair-reason').innerText.trim()`);
    assert.match(String(await reason()), /[a-z]/i);
    const workers = await team();
    await button("pincer");
    await noOffer();
    await button("relay");
    await page(`document.querySelector('${offer} button.use-pair').click()`);
    assert.deepEqual(await choices(), ["", "regression"]);
    assert.deepEqual(await team(), workers);
    assert.equal(store.load().enemies.find(q => q.id === "q1")!.approved, false);
    await button("approve");
    await wait("G.quest('q1').approved && [...document.querySelectorAll('.slot')].some(el=>el.textContent.includes('Rook'))");
    assert.deepEqual(await choices(), ["", "regression"]);
    assert.deepEqual(await team(), workers);

    await button("depart");
    assert.equal(await page(`(()=>{
      const body=document.querySelector('dialog[open] #guide-body').textContent, pair=G.synergyText('regression');
      return ['Aria','Rook',pair.name,pair.first,pair.second].every(s=>body.includes(s));
    })()`), true);
    await page("document.querySelector('dialog [data-close]').click()");
    assert.deepEqual(await choices(), ["", "regression"]);
    await select("tactic", "tracker");
    assert.deepEqual(await choices(), ["tracker", ""]);
    await noOffer();
    await select("synergy", "blueprint");
    assert.deepEqual(await choices(), ["", "blueprint"]);
    await noOffer();

    await open("q4", "blueprint");
    await page("G.cmd('settings',{language:'ja'}).then(()=>true)");
    await open("q1", "regression");
    assert.match(String(await reason()), /[ぁ-んァ-ン一-龯]/);
    assert.equal(await page("G.dispatches"), 0);
  });
  const after = store.load();
  assert.deepEqual(after.party, before.party);
  assert.deepEqual(after.treasury, before.treasury);
  assert.equal(after.battles.length, 0);
});

test("inviting teachers leaves a connected reviewer free and waits for separate approval", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "recruit-advice-")), dir = join(root, "project");
  for (const key of ["FCRPG_CONFIG", "FCRPG_INSTANCES", "CLAUDE_CONFIG_DIR", "GH_CONFIG_DIR"]) testEnv(t, key, join(root, key));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.settings = { ...w.settings, language: "en", knowledge: "beginner", playStyle: "story" };
  recruit(w, "Fenn", "codex", "fighter", { tier: 1 });
  recruit(w, "Vale", "codex", "fighter", { tier: 1 });
  w.enemies = [practiceEnemies()[0]];
  w.enemies[0].approved = false;
  store.save(w);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page(s), 10000, s);
    const team = () => page("[...document.querySelectorAll('.slot')].map(el=>el.textContent)");
    const button = "document.querySelector('.invite-specialist[data-hero=nix]')";
    const question = "document.querySelector('dialog.guild-question[open]')";
    await page("G.go('warroom',{id:'q1'}).then(()=>true)");
    await wait(button);
    const slots = await team();
    assert.equal(String(slots).match(/Fenn|Vale/g)?.length, 1);
    for (const accept of [false, true]) {
      await page(button + ".click()");
      await wait(question);
      assert.equal(await page(question + ".querySelector('[data-close]')===document.activeElement"), true);
      await page(question + (accept ? ".querySelector('[data-proceed]').click()" : ".querySelector('[data-close]').click()"));
      if (accept) await wait("document.querySelector('.recruit-advice .pair-known')");
      assert.deepEqual(await team(), slots);
      assert.equal(store.load().party.length, accept ? 3 : 2);
    }
    assert.equal(await page("document.querySelector('.invite-specialist').dataset.hero"), "sol");
  });
  const after = store.load();
  assert.equal(after.enemies[0].approved, false);
  assert.equal(after.battles.length, 0);
  assert.deepEqual(after.treasury, w.treasury);
});

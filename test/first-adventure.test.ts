import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPlay } from "../src/play.ts";
import { battle } from "../src/battle.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";
import { practiceEnemies } from "../src/practice.ts";

test("practice starts at one, Party remembers the quest and the warning covers the whole guild", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "guild-first-")), dir = join(root, "practice");
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.practice = true;
  w.settings = { playStyle: "adventurer", language: "en", knowledge: "beginner" };
  for (const id of ["aria", "rook", "mira", "cass"]) {
    w.party.push({ id, name: id, adapter: "mock", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  w.enemies.push(...practiceEnemies());
  store.save(w);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page("!!(" + s + ")"), 15000, s);
    const click = async (s: string) => {
      const find = "document.querySelector(" + JSON.stringify(s) + ")";
      await wait(find);
      await page(find + ".click()");
    };
    const key = (key: string) => page(`dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(key)},bubbles:true}))`);
    const open = (id: string) => page(`G.go('warroom',{id:'${id}'}).then(()=>true)`);
    assert.match(String(await page("document.querySelector('.title-menu button').textContent")), /NEW GAME/);
    // A seeded party does not mean the player has completed any of the tour.
    await click(".title-menu button");
    const choose = (id: string) => click("[data-lesson=" + id + "]");
    await choose("name");
    await page("document.querySelector('.journey-body input').value='<Captain>'");
    await choose("sign");
    assert.equal(await page("document.querySelector('.journey-body h2').innerText.includes('<Captain>')"), true);
    assert.deepEqual(await page(`(() => {
      const errors = [];
      const pick = k => document.querySelector('[data-lesson='+k+']').click();
      for (const a of [0,1,2]) for (const b of [0,1,2]) for (const c of [0,1,2,3]) {
        pick('quiz'); pick('a'+a); pick('a'+b); pick('a'+c);
        const expected = c===0||c===2 ? 'beginner' : a===0 && b===1 ? (c===3?'veteran':'adventurer') :
          a===0||b===1 ? 'apprentice':'beginner';
        if (!document.querySelector('[data-lesson=apply]').textContent.includes(G.levelName(expected))) errors.push([a,b,c]);
        pick('leave');
      }
      return errors;
    })()`), []);
    assert.equal(store.load().settings?.knowledge, "beginner");
    await choose("quiz");
    await choose("a2");
    await choose("prior");
    await choose("a0");
    await choose("a1");
    await choose("a1");
    await choose("styles");
    await choose("style4");
    await choose("apply");
    await wait("document.querySelector('[data-lesson=begin]')");
    assert.equal(store.load().settings?.knowledge, "hardcore");
    await choose("begin");
    await wait("document.querySelector('.town-next')");
    await click(".journey-launch");
    await choose("tour");
    await choose("next"); await choose("next"); await choose("next");
    await choose("project");
    await choose("job");
    await choose("leave");
    assert.equal(await page("G.current()"), "town");
    await page("G.go('counter').then(()=>true)");
    const draft = "Make an empty email show a hint";
    await page(`document.querySelector('#scene textarea').value=${JSON.stringify(draft)}`);
    await click(".journey-launch");
    await choose("styles");
    await choose("style0");
    await choose("apply");
    await wait("!document.querySelector('.journey-room')");
    assert.equal(await page("document.querySelector('#scene textarea').value"), draft);
    assert.equal(store.load().settings?.knowledge, "beginner");
    assert.equal(await page("G.sceneEl.inert"), false);
    // This room was built at Hardcore. The new guidance must protect the
    // pending draft immediately, without waiting for the room to be rebuilt.
    await click("#scene .menu button:first-child");
    await wait("document.querySelector('dialog.guild-question[open]')");
    assert.ok(String(await page("document.getElementById('guide-body').textContent")).includes(draft));
    await click("dialog [data-close]");
    assert.equal(await page("document.querySelector('#scene textarea').value"), draft);
    await page("G.go('title').then(()=>true)");
    await key("s");
    assert.equal(await page("G.current()"), "title");
    await page("G.go('town').then(()=>true)");
    assert.match(String(await page("document.querySelector('.town-next').innerText")), /1 of 4/);
    await key("q");
    await wait("G.current()==='warroom' && document.querySelector('#scene .menu')");
    await click(".journey-launch");
    await choose("leave");
    assert.equal(await page("document.activeElement.matches('.journey-launch')"), true);
    await page("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))");
    assert.equal(await page("document.activeElement.matches('.journey-launch')"), false);
    for (const route of ["pointer", "keyboard"]) {
      await open("q2");
      if (route === "pointer") await click("[data-go=party]");
      else await key("s");
      await wait("G.current()==='party' && document.querySelector('#scene .menu')");
      if (route === "pointer") await click("#scene .menu button:last-child");
      else await key("s");
      await wait("G.current()==='warroom' && document.querySelector('#scene .menu')");
      assert.equal(await page("G.sceneEl.innerText.includes(G.quest('q2').name)"), true);
    }
    for (const language of ["en", "ja"]) {
      await page(`G.cmd('settings',{language:'${language}'}).then(()=>true)`);
      for (const adapter of ["mock", "shell", "unknown", "unavailable"]) {
        await open("q1");
        // Only alter the displayed snapshot. Do not connect or accept a request.
        await page(`G.state.party.at(-1).adapter = '${adapter}'`);
        for (const action of ["scoutPlan", "depart"]) {
          await page(`Array.from(document.querySelectorAll('#scene .menu button')).find(b=>b.textContent===G.t('${action}')).click()`);
          await wait("document.querySelector('#guide-body')");
          const detail = String(await page("document.querySelector('#guide-body').textContent"));
          if (adapter === "mock") assert.match(detail, language === "en" ? /No paid AI/ : /有料AIは使いません/);
          else assert.match(detail, language === "en" ? /cost|paid AI/ : /料金|利用料|有料AIを使う/);
          await click("dialog [data-close]");
        }
      }
    }
    assert.equal(await page("G.simulatedTeam(['missing'])"), false);
    assert.equal(store.load().battles.length, 0);
  });
});

for (const language of ["en", "ja"] as const) {
  test(`a beginner can answer a goal, leave the Vault and choose Keep separately (${language})`, { skip: skipBrowser }, async t => {
    const root = mkdtempSync(join(tmpdir(), "guild-answer-")), dir = join(root, "practice");
    testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
    const store = new Store(dir);
    store.init();
    const world = store.load();
    world.practice = true;
    world.settings = { playStyle: "adventurer", knowledge: "beginner", language };
    world.treasury.gold = 20;
    world.party.push(newCharacter("Aria", "mock", "fighter", { adapterConfig: { skill: "1" } }),
      newCharacter("Cass", "mock", "cleric", { adapterConfig: { skill: "1" } }));
    world.enemies.push(...practiceEnemies());
    // Play the login quest with a separate reviewer so the Vault starts with a real pending answer.
    const result = await battle({ world, store, cwd: dir, enemyId: "q1", partyIds: ["aria"],
      judge: { kind: "character", id: "cass" }, isolate: false });
    assert.equal(result.review, "pending");
    store.save(world);
    const server = await startPlay(dir, 0);
    t.after(() => {
      server.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 6 });
    });
    await withGame(server.url, async page => {
      const find = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
      const wait = (selector: string) => waitFor(async () => await page(`!!${find(selector)}`) === true, 10000, selector);
      const click = async (selector: string) => { await wait(selector); await page(`${find(selector)}.click()`); };
      const yes = '.vault-goal[data-goal="looks"] [data-answer="yes"]';
      const ja = language === "ja";
      await click(".title-menu button");
      await click(".town-next");
      await wait(yes);
      const hint = ja ? "「はい」は一つの質問への答えです。成果を受け取るかはあとで決めます。"
        : "Yes answers one question. You decide what to keep afterward.";
      assert.ok(String(await page("document.querySelector('.vault-goals').innerText")).includes(hint));
      assert.equal(await page(`${find(yes)}.getAttribute('aria-pressed')`), "false");
      assert.equal(await page(`${find(yes)}.textContent`), ja ? "はい" : "Yes");
      await click(yes);
      await wait(".vault-keep");
      const saved = store.load().battles[0];
      assert.equal(saved.review, "pending");
      assert.deepEqual(saved.vault?.answers, [{ id: "looks", answer: "yes" }]);
      assert.equal(await page("document.querySelector('.vault-bar button.sel').textContent"), ja ? "あとで決める" : "Decide later");
      await click(".vault-bar button.sel");
      await wait(".town-next");
      assert.equal(store.load().battles[0].review, "pending");
      await click(".town-next");
      await wait(yes + '[aria-pressed="true"]');
      assert.equal(await page("document.querySelector('.vault-keep').textContent"), ja ? "はい、受け取る" : "Yes, keep it");
      await click(".vault-keep");
      await wait(".kept-result");
      assert.equal(store.load().battles[0].review, "kept");
      assert.equal(store.load().enemies[0].status, "defeated");
    });
  });
}

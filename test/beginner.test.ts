import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("guided choices protect drafts, yield to permission prompts and submit only the reviewed request", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "guild-beginner-")), dir = join(root, "workshop");
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  // No connected heroes. The Clerk uses local rules and the player must approve the result.
  world.settings = { playStyle: "adventurer", language: "en" };
  store.save(world);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());

  await withGame(server.url, async page => {
    const find = (s: string) => "document.querySelector(" + JSON.stringify(s) + ")";
    const wait = (s: string) => waitFor(async () => !!await page("!!(" + s + ")"), 20000, s);
    const click = async (selector: string) => {
      const el = find(selector + ":not(:disabled)");
      await wait(el);
      await page(el + ".click()");
    };
    const escape = () => page("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
    const help = ".guild-help", send = "#scene .menu button:first-child", draft = find("#scene textarea");
    const dialog = find("dialog.guild-question[open]"), yes = "dialog [data-proceed]", no = "dialog [data-close]";
    const request = "Show the next class <img src=x>\nInclude Saturday.";
    const type = (value: string) => page(`(()=>{const e=${draft};e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input'))})()`);
    const setMode = (knowledge: string, language: string) => page(
      `G.cmd('settings',${JSON.stringify({ knowledge, language })}).then(()=>G.go('counter')).then(()=>true)`);

    await click(".title-beginner");
    await wait("G.guided() && G.current()==='title' && document.querySelector('.title-menu')");
    assert.deepEqual(await page(`Object.keys(G.scenes).filter(k=>k!=='title' &&
      ['en','ja'].some(lang=>!I18N[lang].basics.help[k]))`), []);
    assert.deepEqual(await page(`['tavern','strategy','forge'].map(k=>{
      const c=G.illustration(k);
      return [c.width,c.height,c.getAttribute('aria-hidden'),c.toDataURL()===G.illustration(k).toDataURL()]
    })`), [[768,432,"true",true],[768,432,"true",true],[768,432,"true",true]]);
    await page("G.go('counter').then(()=>true)");
    assert.equal(await page(find(help) + ".getAttribute('aria-haspopup')"), "dialog");
    await type(request);
    // Activating a focused non-menu control must not also send the draft.
    await page(`${find(help)}.focus()`);
    await page("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
    assert.equal(await page(dialog), null);
    await click(help);
    assert.equal(await page(`(()=>{const d=${dialog};return ['aria-labelledby','aria-describedby'].every(a=>{
      const text=document.getElementById(d.getAttribute(a));return d.contains(text)&&text.textContent.trim().length>0
    })})()`), true);
    assert.match(String(await page(find("#guide-body") + ".textContent")), /Round Table/);
    assert.equal(await page(find(yes)), null);
    await escape();
    assert.equal(await page("G.current()"), "counter");
    assert.equal(await page(draft + ".value"), request);

    await click(".table-open");
    await click(".rt-head [data-act=stay]");
    await wait(`G.current()==='counter' && ${draft}`);
    assert.equal(await page(draft + ".value"), request);
    await click(send);
    assert.equal(await page("document.activeElement===" + find(no)), true);
    assert.equal(await page(find("#guide-body") + ".textContent.endsWith(" + JSON.stringify(request) + ")"), true);
    assert.equal(await page(find("#guide-body img")), null);
    await click(no);
    await click(send);
    await escape();
    assert.equal(await page(dialog), null);
    assert.equal(await page(draft + ".value"), request);

    // A permission request interrupts the review. A detached Yes must be harmless.
    await click(send);
    await page(`(()=>{const old=${find(yes)};G.showAsk({id:'fixture',hero:'mock',need:'read',target:'sample.txt'});old.click()})()`);
    assert.equal(await page(dialog), null);
    assert.equal(await page(find("[role=alertdialog] .menu button.sel") + ".textContent===G.t('deny')"), true);
    assert.equal(await page("document.activeElement===" + find("[role=alertdialog] .sel")), true);
    // Hover cannot change the selected answer behind the keyboard user's back.
    const allow = find("[role=alertdialog] .menu button");
    await page(allow + ".dispatchEvent(new MouseEvent('mousemove',{bubbles:true}))");
    assert.equal(await page("document.activeElement===" + find("[role=alertdialog] .sel")), true);
    await page(allow + ".focus()");
    assert.equal(await page(find("[role=alertdialog] .quiet") + ".textContent===G.t('allowHelp')"), true);
    await page("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}))");
    assert.equal(await page("document.activeElement.textContent===G.t('deny')"), true);
    await click(help);
    assert.equal(await page(dialog), null);
    await page("G.closeAsk('fixture')");
    await click(send);
    await page("G.showCheckpoint({id:'pause',commands:['continue'],sha:'12345678'})");
    assert.equal(await page(dialog), null);
    assert.equal(await page("!!document.querySelector('[role=alertdialog]')"), true);
    assert.equal(await page("document.activeElement===" + find("[role=alertdialog] .sel")), true);
    await page("G.closeCheckpoint()");
    assert.equal(await page(draft + ".value"), request);
    assert.equal(store.load().enemies.length, 0);

    await click(send);
    await type("Changed after preview");
    await click(yes);
    assert.equal(await page(draft + ".value"), "Changed after preview");
    await type(request);
    await click(send);
    await page(`(()=>{const ok=${find(yes)};ok.click();ok.click()})()`);
    await wait(`G.state.quests.length===1 && ${draft}.value===''`);
    assert.equal(store.load().enemies[0].request, request);
    assert.equal(store.load().enemies[0].approved, false);

    await setMode("apprentice", "ja");
    assert.equal(await page(find(help) + ".textContent"), "ヘルプ");
    await click(help);
    assert.match(String(await page(find("#guide-body") + ".textContent")), /円卓/);
    await click(no);
    await type("空席を表示する");
    await click(send);
    assert.match(String(await page(find(yes) + ".textContent")), /^はい/);
    assert.match(String(await page(find(no) + ".textContent")), /^いいえ/);
    await click(no);
    assert.equal(await page(draft + ".value"), "空席を表示する");

    // A dismissed overlay may no longer receive RPG shortcuts.
    assert.equal(await page(`(()=>{
      let fired=false;
      const host=document.createElement('div');document.body.append(host);
      G.menu(host,[{label:'fixture',action:()=>{fired=true}}]);host.remove();
      window.dispatchEvent(new KeyboardEvent('keydown',{key:'z'}));
      return fired
    })()`), false);
    await setMode("veteran", "en");
    assert.equal(await page(find(help)), null);
    await type("A separate request");
    await click(send);
    await wait("G.state.quests.length===2");
    assert.equal(await page(dialog), null);
    assert.deepEqual(store.load().enemies.map(q => q.request), [request, "A separate request"]);
    assert.equal(store.load().battles.length, 0);
  });
});

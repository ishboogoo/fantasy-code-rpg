import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PRACTICE_HEROES, applyStarterParty, proposeStarterParty } from "../src/providers.ts";
import { PRACTICE_SPECIALISTS, recruitPracticeSpecialist } from "../src/roster.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import type { World } from "../src/types.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("the six practice specialists are optional, ordinary novices with fixed jobs", () => {
  const world: World = { version: 1, party: [], enemies: [], treasury: { gold: 5, spent: 0 }, battles: [] };
  applyStarterParty(world, proposeStarterParty([]));
  assert.deepEqual(world.party.map(c => c.id), ["aria", "rook", "mira", "cass"]);
  assert.equal(new Set([...PRACTICE_HEROES, ...PRACTICE_SPECIALISTS].map(c => c.race)).size, 14);
  assert.equal(new Set(PRACTICE_SPECIALISTS.map(c => c.specialty)).size, 6);
  assert.throws(() => recruitPracticeSpecialist(world, "unknown"));
  assert.throws(() => recruitPracticeSpecialist(world, { id: "sable", adapter: "codex" }));
  for (const p of PRACTICE_SPECIALISTS) {
    const c = recruitPracticeSpecialist(world, p.id);
    assert.deepEqual([c.id, c.job, c.specialty, c.look], [p.id, p.job, p.specialty, { race: p.race, build: p.build }]);
    assert.deepEqual([c.adapter, c.tier, c.level, c.xp, c.adapterConfig], ["mock", 0, 1, 0, undefined]);
    assert.throws(() => recruitPracticeSpecialist(world, p.id), /already/);
  }
  assert.equal(world.party.length, 10);
});

test("specialist cards and local planning suggestions work at 768 × 432 in both languages", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "guild-specialists-")), dir = join(root, "project");
  testEnv(t, "FCRPG_CONFIG", join(root, "game"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "cli"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    await page("window.view=document.createElement('iframe');view.width=768;view.height=432;view.src=location.href;document.body.append(view)");
    const run = (s: string) => page("((G,document)=>" + s + ")(view.contentWindow.G,view.contentDocument)");
    const wait = (s: string) => waitFor(async () => !!await run(s), 10000, s);
    const click = (s: string) => run(`document.querySelector('${s}').click()`);
    await wait("G && G.state && G.current()==='title'");
    await run(`(()=>{
      const api = G.api;
      G.api = (path,data) => path==='/api/providers' ? Promise.resolve({providers:[]}) :
        path==='/api/tavern' ? Promise.resolve([{id:'mock',adapter:'mock',mode:'practice',status:'ready'}]) : api(path,data);
      return G.cmd('knowledge',{level:'beginner'}).then(()=>true);
    })()`);
    for (const language of ["en", "ja"]) {
      await run(`G.cmd('settings',{language:'${language}'}).then(()=>G.go('setup')).then(()=>true)`);
      for (const room of ["setup", "tavern"]) {
        if (room === "tavern") await run("G.go('tavern').then(()=>true)");
        await click("[data-crew]");
        assert.deepEqual(await run(`(()=>{
          const cards=[...document.querySelectorAll('[data-practice-hero]')];
          const bad=cards.filter(c=>c.getBoundingClientRect().bottom>c.closest('.win').getBoundingClientRect().bottom ||
            c.clientWidth+1<c.scrollWidth || !c.title || c.title.includes('undefined'));
          const faces=G.state.practiceSpecialists.map(p=>G.companionPortrait({...p,look:p,adapter:'mock'}).toDataURL());
          return [new Set(faces).size,cards.every((c,i)=>c.querySelector('canvas').toDataURL()===faces[i]),bad.map(c=>c.dataset.practiceHero)];
        })()`), [6, true, []], language + room);
        await click("[data-practice-hero=sable]");
        await click("dialog [data-close]");
        assert.equal(store.load().party.length, 0);
      }
    }
    await run("G.cmd('practiceParty').then(()=>G.go('tavern')).then(()=>true)");
    await click("[data-crew]");
    for (const p of PRACTICE_SPECIALISTS) {
      await click(`[data-practice-hero=${p.id}]`);
      await click("dialog [data-proceed]");
      await wait(`G.hero('${p.id}') && !document.querySelector('[data-practice-hero=${p.id}]')`);
    }
    assert.equal(store.load().party.length, 10);
    // Check the actual frames the battlefield and town use. A bad crop may
    // show an adjoining weapon or leave a single boot touching the baseline.
    assert.deepEqual(await run(`(()=>{
      const frames=new Set(), walks=new Set(), bad=[];
      const custom=G.state.customArt;
      G.state.customArt={heroes:{player:{}}};
      try {
        for(const p of G.state.practiceSpecialists) {
          const h=G.hero(p.id);
          for(const other of [{...h,custom:'player'},{...h,adapter:'codex'},{...h,specialty:null}])
            if(G.companionPortrait(other)||G.companionCanvas(other,'idle',1,false)) bad.push('overrode '+h.id);
          for(const pose of ['idle','attack','victory']) {
            const cv=G.battleHeroCanvas(h,pose,4), w=cv.width;
            const floor=cv.getContext('2d').getImageData(0,cv.height-6,w,6).data;
            let strip='';
            for(let x=0;x<w;x++) strip+=Array.from({length:6},(_,y)=>floor[4*(y*w+x)+3]).some(a=>a>170)?'#':' ';
            if((strip.match(/#{8,}/g)||[]).length!==2) bad.push(h.id+' '+pose);
            frames.add(cv.toDataURL());
          }
          for(const phase of [0,1,2]) walks.add(view.contentWindow.Street.walker(h,'left',phase).toDataURL());
        }
      } finally { G.state.customArt=custom; }
      return [frames.size,walks.size,bad];
    })()`), [18,18,[]]);
    for (const language of ["en", "ja"]) {
      await run(`G.cmd('settings',{language:'${language}'}).then(()=>G.go('table')).then(()=>true)`);
      await wait("document.querySelector('[data-act=sample]')");
      await click("[data-act=sample]");
      await wait("document.querySelector('.practice-voice')");
      const checks = new Set();
      for (const p of PRACTICE_SPECIALISTS) {
        await run(`(()=>{const s=document.querySelector('.practice-voice');s.value='${p.id}';s.onchange()})()`);
        assert.match(String(await run("document.querySelector('.rt-question').textContent")), new RegExp(p.name));
        assert.equal(await run("document.querySelector('.rt-left textarea').value.length>0"), true, "changing advisers kept the draft");
        for (let v = 0; v < 2; v++) {
          await run("document.querySelector('.rt-left textarea').value=''");
          await click("[data-act=tryIdea]");
          const suggestion = String(await run("document.querySelector('.rt-left textarea').value"));
          assert.ok(suggestion.length > 20);
          checks.add(suggestion);
          await click("[data-act=ask]");
        }
      }
      assert.equal(checks.size, 12);
      assert.equal(await run("document.querySelectorAll('.rt-entry').length"), 0);
      await click("[data-act=add]");
      await wait("document.querySelector('.rt-message')");
      assert.ok(checks.has(await run("document.querySelector('.rt-message').textContent")));
    }
    assert.equal(store.load().enemies.length, 0);
  });
});

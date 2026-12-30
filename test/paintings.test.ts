import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("guild paintings load locally, animate only in the active room and respect reduced motion", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "paintings-")), dir = join(root, "guild");
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const assets = ["starters", "companions", "arena", "tavern", "council", "forge", "hammer", "terrace", "strategy", "vault", "warden", "library", "guild", "raid"];
    const decoded = await page(`Promise.all(${JSON.stringify(assets)}.map(async name=>{
      const image=G.artImage(name);
      await image.decode();
      return new URL(image.src).origin===location.origin && image.naturalWidth>0 && G.artImage(name)===image;
    }))`);
    assert.deepEqual(decoded, assets.map(() => true));
    // All eight recruits have unique idle, action and celebration frames.
    // A bad diagonal crop can leave an otherwise plausible figure without feet.
    assert.deepEqual(await page(`(()=>{
      const frames = new Set();
      let grounded=0;
      for(const p of G.state.practiceHeroes) {
        const hero={id:p.name.toLowerCase(),adapter:'mock',job:p.job,look:p};
        for(const pose of ['idle','attack','victory']) {
          const cv=G.companionCanvas(hero,pose,3,G.battleFlip(hero,pose));
          const floor=cv.getContext('2d').getImageData(0,cv.height-6,cv.width,6).data;
          if(floor.some((n,i)=>i%4===3 && n>170)) grounded++;
          frames.add(cv.toDataURL());
        }
        if(G.companionCanvas({...hero,adapter:'cli'},'idle',1,false))return 'live hero changed';
      }
      return [frames.size,grounded];
    })()`), [24,24]);
    // Look for the two brass boot cuffs on the floor in every swing.
    // Capture the painter so this checks exact poses without racing the clock.
    assert.equal(await page(`(()=>{
      const original=G.animateArt, cv=document.createElement('canvas');
      cv.width=768; cv.height=432;
      const c=cv.getContext('2d');
      let draw;
      try {
        G.animateArt=(_,paint)=>{draw=paint};
        G.stageArt(cv,'forge',null,false,[]);
      } finally { G.animateArt=original }
      return [0,.65,1,1.55].every(t=>{
        c.save(); draw(c,t); c.restore();
        return [[479,312],[552,314]].every(([x,y])=>{
          const [r,g,b]=c.getImageData(x,y,1,1).data;
          return r>200 && g>125 && b<125;
        });
      });
    })()`), true);
    // Keep pixel comparisons inside Chrome, including on the second visit
    // when the artwork is already decoded and won't fire another load event.
    assert.equal(await page(`(async()=>{
      const wait = () => new Promise(resolve=>setTimeout(resolve,450));
      document.body.classList.remove('reduce');
      await G.go('forge');
      const smith=document.querySelector('.art-forge');
      const before=smith.toDataURL();
      await wait();
      if(before===smith.toDataURL()) return 'stationary';
      await G.go('vault');
      const old=smith.toDataURL();
      await wait();
      if(smith.isConnected || old!==smith.toDataURL())return 'still painting';
      return 'ok'
    })()`), "ok");
    // Viewing the room cannot consume a permission, fire a menu shortcut,
    // or discard an in-progress draft.
    await page("G.go('counter').then(()=>true)");
    await page("document.querySelector('#scene textarea').value='draft';document.querySelector('.guild-view').click()");
    assert.equal(await page("!!document.querySelector('.art-view[open] canvas')"), true);
    await page("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    assert.equal(await page("document.querySelector('#scene textarea').value"), "draft");
    assert.equal(await page("!!document.querySelector('.art-view')"), false);
    await page("document.querySelector('.guild-view').click();G.showAsk({id:'art',hero:'Ren',need:'read',target:'demo.txt'})");
    assert.equal(await page("!!document.querySelector('[role=alertdialog]') && !document.querySelector('.art-view')"), true);
    await page("G.closeAsk('art')");
    await page("G.pref('reduce','on');G.applyPrefs()");
    for (const room of ["forge", "vault", "board", "table", "spar", "library"]) {
      assert.equal(await page(`(async()=>{
        await G.go('${room}');
        await new Promise(resolve=>setTimeout(resolve,350));
        const layers=[...document.querySelectorAll('#scene canvas')];
        const frames=layers.map(c=>c.toDataURL());
        await new Promise(resolve=>setTimeout(resolve,220));
        return G.reduceMotion() && layers.length>0 && layers.every((c,i)=>c.isConnected && c.toDataURL()===frames[i]);
      })()`), true, room);
    }
  });
  assert.equal(store.load().battles.length, 0);
});

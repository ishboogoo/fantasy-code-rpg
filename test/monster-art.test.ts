import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";
import { practiceEnemies } from "../src/practice.ts";

test("the illustrated guide previews 16 opponents without starting a battle or bypassing a prompt", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "guide-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "guild");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.practice = true;
  w.enemies = practiceEnemies();
  store.save(w);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    assert.deepEqual(await page(`(async()=>{
      G.pref('reduce','off'); G.applyPrefs();
      // In an occluded Electron window decode can be deferred until
      // visible, even though the images are already available to canvas.
      const decode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=()=>new Promise(()=>{});
      let timer;
      try {
        await Promise.race([
          G.go('setup').then(()=>G.go('board')),
          new Promise((_,reject)=>{ timer=setTimeout(()=>reject(Error('scene blocked on decode')),8000); })
        ]);
      } finally { clearTimeout(timer); HTMLImageElement.prototype.decode=decode; }
      const q = s=>document.querySelector(s);
      const names=new Set(), poses=new Set();
      q('.field-guide').click();
      for(let i=0;i<16;i++) {
        const box=q('.wild-portrait'), cv=box.firstChild;
        names.add(cv.dataset.species);
        if(cv.dataset.pose!=='idle') return 'missing idle';
        poses.add(cv.toDataURL());
        q('.wild-btn:last-child').click();
        if(cv.dataset.pose!=='attack') return 'missing attack';
        poses.add(cv.toDataURL());
        G.foeCue(box,'hurt',500);
        poses.add(cv.toDataURL());
        q('.wild-btn:nth-of-type(2)').click();
      }
      const wrap=q('.wild-portrait canvas').dataset.species;
      G.showAsk({id:'guide',hero:'Ren',need:'read',target:'local.txt'});
      if(!q('[role=alertdialog]')||q('.wild-guide'))return 'hidden request';
      G.closeAsk('guide');
      G.pref('reduce','on'); G.applyPrefs();
      await G.go('board');
      q('.board-next').click(); q('.board-next').click();
      const species=()=>Array.from(document.querySelectorAll('.poster canvas'),c=>c.dataset.species);
      const last=species();
      q('.field-guide').click();
      const box=q('.wild-portrait');
      if(box.parentNode.querySelectorAll('.wild-btn').length!==2)return 'motion control';
      G.foeCue(box,'attack',900);
      if(box.firstChild.dataset.pose!=='idle')return 'moving';
      q('.wild-guide .rt-btn').click();
      if(String(last)!==String(species()))return 'page lost';
      return [names.size, poses.size, wrap, last.length];
    })()`), [16, 48, "slime", 4]);
  });
  assert.equal(store.load().battles.length, 0);
});

test("a new fight clears replayed rewards and ignores a late result from the last fight", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "next-fight-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "guild");
  new Store(dir).init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const actual = await page(`(async()=>{
      const listen=G.onEvent;
      let battle;
      G.onEvent=(fn,replay)=>{if(replay)battle=fn;return listen(fn,replay)};
      await G.go('battle');
      G.onEvent=listen;
      const start=id=>battle({type:'battle_start',battle:id,quest:{id:'q1',kind:'slime',name:id,hp:2,maxHp:2},party:[]});
      const finish=()=>battle({type:'battle_end',replay:true,outcome:'victory',xp:{},promotions:[]});
      const result=()=>!!document.querySelector('.battle-result');
      const refresh=G.refresh;
      G.refresh=()=>Promise.resolve();
      start('one'); finish(); await Promise.resolve();
      const first=result();
      start('two');
      const second=result();
      let release;
      G.refresh=()=>new Promise(resolve=>{release=resolve});
      finish();
      G.refresh=refresh;
      start('three'); release(); await Promise.resolve();
      return [first, second, result()];
    })()`);
    assert.deepEqual(actual, [true, false, false]);
  });
});

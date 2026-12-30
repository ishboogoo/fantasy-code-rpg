// Local illustrated field guide. Its examples never inspect project files,
// post a quest, call a hero or alter a battle.
(function () {
  var pages = [
    ['slime', 'A tiny change', 'Read the whole sentence after fixing a typo.', '小さな修正', '誤字を直したら、文全体を読み返そう。'],
    ['goblin', 'A small bug', 'Try the exact steps that broke it. Do they work now?', '小さな不具合', '失敗したときと同じ手順で、今度はうまくいく？'],
    ['orc', 'A new feature', 'What is the first thing someone should be able to do?', '新しい機能', '使う人が最初にできるようにしたいことは何？'],
    ['golem', 'Rearranging the parts', 'Try the same example before and after. Do the results match?', '作りを整理する', '変更前と同じ例を試そう。結果は同じかな？'],
    ['wyvern', 'A slow screen', 'Time the same task twice. How much faster is it?', '表示が遅い', '同じ作業にかかる時間を比べよう。どれだけ速くなった？'],
    ['lich', 'A check that sometimes fails', 'Try it several times. What changes between attempts?', '時々失敗する確認', '何度か試してみよう。毎回何が違うかな？'],
    ['mimic', 'Misleading instructions', 'Start from scratch. Can you follow every step?', '紛らわしい説明', '最初から試そう。説明だけで最後まで進める？'],
    ['dragon', 'A big project', 'Pick one small part you can finish and show first.', '大きな計画', '先に完成して見せられる小さな部分を選ぼう。'],
    ['hydra', 'A bug that keeps coming back', 'Add a check that catches the old mistake if it returns.', '繰り返す不具合', '同じ問題が戻ったら気づける確認を加えよう。'],
    ['phoenix', 'Recovering lost work', 'Try restoring a spare copy. Is anything missing?', '失った作業を復元する', '予備のコピーで復元を試そう。足りないものはない？'],
    ['treant', 'A tangle of folders', 'Move one item. Can you still find and open it?', '複雑なフォルダ', '一つ移動してみよう。移動した後も見つけて開ける？'],
    ['wisp', 'A flickering screen', 'Record the screen. Which step makes it flash?', '画面のちらつき', '画面を録画して、どの手順でちらつくか確かめよう。'],
    ['spider', 'A broken link', 'Open the link as a new visitor. Where do you land?', 'リンク切れ', '初めて訪れた人と同じようにリンクを開こう。どこに着く？'],
    ['minotaur', 'A confusing path', 'Can someone find the next step and get back again?', '道に迷う画面', '次に進む方法と、戻る方法がわかるかな？'],
    ['specter', 'Something old still showing', 'Refresh the page. Is the deleted item really gone?', '消えない古い表示', '画面を更新しよう。消したものはもう表示されない？'],
    ['grimoire', 'An outdated guide', 'Try the example in the current version. Does it work?', '古い手引き', '今の版で説明の例を試そう。うまく動く？']
  ];
  G.fieldGuide = function (dialog, remove) {
    var ja = G.lang() === 'ja', index = 0;
    var top = G.el('div', 'wild-title'), title = G.el('strong'), problem = G.el('span');
    var creature = G.el('div', 'wild-portrait'), tip = G.el('div', 'wild-tip');
    var nav = G.el('div', 'wild-controls');
    top.setAttribute('aria-live', 'polite');
    top.append(title, problem);
    function button(text, fn) {
      var b = G.el('button', 'wild-btn', text);
      b.type = 'button'; b.onclick = fn; nav.appendChild(b); return b;
    }
    button(ja ? '◀ 前へ' : '◀ Previous', function () { show(-1); });
    var count = G.el('span', 'gold'); nav.appendChild(count);
    button(ja ? '次へ ▶' : 'Next ▶', function () { show(1); });
    if (!G.reduceMotion()) button(ja ? '攻撃を見る' : 'See attack', function () { G.foeCue(creature, 'attack', 1050); });
    function show(offset) {
      index = (index + pages.length + offset) % pages.length;
      var page = pages[index], q = { kind: page[0], name: '', stage: 0 };
      var fallback = index < 8 ? page[0] : ['dragon','wyvern','golem','slime','goblin','orc','lich','mimic'][index - 8];
      var cv = G.animatedFoe(q, G.foeSprite({ id: 'guide', kind: fallback }), 5);
      title.textContent = G.speciesName(q);
      problem.textContent = page[ja ? 3 : 1];
      tip.textContent = page[ja ? 4 : 2];
      count.textContent = (index + 1) + ' / ' + pages.length;
      remove(creature);
      creature.replaceChildren(cv);
    }
    dialog.classList.add('wild-guide');
    dialog.append(top, creature, tip, nav);
    dialog.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); show(e.key === 'ArrowLeft' ? -1 : 1);
    });
    show(0);
  };
}());

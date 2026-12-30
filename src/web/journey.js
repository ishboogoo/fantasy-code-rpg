// The guide visits the current room. Keep its DOM and unsent drafts in place.
// The only saved choice is the existing knowledge setting. No answers or nickname leave this page.
(function () {
  var el = G.el, levels = ['beginner', 'apprentice', 'adventurer', 'veteran', 'hardcore'];
  var visit, nickname = '', started = false, hints = true;
  function say(en, ja) { return G.lang() === 'ja' ? ja : en; }
  function captain() { return nickname || say('Captain', '団長'); }
  function step() {
    var room = G.current();
    if (room === 'vault') return 4;
    if (room === 'battle') return 3;
    if (room === 'warroom') return 2;
    return 1;
  }
  function lesson(n) {
    return [
      say('In town, press Q or choose the gold hint. It leads to the next job. Open Quests to choose a different one.', '町で Q を押すか、下の金色の案内を選ぶと、次の仕事へ進めます。別の仕事は「クエスト」から選べます。'),
      say('Read the goals on the left. Check your party on the right. Choose “{start}” only when you’re ready. A new plan needs approval first.', '左で目標、右で仲間を確認。準備ができたら「{start}」を選びます。新しい計画は先に承認しましょう。').replace('{start}', G.t('depart')),
      say('Each enemy heart is a goal. Watch who works and what they check. At a pause, read the choices before continuing. Open the Vault when the work is ready.', '敵の体力は残りの目標です。誰が作業し、何を確認するかを見ましょう。一時停止したら選択肢を読み、終わったら宝物庫へ。'),
      say('Check each result. Yes answers one question. Keeping the work is a separate decision. Unsure? Leave it here and come back later.', '結果を一つずつ見ましょう。「はい」は一つの質問への答えです。成果を受け取るかは別に選びます。迷ったらあとで戻れます。')
    ][n - 1];
  }
  function title(n) {
    return [say('Find your quest', 'クエストを探す'), say('Choose your party', '仲間を選ぶ'),
      say('Watch the battle', '戦いを見守る'), say('Check the treasure', '成果を確かめる')][n - 1];
  }

  // A preference for plain steps always wins. Two questions can suggest a starting
  // point, but only an explicit choice should take a player to the raw report.
  function suggest(a) {
    var known = Number(a[0] === 0) + Number(a[1] === 1);
    if (a[2] === 0 || a[2] === 2 || !known) return 0;
    if (known === 1) return 1;
    return a[2] === 3 ? 3 : 2;
  }
  function example(i) {
    return [
      say('The page closed when we left the email blank. Try showing a message instead.', 'メール欄が空だと画面が閉じました。代わりに案内を出してみましょう。'),
      say('The login check failed. A blank email should show a message, but the page closed.', 'ログインの確認に失敗。メール欄が空なら案内が出るはずが、画面が閉じました。'),
      say('Login test failed for empty email. Expected a validation message, got a crash.', '空のメールでログインテスト失敗。入力エラーの表示を期待したが異常終了。'),
      say('Blank email reaches the login handler. Check validation before the request.', '空のメールがログイン処理まで到達。リクエスト前の入力検証を確認。'),
      say('FAIL  test/login.test.ts · empty email · expected message, got exception', 'FAIL  test/login.test.ts・空のメール・期待値はメッセージ、実際は例外')
    ][i];
  }

  function draw() {
    var v = visit, body = v.body, answers = v.answers;
    body.replaceChildren();
    var heading = el('h2'), actions = el('div', 'journey-actions');
    var speaker = el('div', 'journey-speaker', say('Mira  ◆  The Lantern Tavern', 'ミラ  ◆  灯火の酒場'));
    body.append(speaker, heading);
    function show(head, info, sample) {
      heading.textContent = head;
      body.appendChild(el('p', '', info));
      if (sample) body.appendChild(el('div', 'journey-example', sample));
    }
    function button(id, label, action) {
      var b = el('button', 'rt-btn', label);
      b.type = 'button'; b.dataset.lesson = id;
      b.onclick = function () {
        if (visit !== v || v.saving || !b.isConnected) return;
        G.playSfx('confirm'); action();
      };
      actions.appendChild(b);
    }
    function page(id) { v.page = id; draw(); }
    function link(id, label) { button(id, label, function () { page(id); }); }
    function leave(label) {
      button('leave', label || (v.intro ? say('Back to the welcome', '最初の案内に戻る') : say('Back to the game', 'ゲームに戻る')), function () {
        v.answers = [];
        if (v.intro) page('welcome');
        else G.closeJourney();
      });
    }
    function quiz() {
      button('quiz', say('Help me choose a level · 3 questions', '3問で説明レベルを相談'), function () {
        v.answers = []; page('quiz');
      });
    }
    function styles() { link('styles', say('Compare the five levels', '5段階の説明を比べる')); }
    function enter() {
      started = true;
      G.closeJourney();
      G.go(G.state.askHome ? 'home' : 'town');
    }
    function tour() {
      button('tour', say('Walk me through a quest', 'クエストの進め方を教えて'), function () {
        v.n = step(); page('tour');
      });
    }
    if (v.page === 'welcome') {
      var practice = G.state.practice && G.simulatedTeam();
      var chooseHome = G.state.askHome;
      show(say('Welcome, ' + captain() + '!', captain() + '、ようこそ！'),
        practice && G.firstPractice() ? say('A goblin is crashing the login page. Rook found a clue. Can you help the guild check the fix?', 'ゴブリンのせいでログイン画面が落ちるの。ルークが手がかりを見つけたわ。直ったか、一緒に確かめてくれる？')
          : say('Bring an idea to the Tavern or take a job from the Quest Board. You choose what your heroes may do.', '酒場でアイデアを相談するか、掲示板で仕事を選びましょう。仲間に何を任せるかはあなたが決めます。'),
        practice ? say('Practice guild · Sample files and simulated heroes. No paid AI.', '練習ギルド・見本のファイルと模擬の仲間。有料AIは使いません。')
          : chooseHome ? say('First, keep your project on this computer or choose a private copy on GitHub. You can decide about GitHub later.', 'まず、この端末だけに置くか、GitHub に非公開のコピーを作るか選びます。GitHub はあとでも選べます。') : '');
      button('begin', chooseHome ? say('Choose where my project lives', 'プロジェクトの置き場所を選ぶ') : say('Lead me into town', '町を案内して'), function () { hints = true; enter(); });
      quiz();
      link('name', say('Choose my nickname', '呼び名を決める'));
      button('skip', chooseHome ? say('Skip the tour', '案内を飛ばす') : say('Skip the tour and enter town', '案内を飛ばして町へ'), function () { hints = false; enter(); });
      link('menu', say('More options', 'ほかの選択肢'));
    } else if (v.page === 'menu') {
      show(say('Where next, ' + captain() + '?', captain() + '、次はどこへ？'), lesson(step()));
      tour(); quiz(); styles();
      link('project', say('Start my own project', '自分のプロジェクトを始める'));
      button('toggle', hints ? say('Turn off step hints', '手順のヒントをオフ') : say('Show step hints', '手順のヒントをオン'), function () {
        hints = !hints; G.closeJourney();
      });
      leave();
    } else if (v.page === 'name') {
      show(say('What shall I call you?', '何とお呼びしましょう？'), say('Only for this visit. Leave blank for Captain.', 'この画面を開いている間だけ使います。空欄なら「団長」です。'));
      var name = el('input');
      name.maxLength = 18; name.autocomplete = 'off'; name.value = nickname;
      name.setAttribute('aria-label', heading.textContent); body.appendChild(name);
      button('sign', say('Sign the guest book', '名簿に記す'), function () { nickname = name.value.trim(); page('welcome'); });
      link('welcome', G.t('back'));
    } else if (v.page === 'quiz') {
      var questions = [
        [say('A check failed. What does that tell us?', 'チェック失敗。何がわかる？'), say('The result differed from what we expected', '結果が予想と違った'), say('The problem was fixed automatically', '自動で直った')],
        [say('Rook made a local Git commit. Where is it?', 'ルークが手元で Git にコミット。どこに残る？'), say('Already on GitHub', 'もう GitHub にある'), say('Saved on this device', 'この端末に保存された')],
        [say('How should I explain a problem?', '問題をどう説明してほしい？'), say('Just tell me what to do next', '次の手順をやさしく'), say('Tell me what happened and why', '何が起きたか、理由も教えて')]
      ];
      var q = questions[answers.length];
      show(q[0], say('Question ', '質問 ') + (answers.length + 1) + ' / 3  ·  ' + say('No grade. You choose the final setting.', '点数はつきません。設定は自分で決めます。'));
      function answer(i, label) {
        button('a' + i, label, function () {
          answers.push(i);
          if (answers.length === 3) { v.level = suggest(answers); page('suggest'); }
          else draw();
        });
      }
      answer(0, q[1]); answer(1, q[2]);
      if (answers.length === 2) answer(3, say('Give me a short technical report', '技術的な要点だけ'));
      answer(2, say('I’m not sure', 'まだわからない'));
      if (answers.length) button('prior', say('Previous question', '前の質問'), function () { answers.pop(); draw(); });
      leave(say('Skip and keep my setting', '今の設定のまま戻る'));
    } else if (v.page === 'suggest' || v.page === 'preview') {
      var level = levels[v.level], label = G.levelName(level);
      var reasons = [
        say('Let’s start with plain next steps.', 'まずは次の一歩をやさしく説明します。'),
        answers[0] === 0 ? say('I’ll explain Git terms. A local commit stays on your device.', 'Git の用語も説明します。手元のコミットはこの端末に残ります。')
          : say('I’ll explain each check. A failure means the result was unexpected.', 'チェックも説明します。失敗とは予想と違う結果が出たことです。'),
        say('You know checks and saves and want to see why.', 'チェックと保存に慣れ、理由も知りたい方に。'),
        say('You know checks and saves and prefer short reports.', 'チェックと保存に慣れ、短い報告を好む方に。')
      ];
      show(v.page === 'suggest' ? say('Try ' + label + '?', label + 'を試しますか？') : label,
        (v.page === 'suggest' ? reasons[v.level] + ' ' : '') + say('Change the detail anytime in Guide. Hero permissions stay the same.', '案内からいつでも変更できます。仲間の権限は変わりません。'), example(v.level));
      button('apply', say('Use ' + label, label + 'にする'), function () {
        v.saving = true;
        G.cmd('knowledge', { level: level }).then(function (r) {
          G.state.knowledge = r.knowledge;
          G.sceneEl.querySelectorAll('[data-detail-level]').forEach(function (button) {
            var chosen = button.dataset.detailLevel === r.knowledge;
            button.setAttribute('aria-pressed', String(chosen));
            if (button.closest('.setup-know')) button.classList.toggle('sel', chosen);
            else {
              button.style.color = chosen ? '#f5efe0' : '#a8b8d8';
              button.style.textDecoration = chosen && G.guided() ? 'underline' : '';
              var help = button.closest('.settings-row').querySelector('.quiet');
              if (chosen && help) help.textContent = G.knowledgeHelp();
            }
          });
          if (visit !== v) return;
          v.saving = false;
          if (v.intro) { v.answers = []; page('welcome'); }
          else {
            G.closeJourney();
            // Rebuild only screens without an active form or team selection.
            if (G.current() === 'title') G.go('title');
            else G.toast(say('New detail for the next step · ', '次の手順から反映・') + label);
          }
        }).catch(function () { v.saving = false; });
      });
      styles(); quiz(); leave(say('Keep my setting', '今の設定を使う'));
    } else if (v.page === 'styles') {
      show(say('Same quest, different words', '同じクエスト、違う言葉'), say('Preview a level before choosing it.', '見本を読んでから決められます。'));
      levels.forEach(function (k, i) {
        button('style' + i, G.levelName(k) + (G.state.knowledge === k ? say('  ·  Current', '  ・  現在') : ''), function () {
          v.level = i; page('preview');
        });
      });
      leave();
    } else if (v.page === 'tour') {
      show(title(v.n), lesson(v.n), say('Guild trail  ', '案内  ') + v.n + ' / 4');
      if (v.n < 4) button('next', say('Show the next step', '次の手順を見る'), function () { v.n++; draw(); });
      else link('project', say('What about my own project?', '自分のプロジェクトは？'));
      if (v.n > 1) button('prev', say('Previous step', '前の手順'), function () { v.n--; draw(); });
      button('start', G.current() === 'title' ? say('Start playing', 'ゲームを始める') : say('Guide me as I play', 'ヒントを見ながら進む'), function () {
        hints = true;
        if (G.current() === 'title') enter();
        else G.closeJourney();
      });
      leave();
    } else if (v.page === 'project') {
      show(say('Give your project a home', 'プロジェクトの置き場所'), say('In the desktop app, use Change project → New project. Pick a parent folder and check the new folder’s full path. Find it again in the Guild archive.', 'デスクトップ版では「プロジェクトを変える」→「新しいプロジェクト」。親フォルダーを選んで場所を確認。次からはギルドの書庫から開けます。'),
        say('Using the terminal? Open your project folder and run fcrpg play without --demo.', 'ターミナルではプロジェクトのフォルダーで --demo を付けずに fcrpg play を実行します。'));
      link('job', say('Write my first quest', '最初の依頼を書く')); leave();
    } else if (v.page === 'job') {
      show(say('What would success look like?', 'どうなれば成功？'), say('At the Quest Board, describe one change and how to check it. Still deciding? Talk it over at the Tavern first. Review your tools, costs and permissions before starting.', '掲示板で変更したいことを一つと、その確認方法を伝えます。迷ったら先に酒場で相談。開始前にツール、費用、権限を確認しましょう。'),
        say('Example · Leave the email blank. Show a helpful message and keep the page open.', '例・メール欄が空なら説明を表示し、画面を開いたままにする。'));
      link('project', G.t('back')); leave();
    }
    body.appendChild(actions);
    body.scrollTop = 0;
    (name || actions.firstElementChild).focus({ preventScroll: true });
  }
  G.closeJourney = function () {
    if (!visit) return;
    var old = visit;
    visit = null; old.room.remove(); G.sceneEl.inert = false;
    if (G.current() !== 'title') G.drawBar();
    var first = document.querySelector('.town-next .label');
    if (first && G.newGuild()) first.textContent = hints ? G.t('firstStep', { n: G.nextStep().n }) : G.t('nextStep');
    var button = old.focus && old.focus.isConnected && old.focus !== document.body ? old.focus : document.querySelector('.journey-launch');
    if (button) button.focus({ preventScroll: true });
  };
  function open(intro, destination) {
    if (visit || document.querySelector('[role=alertdialog],dialog[open]')) return;
    var room = el('section', 'journey-room');
    room.setAttribute('aria-label', say('Guild guide', 'ギルドの案内'));
    var art = el('canvas', 'px journey-art');
    art.setAttribute('aria-hidden', 'true'); art.width = 960; art.height = 540;
    var body = el('div', 'win journey-body');
    body.setAttribute('aria-live', 'polite');
    var mira = { id: 'mira', job: 'mage', tier: 1, adapter: 'mock', look: { race: 'elf', build: 'feminine' } };
    var actor = G.heroCanvas(mira, 'idle', 7, true);
    actor.classList.add('journey-mira'); actor.setAttribute('aria-hidden', 'true');
    var place = el('div', 'journey-place', say('The Lantern Tavern', '灯火の酒場'));
    room.append(art, actor, place, body);
    visit = { room: room, body: body, intro: intro, page: destination || (intro ? 'welcome' : 'menu'), answers: [], focus: document.activeElement };
    G.sceneEl.inert = true;
    var bar = document.getElementById('kbar');
    if (bar) bar.inert = true;
    G.stage.appendChild(room);
    G.stageArt(art, 'tavern', null, true);
    room.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape') { if (!visit.saving) G.closeJourney(); return; }
      if (e.target.tagName === 'INPUT') {
        if (e.key === 'Enter') body.querySelector('[data-lesson=sign]').click();
        else if (e.key !== 'Tab') return;
      }
      var dir = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (dir || e.key === 'Tab') {
        e.preventDefault();
        var nodes = Array.from(body.querySelectorAll('button,input'));
        nodes[(nodes.indexOf(e.target) + (dir || (e.shiftKey ? -1 : 1)) + nodes.length) % nodes.length].focus();
      }
    });
    draw();
  }
  G.showSteps = function () { return hints; };
  G.needsWelcome = function () {
    var s = G.state;
    return !started && (G.firstPractice() || (s.askHome && !s.practice && !s.party.length &&
      !s.quests.length && !s.battles.length && !s.recoveries.length && !s.fighting));
  };
  G.projectLesson = function () { open(false, 'project'); };
  G.enterGuild = function () {
    if (G.needsWelcome()) open(true);
    else G.go(G.state.askHome ? 'home' : 'town');
  };
  G.addJourney = function (parent, titleScreen) {
    var n = step(), label = say('Guide', '案内');
    if (titleScreen) label = say('First quest  ·  Choose level', '初めの案内・説明レベル');
    else if (hints && G.firstPractice() && G.current() === 'town') label += ' 1/4';
    else if (hints && G.state.practice && G.newGuild() && n > 1) label += '  ' + n + '/4  ' + title(n);
    var b = el('button', 'journey-launch', label);
    b.type = 'button';
    b.title = say('Tutorial and explanation level', 'チュートリアルと説明レベル');
    b.onclick = function () { open(!!titleScreen); };
    parent.appendChild(b);
    if (visit && !titleScreen) parent.inert = true;
  };
}());

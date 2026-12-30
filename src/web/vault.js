// A saved answer is a decision about one goal. It never triggers Keep.
(function () {
  var el = G.el;
  G.vaultGoals = function (host, bar, b, q, other, keep, undo) {
    var ja = G.lang() === 'ja', busy = false, view;
    var copy = function (en, jp) { return ja ? jp : en; };
    var wait = copy('Checking the draft…', '下書きを確認中…');
    var later = function () { G.go('town'); };
    function action(label, className, fn) {
      var btn = el('button', className, label);
      btn.type = 'button';
      btn.addEventListener('click', function () { if (!busy) fn(); });
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      });
      return btn;
    }
    function reload() { G.go('vault', { reviews: true, review: b.id, other: other }); }
    function send(cmd, args, focus) {
      if (busy || !host.isConnected) return;
      busy = true;
      host.setAttribute('aria-busy', 'true');
      if (cmd === 'recheck' || cmd === 'reassess') {
        host.replaceChildren(el('div', 'gold', cmd === 'reassess' ? copy('Reviewers are checking this copy…', '仲間がこのコピーを確認中…') : wait));
        bar.replaceChildren();
        G.setMenu(null);
      }
      G.cmd(cmd, Object.assign({ id: b.id, other: other, key: view && view.key }, args)).then(function (r) {
        if (!host.isConnected) return;
        busy = false;
        host.removeAttribute('aria-busy');
        if (cmd === 'reviewPreview') { invitation(r); return; }
        view = r.view;
        paint(focus);
      }).catch(function (err) {
        if (!host.isConnected) return;
        busy = false;
        host.removeAttribute('aria-busy');
        if (cmd === 'reviewPreview') {
          paint();
          host.prepend(el('div', 'warn', window.tEngine(err.message)));
          return;
        }
        host.replaceChildren(el('div', 'warn', window.tEngine(err.message)));
        bar.replaceChildren();
        G.menu(bar, [{ label: copy('Reload', '読み直す'), action: reload },
          { label: G.t('later'), action: later }, { label: G.t('undo'), action: undo }], { row: true, start: 1 });
      });
    }

    function question(row, g, focus) {
      var group = el('div', 'vault-choices');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', row.querySelector('.vault-text').textContent);
      [['yes', 'Yes', 'はい'], ['no', 'No', 'いいえ'], ['later', 'Not yet', '未確認']].forEach(function (item) {
        var answer = item[0], btn = action(copy(item[1], item[2]), 'tinybtn', function () {
          send('reviewGoal', { goal: g.id, answer: answer }, g.id);
        });
        btn.dataset.answer = answer;
        var selected = (g.answer || 'later') === answer;
        btn.setAttribute('aria-pressed', String(selected));
        group.appendChild(btn);
        if (selected && g.id === focus) btn.focusAfterPaint = true;
      });
      row.appendChild(group);
    }
    function evidence(g) {
      if (g.unavailable) return copy('This part did not finish.', 'この作業は完了していません。');
      if (g.passed === false) return copy('Check failed. This goal needs more work.', 'テストに失敗しました。修正が必要です。');
      if (g.ask) return g.answer === 'no' ? copy('Needs work. You can change your answer.', '要修正。回答は変更できます。')
        : g.answer === 'yes' ? copy('You checked this.', '確認済みです。')
        : copy('Did you try it? Your answer is saved here.', '試しましたか？ 回答はここに保存されます。');
      if (g.passed) return copy('Test passed', 'テストに合格');
      if (g.independent && !g.vote) return copy('Needs a fresh review of this copy.', 'このコピーを改めて確認する必要があります。');
      if (g.vote) {
        var v = g.vote;
        return ja ? '確認した人 ' + v.received + ' / ' + v.expected + ' 人 · 合格 ' + v.yes + ' 人'
          : v.received + ' of ' + v.expected + ' reviewers replied · ' + v.yes + ' said yes';
      }
      return g.met ? copy('Checked', '確認済み') : copy('Needs a new review. Save progress and retry the quest.', '再確認が必要です。途中まで保存し、もう一度挑戦してください。');
    }
    function invitation(quote) {
      var words = quote.readers.map(function (reader) {
        var where = quote.simulation ? copy('Practice', '練習') : reader.destination + (reader.model ? ' · ' + reader.model : '');
        var cost = reader.gold + copy(' Gold', ' ゴールド') + (reader.mp ? ' + ' + reader.mp + ' MP' : '');
        return reader.name + ' · ' + where + ' · ' + cost;
      });
      if (quote.interrupted) {
        words.unshift(copy('The last review stopped. This asks everyone again. You may be charged twice.',
          '前回の確認が中断されました。全員にもう一度頼むため、料金が二度かかることがあります。'));
        words.push('', copy('Last review', '前回の確認'));
        quote.interrupted.forEach(function (r) { words.push(readerStatus(r)); });
      }
      words.push('', copy('Ask them to check', '確認を頼む目標'));
      view.goals.filter(function (g) { return g.independent; }).forEach(function (g) { words.push('• ' + g.text); });
      words.push('', quote.simulation ? copy('This is practice. No one outside the game is contacted.', '練習です。ゲームの外には送信しません。')
        : copy('Each reviewer gets the goals, test results and combined changes. Charges may vary. You still decide what to keep.',
          '目標、テスト結果、まとめた変更を各担当者に送ります。実際の費用は変わることがあります。最後に受け取るかはあなたが決めます。'));
      if (quote.readers.some(function (r) { return r.files; })) words.push(copy('Command-line reviewers can also read the project copy. This uses your plan.',
        '端末の担当者はプロジェクトのコピーも読めます。利用中のプランを使います。'));
      if (!G.askFirst(copy('Ask for a fresh review?', 'もう一度確認を頼みますか？'), words.join('\n'),
        copy('Yes, ask them', 'はい、頼む'), function () { send('reassess', { ticket: quote.ticket }); })) return;
      var detail = document.getElementById('guide-body');
      var packet = el('details', 'vault-packet');
      packet.appendChild(el('summary', '', copy('See exactly what they get', '送る内容をすべて見る')));
      packet.appendChild(el('pre', '', quote.prompt));
      detail.appendChild(packet);
      detail.tabIndex = 0;
    }
    function readerStatus(r) {
      var status = r.status === 'waiting' ? copy('not sent', '未送信')
        : r.status === 'reserved' ? copy('may have been charged', '料金がかかった可能性があります')
        : r.status === 'answered' ? copy('answered', '回答済み') : copy('no clear answer', '回答を確認できません');
      return r.name + ' · ' + status + (r.status === 'waiting' ? '' : ' · ' + r.gold + copy(' Gold', ' ゴールド') + ' · ' + r.mp + ' MP');
    }
    function panel() {
      if (view.readers) {
        var names = view.readers.map(function (r) {
          if (view.interrupted) return readerStatus(r);
          return r.name + (r.status === 'answered' ? '' : copy(' (no clear answer)', '（回答を確認できません）'));
        });
        var label = view.interrupted ? copy('Review stopped · ', '確認が中断されました · ') : copy('Reviewed by · ', '確認を頼んだ仲間 · ');
        host.appendChild(el('div', 'quiet', label + names.join(' + ')));
      }
      if (!view.canAssess) return;
      var strip = el('div', 'vault-invite');
      strip.appendChild(el('div', 'quiet', copy('See who can check this copy and what it costs. Nothing is sent yet.',
        '確認できる仲間と費用を見ます。まだ送信しません。')));
      strip.appendChild(action(copy('Ask reviewers', '確認を頼む'), 'tinybtn vault-assess', function () { send('reviewPreview'); }));
      host.appendChild(strip);
    }
    function checkAgain() {
      var checks = view.goals.map(function (g) { return g.check; }).concat(view.guard).filter(Boolean);
      var words = copy('Combine the changes in a separate copy. Your project stays as it is. Review the new result before keeping it.',
        '別のコピーで変更をまとめます。今のプロジェクトは変わりません。結果を確認してから残してください。');
      if (checks.length) words += '\n\n' + copy('Run these checks in that copy?', 'そのコピーで次のテストを実行しますか？') + '\n' + checks.join('\n');
      G.askFirst(copy('Check the combined version?', 'まとめた結果を確認しますか？'), words,
        copy('Yes, check it', 'はい、確認する'), function () { send('recheck'); });
    }
    function paint(focus) {
      host.replaceChildren();
      var count = view.goals.filter(function (g) { return g.met; }).length;
      var top = el('div', 'vault-count');
      top.setAttribute('role', 'status');
      var summary = view.needsCheck && other && view.guard
        ? copy('Check this other draft before you keep it. The first safety check only covered the first draft.', 'もう一つの案を残す前に、安全を確認しましょう。最初の確認は一つ目の案だけが対象です。')
        : view.needsCheck ? copy('Your project changed. Check both changes together first.', 'プロジェクトが変わりました。変更をまとめて確認しましょう。')
        : (ja ? view.goals.length + ' 件中 ' + count + ' 件を確認' : count + ' of ' + view.goals.length + ' goals checked');
      top.appendChild(el('span', 'gold', summary));
      if (!view.needsCheck) {
        var meter = el('div', 'vault-meter');
        meter.setAttribute('aria-hidden', 'true');
        var fill = el('div'); fill.style.width = (100 * count / Math.max(1, view.goals.length)) + '%';
        meter.appendChild(fill); top.appendChild(meter);
      }
      host.appendChild(top);
      if (G.guided() && !view.needsCheck && view.goals.some(function (g) { return g.ask && !g.answer; })) {
        host.appendChild(el('div', 'gold', copy('Yes answers one question. You decide what to keep afterward.',
          '「はい」は一つの質問への答えです。成果を受け取るかはあとで決めます。')));
      }
      if (view.combined && !view.needsCheck) host.appendChild(el('div', 'quiet',
        copy('Combined copy · Check the new result. Earlier notes are for reference.', '変更をまとめたコピーです。以前のメモは参考にして、新しい結果を確認してください。')));
      if (!view.needsCheck && count === view.goals.length && !view.complete)
        host.appendChild(el('div', 'gold', copy('This battle did not pass its original review. Save progress and try the quest again.',
          '最初の判定で合格していません。途中まで保存し、もう一度依頼に挑戦してください。')));
      if (b.hasAlternate) host.appendChild(el('div', 'gold', other ? copy('Other approach', '別の方法') : copy('First approach', '最初の方法')));
      if (!view.needsCheck) panel();
      view.goals.forEach(function (g, i) {
        var row = el('div', 'vault-goal');
        row.dataset.goal = g.id;
        row.dataset.status = view.needsCheck || (g.independent && !g.vote) ? 'wait' : g.met ? 'pass' : g.ask && !g.answer ? 'wait' : 'fail';
        var label = row.dataset.status === 'wait' ? '?' : g.met ? '✓' : '×';
        row.appendChild(el('span', 'vault-mark', label));
        var stack = el('div');
        var target = q && q.conditions.find(function (c) { return c.id === g.id; });
        stack.appendChild(el('div', 'vault-text', (i + 1) + '. ' + (target ? target.text : g.text)));
        if (!view.needsCheck) stack.appendChild(el('div', 'quiet', evidence(g)));
        if (!view.needsCheck && g.vote && g.vote.reasons) g.vote.reasons.forEach(function (reason) {
          stack.appendChild(el('div', 'quiet', reason));
        });
        if (g.check) {
          var details = el('details', 'vault-command');
          details.appendChild(el('summary', 'quiet', copy('See the test', 'テストを見る')));
          details.appendChild(el('code', '', g.check));
          stack.appendChild(details);
        }
        row.appendChild(stack);
        if (g.ask && !view.needsCheck) question(row, g, focus);
        host.appendChild(row);
      });
      if (!view.needsCheck && !view.complete) host.appendChild(el('div', 'quiet vault-hint',
        copy('Decide later to leave this draft here. Saving unfinished work keeps the next quest locked.',
          'あとで決めると、下書きがここに残ります。途中まで保存しても次の依頼には進めません。')));
      if (!view.needsCheck && !view.combined && !other && view.goals.some(function (g) { return g.vote; })) {
        var readers = b.judgedBy.split('+').map(function (id) { return G.hero(id); }).filter(Boolean);
        if (readers.length) host.appendChild(el('div', 'quiet',
          copy('Asked to check · ', '確認を依頼した仲間 · ') + readers.map(function (c) { return c.name; }).join(' + ')));
      }
      if (!G.guided() && view.revision) host.appendChild(el('div', 'quiet', copy('Draft ', '下書き ') + view.revision.slice(0, 10)));
      paintBar();
      host.querySelectorAll('button').forEach(function (btn) { if (btn.focusAfterPaint) btn.focus({ preventScroll: true }); });
    }
    function paintBar() {
      bar.replaceChildren();
      function save(partial) {
        if (!busy && bar.isConnected) keep(b.id, other, undefined, view.key, partial);
      }
      function saveProgress() {
        G.askFirst(copy('Save unfinished work?', '途中まで保存しますか？'),
          copy('This adds the changes to your project. Unchecked or failed goals stay open. The next quest stays locked.',
            '変更をプロジェクトに取り込みます。未確認の目標や失敗した目標は未完了のままで、次の依頼には進めません。'),
          copy('Yes, save progress', 'はい、途中まで保存'), function () { save(true); });
      }
      var primary = view.needsCheck ? { label: copy('Check together', 'まとめて確認'), action: checkAgain }
        : view.complete ? { label: G.t('keep'), action: function () { save(false); } }
        : { label: copy('Save unfinished work', '途中まで保存'), action: saveProgress };
      var choices = [primary, { label: G.t('later'), action: later }, { label: G.t('undo'), action: undo }];
      if (b.hasAlternate) choices.push({ label: copy('See other approach', '別の方法を見る'), action: function () { other = !other; reload(); } });
      var menu = G.menu(bar, choices, { row: true, small: true, start: 1 });
      menu.el.querySelector('button').classList.add(view.needsCheck ? 'vault-recheck' : view.complete ? 'vault-keep' : 'vault-partial');
    }
    host.textContent = wait;
    send('vault');
  };
})();

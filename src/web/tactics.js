// A borrowed tactic gives instructions to the chosen team for one battle.
// This selector never picks workers, contacts a provider or changes the quest.
(function () {
  var moves = {
    cartographer: [
      'Trace the flow', 'Follow one example from input to result. List the parts it touches.',
      '流れを追う', '一つの例を入力から結果までたどり、関係する部分を一覧にします。'
    ],
    mason: [
      'Smallest build', 'First, get one small feature working from start to finish.',
      '小さく作る', 'まず一つの小さな機能を、最初から最後まで動くように作ります。'
    ],
    tracker: [
      'Reproduce first', 'Record an example that fails. Try it again after the fix.',
      '失敗を再現する', '失敗する例を記録し、直したあとに同じ例をもう一度試します。'
    ],
    sentinel: [
      'Guard the edges', 'Test a normal case and one at the limit. Compare the results.',
      '限界を確かめる', '普通の例と、上限や下限ぎりぎりの例を試し、結果を比べます。'
    ],
    herald: [
      'First-time walkthrough', 'Try the steps as a newcomer. Point out anything confusing.',
      '初めての人の目で', '初めて使う人のつもりで手順を試し、迷いやすい所を伝えます。'
    ],
    navigator: [
      'Safe return', 'Plan how to undo the change on this computer and check the steps. Never publish.',
      '安全に戻す', 'この端末で変更を元に戻す手順を用意し、確かめます。公開はしません。'
    ]
  };
  G.tacticText = function (specialty) {
    if (typeof specialty !== 'string' || !Object.hasOwn(moves, specialty)) return null;
    var words = moves[specialty], index = G.lang() === 'ja' ? 2 : 0;
    return { name: words[index], help: words[index + 1] };
  };

  var pairs = {
    regression: {
      teachers: ['tracker', 'sentinel'],
      en: ['Stop repeat bugs', 'Show how the problem happens.', 'Check it stays fixed, even at the limits.', 'Did the fix hold at the limits too?'],
      ja: ['再発を防ぐ', '不具合を再現します。', '上限や下限でも再発しないか試します。', '上限や下限でも直っていましたか？']
    },
    blueprint: {
      teachers: ['cartographer', 'mason'],
      en: ['Trace and build', 'Follow one input to its result.', 'Build the smallest working part.', 'Does the small part work from start to finish?'],
      ja: ['流れを見て作る', '入力から結果までをたどります。', 'まず小さな機能を一つ作ります。', '小さな機能が最初から最後まで動きましたか？']
    },
    launch: {
      teachers: ['herald', 'navigator'],
      en: ['Safe first try', 'Try the steps as a newcomer.', 'Plan how to undo changes on this computer. Don’t publish.', 'Can a newcomer try this and undo it safely?'],
      ja: ['安心して試す', '初めて使う人の目で試します。', 'この端末で元に戻す手順を考えます。公開はしません。', '初めての人でも試して安全に元に戻せますか？']
    }
  };
  G.synergyText = function (id) {
    if (typeof id !== 'string' || !Object.hasOwn(pairs, id)) return null;
    var words = pairs[id][G.lang() === 'ja' ? 'ja' : 'en'];
    return { name: words[0], first: words[1], second: words[2], question: words[3] };
  };

  // Describe the player's choice separately from what was actually proven.
  // Count only surviving turns, never discarded approaches or hero claims.
  var review = {
    cartographer: ['Did the example reach the right place?', '入力した例は正しい場所に届きましたか？'],
    mason: ['Does the small part work on its own?', '小さな機能だけで動きましたか？'],
    tracker: ['Did you retry the steps that failed?', '失敗した手順をもう一度試しましたか？'],
    sentinel: ['Did both the usual and unusual cases work?', '普通の例も特殊な例もうまくいきましたか？'],
    herald: ['Could a newcomer follow the steps?', '初めての人でも手順どおりに進めましたか？'],
    navigator: ['Do you know how to get back to the previous version?', '元の状態に戻す方法は分かりますか？']
  };
  G.tacticReview = function (b) {
    var ja = G.lang() === 'ja', copy = G.tacticText(b.tactic);
    var box = G.el('details', 'vault-tactic');
    box.appendChild(G.el('summary', 'gold', copy.name + ' · ' + review[b.tactic][ja ? 1 : 0]));
    var turns = b.handoff && b.handoff.turns || [];
    var files = new Set();
    turns.forEach(function (turn) {
      if (turn.state === 'current') turn.files.forEach(function (file) { files.add(file); });
    });
    var hint = ja ? 'チームに頼んだこと　' : 'What you asked the team to do • ';
    box.appendChild(G.el('div', 'quiet', hint + copy.help));
    if (files.size) box.appendChild(G.el('div', 'quiet', (ja ? '記録したファイル数　' : 'Files in the work log • ') + files.size));
    return box;
  };

  G.transferText = function (state) {
    var words = {
      delivered: ['Note passed on. Check the result yourself.', 'メモを渡しました。結果は自分でも確かめましょう。'],
      unconfirmed: ['The first hero was unsure. Check from the start.', '最初の勇者は確かめられませんでした。最初から確認しましょう。'],
      missing: ['No clear note. Check from the start.', 'メモが不明確です。最初から確認しましょう。'],
      stale: ['The work changed. Leave the old note aside.', '作業内容が変わったため、前のメモは使いません。'],
      interrupted: ['The team was interrupted. Check what remains.', '連携が中断されました。残った作業を確認しましょう。'],
      waiting: ['The second hero didn’t take a turn.', '2人目の勇者に手番が回りませんでした。']
    };
    return Object.hasOwn(words, state) ? words[state][G.lang() === 'ja' ? 1 : 0] : '';
  };

  G.synergyReview = function (b) {
    var copy = G.synergyText(b.synergy), pair = b.pairing;
    var box = G.el('details', 'vault-synergy');
    box.appendChild(G.el('summary', 'gold', copy.name + ' · ' + copy.question));
    var first = G.hero(pair.first), second = G.hero(pair.second);
    box.appendChild(G.el('div', 'quiet', (first ? first.name : pair.first) + ' · ' + copy.first));
    box.appendChild(G.el('div', 'quiet', (second ? second.name : pair.second) + ' · ' + copy.second));
    box.appendChild(G.el('div', '', G.transferText(pair.state)));
    return box;
  };

  // The War Room receives keys only. Never quote quest text or a command as advice.
  var reasons = {
    empty: ['An empty field can trip up the app. Try it blank, then check it again with a value.',
      '入力欄が空のときがポイントです。空欄のままと、入力した場合の両方を試せます。'],
    crash: ['A crash can come back. Repeat the steps, then try a normal input and one at the limit.',
      '同じ手順で異常終了するか確かめ、普通の入力と限界の入力で再発しないか試せます。'],
    bug: ['This is a bug fix. Show the problem first, then check the fix with two different examples.',
      '不具合を直す依頼です。まず再現し、直したあとに二つの例で確かめます。'],
    boundary: ['An unusual input matters here. Try it beside an ordinary one so the fix works for both.',
      '特殊な入力がポイントです。ふつうの入力と比べ、両方で正しく動くか確かめます。'],
    feature: ['You’re building something new. Follow one example, then get that small part working first.',
      '新しい機能を作る依頼です。一つの例をたどり、まずその部分を動かせます。'],
    flow: ['The work connects several steps. Follow one input to its result, then build the missing link.',
      'いくつかの処理をつなぐ依頼です。入力から結果までをたどり、足りない部分を作ります。'],
    newcomer: ['People will follow these steps for the first time. Try them from scratch and show how to go back.',
      '初めての人が使う手順です。最初から試し、元に戻す方法も確かめます。'],
    recovery: ['This change could affect saved work. Try it locally and plan how to get that work back.',
      '保存した内容に影響するかもしれません。手元で試し、元に戻す手順を考えます。']
  };

  // Show the pair's full plan, but only invite specialists the guild lacks.
  G.recruitAdvice = function (state, hint, joined) {
    if (!hint || !Array.isArray(hint.missing) || !Object.hasOwn(reasons, hint.reason)) return;
    var plan = G.synergyText(hint.pair), ja = G.lang() === 'ja';
    if (!plan) return;
    var teachers = pairs[hint.pair].teachers.map(function (skill) {
      return (state.practiceSpecialists || []).find(function (p) { return p.specialty === skill; });
    });
    var missing = [];
    for (var teacher of teachers) {
      if (!teacher) return;
      var member = state.party.find(function (c) {
        return c.id === teacher.id || c.name.toLowerCase() === teacher.name.toLowerCase();
      });
      if (!member) {
        if (!hint.missing.includes(teacher.id)) return;
        missing.push(teacher.id);
      } else if (member.id !== teacher.id || member.adapter !== 'mock' ||
                 member.job !== teacher.job || member.specialty !== teacher.specialty) return;
    }
    if (!missing.length) return;
    var box = G.el('div', 'quest-brief recruit-advice');
    box.dataset.pair = hint.pair;
    box.appendChild(G.el('div', 'gold', (ja ? 'おすすめの作戦 · ' : 'Suggested · ') + plan.name));
    var why = G.el('div', 'pair-reason', reasons[hint.reason][ja ? 1 : 0]);
    why.id = 'recruit-reason';
    box.appendChild(why);
    teachers.forEach(function (teacher, index) {
      var row = G.el('div', 'recruit-row'), job = index ? plan.second : plan.first;
      var face = G.portraitCanvas({ id: teacher.id, name: teacher.name, job: teacher.job, specialty: teacher.specialty,
        tier: 0, adapter: 'mock', look: teacher });
      face.setAttribute('aria-hidden', 'true');
      row.appendChild(face);
      if (missing.includes(teacher.id)) {
        var button = G.el('button', 'tinybtn invite-specialist', ja ? teacher.name + 'を誘う' : 'Invite ' + teacher.name);
        button.type = 'button';
        button.dataset.hero = teacher.id;
        button.setAttribute('aria-describedby', 'recruit-reason teach-' + teacher.id);
        button.addEventListener('click', function () {
          var detail = plan.name + '\n' + job + '\n\n' + (ja
            ? '練習用の仲間が一人加わります。費用はかかりません。チームは変わらず、作業も始まりません。'
            : 'One practice hero will join your guild for free. Your team stays the same. Work won’t start.');
          G.askFirst(G.t('crew.invite', { name: teacher.name }), detail, G.t('crew.yes'), function () {
            if (!button.isConnected || button.disabled || box.hidden) return;
            var buttons = box.querySelectorAll('button');
            buttons.forEach(function (b) { b.disabled = true; });
            G.cmd('recruitPracticeSpecialist', { id: teacher.id }).then(G.refresh).then(function () {
              if (!box.isConnected) return;
              joined();
              G.toast(G.t('crew.joined', { name: teacher.name }));
            }).catch(function () { buttons.forEach(function (b) { b.disabled = false; }); });
          });
        });
        row.appendChild(button);
      } else row.appendChild(G.el('span', 'pair-known', teacher.name + (ja ? ' · 仲間' : ' · Joined')));
      var task = G.el('span', 'quiet', job);
      task.id = 'teach-' + teacher.id;
      row.appendChild(task);
      box.appendChild(row);
    });
    box.appendChild(G.el('div', 'quiet', ja ? '練習用の仲間です。今のチームのまま進められます。'
      : 'Practice heroes. You can skip this and keep your team.'));
    return box;
  };

  G.tacticPicker = function (state) {
    var guests = (state.practiceSpecialists || []).map(function (p) {
      return state.party.find(function (c) {
        return c.adapter === 'mock' && c.id === p.id && c.job === p.job && c.specialty === p.specialty;
      });
    }).filter(function (c) { return c && G.tacticText(c.specialty); });
    if (!guests.length) return null;

    var ja = G.lang() === 'ja';
    var pair;
    var box = G.el('div', 'quest-brief tactic-box');
    var label = G.el('label', 'gold', ja ? '今回の作戦（任意）' : 'Tactic for this battle (optional)');
    var select = G.el('select', 'tactic-picker');
    var help = G.el('div', 'quiet tactic-help');
    help.id = 'tactic-help'; help.setAttribute('role', 'status');
    select.setAttribute('aria-describedby', help.id);
    select.appendChild(new Option(ja ? '作戦なし' : 'No tactic', ''));
    guests.forEach(function (c) {
      select.appendChild(new Option(c.name + ' · ' + G.tacticText(c.specialty).name, c.specialty));
    });
    label.appendChild(select);
    box.append(label, help);
    function update() {
      var old = box.querySelector(':scope > .portrait');
      if (old) old.remove();
      var guest = guests.find(function (c) { return c.specialty === select.value; });
      if (guest) {
        var face = G.portraitCanvas(guest);
        face.setAttribute('aria-hidden', 'true');
        box.prepend(face);
        help.textContent = G.tacticText(guest.specialty).help;
      } else {
        help.textContent = ja ? '仲間の知恵を借ります。チームの顔ぶれは変わりません。' :
          'Borrow advice from a hero without changing your team.';
      }
    }
    select.addEventListener('change', function () {
      if (pair && select.value) pair.value = '';
      update();
      if (pair) showPair();
    });
    update();
    var picker = { box: box, select: select };
    var teachers = new Map(guests.map(function (c) { return [c.specialty, c.name]; }));
    var lessons = Object.keys(pairs).filter(function (id) {
      return pairs[id].teachers.every(function (key) { return teachers.has(key); });
    });
    if (!lessons.length) return picker;

    var paired = G.el('label', 'gold', ja ? 'または二人で使う作戦' : 'Or pick a two-hero tactic');
    pair = G.el('select', 'synergy-picker');
    var steps = G.el('div', 'quiet synergy-help');
    steps.id = 'synergy-help'; steps.setAttribute('role', 'status');
    pair.setAttribute('aria-describedby', steps.id);
    pair.appendChild(new Option(ja ? '二人の作戦なし' : 'No pair', ''));
    lessons.forEach(function (id) {
      var mentors = pairs[id].teachers.map(function (key) { return teachers.get(key); });
      pair.appendChild(new Option(G.synergyText(id).name + ' · ' + mentors.join(' + '), id));
    });
    paired.appendChild(pair);
    box.append(paired, steps);
    pair.addEventListener('change', function () {
      if (pair.value) { select.value = ''; update(); }
      showPair();
    });

    // Advice arrives with the party suggestion. A late reply must leave every
    // manual choice alone. Eligibility follows the same checks as the picker.
    var advice, use, hintText;
    function updateAdvice() {
      if (!advice) return;
      advice.hidden = !!(select.value || pair.value);
      use.disabled = advice.hidden || !!problem;
      use.hidden = !!problem;
      hintText.textContent = problem || (ja ? 'メンバーはそのまま' : 'Your team stays the same.');
      help.hidden = !advice.hidden || !!pair.value;
      steps.hidden = !!problem && !advice.hidden;
    }
    picker.suggest = function (hint) {
      if (advice || !lessons.includes(hint.pair) || !Object.hasOwn(reasons, hint.reason)) return;
      advice = G.el('div', 'pair-advice');
      advice.dataset.pair = hint.pair;
      var head = G.el('div', 'pair-heading');
      var names = pairs[hint.pair].teachers.map(function (skill) {
        var guest = guests.find(function (c) { return c.specialty === skill; });
        var face = G.portraitCanvas(guest);
        face.setAttribute('aria-hidden', 'true');
        head.appendChild(face);
        return guest.name;
      });
      var title = G.el('div', 'gold', names.join(' + '));
      title.appendChild(G.el('div', 'pair-tip', (ja ? 'おすすめ · ' : 'Suggested · ') + G.synergyText(hint.pair).name));
      head.appendChild(title);
      var why = G.el('div', 'pair-reason', reasons[hint.reason][ja ? 1 : 0]);
      why.id = 'pair-reason';
      use = G.el('button', 'tinybtn use-pair', ja ? 'この作戦を選ぶ' : 'Use this pair');
      use.type = 'button';
      use.setAttribute('aria-describedby', why.id);
      use.addEventListener('click', function () {
        if (problem || select.value || pair.value) return;
        pair.value = hint.pair;
        pair.dispatchEvent(new Event('change', { bubbles: true }));
        pair.focus();
      });
      hintText = G.el('span', 'quiet');
      advice.append(head, why, use, hintText);
      box.prepend(advice);
      updateAdvice();
    };

    // Keep an invalidated choice visible so a team change cannot silently
    // launch an ordinary battle. The player can clear it or fix the lineup.
    var first, second, problem;
    function showPair() {
      var copy = G.synergyText(pair.value);
      help.hidden = !!copy;
      updateAdvice();
      select.options[0].text = copy ? (ja ? '下の二人の作戦を使用' : 'Using the pair below') : (ja ? '作戦なし' : 'No tactic');
      pair.disabled = !!problem && !copy;
      for (var i = 1; i < pair.options.length; i++) pair.options[i].disabled = !!problem;
      pair.setAttribute('aria-invalid', String(!!(copy && problem)));
      steps.classList.toggle('warn', !!(copy && problem));
      if (problem) {
        steps.textContent = problem;
        if (copy) steps.textContent += ja ? '解除するには「二人の作戦なし」を選びます。' : ' To clear it, choose “No pair”.';
      } else if (copy) {
        steps.textContent = '1. ' + first.name + ' · ' + copy.first + '\n2. ' + second.name + ' · ' + copy.second;
      } else {
        steps.textContent = ja ? '最初の二人が一つずつ担当します。' : 'Your first two heroes each take one step.';
      }
    }
    picker.pair = pair;
    picker.refresh = function (formation, ids) {
      first = G.hero(ids[0]); second = G.hero(ids[1]);
      var relay = G.t('relay');
      problem = formation !== 'relay' ? (ja ? '「' + relay + '」を選ぶと使えます。' : 'Choose “' + relay + '” to use a pair.') :
        !first || !second || first.id === second.id ? (ja ? 'チームに別々の二人を選んでください。' : 'Pick two different heroes for your team.') : '';
      showPair();
      return problem;
    };
    picker.summary = function () { return pair.selectedOptions[0].text + '\n' + steps.textContent; };
    picker.refresh('relay', []);
    return picker;
  };
}());

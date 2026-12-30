// Outside replies are always text. No links, HTML, commands or file paths are followed.
(function () {
  function put(parent, tag, cls, text) {
    var e = G.el(tag, cls, text); parent.appendChild(e); return e;
  }
  function t(key, vars) { return G.t('returns.' + key, vars); }
  function button(parent, key, click, main, caption) {
    var b = put(parent, 'button', 'rt-btn' + (main ? ' rt-main' : ''), caption || t(key));
    b.type = 'button'; b.dataset.act = key; b.onclick = click; return b;
  }
  function showItem(parent, item) {
    var card = put(parent, 'div', 'rt-entry reply-item');
    put(card, 'div', 'gold', t(item.kind));
    put(card, 'div', 'rt-message', item.text);
    if (item.evidence) {
      put(card, 'div', 'gold', t('evidence'));
      put(card, 'div', 'rt-message', item.evidence);
    }
  }
  function problem(s) {
    if (/already a quest/.test(s)) return 'already';
    if (/already in/.test(s)) return 'exists';
    if (/inbox is full/.test(s)) return 'full';
    if (/unavailable|changed/.test(s)) return 'stale';
    if (/someone else/.test(s)) return 'other';
    if (/reply form/.test(s)) return 'invalid';
    return 'problem';
  }
  G.followUp = function (p, goal, left, right) {
    var info = p.reply, source = G.quest(info.id), wait, pending = false, gone = false;
    G.cleanup(function () { gone = true; });
    function back() { if (!pending) G.go('returns', info); }
    G.onKey(function (e) { if (e.key !== 'Escape') return false; back(); return true; });
    left.classList.add('scroll');
    if (!source) { G.go('queue'); return; }
    goal.rows = 3; goal.maxLength = 600;
    var review = put(put(left, 'label', 'port-field', t('result')), 'textarea');
    review.name = 'result'; review.maxLength = 600;
    put(left, 'div', 'gold', t('wait'));
    var row = put(left, 'div', 'reply-actions');
    var options = ['yes', 'no'].map(function (key) {
      return button(row, key, function () {
        wait = key === 'yes';
        options.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.act === key)); });
        edit();
      }, false, G.t('guided.' + key));
    });
    function edit() {
      right.replaceChildren();
      put(right, 'div', 'gold', t('parent'));
      put(right, 'div', 'rt-message', source.name);
      put(right, 'p', 'rt-empty', t('sendHelp'));
      var plan = button(right, 'plan', function () { run('propose'); }, true);
      plan.disabled = wait === undefined || !goal.value.trim() || !review.value.trim();
      button(right, 'back', back);
    }
    function run(action, expected) {
      if (pending) return;
      pending = true; left.inert = right.inert = true;
      function unlock() { pending = false; left.inert = right.inert = false; }
      G.api('/api/cmd', Object.assign({ cmd: 'decideReturn', action: action, expected: expected, wait: wait,
        goal: goal.value, review: review.value }, info)).then(function (v) {
        if (gone) return;
        unlock();
        if (!v.ok) { G.toast(t(problem(v.message)), true); edit(); return; }
        if (v.added) { G.go('queue', { id: v.added }); return; }
        left.inert = true;
        right.replaceChildren();
        put(right, 'div', 'h1', t('ready'));
        put(right, 'div', 'rt-message', v.goal);
        put(right, 'div', 'gold', t('result'));
        put(right, 'div', 'rt-message', v.review);
        put(right, 'p', 'rt-empty', wait ? t('linked', source) : t('free'));
        put(right, 'div', 'quiet', G.type(v.type) + ' · ' + t('limitGold', v));
        if (v.risky) put(right, 'div', 'warn', t('risk'));
        put(right, 'p', 'quiet', t('still'));
        button(right, 'create', function () { run('queue', v.expected); }, true);
        button(right, 'change', function () { left.inert = false; edit(); goal.focus(); });
        right.scrollTop = 0;
      }, function () { unlock(); G.toast(t('problem'), true); });
    }
    goal.oninput = review.oninput = edit;
    edit(); goal.focus();
  };

  G.scenes.returns = function (p) {
    var q = G.quest(p.id);
    if (!q) { G.go('queue'); return; }
    G.paintBackdrop('board');
    var head = G.win(12, 8, 1128, 68, 'rt rt-head');
    var left = G.win(12, 92, 446, 492, 'rt reply-pane');
    var right = G.win(474, 92, 666, 492, 'rt reply-pane');
    var serial = 0, busy = false, raw = '', goBack;
    G.cleanup(function () { serial++; });
    G.onKey(function (e) {
      if (e.key !== 'Escape') return false;
      if (!busy) goBack();
      return true;
    });
    function leave() { G.go('queue', { id: q.id }); }
    function reset(back) {
      serial++; goBack = back || leave;
      head.replaceChildren(); left.replaceChildren(); right.replaceChildren();
      put(head, 'div', 'h1', t('title'));
      put(head, 'div', 'rt-title', q.name);
      if (back) button(head, 'inbox', inbox);
      button(head, 'exit', leave, false, G.t('queue.title'));
    }
    function call(cmd, data, next) {
      if (busy) return;
      var mine = ++serial;
      function lock(value) {
        busy = value;
        [head, left, right].forEach(function (w) { w.inert = value; w.setAttribute('aria-busy', String(value)); });
      }
      lock(true);
      G.api('/api/cmd', Object.assign({ cmd: cmd, id: q.id }, data)).then(function (result) {
        if (serial !== mine) return;
        lock(false);
        if (result.ok) next(result);
        else G.toast(t(problem(result.message)), true);
      }, function () { if (serial === mine) { lock(false); G.toast(t('problem'), true); } });
    }
    function inbox() {
      reset();
      button(head, 'add', add, true);
      put(left, 'div', 'h1', t('inbox'));
      var list = put(left, 'div', 'rt-lines scroll port-files');
      put(right, 'div', 'h1', t('help'));
      put(right, 'div', 'rt-empty', t('reviewHelp'));
      put(right, 'div', 'quiet', t('limit'));
      call('listReturns', {}, function (data) {
        if (!data.reports.length) put(list, 'div', 'quiet', t('none'));
        data.reports.forEach(function (r) {
          var b = button(list, 'open', function () { open(r.key); }, false, r.author);
          put(b, 'div', 'quiet', r.received.slice(0, 10) + ' · ' + t('unseen', r));
        });
      });
    }
    function form() {
      reset(inbox);
      button(head, 'add', add, true);
      put(left, 'div', 'h1', t('form'));
      put(left, 'div', 'rt-empty', t('how'));
      put(left, 'div', 'quiet', t('hint'));
      call('replyForm', { token: p.token }, function (r) {
        delete r.ok;
        var request = (G.guided() ? t('askPlain') + '\n' : '') + t('instruction') + '\n\n' + JSON.stringify(r, null, 2);
        function reveal() {
          right.replaceChildren();
          var text = put(right, 'textarea', 'rt-lines port-text reply-template');
          text.readOnly = true; text.setAttribute('aria-label', t('form'));
          text.value = request;
          text.onclick = function () { text.select(); };
          button(right, 'copy', function () { text.focus(); text.select(); }, true);
        }
        if (!G.guided()) { reveal(); return; }
        put(right, 'div', 'h1', t('outline'));
        put(right, 'div', 'quiet', t('copyHint'));
        button(right, 'copyAsk', function () {
          function fallback() { reveal(); G.toast(t('fallback')); }
          if (!navigator.clipboard) { fallback(); return; }
          navigator.clipboard.writeText(request).then(function () { G.toast(t('done')); }, fallback);
        }, true);
        button(right, 'showAsk', reveal);
        put(right, 'div', 'rt-empty', G.t('guided.place'));
      });
    }
    function add() {
      reset(inbox);
      put(left, 'div', 'h1', t('add'));
      put(left, 'div', 'rt-empty', t('hint'));
      var label = put(left, 'label', 'port-field', t('import'));
      var file = put(label, 'input'); file.type = 'file'; file.accept = '.json,.txt';
      var field = put(right, 'label', 'gold', t('paste'));
      var box = put(right, 'textarea', 'rt-lines port-text reply-input');
      field.htmlFor = box.id = 'outside-reply';
      box.value = raw; box.spellcheck = false;
      var read = button(right, 'inspect', function () {
        raw = box.value;
        call('previewReturn', { raw: raw }, preview);
      }, true);
      var pasted = put(right, 'div', 'rt-empty', t('pasted'));
      var original = button(right, 'showOriginal', function () {
        pasted.hidden = original.hidden = true;
        editing = true; box.hidden = false; box.focus();
      });
      var editing = false;
      function update() {
        read.disabled = !box.value.trim() || box.value.length > 24000;
        var ready = !editing && G.guided() && !read.disabled && box.value.trim().startsWith('{') && box.value.trim().endsWith('}');
        box.hidden = ready; pasted.hidden = original.hidden = !ready;
      }
      box.oninput = function () { serial++; file.value = ''; raw = box.value; update(); };
      file.onchange = function () {
        var f = file.files[0], mine = ++serial;
        if (!f) return;
        editing = false; box.value = raw = ''; update();
        if (f.size > 24000) { G.toast(t('invalid'), true); return; }
        f.text().then(function (s) {
          if (serial !== mine) return;
          raw = box.value = s; update();
        }, function () { if (serial === mine) G.toast(t('invalid'), true); });
      };
      update(); box.focus();
    }
    function preview(data) {
      reset(add);
      put(left, 'div', 'h1', t('preview'));
      put(left, 'div', 'rt-empty', t('warning'));
      put(left, 'div', 'quiet', t('limit'));
      button(left, 'save', function () {
        call('receiveReturn', { key: data.key, raw: raw }, function () { raw = ''; open(data.key, 0); });
      }, true);
      button(left, 'cancel', add);
      put(right, 'div', 'gold', t('from', data));
      var items = put(right, 'div', 'rt-lines scroll');
      data.items.forEach(function (item) { showItem(items, item); });
    }
    function open(key, index) {
      call('openReturn', { key: key }, function (data) {
        var r = data.report;
        var first = r.decisions.findIndex(function (d) { return !d.outcome; });
        show(data, index === undefined ? Math.max(0, first) : index);
      });
    }
    function show(data, index) {
      reset(inbox);
      var r = data.report, item = r.items[index], d = r.decisions[index];
      put(left, 'div', 'gold', t('from', r));
      var list = put(left, 'div', 'rt-lines scroll port-files');
      r.items.forEach(function (it, i) {
        var decision = r.decisions[i];
        var b = button(list, 'item', function () { show(data, i); }, false, (i + 1) + ' · ' + t(it.kind));
        put(b, 'div', 'quiet', t(decision.outcome || (decision.check ? 'checked' : 'waiting')));
        b.setAttribute('aria-pressed', String(index === i));
        if (index === i) list.scrollTop = b.offsetTop - list.offsetTop;
      });
      button(left, 'remove', function () { confirm('removeAsk', 'delete', 'remove'); });
      var top = put(right, 'div', 'rt-row');
      put(top, 'div', 'gold', t('position', { n: index + 1, m: r.items.length }));
      if (r.items.length > 1) button(top, 'next', function () { show(data, (index + 1) % r.items.length); });
      var body = put(right, 'div', 'rt-lines scroll');
      showItem(body, item);
      if (d.check) {
        put(body, 'div', 'gold', t('by', { name: d.check.reviewer }));
        put(body, 'div', 'rt-message', d.check.note);
      }
      function decide(action, extra) {
        call('decideReturn', Object.assign({ key: r.key, revision: data.revision, index: index, action: action }, extra), function (v) {
          if (v.removed) inbox();
          else if (v.kind === 'quest') G.go('counter', { draft: v.draft, reply: { id: q.id, key: r.key, revision: data.revision, index: index } });
          else if (v.draft) G.go('portable', { id: q.id, note: v.draft });
          else open(r.key, index);
        });
      }
      function cancel() { show(data, index); }
      function confirm(key, yes, action) {
        goBack = cancel;
        right.replaceChildren();
        put(right, 'div', 'h1', t(key));
        button(right, 'cancel', cancel);
        button(right, yes, function () { decide(action); }, true);
      }
      function check() {
        goBack = cancel;
        right.replaceChildren();
        var fields = put(right, 'div', 'rt-lines scroll');
        showItem(fields, item);
        var name = put(put(fields, 'label', 'port-field', t('reviewer')), 'input');
        name.name = 'reviewer'; name.maxLength = 64;
        var note = put(put(fields, 'label', 'port-field', t('note')), 'textarea');
        note.name = 'checkNote'; note.maxLength = 600;
        var row = put(fields, 'label', 'queue-choice');
        var attest = put(row, 'input'); attest.type = 'checkbox'; attest.name = 'independent';
        put(row, 'span', '', t('confirm'));
        var actions = put(right, 'div', 'rt-row');
        button(actions, 'cancel', cancel);
        var ok = button(actions, 'record', function () {
          decide('check', { reviewer: name.value, note: note.value, independent: attest.checked });
        }, true);
        name.oninput = note.oninput = attest.onchange = function () {
          ok.disabled = !(attest.checked && name.value.trim() && note.value.trim());
        };
        ok.disabled = true; name.focus();
      }
      if (!data.current) put(right, 'div', 'warn', t('stale'));
      else if (d.outcome === 'kept') {
        put(right, 'div', 'quiet', t('limit'));
        button(right, item.kind === 'quest' ? 'draft' : 'share', function () { decide('draft'); }, true);
      } else if (!d.outcome) {
        put(right, 'div', 'h1', t(d.check ? 'keepAsk' : 'help'));
        put(right, 'div', 'quiet', t(d.check ? 'limit' : 'reviewHelp'));
        var actions = put(right, 'div', 'rt-row');
        button(actions, d.check ? 'keep' : 'check', d.check ? function () { decide('keep'); } : check, true);
        if (!d.check) button(actions, 'later', function () {
          goBack = cancel;
          right.replaceChildren();
          put(right, 'div', 'h1', t('askSecond'));
          put(right, 'div', 'quiet', t('giveCheck'));
          var text = put(right, 'textarea', 'rt-lines port-text second-copy');
          text.readOnly = true; text.setAttribute('aria-label', t('askSecond'));
          text.value = t('questionForCheck') + '\n\n' + t(item.kind) + '\n' + item.text +
            (item.evidence ? '\n\n' + t('evidence') + '\n' + item.evidence : '');
          text.onclick = function () { text.select(); };
          var bar = put(right, 'div', 'rt-row');
          button(bar, 'copy', function () { text.focus(); text.select(); });
          button(bar, 'returnCheck', check);
          button(right, 'askLater', inbox);
        });
      }
      if (!d.outcome) button(right, 'dismiss', function () { confirm('dropAsk', 'drop', 'dismiss'); });
    }
    if (p.token) form(); else if (p.key) open(p.key, p.index); else inbox();
  };
}());

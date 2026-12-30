// One invitation per visit. No default note selection, even for pinned notes.
(function () {
  var el = G.el;
  function t(key, vars) { return G.t('advisor.' + key, vars); }
  function add(box, tag, cls, text) {
    var e = el(tag, cls, text); box.appendChild(e); return e;
  }
  function button(box, key, fn, main) {
    var b = add(box, 'button', 'rt-btn' + (main ? ' rt-main' : ''), t(key));
    b.type = 'button'; b.dataset.act = key; b.onclick = fn;
    return b;
  }
  function amount(row, key, value) {
    var label = add(row, 'label', '', t(key));
    var field = add(label, 'input');
    field.type = 'number'; field.min = 0; field.step = 'any'; field.placeholder = '—';
    field.value = value; field.dataset.rate = key;
    return field;
  }
  G.invite = function (plan, ref, level, leave) {
    var head = G.win(12, 8, 1128, 68, 'rt rt-head');
    var left = G.win(12, 92, 540, 492, 'rt advisor');
    var right = G.win(568, 92, 572, 492, 'rt advisor');
    var closed = false, busy = false, hero, list, prompt, context, rates, priceIn, priceOut, limit, tokens, format;
    add(head, 'div', 'h1', t('invite'));
    var status = add(head, 'span', 'rt-title', t('loading'));
    status.setAttribute('aria-live', 'polite');
    var cancel = button(head, 'cancel', close);
    function finish(refresh) {
      closed = true;
      head.remove(); left.remove(); right.remove();
      leave(refresh);
    }
    function close() { if (!busy && !closed) finish(false); }
    function lock(on) {
      busy = on; cancel.disabled = on;
      left.inert = right.inert = on;
    }
    function choose(h) {
      if (hero && hero.id !== h.id) {
        context.querySelectorAll(':checked').forEach(function (e) { e.checked = false; e.onchange(); });
      }
      hero = h;
      list.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(h.id === b.dataset.hero)); });
      priceIn.value = h.priceIn; priceOut.value = h.priceOut;
      status.textContent = t('one', { who: h.name, level: G.levelName(level) });
    }
    function compose(data) {
      if (closed) return;
      if (!data.heroes.length) {
        status.textContent = t('offline');
        add(left, 'div', 'h1', t('empty'));
        add(left, 'div', '', t('setup'));
        add(right, 'div', 'gold', t('privacy'));
        add(right, 'div', '', t('alternative'));
        cancel.focus(); return;
      }
      add(left, 'div', 'h1', t('pick'));
      list = add(left, 'div', 'rt-lines scroll');
      data.heroes.forEach(function (h) {
        var b = button(list, 'pick', function () { choose(h); });
        b.dataset.hero = h.id; b.classList.add('advisor-hero');
        b.textContent = '';
        var c = G.hero(h.id);
        if (c) b.appendChild(G.portraitCanvas(c));
        var body = add(b, 'div');
        add(body, 'div', '', h.name + ' · ' + G.t('jobs.' + h.job) + ' · ' + t(h.job));
        add(body, 'div', 'quiet', h.destination + ' · ' + h.model);
      });
      var request = add(left, 'div', 'rt-row');
      add(request, 'div', 'gold', t('question'));
      format = add(request, 'select', 'sk-format');
      format.setAttribute('aria-label', G.t('sketch.format'));
      ['advice', 'diagram', 'mockup', 'guide'].forEach(function (k) {
        add(format, 'option', '', G.t('sketch.' + k)).value = k;
      });
      format.onchange = function () { tokens.value = format.value === 'advice' ? '256' : '512'; };
      prompt = add(left, 'textarea');
      prompt.maxLength = 1000; prompt.placeholder = t('example'); prompt.setAttribute('aria-label', t('question'));
      add(left, 'div', 'quiet', t('privacy'));
      var top = add(right, 'div', 'rt-row');
      add(top, 'div', 'h1', t('include'));
      var count = add(top, 'div', 'gold', t('shared', { n: 0 }));
      context = add(right, 'div', 'rt-lines scroll');
      var revised = new Set(plan.lines.map(function (l) { return l.replaces; }));
      plan.lines.slice().reverse().forEach(function (l) {
        if (revised.has(l.id) || ((l.sketch || l.guide) && l.kind === 'advice')) return;
        var label = add(context, 'label', 'advisor-note');
        var check = add(label, 'input'); check.type = 'checkbox'; check.value = l.id;
        check.onchange = function () { count.textContent = t('shared', { n: context.querySelectorAll(':checked').length }); };
        add(label, 'span', 'rt-message', (l.author ? l.author : G.t('table.' + l.kind)) + ' · ' + l.text);
      });
      if (!context.childElementCount) add(context, 'div', 'rt-empty', t('none'));
      add(right, 'div', 'quiet', t('price'));
      rates = add(right, 'div', 'rt-row advisor-rates');
      priceIn = amount(rates, 'input', '');
      priceOut = amount(rates, 'output', '');
      var last = plan.lines.slice().reverse().find(function (l) { return l.receipt; });
      limit = amount(rates, 'cap', last ? last.receipt.limit : '');
      var label = add(rates, 'label', '', t('tokens'));
      tokens = add(label, 'select');
      [128, 256, 512].forEach(function (n) { add(tokens, 'option', '', n).value = n; });
      tokens.value = '256';
      var bar = add(right, 'div', 'rt-row');
      add(bar, 'span', 'quiet', t('spent', { gold: data.spent }));
      button(bar, 'review', review, true);
      choose(data.heroes[0]); prompt.focus();
    }
    function review() {
      if (busy) return;
      if (!prompt.value.trim()) { prompt.focus(); return; }
      var missing = [priceIn, priceOut, limit].find(function (f) { return !f.value || !f.validity.valid; });
      if (missing) { missing.focus(); G.toast(t('missing'), true); return; }
      var shared = Array.from(context.querySelectorAll(':checked'), function (e) { return e.value; });
      lock(true);
      G.cmd('consultPreview', Object.assign({}, ref, { hero: hero.id, question: prompt.value,
        level: level, format: format.value, shared: shared, priceIn: +priceIn.value, priceOut: +priceOut.value,
        limit: +limit.value, tokens: +tokens.value })).then(function (q) {
        lock(false); if (closed) return;
        var composeLeft = Array.from(left.children), composeRight = Array.from(right.children);
        function back() {
          left.replaceChildren.apply(left, composeLeft);
          right.replaceChildren.apply(right, composeRight);
          status.textContent = t('one', { who: hero.name, level: G.levelName(level) });
          prompt.focus();
        }
        left.replaceChildren(); right.replaceChildren();
        status.textContent = t('confirm');
        add(left, 'div', 'h1', t('exact'));
        var text = add(left, 'div', 'rt-lines rt-voice rt-message scroll', q.prompt);
        text.tabIndex = 0;
        add(right, 'div', 'h1', q.recipient.name + ' · ' + G.t('jobs.' + q.recipient.job));
        add(right, 'div', 'gold', q.recipient.destination + ' · ' + q.recipient.model);
        var details = add(right, 'div', 'rt-lines scroll');
        if (q.format !== 'advice') add(details, 'div', 'gold', G.t('sketch.' + q.format) + ' · ' + G.t('sketch.proposal'));
        add(details, 'div', '', t('terms', q));
        add(details, 'div', 'advisor-reserve', t('reserve', q));
        add(details, 'div', '', t('bill'));
        add(details, 'div', 'quiet', t('privacy') + (q.recipient.local ? ' ' + t('proxy') : ''));
        var bar = add(right, 'div', 'rt-row');
        button(bar, 'back', back).focus();
        button(bar, 'send', function () {
          if (busy) return;
          lock(true); status.textContent = t('sending');
          G.cmd('consultSend', { ticket: q.ticket }).then(function (r) {
            if (closed) return;
            G.toast((r.answered ? '' : t('noReply') + ' ') + t(r.receipt.status, { gold: r.receipt.gold }), !r.answered);
            finish(true);
          }, function () { if (!closed) finish(true); });
        }, true);
      }, function () { lock(false); });
    }
    G.cleanup(function () { closed = true; });
    G.cmd('advisors', ref).then(compose, close);
    return close;
  };
}());

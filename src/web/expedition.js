// Tavern proposals stay in this screen until the player accepts the server's
// exact preview. No provider calls, command checks or automatic departures.
(function () {
  function t(k, vars) { return G.t('chain.' + k, vars); }
  function put(box, tag, cls, text) { var e = G.el(tag, cls, text); box.appendChild(e); return e; }
  function action(box, k, fn, cls, text) {
    var b = put(box, 'button', 'rt-btn ' + (cls || ''), text || t(k));
    b.type = 'button'; b.dataset.act = k; b.onclick = fn;
    return b;
  }
  function after(ids) { return ids.length ? t('kept', { ids: ids.join(', ') }) : t('first'); }
  function hero(id) {
    var h = G.hero(id);
    return h ? h.name + ' · ' + G.t('jobs.' + h.job) : t('later');
  }

  G.questChain = function (ref, close) {
    var head = G.win(12, 8, 1128, 68, 'rt rt-head chain-head');
    var left = G.win(12, 92, 432, 492, 'rt chain-left');
    var right = G.win(460, 92, 680, 492, 'rt chain-right');
    var panes = [head, left, right], alive = true, busy = false, steps, data, preview;
    var pos = 0, tab = 'details', cards, cost;
    G.cleanup(function () { alive = false; });
    function exit() {
      if (busy) return;
      alive = false;
      panes.forEach(function (p) { p.remove(); });
      close();
    }
    function send(cmd, body, done) {
      if (busy || !alive) return;
      busy = true;
      panes.forEach(function (p) { p.inert = true; });
      function unlock() {
        busy = false;
        panes.forEach(function (p) { p.inert = false; });
      }
      G.cmd(cmd, body).then(function (r) {
        unlock();
        if (alive) done(r);
      }, function () {
        unlock();
        if (!alive) return;
        if (!data) exit();
        else if (preview) edit();
      });
    }
    function rule(step) { return data.types.find(function (r) { return r.type === step.type; }); }
    function drawCards() {
      var top = cards.scrollTop;
      cards.replaceChildren();
      var gold = 0;
      steps.forEach(function (s, i) {
        var cap = rule(s).gold;
        gold += cap;
        var card = action(cards, 'step', function () {
          pos = i;
          drawCards(); detail();
          cards.children[pos].focus({ preventScroll: true });
        }, 'rt-plan chain-card', ' ');
        card.setAttribute('aria-pressed', String(pos === i));
        var who = G.hero(s.lead);
        if (who) card.appendChild(G.portraitCanvas(who));
        put(card, 'span', 'chain-name', (i + 1) + ' · ' + (s.title || t('title')));
        put(card, 'span', 'quiet', (who ? who.name : t('later')) + ' · ' + cap + ' G');
        put(card, 'span', 'chain-after', after(s.after));
      });
      cards.scrollTop = top;
      cost.textContent = t('total', { gold: gold });
    }
    function detail() {
      var step = steps[pos];
      right.replaceChildren();
      var nav = put(right, 'div', 'rt-row');
      ['details', 'needs', 'shared'].forEach(function (k, i) {
        var label = t(k) + (i ? ' · ' + (i === 1 ? step.after : step.pins).length : '');
        var b = action(nav, k, function () {
          tab = k; detail(); right.querySelector('[aria-pressed=true]').focus();
        }, '', label);
        b.setAttribute('aria-pressed', String(k === tab));
      });
      var body = put(right, 'div', 'rt-lines scroll chain-fields');
      function field(box, key, tag, label) {
        var e = put(put(box, 'label', '', t(label || key)), tag);
        e.name = key;
        return e;
      }
      function text(key, size, label) {
        var e = field(body, key, key === 'title' ? 'input' : 'textarea', label);
        e.value = step[key]; e.maxLength = size;
        e.oninput = function () { step[key] = e.value; if (key === 'title') drawCards(); };
      }
      function select(box, key, ids, name) {
        var e = field(box, key, 'select');
        ids.forEach(function (id) { e.add(new Option(name(id), id)); });
        e.value = step[key];
        e.onchange = function () {
          step[key] = e.value;
          if (key === 'type') {
            if (rule(step).leads.indexOf(step.lead) < 0) step.lead = '';
            detail(); right.querySelector('[name=type]').focus();
          }
          drawCards();
        };
      }
      if (tab === 'details') {
        text('title', 60);
        var row = put(body, 'div', 'rt-row');
        select(row, 'type', data.types.map(function (r) { return r.type; }), function (id) { return G.type(rule({ type: id }).label); });
        select(row, 'lead', [''].concat(rule(step).leads), hero);
        put(body, 'div', 'quiet', t('limits'));
        text('goal', 600);
        text('review', 300, 'check');
        return;
      }
      var link = tab === 'needs', key = link ? 'after' : 'pins';
      put(body, 'div', 'rt-empty', t(link ? 'waiting' : 'share'));
      var choices = link ? steps.slice(0, pos).map(function (s) { return s.title; }) : data.pins;
      if (!choices.length) put(body, 'div', 'gold', t('first'));
      choices.forEach(function (value, i) {
        var l = put(body, 'label', 'chain-option');
        var c = put(l, 'input'); c.type = 'checkbox'; c.name = key;
        c.checked = step[key].indexOf(i + 1) >= 0;
        put(l, 'span', 'rt-message', (i + 1) + ' · ' + value);
        c.onchange = function () {
          step[key] = Array.from(body.querySelectorAll('input')).flatMap(function (x, n) { return x.checked ? [n + 1] : []; });
          nav.querySelector('[aria-pressed=true]').textContent = t(tab) + ' · ' + step[key].length;
          drawCards();
        };
      });
    }
    function add() {
      steps.push({ title: '', type: 'build', goal: '', lead: '', review: '', after: [steps.length], pins: [] });
      pos = steps.length - 1; tab = 'details'; edit();
      right.querySelector('input').focus();
    }
    function remove() {
      // Preserve the route through a removed step, including both arms of a join.
      var prior = steps.splice(pos, 1)[0].after;
      steps.forEach(function (s) {
        s.after = Array.from(new Set(s.after.flatMap(function (n) {
          return n === pos + 1 ? prior : [n > pos + 1 ? n - 1 : n];
        }))).sort(function (a, b) { return a - b; });
      });
      pos = Math.min(pos, steps.length - 1); edit();
    }
    function edit() {
      preview = null;
      head.replaceChildren(); left.replaceChildren();
      put(head, 'div', 'h1', t('plan'));
      put(head, 'div', 'rt-title', t('local'));
      action(head, 'back', exit);
      action(head, 'preview', function () {
        send('reviewQuests', Object.assign({}, ref, { steps: steps }), review);
      }, 'rt-main');
      cost = put(left, 'div', 'gold');
      cards = put(left, 'div', 'rt-lines scroll');
      put(left, 'div', 'quiet', t('links'));
      var bar = put(left, 'div', 'rt-row');
      action(bar, 'add', add).disabled = steps.length >= 8;
      action(bar, 'remove', remove).disabled = steps.length <= 2;
      drawCards(); detail();
      cards.children[pos].focus({ preventScroll: true });
      cards.children[pos].scrollIntoView({ block: 'nearest' });
    }
    function queue(ids) { G.go('queue', { id: ids[0] }); }
    function review(result) {
      preview = result;
      head.replaceChildren();
      put(head, 'div', 'h1', t('final'));
      put(head, 'div', 'rt-title', t('queue'));
      action(head, 'edit', edit);
      action(head, 'approve', function () {
        send('approveChain', { ticket: result.ticket, confirm: true }, function (r) { queue(r.ids); });
      }, 'rt-main');
      left.replaceChildren(cost);
      put(left, 'div', 'rt-empty', t('notice'));
      cards = put(left, 'div', 'rt-lines scroll');
      function show(i) {
        pos = i;
        var r = result.rows[i];
        Array.from(cards.children).forEach(function (b, n) { b.setAttribute('aria-pressed', String(n === i)); });
        right.replaceChildren();
        var view = put(right, 'div', 'rt-lines scroll chain-preview');
        put(view, 'div', 'gold', t('stage', { step: i + 1, count: steps.length }) + ' · ' + G.type(rule(r).label) + ' · ' + r.gold + ' G');
        put(view, 'div', 'h1', r.title);
        put(view, 'div', '', r.lead ? r.leadName + ' · ' + G.t('jobs.' + r.job) + ' · ' + r.adapter : t('later'));
        put(view, 'div', 'chain-after', after(r.requires));
        if (r.risks.length) put(view, 'div', 'warn', t('risk') + ' · ' + r.risks.map(window.tEngine).join(' / '));
        put(view, 'div', 'queue-label', t('check'));
        put(view, 'div', 'rt-message', r.review);
        put(view, 'div', 'queue-label', t('goal') + ' · ' + t('shared'));
        put(view, 'div', 'rt-message', r.request);
      }
      result.rows.forEach(function (r, i) {
        var b = action(cards, 'inspect', function () { show(i); }, 'rt-plan', r.id + ' · ' + r.title);
        put(b, 'span', r.risks.length ? 'warn' : 'quiet', (r.leadName || t('later')) + ' · ' + r.gold + ' G' + (r.risks.length ? ' · ' + t('risk') : ''));
      });
      show(0); cards.firstChild.focus();
    }
    send('proposeQuests', ref, function (r) {
      if (r.existing.length) {
        put(head, 'div', 'rt-title', t('existing'));
        left.remove(); right.remove();
        action(head, 'back', exit).focus();
        action(head, 'open', function () { queue(r.existing); }, 'rt-main');
        return;
      }
      data = r; steps = r.steps; edit();
    });
    return function (e) {
      if (e.key !== 'Escape') return false;
      if (!busy) { if (preview) edit(); else exit(); }
      return true;
    };
  };
}());

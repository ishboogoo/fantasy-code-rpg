// The table starts offline. A pin is an intention,
// never a verdict, a tool invocation or a change to project lore.
(function () {
  var el = G.el, jobs = ['bard', 'mage', 'thief', 'cleric', 'fighter'];
  var levels = ['beginner', 'apprentice', 'adventurer', 'veteran', 'hardcore'];
  var topics = ['people', 'choice', 'failure', 'scope', 'next'];
  function t(key, vars) { return G.t('table.' + key, vars); }
  function button(box, key, fn, cls, text) {
    var b = el('button', 'rt-btn ' + (cls || ''), text || t(key));
    b.type = 'button'; b.dataset.act = key;
    b.addEventListener('click', fn);
    box.appendChild(b);
    return b;
  }
  function field(tag, label) {
    var e = el(tag); e.setAttribute('aria-label', t(label)); return e;
  }
  function options(keys, value, label, name, change) {
    var s = field('select', label);
    keys.forEach(function (k) { var o = el('option', '', name(k)); o.value = k; s.appendChild(o); });
    s.value = value;
    s.onchange = function () { change(s.value); };
    return s;
  }
  function row(parent, cls) { var d = el('div', cls || 'rt-row'); parent.appendChild(d); return d; }
  function face(i) {
    var portrait = G.portraitCanvas({ id: 'companion-' + jobs[i], name: t('seats')[i], tier: 2,
      job: jobs[i], status: [], adapter: 'mock',
      look: { race: ['elf', 'human', 'human', 'fae', 'dwarf'][i], build: i % 2 ? 'masculine' : 'feminine' } });
    // The tokens on the plan belong to the five advisers in the painting.
    var sheet = G.artImage('council');
    function paint() {
      if (!sheet.naturalWidth) return;
      var c = portrait.getContext('2d');
      c.clearRect(0, 0, portrait.width, portrait.height);
      c.drawImage(sheet, [8,218,440,665,891][i], [47,48,49,49,58][i], 185, 185,
        0, 0, portrait.width, portrait.height);
    }
    if (sheet.complete) paint();
    else {
      sheet.addEventListener('load', paint, { once: true });
      G.cleanup(function () { sheet.removeEventListener('load', paint); });
    }
    return portrait;
  }

  G.scenes.table = function (params) {
    G.paintBackdrop('tavern');
    var head = G.win(12, 8, 1128, 68, 'rt rt-head');
    var left = G.win(12, 92, 540, 492, 'rt rt-left');
    var right = G.win(568, 92, 572, 492, 'rt rt-right');
    var source = params.from === 'queue' && G.quest(params.id);
    var scope = params.plan ? params.plan.scope : G.state.practice && !source ? 'personal' : 'guild';
    var book, plan, pending = false, alive = true, pins = false, seat = 0, offset = 0;
    var level = G.state.knowledge || 'adventurer', kind = 'note', editing = null;
    var drafts = {}, input, requested = params.request || '', naming = '', invitation;
    // These are local question cards, separate from the paid invitation flow.
    var guest = null, guests = G.state.party.filter(function (c) {
      return c.adapter === 'mock' && c.specialty && (G.state.practiceSpecialists || []).some(function (p) {
        return p.id === c.id && p.job === c.job && p.specialty === c.specialty;
      });
    });
    var editor;
    G.cleanup(function () { alive = false; });
    function back() {
      if (source) { G.go('queue', { id: source.id }); return; }
      if (params.from === 'counter') G.go('counter', { draft: requested, plan: params.plan });
      else G.go('tavern');
    }
    function ref() { return { scope: scope, id: plan.id, revision: plan.revision }; }
    function saveInput() { if (plan && input) drafts[plan.id] = input.value; }
    function act(action, data, done) {
      if (pending) return;
      pending = true;
      head.setAttribute('aria-busy', 'true');
      G.sceneEl.querySelectorAll('.rt button,.rt select,.rt textarea,.rt input').forEach(function (e) { e.disabled = true; });
      var args = Object.assign({ scope: scope }, plan ? ref() : {}, data || {}, { action: action });
      function unlock() {
        pending = false; head.removeAttribute('aria-busy');
        if (alive) G.sceneEl.querySelectorAll('.rt :disabled').forEach(function (e) { e.disabled = false; });
      }
      G.cmd('notebook', args).then(function (r) {
        unlock();
        if (!alive) return;
        if (r.book) book = r.book;
        done(r);
      }, function () {
        unlock();
        if (alive && !book) {
          left.textContent = t('fix');
          button(left, 'refresh', function () { load(); });
        }
      });
    }
    function load(id) {
      saveInput();
      act('read', {}, function () {
        var target = book.plans.find(function (p) { return p.id === id; });
        if (target) open(target);
        else shelf();
      });
    }
    function header() {
      head.replaceChildren(el('div', 'h1', t('open')));
      if (plan) {
        button(head, 'close', shelf);
        head.appendChild(el('div', 'rt-title', plan.title));
        head.appendChild(el('span', 'quiet', t('revision', { n: plan.revision })));
        ['diagram', 'mockup', 'guide'].forEach(function (k) {
          button(head, k, function () { draw(k); }, '', '+ ' + G.t('sketch.' + k));
        });
      } else head.appendChild(el('div', 'rt-title', t('free')));
      button(head, 'refresh', function () { load(plan && plan.id); });
      button(head, 'stay', back, '', G.t(source ? 'queue.title' : params.from === 'counter' ? 'counter' : 'tavern'));
    }
    function shelf() {
      saveInput(); plan = null; input = null; editing = null;
      left.classList.remove('rt-sharing');
      header(); left.replaceChildren(); right.replaceChildren();
      var portraits = row(left, 'rt-seats');
      jobs.forEach(function (_, i) { portraits.appendChild(face(i)); });
      left.appendChild(el('div', 'h1', t('empty')));
      left.appendChild(el('div', 'quiet', t('intro')));
      var label = el('label', 'gold', t('title')), name = field('input', 'title');
      var related = source && scope === 'guild' ? source : null;
      name.maxLength = 100; name.value = naming || (related ? related.name.slice(0, 100) : '');
      name.oninput = function () { naming = name.value; };
      label.appendChild(name); left.appendChild(label);
      function create(sample) {
        if (!sample && !name.value.trim()) { name.focus(); return; }
        act('create', { title: sample ? t('guest') : name.value, workshop: sample, quest: !sample && related ? related.id : undefined }, function () {
          if (!sample) naming = '';
          var p = book.plans[0];
          if (sample) drafts[p.id] = t('starter');
          else if (requested && !params.plan) drafts[p.id] = requested;
          open(p);
        });
      }
      name.onkeydown = function (e) { if (e.key === 'Enter' && !e.isComposing) create(false); };
      var actions = row(left);
      button(actions, 'create', function () { create(false); }, 'rt-main');
      button(actions, 'sample', function () { create(true); });
      button(left, 'skip', function () { G.go('counter', { draft: requested, plan: params.plan }); }, 'rt-link');
      var bar = row(right);
      bar.appendChild(el('div', 'h1', t('plans')));
      bar.appendChild(options(['guild', 'personal'], scope, 'scope', t, function (next) {
        scope = next; naming = ''; book = null; right.replaceChildren(); load();
      }));
      right.appendChild(el('div', 'quiet', t(scope === 'personal' ? 'own' : 'folder')));
      var list = row(right, 'rt-lines scroll');
      var plans = book.plans.slice();
      if (related) plans.sort(function (a, b) { return Number(b.quest === related.id) - Number(a.quest === related.id); });
      plans.forEach(function (p) {
        var pick = button(list, 'resume', function () { open(p); }, 'rt-plan', p.title);
        pick.dataset.plan = p.id;
        pick.appendChild(el('span', 'quiet', (p.quest ? p.quest + ' · ' : '') + t('revision', { n: p.revision }) + ' · ' + t('pinned', { n: p.lines.filter(function (l) { return l.pinned; }).length })));
      });
      if (!book.plans.length) list.append(G.illustration('tavern'), el('div', 'rt-empty', t('nothing')));
      name.focus();
    }
    function open(p) {
      plan = p; pins = false; editing = null; input = null; guest = null;
      seat = p.lines.length ? Math.max(0, jobs.indexOf(p.lines[p.lines.length - 1].job)) : 0;
      offset = 0; kind = 'note'; render();
    }
    function update(action, data) {
      saveInput();
      act(action, data, function () {
        if (action === 'forget') { delete drafts[plan.id]; input = null; shelf(); return; }
        plan = book.plans[0];
        if (action === 'replace' || action === 'add') {
          if (!data.keepDraft) { drafts[plan.id] = ''; editing = null; kind = 'note'; }
          pins = false; offset = guest ? offset + 1 : 0;
        }
        render();
      });
    }
    function render() { header(); conversation(); notes(); }
    function conversation() {
      left.replaceChildren();
      var chairs = row(left, 'rt-seats');
      chairs.setAttribute('aria-label', t('hint'));
      jobs.forEach(function (job, i) {
        var b = button(chairs, job, function () {
          saveInput(); seat = i; offset = 0; guest = null; conversation();
          left.querySelector('[data-act="' + job + '"]').focus();
        }, 'rt-seat', G.t('jobs.' + job));
        b.prepend(guest && seat === i ? G.portraitCanvas(guest) : face(i)); b.title = t('skills')[i];
        b.setAttribute('aria-pressed', String(seat === i));
      });
      var top = row(left);
      var host = t('from', { who: t('seats')[seat], job: t('skills')[seat] });
      if (!guests.length) top.appendChild(el('span', 'gold', host));
      else {
        var picker = el('select', 'practice-voice');
        picker.setAttribute('aria-label', G.t('specialty.voice'));
        picker.appendChild(new Option(host, ''));
        guests.forEach(function (c) {
          picker.appendChild(new Option(c.name + ' · ' + G.t('specialty.' + c.specialty + '.role'), c.id));
        });
        picker.value = guest ? guest.id : '';
        picker.onchange = function () {
          saveInput();
          guest = guests.find(function (c) { return c.id === picker.value; });
          if (guest) seat = jobs.indexOf(guest.job);
          offset = 0; conversation(); left.querySelector('.practice-voice').focus();
        };
        top.appendChild(picker);
      }
      top.appendChild(options(levels, level, 'detail', G.levelName, function (v) {
        saveInput(); level = v; conversation(); left.querySelector('.rt-row select:last-child').focus();
      }));
      var last = plan.lines[plan.lines.length - 1];
      var n = last ? Math.max(0, topics.indexOf(last.topic)) : 0;
      if (last && last.job === jobs[seat] && last.asked === n) n++;
      var asked = plan.workshop && offset === 0 && (!last || last.job !== jobs[seat] || last.asked !== 5)
        ? 5 : (n + offset) % topics.length;
      var question = asked === 5 ? t('workshop')[seat] : t(jobs[seat])[asked];
      var suggestion;
      if (guest) {
        var prompts = G.t('specialty.' + guest.specialty + '.prompts');
        var pair = prompts[offset % prompts.length];
        question = guest.name + ' · ' + pair[0];
        suggestion = pair[1];
        asked = undefined; // No matching question in the default chair's list.
      }
      var voice = row(left, 'rt-voice scroll');
      voice.setAttribute('aria-live', 'polite');
      if (last) voice.appendChild(el('div', 'rt-follow', t('follow', { text: last.text })));
      voice.appendChild(el('div', 'rt-question', question));
      voice.appendChild(el('div', 'quiet', t('depth')[levels.indexOf(level)]));
      var ask = row(left);
      button(ask, 'ask', function () { saveInput(); offset++; conversation(); left.querySelector('[data-act=ask]').focus(); }, 'rt-link');
      if (!editing) button(ask, 'tryIdea', function () {
        if (input.value.trim()) { G.toast(t('over'), true); return; }
        var key = plan.workshop ? (offset % 2 ? 'instead' : 'example') : 'suggestion';
        drafts[plan.id] = guest ? suggestion : t(key)[seat];
        kind = guest || seat === 3 ? 'check' : 'option';
        conversation(); input.focus(); input.select();
      }, 'rt-link');
      button(ask, 'saveQuestion', function () { update('add', { text: question, kind: 'question', job: jobs[seat], keepDraft: true }); }, 'rt-link');
      input = field('textarea', 'reply');
      input.maxLength = 1000; input.rows = 2; input.value = drafts[plan.id] || '';
      input.placeholder = t(kind === 'advice' ? 'typeTip' : 'reply');
      left.appendChild(input);
      var send = row(left);
      send.appendChild(options(['note', 'decision', 'option', 'question', 'check', 'advice'], kind, 'kind', t, function (k) {
        kind = k; input.placeholder = t(kind === 'advice' ? 'typeTip' : 'reply');
      }));
      function add() {
        if (!input.value.trim()) { input.focus(); return; }
        update(editing ? 'replace' : 'add', { text: input.value, job: jobs[seat], kind: kind, line: editing, asked: asked });
      }
      if (editing) button(send, 'stay', function () { editing = null; drafts[plan.id] = ''; kind = 'note'; conversation(); });
      button(send, editing ? 'replace' : 'add', add, 'rt-main');
      input.onkeydown = function (e) { if (e.key === 'Enter' && e.ctrlKey && !e.isComposing) add(); };
    }
    function manage(remove) {
      right.replaceChildren();
      right.appendChild(el('div', 'h1', remove ? t('sure') : t('title')));
      var name = field('input', 'title');
      if (remove) right.appendChild(el('div', 'quiet', plan.title));
      else { name.maxLength = 100; name.value = plan.title; right.appendChild(name); name.focus(); }
      var actions = row(right);
      button(actions, 'stay', notes);
      if (remove) button(actions, 'deleted', function () { update('forget', {}); });
      else button(actions, 'save', function () { if (name.value.trim()) update('rename', { title: name.value }); });
    }
    function preview() {
      act('draft', {}, function (r) {
        left.classList.add('rt-sharing');
        right.replaceChildren(el('div', 'h1', t('draft')), el('div', 'quiet', t('offer')));
        var brief = field('textarea', 'draft');
        brief.className = 'rt-lines'; brief.readOnly = true; brief.value = r.draft;
        right.appendChild(brief);
        button(right, 'copy', function () { brief.focus(); brief.select(); }, 'rt-link');
        button(right, 'exchange', function () {
          if (input.value.trim() || editing) { G.toast(t('over'), true); return; }
          kind = 'advice'; pins = false; conversation(); notes(); input.focus();
        });
        var actions = row(right);
        button(actions, 'stay', notes);
        button(actions, 'chain', function () {
          saveInput();
          var panels = [head, left, right];
          panels.forEach(function (p) { p.style.display = 'none'; });
          editor = G.questChain(ref(), function () {
            editor = null;
            if (!alive) return;
            panels.forEach(function (p) { p.style.display = ''; });
            right.querySelector('[data-act=chain]').focus();
          });
        }, '', G.t('chain.propose'));
        button(actions, 'counter', function () { G.go('counter', { draft: r.draft, plan: ref() }); }, 'rt-main');
      });
    }
    function draw(type, entry, copy) {
      if (pending || editing) { G.toast(t('over'), true); return; }
      saveInput();
      var panels = [head, left, right], trigger = document.activeElement;
      panels.forEach(function (p) { p.style.display = 'none'; });
      var openEditor = type === 'guide' ? G.guideEditor : G.sketchEditor;
      editor = openEditor(type, entry, copy, plan.workshop, ref(), function (result) {
        editor = null;
        if (!alive) return;
        panels.forEach(function (p) { p.style.display = ''; });
        if (!result) { if (trigger) trigger.focus(); return; }
        book = result.book; plan = book.plans[0]; pins = false; render();
        right.querySelector(type === 'guide' ? '[data-act=openGuide]' : '[data-act=openSketch]').focus();
      });
    }
    function notes() {
      left.classList.toggle('rt-sharing', pins);
      right.replaceChildren();
      var count = plan.lines.filter(function (l) { return l.pinned; }).length;
      var top = row(right);
      button(top, 'all', function () { pins = false; notes(); }).setAttribute('aria-pressed', String(!pins));
      button(top, 'pinned', function () { pins = true; notes(); }, '', t('pinned', { n: count })).setAttribute('aria-pressed', String(pins));
      button(top, 'rename', function () { manage(false); }, 'rt-link');
      button(top, 'forget', function () { manage(true); }, 'rt-link');
      var list = row(right, 'rt-lines scroll');
      var revised = new Set(plan.lines.map(function (l) { return l.replaces; }));
      plan.lines.slice().reverse().forEach(function (l) {
        if (pins && !l.pinned) return;
        var old = revised.has(l.id);
        var box = row(list, 'rt-entry' + (l.pinned ? ' pinned' : '') + (old ? ' earlier' : ''));
        var meta = row(box);
        var who = l.author ? 'AI · ' + l.author : t('seats')[jobs.indexOf(l.job)];
        var type = l.guide ? 'guide' : l.sketch && l.sketch.kind;
        var label = type ? G.t('sketch.' + type) + (l.author ? ' · ' + who : '') :
          l.receipt ? G.t('advisor.question') : t(l.kind) + ' · ' + who;
        meta.appendChild(el('span', 'gold', (old ? t('old') + ' · ' : '') + label));
        if (type) {
          var copy = old || l.kind === 'advice';
          button(meta, l.guide ? 'openGuide' : 'openSketch', function () { draw(type, l, copy); }, 'rt-main',
            G.t(copy ? 'sketch.inspect' : l.guide ? 'guide.open' : 'sketch.edit'));
          if (!copy) button(meta, l.pinned ? 'unpin' : 'pin', function () { update('pin', { line: l.id, pinned: !l.pinned }); });
          box.appendChild(el('div', 'rt-message', (l.guide || l.sketch).title));
          box.appendChild(el('div', 'quiet', l.guide ? G.t('guide.progress', { n: l.completed || 0, m: l.guide.steps.length })
            : G.t('sketch.count', { n: l.sketch.items.length, m: l.sketch.arrows.length })));
          return;
        }
        if (!old) {
          button(meta, 'edit', function () {
            if (input.value.trim() || editing) { G.toast(t('over'), true); return; }
            editing = l.id; drafts[plan.id] = l.text; kind = l.kind;
            seat = jobs.indexOf(l.job); guest = null; offset = 0; conversation(); input.focus();
          }, 'rt-link');
          button(meta, l.pinned ? 'unpin' : 'pin', function () { update('pin', { line: l.id, pinned: !l.pinned }); });
        }
        if (!pins && l.asked !== undefined && l.kind !== 'advice')
          box.appendChild(el('div', 'quiet', l.asked === 5 ? t('workshop')[jobs.indexOf(l.job)] : t(l.job)[l.asked]));
        box.appendChild(el('div', 'rt-message', l.text));
        if (l.receipt) {
          var r = l.receipt;
          box.appendChild(el('div', 'quiet', r.recipient + ' · ' + r.model + ' · ' +
            G.t('advisor.' + r.status, { gold: r.gold }) + ' · ' + G.t('advisor.shared', { n: r.shared.length })));
        }
      });
      if (!list.childElementCount) list.appendChild(el('div', 'rt-empty', t('noPins')));
      var bottom = row(right);
      if (G.state.practice) bottom.appendChild(el('span', 'quiet', t('free')));
      else button(bottom, 'invite', function () {
        if (editing) { G.toast(t('over'), true); return; }
        saveInput();
        var panels = [head, left, right];
        panels.forEach(function (p) { p.style.display = 'none'; });
        invitation = G.invite(plan, ref(), level, function (refresh) {
          invitation = null;
          if (!alive) return;
          panels.forEach(function (p) { p.style.display = ''; });
          if (refresh) load(plan.id);
          else bottom.querySelector('[data-act=invite]').focus();
        });
      }, '', G.t('advisor.invite'));
      if (count) button(bottom, 'preview', preview, 'rt-main');
    }
    G.onKey(function (e) {
      if (editor) return editor(e);
      if (e.key !== 'Escape') return false;
      if (invitation) { invitation(); return true; }
      if (pending) return true;
      if (plan) shelf(); else back();
      return true;
    });
    load(params.plan && params.plan.id);
  };
}());

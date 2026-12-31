// Quest Queue → Chronicle. Nothing here installs a client, contacts a hero
// or opens a folder. The player can inspect every byte before saving a copy.
(function () {
  var t = function (key, vars) { return G.t('portable.' + key, vars); };
  function put(parent, tag, cls, text) {
    var e = G.el(tag, cls, text); parent.appendChild(e); return e;
  }
  function button(parent, key, action, main, text) {
    var b = put(parent, 'button', 'rt-btn' + (main ? ' rt-main' : ''), text || t(key));
    b.type = 'button'; b.dataset.act = key; b.onclick = action; return b;
  }
  function readonly(parent, text, name, cls) {
    var e = put(parent, 'textarea', cls || 'rt-lines port-text');
    e.readOnly = true; e.value = text; e.setAttribute('aria-label', name);
    e.onclick = function () { e.select(); };
    return e;
  }

  // Use the same file nodes and edges as the exported Canvas. Keep text in
  // ordinary accessible elements and arrows in a non-interactive layer.
  function route(panel, result) {
    var packet = JSON.parse(result.files['Handoff.json']);
    var map = JSON.parse(result.files['Route.canvas']);
    panel.replaceChildren();
    var head = put(panel, 'div', 'rt-row');
    put(head, 'div', 'h1', t('route'));
    put(head, 'div', 'quiet', t('history'));
    var area = put(panel, 'div', 'port-map scroll');
    area.tabIndex = 0; area.setAttribute('aria-label', t('route'));
    var board = put(area, 'div', 'port-board');
    var rows = {}, maxRow = 1, maxCol = 0, points = {};
    map.nodes.forEach(function (n) {
      var col = n.x / 440;
      rows[col] = (rows[col] || 0) + 1;
      maxRow = Math.max(maxRow, rows[col]);
      maxCol = Math.max(maxCol, col);
    });
    var width = maxCol ? 166 : 288, gap = 44, h = 108;
    var bw = (maxCol + 1) * (width + gap) - gap, bh = Math.max(244, maxRow * (h + 24));
    board.style.width = bw + 'px'; board.style.height = bh + 'px';
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', bw); svg.setAttribute('height', bh);
    svg.setAttribute('aria-hidden', 'true'); board.appendChild(svg);
    map.nodes.forEach(function (n, i) {
      var c = packet.cards[i], col = n.x / 440;
      var x = col * (width + gap), y = (n.y / 400 + 0.5) * bh / rows[col] - h / 2;
      points[n.id] = { x: x, y: y + h / 2 };
      var box = put(board, 'div', 'port-node' + (i ? '' : ' port-focus'));
      box.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + width + 'px;height:' + h + 'px';
      put(box, 'div', 'gold', c.id + ' · ' + (c.state === 'inspect' ? t('none') : G.t('queue.' + c.state)));
      put(box, 'div', 'port-title', c.title || t('conditions', { n: c.goals.length }));
      var assigned = Array.from(new Set(c.goals.map(function (k) { return k.owner; }).filter(Boolean)));
      put(box, 'div', 'quiet', assigned.join(', ') || G.t('chain.later'));
    });
    map.edges.forEach(function (edge) {
      var a = points[edge.fromNode], b = points[edge.toNode];
      var path = document.createElementNS(svg.namespaceURI, 'path'), mid = a.x + width + gap / 2;
      path.setAttribute('d', 'M' + (a.x + width) + ' ' + a.y + ' H' + mid + ' V' + b.y +
        ' H' + (b.x - 3) + ' m-7 -6 l7 6 -7 6');
      path.setAttribute('fill', 'none'); path.setAttribute('stroke', '#92e5cc');
      path.setAttribute('stroke-width', '2'); svg.appendChild(path);
    });
    area.scrollLeft = area.scrollWidth;
    put(panel, 'div', 'quiet', t(map.edges.length ? 'graphHint' : packet.cards[0].inputs.length ? 'single' : 'noInput'));
    put(panel, 'div', 'gold', t('next'));
    put(panel, 'div', 'rt-empty', packet.next);
  }

  G.scenes.portable = function (params) {
    G.paintBackdrop('board');
    var q = G.quest(params.id);
    if (!q) { G.go('queue'); return; }
    var head = G.win(12, 8, 1128, 68, 'rt rt-head port-head');
    var left = G.win(12, 92, 446, 492, 'rt port-left');
    var right = G.win(474, 92, 666, 492, 'rt port-right');
    var share = { lines: [], note: params.note || '' }, mode = 'choose', serial = 0, saving = false;
    G.cleanup(function () { serial++; });
    function leave() { G.go('queue', { id: q.id }); }
    // Plain-language route. Ask once per choice and keep the same file
    // preview and server-side confirmation as the full controls.
    var guided = G.guided(), step = 0;
    var questions = q.hasInputs ? ['details', 'inputs', 'request'] : ['details', 'request'];
    function easy(k, vars) { return G.t('guided.' + k, vars); }
    function summary(parent, fields) {
      put(parent, 'div', 'gold', easy('included'));
      put(parent, 'div', 'rt-empty', easy('basics'));
      put(parent, 'div', 'gold', easy('extras'));
      var list = put(parent, 'div', 'rt-lines scroll');
      ['details', 'inputs', 'request'].forEach(function (key) {
        if (fields[key]) put(list, 'div', 'reply-choice', '✓ ' + t(key));
      });
      if (fields.lines.length) put(list, 'div', 'reply-choice', '✓ ' + easy('lines'));
      if (fields.recipient) put(list, 'div', 'rt-message', fields.recipient);
      if (fields.note) put(list, 'div', 'rt-message', fields.note);
      if (!list.children.length) put(list, 'div', 'quiet', easy('empty'));
      put(parent, 'div', 'quiet', easy('privacy'));
    }
    function guide() {
      ++serial;
      mode = 'guide'; header('title');
      left.replaceChildren(); left.inert = false;
      right.replaceChildren();
      var key = questions[step];
      var bar = put(right, 'div', 'rt-row');
      put(bar, 'div', 'gold', key ? easy('step', { n: step + 1, m: questions.length }) : easy('note'));
      if (step) button(bar, 'previous', function () { step--; guide(); }, false, easy('back'));
      if (key) {
        put(right, 'div', 'h1 reply-prompt', easy(key));
        var actions = put(right, 'div', 'reply-actions');
        ['yes', 'no'].forEach(function (choice) {
          button(actions, choice, function () {
            share[key] = choice === 'yes';
            if (key === 'request') share.lines = [];
            step++; guide();
          }, false, easy(choice));
        });
        if (key === 'request') button(right, 'lines', excerpts, false, easy('some'));
        put(right, 'div', 'rt-empty', easy('explain'));
      } else {
        put(right, 'div', 'quiet', easy('skip'));
        ['recipient', 'note'].forEach(function (field) {
          var row = put(right, 'label', 'port-field', t(field));
          var input = put(row, field === 'note' ? 'textarea' : 'input');
          input.name = field; input.maxLength = field === 'note' ? 600 : 80;
          input.value = share[field] || '';
          input.oninput = function () { share[field] = input.value; };
        });
        button(right, 'review', function () {
          var mine = ++serial;
          right.inert = true;
          G.api('/api/cmd', { cmd: 'previewHandoff', id: q.id, share: share }).then(function (r) {
            if (mine !== serial) return;
            right.inert = false;
            if (!r.ok) { G.toast(easy('failure'), true); return; }
            reviewSimple(r, JSON.parse(r.files['Handoff.json']).share);
          }, function () { if (mine === serial) { right.inert = false; G.toast(easy('failure'), true); } });
        }, true, easy('review'));
      }
      summary(left, share);
      button(left, 'more', function () { right.inert = false; guided = false; choose(); }, false, easy('more'));
    }
    function reviewSimple(r, fields) {
      mode = 'review'; header('local');
      left.replaceChildren(); right.replaceChildren();
      summary(left, fields);
      button(left, 'files', function () { showReview(r, fields); }, false, easy('files'));
      put(right, 'div', 'h1', easy('confirm'));
      put(right, 'div', 'quiet', easy('caution'));
      var notes = put(right, 'div', 'rt-lines scroll');
      JSON.parse(r.files['Handoff.json']).cards.forEach(function (c) {
        put(notes, 'div', 'gold', c.title || c.id);
        c.goals.forEach(function (g) { put(notes, 'div', 'rt-message', '• ' + (g.text || g.id) + (g.owner ? ' · ' + g.owner : '')); });
        if (c.request) put(notes, 'div', 'rt-message', c.request);
        (c.questions || []).forEach(function (v) { put(notes, 'div', 'rt-message', v); });
        (c.excerpts || []).forEach(function (v) { put(notes, 'div', 'rt-message', v.text); });
      });
      var actions = put(right, 'div', 'rt-row');
      button(actions, 'editAnswers', back, false, G.t('returns.change'));
      button(actions, 'save', function () { save(r, fields); }, true, easy('save'));
    }
    function ask(saved) {
      G.go('returns', { id: q.id, token: saved.token });
    }
    function finished(brief, saved) {
      if (!guided && !G.guided()) { finish(brief, saved); return; }
      mode = 'saved'; header('saved');
      left.replaceChildren(); right.replaceChildren();
      put(left, 'div', 'h1', easy('written'));
      put(left, 'div', 'quiet', easy('give'));
      button(left, 'form', function () { ask(saved); }, true, G.t('returns.form'));
      button(left, 'more', function () { finish(brief, saved); }, false, easy('more'));
      put(right, 'div', 'h1', easy('where'));
      readonly(right, saved.folder, easy('where'), 'port-path');
      put(right, 'div', 'rt-empty', easy('place'));
      button(right, 'show', function () { finish(brief, saved); }, false, easy('show'));
    }
    function back() {
      if (saving) return;
      if (mode === 'review' || mode === 'lines') { if (guided) guide(); else choose(); }
      else if (mode === 'guide' && step) { step--; guide(); } else leave();
    }
    G.onKey(function (e) { if (e.key !== 'Escape') return false; back(); return true; });
    function header(key) {
      head.replaceChildren();
      put(head, 'div', 'h1', t(key));
      put(head, 'div', 'rt-title', guided ? q.name : q.id + ' · ' + q.name);
      var edit = mode === 'review' || mode === 'lines';
      button(head, edit ? 'edit' : 'back', back, false, edit ? (guided ? easy('edit') : t('edit')) : G.t('queue.title'));
    }
    function excerpts() {
      var mine = ++serial;
      mode = 'lines'; header('title');
      left.inert = true;
      right.replaceChildren(G.el('div', 'quiet', t('pending')));
      G.cmd('handoffLines', { id: q.id }).then(function (r) {
        if (mine !== serial) return;
        right.replaceChildren();
        var bar = put(right, 'div', 'rt-row');
        put(bar, 'div', 'h1', t('pick'));
        button(bar, 'done', function () { if (guided) { step = questions.length; guide(); } else choose(); }, true);
        put(right, 'div', 'quiet', t('pickHint'));
        var all = put(right, 'label', 'queue-choice');
        var full = put(all, 'input'); full.type = 'checkbox'; full.name = 'request'; full.checked = !!share.request;
        put(all, 'span', '', t('request'));
        var list = put(right, 'div', 'rt-lines scroll port-lines');
        var checks = r.lines.map(function (text, i) {
          var label = put(list, 'label', 'queue-choice');
          var check = put(label, 'input'); check.type = 'checkbox'; check.name = 'line';
          check.checked = share.lines.indexOf(i + 1) >= 0;
          put(label, 'span', '', (i + 1) + ' · ' + text);
          check.onchange = update;
          return check;
        });
        function update() {
          share.request = full.checked;
          share.lines = checks.flatMap(function (c, i) { return c.checked && !full.checked ? [i + 1] : []; });
          checks.forEach(function (c) { c.disabled = full.checked || (!c.checked && share.lines.length >= 16); });
        }
        full.onchange = update; update(); full.focus();
      }, function () { if (mine === serial) choose(); });
    }
    function choose() {
      mode = 'choose'; header('title');
      left.inert = false;
      var submit = button(head, 'review', function () { load(true); }, true);
      left.replaceChildren();
      put(left, 'div', 'h1', t('scope'));
      var form = put(left, 'div', 'rt-lines scroll port-form');
      put(form, 'div', 'quiet', t('defaults'));
      ['details', 'inputs'].forEach(function (key) {
        var row = put(form, 'label', 'queue-choice');
        var input = put(row, 'input'); input.type = 'checkbox'; input.name = key;
        input.checked = !!share[key]; input.disabled = key === 'inputs' && !q.hasInputs;
        row.appendChild(G.el('span', '', t(key)));
        input.onchange = function () { share[key] = input.checked; load(false); };
      });
      button(form, 'lines', excerpts, false, share.request ? t('request') : t('picked', { n: share.lines.length }));
      ['recipient', 'note'].forEach(function (key) {
        var row = put(form, 'label', 'port-field', t(key));
        var input = put(row, key === 'note' ? 'textarea' : 'input');
        input.name = key; input.maxLength = key === 'note' ? 600 : 80; input.value = share[key] || '';
        input.oninput = function () { share[key] = input.value; };
      });
      put(left, 'div', 'quiet', t('privacy'));
      function load(review) {
        var mine = ++serial;
        submit.disabled = true;
        // Only include free text on the explicit review click.
        var fields = review ? Object.assign({}, share) : { inputs: share.inputs, details: share.details };
        if (review) form.inert = true;
        right.replaceChildren(G.el('div', 'quiet', t('pending')));
        G.cmd('previewHandoff', { id: q.id, share: fields }).then(function (r) {
          if (mine !== serial) return;
          submit.disabled = false;
          if (review) showReview(r, fields); else route(right, r);
        }, function () {
          if (mine !== serial) return;
          form.inert = false; submit.disabled = false;
          right.replaceChildren();
          button(right, 'retry', function () { load(false); });
        });
      }
      if (G.guided()) button(left, 'guided', function () { guided = true; step = 0; guide(); }, false, easy('simple'));
      load(false);
    }
    function save(r, fields) {
      if (saving) return;
      saving = true; head.inert = left.inert = right.inert = true;
      var mine = ++serial;
      G.cmd('saveHandoff', { id: q.id, share: fields, token: r.token }).then(function (result) {
        if (mine !== serial) return;
        saving = false; head.inert = left.inert = right.inert = false;
        finished(r.files['Handoff.md'], result);
      }, function () {
        if (mine !== serial) return;
        saving = false; head.inert = left.inert = right.inert = false; back();
      });
    }
    function showReview(r, fields) {
      mode = 'review'; header('local');
      button(head, 'save', function () { save(r, fields); }, true, guided ? easy('save') : t('save'));
      left.replaceChildren();
      var names = Object.keys(r.files);
      put(left, 'div', 'gold', t('files', { n: names.length }));
      var list = put(left, 'div', 'rt-lines scroll port-files');
      function display(name) {
        Array.from(list.children).forEach(function (b) { b.setAttribute('aria-pressed', String(b.textContent === name)); });
        right.replaceChildren();
        var bar = put(right, 'div', 'rt-row');
        put(bar, 'div', 'h1', name);
        var text = readonly(right, r.files[name], name);
        button(bar, 'select', function () { text.focus(); text.select(); });
      }
      names.forEach(function (name) { button(list, 'file', function () { display(name); }, false, name); });
      put(left, 'div', 'quiet', t('inspect'));
      put(left, 'div', 'gold', t('folder'));
      readonly(left, r.folder, t('folder'), 'port-path');
      display(names[0]); list.firstChild.focus();
    }
    function finish(brief, saved) {
      mode = 'saved'; header('saved');
      button(head, 'form', function () { ask(saved); }, true, G.t('returns.form'));
      left.classList.add('scroll');
      left.replaceChildren(); right.replaceChildren();
      put(left, 'div', 'h1', t('folder'));
      readonly(left, saved.folder, t('folder'), 'port-path');
      put(left, 'div', 'rt-empty', t('brief'));
      put(left, 'div', 'quiet', t('obsidian'));
      put(left, 'div', 'gold', t('mcp'));
      readonly(left, saved.command, t('mcp'), 'port-command');
      put(left, 'div', 'quiet', t('how'));
      var bar = put(right, 'div', 'rt-row');
      put(bar, 'div', 'h1', 'Handoff.md');
      var text = readonly(right, brief, 'Handoff.md');
      button(bar, 'select', function () { text.focus(); text.select(); });
      head.querySelector('button').focus();
    }
    if (guided) guide(); else choose();
  };
}());

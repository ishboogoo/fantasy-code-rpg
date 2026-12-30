// The notebook owns each saved version. Edits and undo history are local to
// this visit, including edits to a specialist's proposed starting point.
(function () {
  var el = G.el, unit = 30;
  function t(key, values) { return G.t('sketch.' + key, values); }
  function add(box, tag, cls, text) {
    var e = el(tag, cls, text); box.appendChild(e); return e;
  }
  function button(box, key, fn, main) {
    var b = add(box, 'button', 'rt-btn' + (main ? ' rt-main' : ''), t(key));
    b.type = 'button'; b.dataset.act = key; b.onclick = fn;
    return b;
  }
  function field(box, name, tag) {
    var e = add(box, tag || 'input', 'sk-' + name);
    e.setAttribute('aria-label', t(name));
    return e;
  }
  function option(select, value, text) { add(select, 'option', '', text).value = value; }
  function sample(kind) {
    var a = t('example');
    return kind === 'diagram' ? {
      kind: kind, title: a[0], items: [
        ['step', a[1], 1, 5, 6, 3], ['choice', a[2], 9, 5, 6, 3],
        ['step', a[3], 17, 2, 6, 3], ['step', a[4], 17, 9, 6, 3],
        ['store', a[5], 8, 10, 7, 3]
      ], arrows: [[1, 2], [2, 3], [2, 4], [5, 2]]
    } : {
      kind: kind, title: a[6], items: [
        ['heading', a[7], 1, 1, 22, 2], ['picture', a[8], 1, 4, 9, 9],
        ['text', a[9], 11, 4, 12, 2], ['input', a[10], 11, 6, 12, 2],
        ['input', a[11], 11, 8, 12, 2], ['button', a[1], 11, 11, 12, 2]
      ], arrows: []
    };
  }
  function fits(items, it, index) {
    var x = it[2], y = it[3], w = it[4], h = it[5];
    return x >= 0 && y >= 0 && x + w <= 24 && y + h <= 14 &&
      !items.some(function (b, i) {
        return i !== index && x < b[2] + b[4] && y < b[3] + b[5] && x + w > b[2] && y + h > b[3];
      });
  }
  function place(node, it) {
    node.style.left = (it[2] * unit + 4) + 'px'; node.style.top = (it[3] * unit + 4) + 'px';
    node.style.width = (it[4] * unit - 8) + 'px'; node.style.height = (it[5] * unit - 8) + 'px';
  }
  // Orthogonal paths meet the boundaries of the two boxes. Never interpret
  // model text as SVG, CSS, HTML, a URL or input behaviour.
  function wires(canvas, d) {
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 3; ctx.strokeStyle = ctx.fillStyle = '#ffdc82';
    d.arrows.forEach(function (pair) {
      var a = d.items[pair[0] - 1], b = d.items[pair[1] - 1];
      var x = (a[2] + a[4] / 2) * unit, y = (a[3] + a[5] / 2) * unit;
      var u = (b[2] + b[4] / 2) * unit, v = (b[3] + b[5] / 2) * unit;
      var horizontal = Math.abs(u - x) >= (a[4] + b[4]) * unit / 2;
      var dx = horizontal ? Math.sign(u - x) : 0, dy = horizontal ? 0 : Math.sign(v - y);
      x += dx * (a[4] * unit / 2 - 4); y += dy * (a[5] * unit / 2 - 4);
      u -= dx * (b[4] * unit / 2 - 4); v -= dy * (b[5] * unit / 2 - 4);
      ctx.beginPath(); ctx.moveTo(x, y);
      if (horizontal) { ctx.lineTo((x + u) / 2, y); ctx.lineTo((x + u) / 2, v); }
      else { ctx.lineTo(x, (y + v) / 2); ctx.lineTo(u, (y + v) / 2); }
      ctx.lineTo(u, v); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(u, v);
      ctx.lineTo(u - dx * 11 + dy * 7, v - dy * 11 + dx * 7);
      ctx.lineTo(u - dx * 11 - dy * 7, v - dy * 11 - dx * 7); ctx.fill();
    });
  }

  G.sketchEditor = function (kind, entry, copy, workshop, ref, leave) {
    var diagram = kind === 'diagram';
    var types = diagram ? ['step', 'choice', 'store'] : ['heading', 'text', 'input', 'button', 'picture'];
    var d = entry ? structuredClone(entry.sketch) : workshop ? sample(kind) :
      { kind: kind, title: t(kind), items: [], arrows: [] };
    var selected = 0, pending = false, drag, group, warning = false;
    var undo = [], redo = [], initial = JSON.stringify(d);
    var head = G.win(12, 8, 1128, 70, 'rt rt-head sk-head');
    var left = G.win(12, 86, 758, 498, 'rt sk-board');
    var right = G.win(786, 86, 354, 498, 'rt sk-tools');
    add(head, 'div', 'h1', t(kind));
    var title = field(head, 'name');
    title.maxLength = 48;
    var prev = button(head, 'undo', function () { restore(undo, redo); });
    var next = button(head, 'redo', function () { restore(redo, undo); });
    var cancel = button(head, 'close', close);
    var save = button(head, copy ? 'copy' : 'save', submit, true);
    var board = add(left, 'div', 'sk-grid ' + (diagram ? 'sk-map' : 'sk-paper'));
    var canvas = add(board, 'canvas'); canvas.width = 720; canvas.height = 420;
    var hint = add(left, 'div', 'sk-hint');
    hint.setAttribute('aria-live', 'polite');
    var bar = add(right, 'div', 'rt-row');
    add(bar, 'span', 'gold', t('pieces'));
    var total = add(bar, 'span', 'quiet');
    var row = add(right, 'div', 'rt-row');
    var tool = field(row, 'tool', 'select');
    types.forEach(function (k) { option(tool, k, t(k)); });
    var insert = button(row, 'add', append);
    var inspector = add(right, 'div', 'sk-inspector scroll');
    var base = add(right, 'div', 'rt-row');
    button(base, 'blank', function () { replace({ kind: kind, title: d.title, items: [], arrows: [] }); });
    button(base, 'sample', function () { replace(sample(kind)); });

    function state() { return { d: structuredClone(d), selected: selected }; }
    function remember(key) {
      if (!key || group !== key) { undo.push(state()); if (undo.length > 60) undo.shift(); }
      group = key; redo = []; warning = false;
    }
    function replace(data) { remember(); d = data; selected = 0; render(); }
    function restore(from, to) {
      if (!from.length || pending) return;
      to.push(state()); var step = from.pop();
      d = step.d; selected = step.selected; group = null; warning = false; render();
    }
    function refresh() {
      prev.disabled = !undo.length; next.disabled = !redo.length;
      insert.disabled = d.items.length >= 12;
      save.disabled = !d.title.trim() || !d.items.length || d.items.some(function (it) { return !it[1].trim(); });
      total.textContent = t('count', { n: d.items.length, m: d.arrows.length });
      cancel.textContent = t(warning ? 'discard' : 'close');
      hint.textContent = t(warning ? 'unsaved' : !d.items.length ? 'start' : save.disabled ? 'required' : copy ? 'copyHint' : 'hint');
    }
    function warn(key) { hint.textContent = t(key); }
    function done(result) { head.remove(); left.remove(); right.remove(); leave(result); }
    function close() {
      if (pending) return;
      if (!warning && JSON.stringify(d) !== initial) {
        if (G.guided()) G.askFirst(G.t('basics.drop'), G.t('basics.lost'), G.t('basics.yesDrop'), function () { done(); });
        else { warning = true; refresh(); cancel.focus(); }
      }
      else done();
    }
    function submit() {
      if (pending || save.disabled) return;
      pending = true; head.inert = left.inert = right.inert = true;
      var request = Object.assign({}, ref, { action: 'draw', sketch: d });
      if (entry && !copy) request.line = entry.id;
      G.cmd('notebook', request).then(done, function () {
        pending = false; head.inert = left.inert = right.inert = false;
        warn('retry');
      });
    }
    function append() {
      var k = tool.value, it = [k, t(k), 0, 0, 6, 2];
      for (var w = 6; w >= 3; w--) for (var y = 0; y < 14; y++) for (var x = 0; x < 24; x++) {
        it[2] = x; it[3] = y; it[4] = w;
        if (fits(d.items, it, -1)) {
          remember(); selected = d.items.push(it) - 1; render();
          var label = inspector.querySelector('.sk-label'); label.focus(); label.select(); return;
        }
      }
      warn('room');
    }
    function remove() {
      remember();
      var id = selected + 1;
      d.items.splice(selected, 1);
      d.arrows = d.arrows.filter(function (pair) { return !pair.includes(id); }).map(function (pair) {
        return pair.map(function (n) { return n > id ? n - 1 : n; });
      });
      selected = Math.max(0, selected - 1); render();
    }
    function inspect() {
      inspector.replaceChildren();
      var it = d.items[selected];
      if (!it) { add(inspector, 'div', 'rt-empty', t('empty')); return; }
      var top = add(inspector, 'div', 'rt-row');
      add(top, 'span', 'gold', '#' + (selected + 1));
      var shape = field(top, 'shape', 'select');
      types.forEach(function (k) { option(shape, k, t(k)); });
      shape.value = it[0];
      shape.onchange = function () {
        remember(); it[0] = shape.value; render(); inspector.querySelector('.sk-shape').focus();
      };
      button(top, 'delete', remove);
      var label = field(inspector, 'label');
      label.maxLength = 48; label.value = it[1];
      label.oninput = function () {
        remember(label); it[1] = label.value;
        var b = board.querySelector('[aria-pressed=true]');
        b.querySelector('span').textContent = b.title = it[1]; refresh();
      };
      label.onblur = function () { group = null; };
      var sizes = add(inspector, 'div', 'rt-row sk-sizes');
      ['x', 'y', 'width', 'height'].forEach(function (key, n) {
        var f = field(add(sizes, 'label', 'quiet', t(key)), key);
        f.type = 'number'; f.value = it[n + 2]; f.min = [0, 0, 3, diagram ? 2 : 1][n]; f.max = n % 2 ? 14 : 24;
        f.onchange = function () {
          var candidate = it.slice(); candidate[n + 2] = f.valueAsNumber;
          if (!f.value || !f.validity.valid || !fits(d.items, candidate, selected)) {
            f.value = it[n + 2]; warn('room'); return;
          }
          remember(); it[n + 2] = candidate[n + 2];
          place(board.querySelector('[aria-pressed=true]'), it); wires(canvas, d); refresh();
        };
      });
      if (diagram) {
        var links = field(inspector, 'link', 'select');
        option(links, '', t('link'));
        d.items.forEach(function (node, i) {
          if (i === selected) return;
          var on = d.arrows.some(function (a) { return a[0] === selected + 1 && a[1] === i + 1; });
          option(links, i + 1, t(on ? 'unlink' : 'connect') + ' → ' + (i + 1) + ' · ' + node[1]);
        });
        links.disabled = d.items.length < 2;
        links.onchange = function () {
          var to = +links.value;
          if (!to) return;
          var i = d.arrows.findIndex(function (a) { return a[0] === selected + 1 && a[1] === to; });
          if (i < 0 && d.arrows.length >= 16) { links.value = ''; warn('limit'); return; }
          remember();
          if (i < 0) d.arrows.push([selected + 1, to]); else d.arrows.splice(i, 1);
          render(); inspector.querySelector('.sk-link').focus();
        };
      }
      add(inspector, 'div', 'quiet', t(diagram ? 'wire' : 'static'));
    }
    function select(i) {
      selected = i; group = null; warning = false;
      board.querySelectorAll('button').forEach(function (b, j) { b.setAttribute('aria-pressed', String(i === j)); });
      inspect(); refresh();
    }
    function piece(it, i) {
      var b = add(board, 'button', 'sk-piece sk-' + it[0]);
      b.type = 'button'; b.title = it[1]; place(b, it);
      if (diagram) add(b, 'small', '', String(i + 1));
      add(b, 'span', '', it[1]);
      b.onclick = function () { select(i); };
      b.onpointerdown = function (e) {
        if (e.button !== 0 || drag) return;
        select(i); b.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cell: board.getBoundingClientRect().width / 24 };
      };
      b.onpointermove = function (e) {
        if (!drag || drag.id !== e.pointerId) return;
        var p = it.slice();
        p[2] += Math.round((e.clientX - drag.x) / drag.cell);
        p[3] += Math.round((e.clientY - drag.y) / drag.cell);
        drag.target = p;
        b.classList.toggle('sk-bad', !fits(d.items, p, i)); place(b, p);
      };
      b.onpointercancel = b.onlostpointercapture = function () { drag = null; place(b, it); b.classList.remove('sk-bad'); };
      b.onpointerup = function (e) {
        if (!drag || drag.id !== e.pointerId) return;
        var p = drag.target; drag = null;
        if (p && (p[2] !== it[2] || p[3] !== it[3])) move(p);
      };
      function move(p) {
        if (!fits(d.items, p, i)) { place(b, it); warn('room'); return; }
        remember(); it[2] = p[2]; it[3] = p[3];
        place(b, it); wires(canvas, d); inspect(); refresh();
      }
      b.onkeydown = function (e) {
        var delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
        if (!delta && e.key !== 'Delete') return;
        e.preventDefault(); select(i);
        if (!delta) { remove(); return; }
        var p = it.slice(); p[2] += delta[0]; p[3] += delta[1]; move(p);
      };
    }
    function render() {
      title.value = d.title;
      board.replaceChildren(canvas); wires(canvas, d);
      if (!d.items.length) add(board, 'div', 'sk-empty', t(kind) + ' · 24 × 14');
      d.items.forEach(piece); select(selected);
    }
    title.oninput = function () { remember(title); d.title = title.value; refresh(); };
    title.onblur = function () { group = null; };
    render();
    return function (e) {
      if (e.key === 'Escape') close();
      if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault(); if (e.shiftKey) restore(redo, undo); else restore(undo, redo);
      }
      return true;
    };
  };
}());

// A player follows a guide outside the game. Buttons only edit the notebook.
(function () {
  var el = G.el;
  function t(key, vars) { return G.t('guide.' + key, vars); }
  function add(box, tag, cls, text) {
    var e = el(tag, cls, text); box.appendChild(e); return e;
  }
  function button(box, key, fn, main) {
    var b = add(box, 'button', 'rt-btn' + (main ? ' rt-main' : ''), t(key));
    b.type = 'button'; b.dataset.act = key; b.onclick = fn;
    return b;
  }
  function blank() { return { action: '', expect: '', stuck: '' }; }
  function sample() {
    var a = t('example');
    return { title: a[0], steps: [1, 4, 7].map(function (i) {
      return { action: a[i], expect: a[i + 1], stuck: a[i + 2] };
    }) };
  }
  G.guideEditor = function (kind, entry, copy, workshop, ref, leave) {
    var data = entry ? structuredClone(entry.guide) : workshop ? sample() : { title: '', steps: [blank()] };
    var editing = !entry || copy, completed = copy ? 0 : entry && entry.completed || 0;
    var index = Math.min(completed, data.steps.length - 1), original = JSON.stringify(data);
    var latest, pending = false, discard = false;
    var head = G.win(12, 8, 1128, 70, 'rt rt-head guide-head');
    var left = G.win(12, 86, 430, 498, 'rt guide-left');
    var right = G.win(458, 86, 682, 498, 'rt guide-right');
    function close() {
      if (pending) return;
      if (JSON.stringify(data) !== original && !discard) {
        if (G.guided()) {
          G.askFirst(G.t('basics.drop'), G.t('basics.lost'), G.t('basics.yesDrop'), function () { discard = true; close(); });
          return;
        }
        discard = true; render(); head.querySelector('[data-act=discard]').focus(); return;
      }
      head.remove(); left.remove(); right.remove(); leave(latest);
    }
    function valid() {
      return data.title.trim() && data.steps.every(function (s) { return s.action.trim() && s.expect.trim() && s.stuck.trim(); });
    }
    function write(action, step) {
      if (pending || (action === 'guide' && !valid())) return;
      var args = Object.assign({}, ref, { action: action });
      if (entry && !copy) args.line = entry.id;
      if (step) args.step = step; else args.guide = data;
      pending = true; head.inert = left.inert = right.inert = true;
      G.cmd('notebook', args).then(function (r) {
        pending = false; head.inert = left.inert = right.inert = false;
        latest = r;
        var plan = r.book.plans[0];
        ref.revision = plan.revision;
        entry = step ? plan.lines.find(function (l) { return l.id === entry.id; }) : plan.lines[plan.lines.length - 1];
        copy = false; editing = false; discard = false;
        data = structuredClone(entry.guide); original = JSON.stringify(data);
        completed = entry.completed || 0;
        index = Math.min(completed, data.steps.length - 1);
        render(); right.focus();
      }, function () {
        pending = false; head.inert = left.inert = right.inert = false;
      });
    }
    function choose(i) { index = i; discard = false; render(); }
    function move(delta) {
      var s = data.steps.splice(index, 1)[0];
      data.steps.splice(index + delta, 0, s); choose(index + delta);
    }
    function render() {
      head.replaceChildren(); left.replaceChildren(); right.replaceChildren();
      add(head, 'div', 'h1', G.t('sketch.guide'));
      var title = editing ? add(head, 'input', 'guide-name') : add(head, 'div', 'rt-title', data.title);
      var save;
      function changed() {
        if (discard) { discard = false; exit.dataset.act = 'back'; exit.textContent = t('back'); }
        save.disabled = !valid();
      }
      if (editing) {
        title.maxLength = 48; title.placeholder = t('title'); title.value = data.title;
        title.setAttribute('aria-label', t('title'));
        title.oninput = function () { data.title = title.value; changed(); };
        save = button(head, copy ? 'copy' : 'save', function () { write('guide'); }, true);
        save.disabled = !valid();
      } else button(head, 'edit', function () { editing = true; render(); });
      var exit = button(head, discard ? 'discard' : 'back', close);
      add(left, 'div', 'gold', editing ? t('steps') : t('progress', { n: completed, m: data.steps.length }));
      var list = add(left, 'div', 'rt-lines scroll');
      var labels = data.steps.map(function (s, i) {
        var b = button(list, 'step', function () { choose(i); });
        b.textContent = '';
        b.classList.add('guide-step');
        b.setAttribute('aria-pressed', String(i === index));
        add(b, 'span', 'gold', (i < completed && !editing ? '✓ ' : '') + (i + 1));
        return add(b, 'span', '', s.action || t('action'));
      });
      list.scrollTop = Math.max(0, labels[index].parentNode.offsetTop - list.offsetTop - 90);
      if (editing) {
        var tools = add(left, 'div', 'rt-row');
        button(tools, 'add', function () { data.steps.push(blank()); choose(data.steps.length - 1); }).disabled = data.steps.length >= 8;
        button(tools, 'up', function () { move(-1); }).disabled = !index;
        button(tools, 'down', function () { move(1); }).disabled = index === data.steps.length - 1;
        button(tools, 'remove', function () {
          data.steps.splice(index, 1); choose(Math.min(index, data.steps.length - 1));
        }).disabled = data.steps.length === 1;
      }
      add(left, 'div', 'quiet', editing && entry && !copy ? t('revision') : t('private'));
      right.tabIndex = -1;
      add(right, 'div', 'h1', t('number', { n: index + 1, m: data.steps.length }));
      var s = data.steps[index];
      if (editing) {
        ['action', 'expect', 'stuck'].forEach(function (key) {
          var field = add(add(right, 'label', 'gold', t(key)), 'textarea', 'guide-' + key);
          field.maxLength = 140; field.value = s[key]; field.rows = 2;
          field.oninput = function () {
            s[key] = field.value.replace(/[\r\n\t]+/g, ' ');
            if (key === 'action') labels[index].textContent = s.action || t('action');
            changed();
          };
        });
        add(right, 'div', 'quiet', t('safety'));
      } else {
        var body = add(right, 'div', 'rt-lines scroll');
        add(body, 'div', 'gold', t('action'));
        add(body, 'div', 'guide-action-text', s.action);
        add(body, 'div', 'gold', t('expect'));
        add(body, 'div', 'rt-voice', s.expect);
        var fallback = add(body, 'details', 'guide-help');
        add(fallback, 'summary', '', t('help')); add(fallback, 'div', '', s.stuck);
        add(right, 'div', 'quiet', t('safety'));
        var footer = add(right, 'div', 'rt-row');
        button(footer, 'undo', function () { write('walk', 'back'); }).disabled = !completed;
        if (completed === data.steps.length) add(footer, 'span', 'gold', t('finished'));
        else if (index !== completed) button(footer, 'resume', function () { choose(completed); });
        else {
          var check = button(footer, 'saw', function () { write('walk', 'next'); }, true);
          if (index === data.steps.length - 1) check.textContent = t('last');
        }
      }
    }
    render();
    return function (e) { if (e.key === 'Escape') close(); return true; };
  };
}());

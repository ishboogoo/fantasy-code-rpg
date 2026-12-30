// The Sparring Ground: pick a small ready-made quest and who fights it, watch the match, read what it says.
// Nothing here touches the guild: matches are fought in folders of their own (src/spar.ts).
// G.go('spar', { spell, against, hero }) opens it with a spell and a hero chosen. A spell is an id from the
// shelf, or the spell itself for one that isn't kept yet.
(function () {
  var G = window.G;
  if (!G) return;
  var t = G.t, el = G.el;
  function loc(w) { return (w && (w[G.lang()] || w.en)) || ''; }
  function count(what, n) { return t(what === 'second' ? (n === 1 ? 'spar.oneSecond' : 'spar.seconds') : 'spar.' + what + (n === 1 ? '' : 's'), { n: n }); }
  function titled(s) { return (s && ((G.lang() === 'ja' && s.titleJa) || s.title)) || ''; }
  var pick = { kind: 'solo', quest: 0, a: 0, b: 1, spell: 0 }; // kept while you walk around

  /** The yard on the game's 384×216 grid: a fence under the night sky, lanterns, straw men and raked sand. */
  G.paintYard = function (ctx, W, H, level) {
    var sand = Math.round(H * (level || 0.56)), INK = '#08081c';
    function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
    rect(0, 0, W, sand, '#0a1148'); rect(0, Math.round(sand * 0.45), W, sand, '#142070');
    for (var i = 0; i < W / 9; i++) rect((i * 53 + 17) % W, (i * 29 + 5) % Math.max(4, sand - 34), 1, 1, i % 4 ? '#a8b4c8' : '#ffe090');
    for (var x = 0; x < W; x += 9) { // the palisade
      var top = sand - 27 + (x * 7) % 4;
      rect(x, top, 8, sand - top, '#6c4028'); rect(x, top, 2, sand - top, '#a07848'); rect(x + 7, top, 2, sand - top, INK);
      rect(x + 2, top - 2, 4, 2, '#6c4028'); rect(x + 3, top - 3, 2, 1, '#a07848');
    }
    rect(0, sand - 18, W, 3, '#4a2a18'); rect(0, sand - 8, W, 3, '#4a2a18');
    rect(0, sand, W, H - sand, '#a07848'); rect(0, sand, W, 1, '#4a2a18');
    for (var y = sand + 3; y < H; y += 5) for (var sx = (y * 13) % 11; sx < W; sx += 14 + (y % 3) * 4) { rect(sx, y, 6, 1, '#c8a070'); rect(sx + 5, y + 2, 4, 1, '#6c4028'); }
    for (var lx = 22; lx < W; lx += 85) { // lanterns on the fence
      rect(lx, sand - 38, 1, 12, '#4a2a18'); rect(lx, sand - 38, 6, 1, '#4a2a18'); rect(lx + 4, sand - 37, 5, 6, '#e0b040'); rect(lx + 5, sand - 36, 3, 4, '#fff6d0'); rect(lx + 4, sand - 31, 5, 1, INK);
    }
    [Math.round(W * 0.47), Math.round(W * 0.53)].forEach(function (dx, n) { // straw men
      if (W < 200 && n) return;
      rect(dx, sand - 14, 2, 24, '#4a2a18'); rect(dx - 6, sand - 7, 14, 2, '#6c4028'); rect(dx - 3, sand - 9, 8, 11, '#c8a070'); rect(dx - 3, sand - 4, 8, 1, '#9a2a20');
      rect(dx - 2, sand - 16, 6, 6, '#e8b890'); rect(dx - 1, sand - 14, 1, 1, INK); rect(dx + 2, sand - 14, 1, 1, INK); rect(dx - 1, sand - 12, 4, 1, INK);
    });
  };
  function yard(w, h, css, level) {
    var cv = el('canvas', 'px'); cv.width = w; cv.height = h; cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = css;
    G.paintYard(cv.getContext('2d'), w, h, level); return cv;
  }

  // ---------------- Picking a match ----------------
  function spellName(x, spells) {
    if (x && typeof x === 'object') return titled(x);
    var s = spells.filter(function (y) { return y.id === x; })[0];
    if (s) return titled(s);
    var m = /^title:\s*"?(.*?)"?\s*$/m.exec(String(x)) || /^name:\s*"?(.*?)"?\s*$/m.exec(String(x));
    return m ? m[1] : t('spar.newSpell');
  }

  // The server still checks the AI run count. Ask again on every paid replay.
  function play(body, next) {
    function begin() {
      G.cmd('spar', body).then(function () { G.go('spar', next); }, function () { /* the toast says why */ });
    }
    if (G.guided() && body.aiRuns) {
      var cost = t(body.aiRuns > 1 ? 'spar.runsShort' : 'spar.runShort', { n: body.aiRuns });
      G.askFirst(t('sideGuide.sparAsk'), cost + ' · ' + t('sideGuide.sparInfo'), t('sideGuide.sparYes'), begin);
    } else begin();
  }

  function choose(g, params) {
    var heroes = g.heroes, real = heroes.filter(function (h) { return !h.practice; });
    // A spell from the Library that isn't on the shelf yet, or a pair to compare, is fixed for this visit.
    var fixed = params.spell && (params.against || typeof params.spell === 'object' || !g.spells.some(function (s) { return s.id === params.spell; }));
    if (params.spell) {
      pick.kind = 'spell';
      g.spells.forEach(function (s, i) { if (s.id === params.spell) pick.spell = i; });
      g.quests.forEach(function (q, i) { if ((q.suits || []).indexOf(params.spell) >= 0) pick.quest = i; });
    }
    var pool = function () { return pick.kind === 'spell' ? real : heroes; };
    if (params.hero) pool().forEach(function (h, i) { if (h.id === params.hero) pick.a = i; });

    G.sceneEl.appendChild(yard(384, 216, 'position:absolute;left:0;top:0;width:1152px;height:648px', 0.34)); // the ring shows above the windows
    var foeBox = el('div', 'spar-foe'), heroBox = el('div', 'spar-heroes'); G.sceneEl.appendChild(foeBox); G.sceneEl.appendChild(heroBox);
    var left = G.win(12, 268, 560, 316), right = G.win(584, 268, 556, 316, 'scroll');
    left.appendChild(el('div', 'h1', t('spar.title')));
    var table = el('div', 'spar-rows'); left.appendChild(table);

    function wrap(n, len) { return len ? ((n % len) + len) % len : 0; }
    var rows = [
      { label: t('spar.match'), value: function () { return t('spar.kind.' + pick.kind); }, turn: function (d) { var k = ['solo', 'heroes', 'spell']; pick.kind = k[wrap(k.indexOf(pick.kind) + d, 3)]; pick.a = 0; pick.b = 1; } },
      { label: t('spar.quest'), value: function () { return loc(g.quests[pick.quest].name); }, turn: function (d) { pick.quest = wrap(pick.quest + d, g.quests.length); } },
      { label: t('spar.hero'), value: function () { var h = pool()[pick.a]; return h ? h.name : t('none'); }, turn: function (d) { var n = pool().length; pick.a = wrap(pick.a + d, n); if (pick.kind === 'heroes' && pick.a === pick.b) pick.a = wrap(pick.a + d, n); } },
      { label: function () { return t(pick.kind === 'spell' ? 'spar.spell' : 'spar.second'); }, hide: function () { return pick.kind === 'solo'; },
        value: function () {
          if (pick.kind === 'heroes') { var h = heroes[pick.b]; return h ? h.name : t('none'); }
          if (fixed) return spellName(params.spell, g.spells) + (params.against ? ' ' + t('spar.versus') + ' ' + spellName(params.against, g.spells) : '');
          var s = g.spells[pick.spell]; return s ? titled(s) : t('none');
        },
        turn: function (d) { if (pick.kind === 'heroes') { pick.b = wrap(pick.b + d, heroes.length); if (pick.b === pick.a) pick.b = wrap(pick.b + d, heroes.length); } else if (!fixed) pick.spell = wrap(pick.spell + d, g.spells.length); } },
      { label: t('spar.start'), press: start },
      { label: t('spar.past'), press: function () { G.go('spar', { page: 'past' }); } },
      { label: t('toTown'), press: function () { G.go('town'); } },
    ];
    var cur = params.spell ? 4 : 0, dom = [];
    rows.forEach(function (r, i) {
      var b = el('button', 'spar-row' + (r.press ? ' spar-act' : '')); b.type = 'button'; b.tabIndex = -1;
      b.appendChild(el('span', 'label'));
      if (!r.press) { b.appendChild(el('span', 'spar-turn', '◀')); b.appendChild(el('span', 'spar-value')); b.appendChild(el('span', 'spar-turn', '▶')); }
      b.addEventListener('mousemove', function () { if (cur !== i) { cur = i; draw(); } });
      b.addEventListener('click', function (e) { cur = i; if (r.press) return press(); turn(e.target === b.children[1] ? -1 : 1); });
      table.appendChild(b); dom.push(b);
    });

    /** Who fights, what it takes, and why it can't start yet, if it can't. */
    function plan() {
      var a = pool()[pick.a], b = heroes[pick.b];
      var who = pick.kind === 'heroes' ? [a, b] : pick.kind === 'spell' ? [a, a] : [a], runs = who.filter(function (h) { return h && !h.practice; });
      var no = who.some(function (h) { return !h; }) ? t(pick.kind === 'spell' ? 'spar.needReal' : 'spar.needTwo') : '';
      if (pick.kind === 'spell' && !fixed && !g.spells.length) no = t('spar.needSpell');
      who.forEach(function (h) { if (h && h.why && !no) no = t('spar.why.' + h.why, { name: h.name }); });
      return { who: who.filter(Boolean), runs: runs, no: no };
    }
    function turn(d) { if (rows[cur].turn) { rows[cur].turn(d); G.playSfx('blip'); draw(); } }
    function press() { G.playSfx('confirm'); rows[cur].press(); }
    function start() {
      var p = plan(), body = { quest: g.quests[pick.quest].id, aiRuns: p.runs.length };
      if (p.no) { G.toast(p.no, true); return; }
      body.heroes = (pick.kind === 'heroes' ? p.who : p.who.slice(0, 1)).map(function (h) { return h.id; });
      if (pick.kind === 'spell') { body.spell = fixed ? params.spell : g.spells[pick.spell].id; if (fixed && params.against) body.against = params.against; }
      play(body, { page: 'match', again: body });
    }

    function draw() {
      if (pick.a >= pool().length) pick.a = 0;
      if (pick.b >= heroes.length || pick.b === pick.a) pick.b = wrap(pick.a + 1, heroes.length);
      rows.forEach(function (r, i) {
        var b = dom[i]; b.style.display = r.hide && r.hide() ? 'none' : '';
        b.children[0].textContent = typeof r.label === 'function' ? r.label() : r.label;
        if (r.value) b.children[2].textContent = r.value();
        b.classList.toggle('sel', i === cur);
        if (i === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
      var q = g.quests[pick.quest], p = plan();
      dom[4].classList.toggle('off', !!p.no);
      if (G.guided() && p.runs.length && !p.no) {
        dom[4].firstChild.textContent += ' · ' + t(p.runs.length > 1 ? 'spar.runsShort' : 'spar.runShort', { n: p.runs.length });
      }
      right.innerHTML = '';
      right.appendChild(el('div', '', loc(q.story)));
      var list = el('div', 'spar-needs'); q.criteria.forEach(function (k) { list.appendChild(el('div', 'quiet', '○ ' + loc(k))); }); right.appendChild(list);
      right.appendChild(el('div', 'label', t('spar.takes')));
      if (p.no) right.appendChild(el('div', 'warn', p.no));
      else if (!p.runs.length) right.appendChild(el('div', 'gold', t('spar.free')));
      else {
        right.appendChild(el('div', 'gold', t(p.runs.length > 1 ? 'spar.runs' : 'spar.run', { n: p.runs.length, steps: q.maxTurns, who: p.runs.map(function (h) { return h.company; }).filter(function (c, i, all) { return all.indexOf(c) === i; }).join(' + ') })));
        if (p.runs.some(function (h) { return h.perUse; })) right.appendChild(el('div', 'warn', t('spar.perUse')));
      }
      if (pick.kind === 'spell' && !fixed && g.spells[pick.spell]) { var y = tallyLine(g.spells[pick.spell].tally); if (y) right.appendChild(el('div', 'quiet', y)); }
      right.appendChild(el('div', 'quiet', t('spar.nothing')));
      foeBox.innerHTML = ''; foeBox.appendChild(G.foeCanvas({ id: q.id, kind: q.kind, stage: 0 }, 3));
      heroBox.innerHTML = '';
      (pick.kind === 'spell' ? p.who.slice(0, 1) : p.who).forEach(function (h) { heroBox.appendChild(G.battleHeroCanvas(h, 'idle', 2)); });
    }
    draw();
    G.onKey(function (e) {
      function step(d) { do { cur = wrap(cur + d, rows.length); } while (rows[cur].hide && rows[cur].hide()); G.playSfx('blip'); draw(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { step(e.key === 'ArrowDown' ? 1 : -1); e.preventDefault(); return true; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { turn(e.key === 'ArrowRight' ? 1 : -1); e.preventDefault(); return true; }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z') { if (rows[cur].press) press(); else step(1); e.preventDefault(); return true; }
      return false;
    });
  }

  /** Every match so far for a spell, in one line. It counts; it never says the spell is proven. */
  function tallyLine(y) { return y && y.with ? t('spar.tally', { a: y.withFull, n: y.with, b: y.withoutFull, m: y.without }) : ''; }

  // ---------------- The match ----------------
  function cornerName(c, kind) { return kind !== 'spell' ? c.name : c.spell ? titled(c.spell) : t('spar.noSpell'); }

  function lane(parent, m, i, quest, hero, wide) {
    var c = m.corners[i], solo = m.corners.length === 1, cv = 180;
    var box = G.win(solo ? 230 : 12 + i * 572, 8, solo ? 692 : 556, 412); box.classList.add('spar-lane');
    var head = el('div', 'spar-head'); head.appendChild(el('span', 'h1', m.kind === 'spell' ? c.name + ' · ' + cornerName(c, 'spell') : c.name)); head.appendChild(el('span', 'quiet spar-clock')); box.appendChild(head);
    var ring = el('div', 'spar-ring'); box.appendChild(ring);
    ring.appendChild(yard(cv, 54, 'position:absolute;left:0;top:0;width:100%;height:100%'));
    var foe = el('div', 'foe'); foe.appendChild(G.foeCanvas({ id: quest.id, kind: quest.kind, stage: 0 }, 2)); ring.appendChild(foe);
    var man = el('div', 'hero'); ring.appendChild(man);
    function pose(p) { man.innerHTML = ''; man.appendChild(G.battleHeroCanvas(hero, p, 2)); }
    pose('idle');
    var needs = el('div', 'spar-needs'); box.appendChild(needs);
    quest.criteria.forEach(function (k) { needs.appendChild(el('div', '', '○ ' + loc(k))); });
    var feed = el('div', 'spar-feed quiet'); feed.setAttribute('aria-live', 'polite'); box.appendChild(feed);
    function anim(node, cls, ms) { if (G.reduceMotion()) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); setTimeout(function () { node.classList.remove(cls); }, ms); }
    var was = null;
    return function (now, live) {
      quest.criteria.forEach(function (k, n) { var on = now.passing.indexOf(k.id) >= 0; needs.children[n].textContent = (on ? '✔ ' : '○ ') + loc(k); needs.children[n].className = on ? 'gold' : ''; });
      if (was && live) {
        if (now.steps > was.steps) { pose('attack'); anim(man, 'lunge', 520); setTimeout(function () { if (!was.done) pose('idle'); }, 520); G.playSfx('slash'); }
        if (now.passing.length > was.passing.length) { anim(foe, 'hurt', 600); G.playSfx('crit'); }
        else if (now.passing.length < was.passing.length) { anim(foe, 'healing', 900); G.playSfx('heal'); }
        if (now.sentBack > was.sentBack) { anim(foe, 'rally', 1200); G.playSfx('cancel'); }
      }
      feed.innerHTML = '';
      var lines = now.moves.slice(-4).map(function (x) { return x.allowed ? G.say(now.name, x.move, x.target) : '🛡 ' + t('blocks', { who: now.name }); });
      if (now.done) {
        lines = [t('spar.sum', { turns: count('turn', now.turns || now.steps), files: count('file', (now.changed || []).length), seconds: count('second', now.seconds || 0) }) + (now.mp ? ' · ' + now.mp + ' MP' : '') + (now.gold ? ' · ' + now.gold.toFixed(2) + ' G' : '')];
        var words = now.practice ? loc(quest.says) : now.says; if (words) lines.push(t('spar.quote', { name: now.name, words: words }));
      } else if (!lines.length) lines.push(t(now.practice ? 'spar.warming' : 'spar.reading', { name: now.name }));
      if (now.sentBack && !now.done) lines.push(t('spar.sentBack', { n: now.sentBack }));
      lines.forEach(function (l, n) { feed.appendChild(el('div', n === lines.length - 1 && !now.done ? '' : 'quiet', l)); });
      head.children[1].textContent = now.done ? t('spar.met', { n: now.passing.length, of: quest.criteria.length }) : t('spar.fighting');
      if (now.done && (!was || !was.done)) {
        var won = now.passing.length === quest.criteria.length && !now.foul;
        pose(won ? 'victory' : 'idle'); if (won) { if (live) { anim(foe, 'defeat', 1500); G.playSfx('victory'); setTimeout(function () { foe.style.opacity = 0; }, G.reduceMotion() ? 0 : 1450); } else foe.style.opacity = 0; }
      }
      was = { steps: now.steps, passing: now.passing, sentBack: now.sentBack, done: now.done };
    };
  }

  /** What a match says, in plain words: who met more conditions, and how little one match proves. */
  function verdict(m, quest, tally) {
    var r = m.result, out = [], c = r.corners;
    m.corners.forEach(function (x) {
      var who = cornerName(x, m.kind);
      if (x.unfinished) out.push([t('spar.unfinished', { name: who, why: x.unfinished }), 'warn']);
      if (x.foul) out.push([t('spar.foul', { name: who }), 'warn']);
    });
    if (c.length === 1) {
      if (!c[0].unfinished && !c[0].foul) out.unshift([t(c[0].passed === c[0].of ? 'spar.won' : 'spar.lost', { name: c[0].name, n: c[0].passed, of: c[0].of }), 'gold']);
      out.push([t(c[0].practice ? 'spar.lesson' : 'spar.little'), 'quiet']);
      return out;
    }
    if (r.better === 'even') out.unshift([t('spar.even', { n: c[0].passed, of: c[0].of }), 'gold']);
    else if (r.better !== null) {
      var w = m.corners[r.better], v = { a: cornerName(w, m.kind), n: c[r.better].passed, b: cornerName(m.corners[1 - r.better], m.kind), m: c[1 - r.better].passed, of: c[0].of };
      out.unshift([t('spar.better', v) + (m.kind === 'spell' && w.spell ? ' ' + t('spar.worth') : ''), 'gold']);
    }
    if (c.some(function (x) { return !x.practice; }) && r.better !== null) out.push([t('spar.little'), 'quiet']);
    if (tally && tally.with > 1) out.push([tallyLine(tally), 'quiet']);
    return out;
  }

  function watch(g, params) {
    G.pref('spar.seen', 'yes');
    var m = g.match, quest = m && g.quests.filter(function (q) { return q.id === m.quest; })[0];
    G.sceneEl.appendChild(yard(384, 216, 'position:absolute;left:0;top:0;width:1152px;height:648px'));
    var below = G.win(12, 432, 1128, 152, 'scroll'); below.setAttribute('aria-live', 'polite');
    var lanes = null, over = false;
    function buttons(items, start) { G.menu(below, items.concat([{ label: t('spar.change'), action: function () { G.go('spar'); } }, { label: t('toTown'), action: function () { G.go('town'); } }]), { row: true, small: true, start: start || 0 }); }
    function show(s, live) {
      if (over || G.current() !== 'spar') return;
      m = s.match || m;
      if (s.trouble && !s.busy) { over = true; below.innerHTML = ''; below.appendChild(el('div', 'warn', s.trouble)); buttons([]); return; }
      if (!m) { below.textContent = t('spar.warming', { name: '' }); return; }
      if (!lanes) {
        quest = s.quests.filter(function (q) { return q.id === m.quest; })[0];
        lanes = m.corners.map(function (c, i) { return lane(G.sceneEl, m, i, quest, s.heroes.filter(function (h) { return h.id === c.hero; })[0] || { id: c.hero, name: c.name, job: 'fighter', tier: 1, status: [] }); });
        below.innerHTML = ''; below.appendChild(el('div', 'h1', loc(quest.name))); below.appendChild(el('div', '', loc(quest.story))); below.appendChild(el('div', 'quiet', t('spar.watching')));
      }
      m.corners.forEach(function (c, i) { lanes[i](c, live); });
      if (!m.done || s.busy) return;
      over = true;
      below.innerHTML = '';
      var first = m.corners[0].spell, known = first && !m.corners[1].spell ? s.spells.filter(function (x) { return x.title === first.title; })[0] : null;
      verdict(m, quest, known && known.tally).forEach(function (l) { below.appendChild(el('div', l[1], l[0])); });
      var again = params.again, items = [];
      if (again) items.push({ label: t('spar.again') + (again.aiRuns ? ' (' + t(again.aiRuns > 1 ? 'spar.runsShort' : 'spar.runShort', { n: again.aiRuns }) + ')' : ''), action: function () { play(again, params); } });
      if (m.corners[0].practice && G.newGuild()) { var next = G.nextStep(); items.unshift({ label: t('spar.real'), action: function () { G.go(next.scene, next.params); } }); }
      // The cursor never starts on a button that spends AI runs.
      buttons(items, again && again.aiRuns ? items.length : 0);
    }
    show(g, false);
    if (over) return;
    var timer = setInterval(function () { G.api('/api/spar').then(function (s) { show(s, true); if (over) clearInterval(timer); }, function () { /* the server stopped; the next look tries again */ }); }, 450);
    G.cleanup(function () { over = true; clearInterval(timer); });
  }

  // ---------------- Past matches ----------------
  function past(g) {
    G.sceneEl.appendChild(yard(384, 216, 'position:absolute;left:0;top:0;width:1152px;height:648px'));
    var w = G.win(136, 8, 880, 516, 'scroll');
    w.appendChild(el('div', 'h1', t('spar.past')));
    w.appendChild(el('div', 'quiet', t('spar.pastHelp')));
    if (!g.past.length) w.appendChild(el('div', '', t('spar.noPast')));
    g.past.forEach(function (m) {
      var q = g.quests.filter(function (x) { return x.id === m.quest; })[0], row = el('div', 'spar-past'), day = new Date(m.at);
      row.appendChild(el('div', 'gold', loc(q.name) + (isNaN(day) ? '' : '  ' + day.toLocaleDateString(G.lang() === 'ja' ? 'ja-JP' : 'en-GB', { day: 'numeric', month: 'short' })) + (m.kind === 'spell' ? ' · ' + m.corners[0].name : '')));
      row.appendChild(el('div', '', m.corners.map(function (c) { return cornerName(c, m.kind) + ' ' + (c.unfinished ? t('spar.stopped') : c.passed + '/' + c.of); }).join('  ·  ')));
      w.appendChild(row);
    });
    G.menu(G.win(136, 536, 880), [{ label: t('back'), action: function () { G.go('spar'); } }, { label: t('toTown'), action: function () { G.go('town'); } }], { row: true, small: true });
  }

  G.scenes.spar = function (params) {
    params = params || {};
    var here = true; G.cleanup(function () { here = false; });
    // Something to see while the ground is fetched; the page replaces it at once.
    var hold = G.win(376, 240, 400); hold.appendChild(el('div', 'h1', t('spar.title')));
    G.api('/api/spar').then(function (g) {
      if (!here) return;
      hold.remove();
      if (params.page === 'past') return past(g);
      if (g.busy || params.page === 'match') return watch(g, params);
      return choose(g, params);
    });
  };
})();

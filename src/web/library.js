// The Library: the master wizard teaches spells, and the guild's records are kept.
// What a hero knows has two halves: habits learned in battle, and spells taught here.
(function () {
  var G = window.G;
  if (!G) return;
  var t = G.t, el = G.el;
  var ja = function () { return G.lang() === 'ja'; };
  /** A version's mark: a Roman numeral for yours, a Greek letter for a shared one. */
  var markOf = function (s) { return s.shared && ja() ? '・' + s.mark.split(' ').map(function (x) { return t('lib.greek.' + x); }).join('・') : ' ' + s.mark; };
  var titleOf = function (s) { return ((ja() && s.titleJa) || s.title) + (s.mark ? markOf(s) : ''); };
  var plainOf = function (s) { return (ja() && s.plainJa) || s.plain; };
  var spellsOf = function (c) { return c.spells || { known: [], ready: [] }; };
  var pupil = null, place = 0; // the hero being taught and your place on the shelf, kept while you browse
  var work = null; // the spell you are writing, kept while you walk around

  /** The wizard's study on the game's 384×216 grid: a night window, full shelves and candlelight. */
  G.paintStudy = function (ctx) {
    var W = 384, H = 216, INK = '#08081c';
    function rect(x0, y0, x1, y1, c) { ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); }
    function px(x, y, c) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); }
    rect(0, 0, W - 1, 167, '#1a1428');
    for (var y = 0; y < 168; y += 8) for (var x = (y / 8) % 2 ? -8 : 0; x < W; x += 16) { rect(Math.max(0, x), y, x + 14, y + 6, (x * 7 + y * 3) % 5 ? '#221c3a' : '#2a2448'); }
    rect(0, 168, W - 1, H - 1, '#3a2418');
    for (var fy = 168; fy < H; fy += 8) { rect(0, fy, W - 1, fy, '#241410'); for (var fx = (fy % 16) * 3; fx < W; fx += 48) rect(fx, fy, fx, fy + 7, '#241410'); }
    // The night window, where a spell's branches are stars.
    rect(206, 5, 278, 63, '#6c4028'); rect(208, 7, 276, 61, '#4a2a18'); rect(211, 10, 273, 58, '#0a1148'); rect(211, 44, 273, 58, '#142070');
    [[216, 15], [224, 48], [268, 14], [262, 53], [219, 33], [246, 54], [270, 40], [238, 13]].forEach(function (s) { px(s[0], s[1], '#6a80e0'); });
    var stars = [[242, 35], [226, 20], [259, 22], [255, 47]];
    stars.slice(1).forEach(function (s) { for (var i = 2; i < 16; i += 2) px(Math.round(242 + (s[0] - 242) * i / 16), Math.round(35 + (s[1] - 35) * i / 16), '#4890e0'); });
    stars.forEach(function (s, i) { var c = i ? '#90d0ff' : '#ffe090', r = i ? 1 : 2; rect(s[0] - r, s[1], s[0] + r, s[1], c); rect(s[0], s[1] - r, s[0], s[1] + r, c); px(s[0], s[1], '#ffffff'); });
    // Shelves of spell books.
    var SPINES = ['#9a2a20', '#2458a8', '#4c8038', '#5a38a0', '#9a7018', '#a03860', '#6c7890'];
    [[2, 108], [114, 194], [290, 380]].forEach(function (sh, side) {
      rect(sh[0], 8, sh[1], 160, '#4a2a18'); rect(sh[0] + 2, 10, sh[1] - 2, 158, '#241410');
      for (var row = 0; row < 5; row++) {
        var base = 36 + row * 30, x2 = sh[0] + 4, n = side * 5 + row * 3;
        rect(sh[0] + 2, base, sh[1] - 2, base + 2, '#6c4028');
        while (x2 < sh[1] - 8) {
          var w = 3 + (n * 5) % 4, h = 15 + (n * 7) % 9, c = SPINES[(n * 3 + row) % SPINES.length];
          if (n % 9 === 4) { rect(x2 + 1, base - 5, x2 + 6, base - 1, '#4890e0'); rect(x2 + 2, base - 8, x2 + 5, base - 6, '#90d0ff'); x2 += 9; } // a crystal between the books
          else { rect(x2, base - h, x2 + w, base - 1, c); rect(x2, base - h + 3, x2 + w, base - h + 3, '#e0b040'); rect(x2, base - h, x2, base - 1, INK); x2 += w + 1; }
          n++;
        }
      }
    });
    // Candles on their brackets, beside the window.
    [[199, 40], [284, 40]].forEach(function (k) { rect(k[0] - 1, k[1], k[0] + 2, k[1] + 12, '#fff6d0'); rect(k[0], k[1] - 4, k[0] + 1, k[1] - 1, '#ffe090'); px(k[0], k[1] - 5, '#ff9a70'); rect(k[0] - 3, k[1] + 13, k[0] + 4, k[1] + 14, '#9a7018'); });
  };
  function backdrop() {
    var cv = el('canvas', 'px'); cv.width = 384; cv.height = 216; cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;left:0;top:0;width:1152px;height:648px';
    G.paintStudy(cv.getContext('2d')); G.sceneEl.appendChild(cv);
  }

  /** A hero's button that has the keyboard answers Enter and Space itself. */
  function onHero(e) { return Boolean(e.target && e.target.classList && e.target.classList.contains('lib-hero') && (e.key === 'Enter' || e.key === ' ')); }
  function nextPupil(step) {
    var p = G.state.party, i = p.indexOf(hero());
    if (p.length < 2) return false;
    pupil = p[(i + step + p.length) % p.length].id; G.playSfx('blip'); return true;
  }
  /** Keys on a page of text: up and down scroll it, Esc goes back; the buttons keep left, right and Enter. */
  function pageKeys(back, text) {
    G.onKey(function (e) {
      if (onHero(e)) return true;
      if (text && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { text.scrollTop += e.key === 'ArrowDown' ? 72 : -72; e.preventDefault(); return true; }
      if (e.key === 'Escape' || e.key === 'x' || e.key === 'X') { G.playSfx('cancel'); back(); e.preventDefault(); return true; }
      return false;
    });
  }

  /** How a spell has done here, in words. Few battles prove nothing, so it says so. */
  function recordLine(s) {
    var r = s.record || {}, n = (r.won || 0) + (r.lost || 0), m = (r.withoutWon || 0) + (r.withoutLost || 0);
    if (!n) return t('lib.untried');
    return (n >= 5 ? t('lib.light.' + r.light) + ' · ' : '') + t(n >= 20 ? 'lib.recordLast' : 'lib.record', { won: r.won, n: n }) + (m ? ' ' + t('lib.without', { won: r.withoutWon, n: m }) : '') + (n < 5 ? ' ' + t('lib.unproven') : '');
  }
  function creditLine(s) { return byWho(s, s.author) + (s.licence ? ' · ' + s.licence : ''); }
  /** The shelf names the person; where the work lives and its licence are on the spell's own page. */
  function byLine(s) { return byWho(s, (s.author || '').replace(/\s*\([^)]*\)$/, '')); }
  function byWho(s, name) { return s.yours ? t('lib.yours') : t('lib.by', { who: name || t('lib.unknown') }); }
  function changesOf(s) { return (ja() && s.changesJa) || s.changes; }
  function hero() { return G.state.party.filter(function (c) { return c.id === pupil; })[0] || G.state.party[0]; }
  function stateOf(s, c) {
    if (!s.open) return 'sealed';
    if (!c) return '';
    var k = spellsOf(c);
    return k.ready.indexOf(s.id) >= 0 ? 'ready' : k.known.indexOf(s.id) >= 0 ? 'known' : '';
  }
  /** The spells a hero carries into battle, by name, for the hero card. */
  G.spellNames = function (c) {
    return spellsOf(c).ready.map(function (id) { return (G.state.spells || []).filter(function (s) { return s.id === id && s.open; })[0]; }).filter(Boolean).map(titleOf);
  };
  /** Do something with a spell, say so in the player's language, and draw the screen again. */
  function act(cmd, extra, said, params, failed) {
    return G.cmd(cmd, extra).then(function (r) { G.toast(typeof said === 'function' ? said(r) : said); G.go('library', params); }, function () { if (failed) G.go('library', failed); /* the toast already says why */ });
  }

  /** The wizard, what he says, and the heroes he can teach. */
  function wizard(line, params) {
    var left = G.win(12, 8, 316, 576, 'scroll lib-wizard');
    G.wizardPortrait(left);
    left.appendChild(el('div', 'h1', t('lib.wizard')));
    left.appendChild(el('div', 'lib-says', line));
    left.appendChild(el('div', 'label', t('lib.pupil') + (G.state.party.length > 1 ? ' ← →' : '')));
    if (!G.state.party.length) left.appendChild(el('div', 'quiet', t('noHeroes')));
    G.state.party.forEach(function (c) {
      var k = spellsOf(c), b = el('button', 'slot lib-hero' + (hero() && hero().id === c.id ? ' sel' : ''));
      b.type = 'button'; b.setAttribute('aria-pressed', hero() && hero().id === c.id ? 'true' : 'false');
      b.appendChild(el('span', '', c.name)); b.appendChild(el('span', 'quiet', t('lib.readyN', { n: k.ready.length })));
      b.addEventListener('click', function () { pupil = c.id; G.playSfx('blip'); G.go('library', params); });
      left.appendChild(b);
    });
  }

  function shelf() {
    // One row for each family: the first spell stands for all its versions.
    // An opened version stays on its own row while the spell it grew from is still sealed.
    var c = hero(), all = G.state.spells || [];
    var spells = all.filter(function (s) { return !s.from || (!s.open && !s.shared) || (s.open && !rootOf(s).open); });
    var versions = function (s) { return all.filter(function (x) { return x !== s && (x.open || x.shared) && s.open && x.family === s.family && rootOf(x) === s; }); };
    wizard(t(c ? 'lib.hello' : 'lib.helloNobody'), {});
    // The shelf sits low, so the room shows above it.
    var right = G.win(340, 200, 800, 324, 'scroll');
    var rows = spells.map(function (s) {
      var more = versions(s), worn = more.filter(function (x) { return stateOf(x, c) === 'ready'; })[0], st = worn ? 'ready' : stateOf(s, c), row = el('div', 'slot lib-spell');
      row.setAttribute('role', 'button'); row.tabIndex = -1;
      var d = el('div', 'lib-text');
      var top = el('div', 'gold', titleOf(s));
      top.appendChild(el('span', 'quiet lib-small', '  ' + byLine(s) + ' · ' + recordLine(s)));
      d.appendChild(top);
      if (more.length) top.appendChild(el('span', 'lib-small lib-stars', '  ✦ ' + t(more.length > 1 ? 'lib.versions' : 'lib.oneVersion', { n: more.length })));
      d.appendChild(el('div', '', plainOf(s)));
      if (s.again) d.appendChild(el('div', 'warn lib-small', '⚠ ' + t('lib.again')));
      row.appendChild(d);
      if (st) row.appendChild(el('span', 'pill lib-' + st, t('lib.' + st) + (worn ? ' ' + worn.mark : '')));
      row.addEventListener('click', function () { G.playSfx('confirm'); G.go('library', more.length ? { page: 'sky', spell: (worn || s).id } : { spell: s.id }); });
      right.appendChild(row); return row;
    });
    // The shared shelf is looked at quietly while you browse, and only if you said yes.
    var share2 = G.state.sharing || {};
    if (share2.online) G.cmd('refreshShelf').then(function (r) { if (r.changed && G.current() === 'library' && !here) G.go('library'); }, function () { /* the copy still works */ });
    var foot = G.win(340, 536, 800, null), inFoot = false, cur = Math.min(place, Math.max(0, spells.length - 1));
    var menu = G.menu(foot, [
      { label: t(work ? 'lib.goOn' : 'lib.make'), action: function () { work = work || newWork(); G.go('library', { page: 'make' }); } },
      { label: t('lib.bring'), action: function () { G.go('library', { page: 'bring' }); } },
      { label: t('lib.records'), action: function () { G.go('library', { page: 'records' }); } },
    ].concat(share2.open ? [{ label: t('lib.shared'), action: function () { G.go('library', { page: 'shared' }); } }] : []).concat([
      { label: t('toTown'), action: function () { G.go('town'); } },
    ]), { row: true, small: true });
    function mark() { place = cur; rows.forEach(function (r, i) { r.classList.toggle('sel', !inFoot && i === cur); }); menu.el.classList.toggle('idle', !inFoot && rows.length > 0); if (!inFoot && rows[cur]) rows[cur].scrollIntoView({ block: 'nearest' }); }
    mark();
    // Up and down walk the shelf and, past its end, reach the buttons underneath. Left and right change the pupil.
    G.onKey(function (e) {
      if (!rows.length || onHero(e)) return onHero(e);
      if (e.key === 'ArrowDown' && !inFoot) { if (cur < rows.length - 1) cur++; else inFoot = true; mark(); return true; }
      if (e.key === 'ArrowUp') { if (inFoot) inFoot = false; else cur = Math.max(0, cur - 1); mark(); return true; }
      if (!inFoot && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { if (nextPupil(e.key === 'ArrowRight' ? 1 : -1)) G.go('library'); return true; }
      if (!inFoot && (e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z')) { rows[cur].click(); e.preventDefault(); return true; }
      return false;
    });
  }

  function find(id) { return (G.state.spells || []).filter(function (s) { return s.id === id; })[0]; }
  /** The star a version's line leads back to, as far as this shelf knows. */
  function rootOf(s) { for (var n = 0, up; n < 50 && s.from && (up = find(s.from)); n++) s = up; return s; }

  /** One spell and everything that has grown from it. */
  function night(params) {
    var s = find(params.spell), c = hero();
    if (!s) { G.go('library'); return; }
    var top = rootOf(s), stars = (G.state.spells || []).filter(function (x) { return (x.open || x.shared) && rootOf(x) === top; });
    if (stars.indexOf(s) < 0) { G.go('library', { spell: s.id }); return; }
    var go = function (x) { G.playSfx('blip'); G.go('library', { page: 'sky', spell: x.id }); };
    var dim = s.record && s.record.light === 'dim';
    wizard(t(dim ? 'lib.sayingDim' : stars.length > 1 ? 'lib.sayingSky' : 'lib.sayingOne', { spell: titleOf(top) }), { page: 'sky', spell: s.id });
    var sky = G.sky(stars, s.id, function (x) { return x === top || !x.mark ? titleOf(x) : markOf(x).replace(/^[・ ]/, '') + (x.yours && x === s ? ' · ' + t('lib.yours') : ''); }, function (x) { if (x === s) read(); else go(x); });
    G.sceneEl.appendChild(sky);
    var card = G.win(340, 398, 800, 126, 'scroll'), from = s.from && find(s.from), st = stateOf(s, c), v = { name: c ? c.name : '', spell: titleOf(s) }, back = { page: 'sky', spell: s.id };
    var head = el('div', 'gold', titleOf(s)); head.appendChild(el('span', 'quiet lib-small', '  ' + creditLine(s) + ' · ' + t('lib.version', { v: s.version }))); card.appendChild(head);
    card.appendChild(el('div', '', s.changes && s.parent ? t('lib.differs', { what: changesOf(s) }) : plainOf(s)));
    if (from) card.appendChild(el('div', 'lib-small', t('lib.grown', { spell: titleOf(from), who: byWho(from, from.author) }) + (s.behind ? ' ' + t('lib.behind') : '')));
    card.appendChild(el('div', 'quiet lib-small', recordLine(s)));
    function read() { G.go('library', { spell: s.id }); }
    var items = [{ label: t('lib.read'), action: read }];
    if (!s.open) { /* a shared one, still sealed: its page has the whole text and the seal */ }
    else if (c && !st) items.push({ label: t('lib.teach', { name: c.name }), action: function () { act('teachSpell', { hero: c.id, spell: s.id }, function (x) { return t(x.ready ? 'lib.learned' : 'lib.learnedAway', v); }, back); } });
    else if (c) items.push({ label: t(st === 'ready' ? 'lib.putAway' : 'lib.makeReady'), action: function () { act('readySpell', { hero: c.id, spell: s.id, on: st !== 'ready' }, t(st === 'ready' ? 'lib.wentAway' : 'lib.madeReady', v), back); } });
    if (G.scenes.spar && s.open) items.push({ label: t('lib.sparWith'), action: function () { G.go('spar', from ? { spell: s.id, against: from.id, hero: c && c.id } : { spell: s.id, hero: c && c.id }); } });
    if (s.open) items.push({ label: t(dim ? 'lib.mend' : 'lib.own'), action: function () { G.cmd('readSpell', { spell: s.id }).then(function (r) { startOn({ from: s.id }, r.spell, dim ? s.trouble : null); }); } });
    items.push({ label: t('back'), action: function () { G.go('library'); } });
    var menu = G.menu(G.win(340, 536, 800, null), items, { row: true, small: true }), inFoot = params.foot || stars.length < 2;
    function mark() { menu.el.classList.toggle('idle', !inFoot); }
    mark();
    // The arrows walk from star to star. Below the lowest one are the buttons.
    G.onKey(function (e) {
      if (onHero(e)) return true;
      if (e.key === 'Escape' || e.key === 'x' || e.key === 'X') { G.playSfx('cancel'); G.go('library'); e.preventDefault(); return true; }
      if (inFoot) { if (e.key === 'ArrowUp' && stars.length > 1) { inFoot = false; mark(); return true; } return false; }
      if (/^Arrow/.test(e.key)) { var x = sky.next(e.key); e.preventDefault(); if (x) go(x); else if (e.key === 'ArrowDown') { inFoot = true; mark(); } return true; }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z') { G.playSfx('confirm'); read(); e.preventDefault(); return true; }
      return false;
    });
  }

  /** "Caused trouble": what went wrong, in the player's words. It counts as a lost battle for this spell. */
  function trouble(params) {
    var s = find(params.spell), back = function () { G.go('library', { spell: params.spell }); };
    if (!s) { G.go('library'); return; }
    wizard(t('lib.sayingTrouble'), params);
    var right = G.win(340, 8, 800, 516, 'scroll');
    right.appendChild(el('div', 'h1', titleOf(s))); right.appendChild(el('div', 'quiet', t('lib.troubleHelp')));
    var why = el('textarea', 'lib-field'); why.rows = 5; why.maxLength = 300; why.setAttribute('aria-label', t('lib.whatHappened')); why.placeholder = t('lib.whatHappened'); right.appendChild(why);
    G.menu(G.win(340, 536, 800, null), [
      { label: t('lib.countIt'), action: function () { if (!why.value.trim()) { why.focus(); return; } act('spellTrouble', { spell: s.id, why: why.value }, t('lib.counted', { spell: titleOf(s) }), { spell: s.id }); } },
      { label: t(G.guided() ? 'sideGuide.skip' : 'back'), action: back },
    ], { row: true, small: true, start: G.guided() ? 1 : 0 });
    pageKeys(back);
  }

  /** The whole text, word for word, with its # lines drawn as headings. */
  function lesson(body) {
    var box = el('div', 'lib-body'), code = false, run = [];
    var flush = function () { var x = run.join('\n').replace(/^\n+|\n+$/g, ''); run = []; if (x) box.appendChild(el('div', 'lib-run', x)); };
    body.split('\n').forEach(function (l) {
      if (/^\s*(```|~~~)/.test(l)) code = !code;
      var h = !code && l.match(/^(#{1,6})\s+(.+)$/);
      if (h) { flush(); box.appendChild(el('div', h[1].length < 2 ? 'lib-h1' : 'lib-h2', h[2])); } else run.push(l);
    });
    flush(); return box;
  }

  /** A spell's whole text, so nobody has to teach or open what they haven't seen. */
  function page(s, body, notes) {
    var right = G.win(340, 8, 800, 516, 'scroll');
    right.appendChild(el('div', 'h1', titleOf(s)));
    right.appendChild(el('div', '', plainOf(s)));
    right.appendChild(el('div', 'quiet lib-small', creditLine(s) + ' · ' + t('lib.version', { v: s.version }) + ' · ' + t('lib.words', { n: s.words })));
    if (s.credits) right.appendChild(el('div', 'quiet lib-small', t('lib.credits', { who: s.credits })));
    if (s.changes) right.appendChild(el('div', 'quiet lib-small', t(s.parent ? 'lib.differs' : s.builtIn ? 'lib.changed' : 'lib.changes', { what: changesOf(s) })));
    if (s.record) {
      var how = el('div', 'quiet lib-small', recordLine(s) + ' ');
      if (s.open || s.shared) {
        var bad = el('button', 'lib-link', t('lib.trouble')); bad.type = 'button';
        bad.addEventListener('click', function () { G.go('library', { page: 'trouble', spell: s.id }); });
        bad.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
        how.appendChild(bad);
        if (s.shared) {
          var rep = el('button', 'lib-link', t('lib.report')); rep.type = 'button'; rep.style.marginLeft = '12px';
          rep.addEventListener('click', function () { G.cmd('reportSpell', { spell: s.id }).then(function (r) { window.open(r.url, '_blank', 'noopener'); }); });
          rep.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
          how.appendChild(rep);
        }
      }
      right.appendChild(how);
    }
    if (s.behind) right.appendChild(el('div', 'warn lib-small', '⚠ ' + t('lib.behind')));
    (notes || []).forEach(function (n) { right.appendChild(el('div', 'warn lib-small', '⚠ ' + t('lib.note.' + n))); });
    // A lesson is written in one language. Say so, and give the gist; a stranger's gist is marked as theirs.
    var kana = /[\u3040-\u30ff]/.test(body);
    if (ja() !== kana) right.appendChild(el('div', 'lib-gist', t(kana ? 'lib.inJapanese' : 'lib.inEnglish') + (ja() && s.summaryJa ? '\n' + t(s.builtIn ? 'lib.gist' : 'lib.gistTheirs', { what: s.summaryJa }) : '')));
    right.appendChild(lesson(body));
    var more = el('div', 'lib-more', t('lib.more')); more.setAttribute('aria-hidden', 'true'); right.appendChild(more);
    var end = function () { more.style.visibility = right.scrollTop + right.clientHeight < right.scrollHeight - 12 ? 'visible' : 'hidden'; };
    right.addEventListener('scroll', end); end();
    return right;
  }

  function spellPage(id) {
    var c = hero();
    G.cmd('readSpell', { spell: id }).then(function (r) {
      if (G.current() !== 'library') return;
      // All the page says about the spell comes from the reading its text and its stamp came from. An earlier card of the
      // shelf may be about another spell, so nothing is added from it.
      var s = r.spell, st = stateOf(s, c), here = { spell: id }, v = { name: c ? c.name : '', spell: titleOf(s) };
      var dim = s.record && s.record.light === 'dim', out = function () {
        // A sealed local spell is not a star yet, so Back returns to the shelf. A shared one still hangs in the sky.
        var sky = (s.open || s.shared) && find(id) && (s.from || (G.state.spells || []).some(function (x) { return x.from === id && (x.open || x.shared); }));
        G.go('library', sky ? { page: 'sky', spell: id } : {});
      };
      wizard(t(!s.open ? (s.shared ? 'lib.sayingStranger' : s.again ? 'lib.sayingAgain' : 'lib.sayingSealed') : dim ? 'lib.sayingDim' : !c ? 'lib.helloNobody' : st === 'ready' ? 'lib.sayingReady' : st === 'known' ? 'lib.sayingKnown' : 'lib.sayingNew', { name: c ? c.name : '' }), here);
      var paper = page(s, r.spell.body, r.notes);
      var foot = G.win(340, 536, 800, null), items = [];
      if (!s.open) items.push({ label: t('lib.open'), action: function () { act('openSpell', { spell: id, hash: r.hash }, t('lib.opened', v), here); } });
      else if (c && !st) items.push({ label: t('lib.teach', { name: c.name }), action: function () { act('teachSpell', { hero: c.id, spell: id }, function (x) { return t(x.ready ? 'lib.learned' : 'lib.learnedAway', v); }, here); } });
      else if (c && st === 'known') items.push({ label: t('lib.makeReady'), action: function () { act('readySpell', { hero: c.id, spell: id, on: true }, t('lib.madeReady', v), here); } });
      else if (c && st === 'ready') items.push({ label: t('lib.putAway'), action: function () { act('readySpell', { hero: c.id, spell: id, on: false }, t('lib.wentAway', v), here); } });
      if (s.open) items.push({ label: t('lib.share'), action: function () {
        G.cmd('shareSpell', { spell: id }).then(function (x) { G.go('library', { page: 'share', code: x.code, spell: id }); });
      } });
      if (s.open) items.push({ label: t(dim ? 'lib.mend' : s.yours ? 'lib.edit' : 'lib.own'), action: function () {
        startOn(s.yours && !dim ? { edit: id, stamp: r.stamp } : { from: id, stamp: r.stamp }, r.spell, dim ? s.trouble : null);
      } });
      if (!s.builtIn && (s.yours || !s.shared)) items.push({ label: t('lib.remove'), action: function () {
        function remove() { act('removeSpell', { spell: id, stamp: r.stamp }, t('lib.gone', v), {}, here); }
        if (G.guided()) G.askFirst(t('sideGuide.removeAsk', v), t('sideGuide.removeInfo'), t('sideGuide.removeYes'), remove);
        else remove();
      } });
      items.push({ label: t('back'), action: out });
      G.menu(foot, items, { row: true, small: true, start: G.guided() && !s.open ? items.length - 1 : 0 });
      pageKeys(out, paper);
    }, function () { G.go('library'); });
  }

  // ---------------- Making a spell ----------------
  /** A new one, a version of another one (`from`), or a change to one of yours (`edit`). */
  function newWork(of, text) {
    of = of || {};
    var base = text && { title: titleOf(text), plain: plainOf(text) || '', body: text.body, changes: of.edit ? text.changes || '' : '' };
    return { step: of.edit ? 'draft' : 'wish', wish: '', talk: [], questions: [], from: of.from, edit: of.edit, key: text && text.key, stamp: of.stamp, name: base ? base.title : '', base: base, branch: !!(of.from || (text && text.parent)), draft: of.edit ? base : null };
  }
  /** What the player has told the wizard: the wish, or without one the answers to his questions. */
  function told(w) { return w.wish.trim() || w.talk.map(function (x) { return x.a.trim(); }).filter(Boolean).join('\n'); }
  /** Start writing. If another spell is half written, ask before it goes. `trouble` is what went wrong with the one it comes from. */
  function startOn(of, text, trouble) {
    var next = newWork(of, text), id = of.edit || of.from, same = work && (work.edit || work.from) === id && work.key === next.key && !work.edit === !of.edit;
    if (trouble) next.wish = t('lib.itFails') + trouble.map(function (x) { return '\n- ' + x; }).join('');
    // The same spell is already open: keep the draft and the wizard's questions. Another spell can have its ID by now, so
    // its key has to match too. Changing a spell and making a version of it are two pieces of work, whichever came first.
    // A stamp comes only from the spell's page, where the player has read it as it stands.
    if (same) { if (of.stamp) work.stamp = of.stamp; G.go('library', { page: 'make' }); return; }
    if (work && (work.step !== 'wish' || told(work))) { G.go('library', { page: 'make', then: next }); return; }
    work = next; G.go('library', { page: 'make' });
  }
  /** One question to the wizard is one run of the player's AI, and the button says so. */
  function ask(extra) {
    var mine = work;
    if (mine.busy) return;
    mine.busy = true; G.go('library', { page: 'make' });
    G.cmd('askWizard', { ask: Object.assign({ wish: mine.wish, talk: mine.talk, from: mine.from }, extra || {}) }).then(function (r) {
      mine.busy = false; r = r.reply;
      if (r.kind === 'shelf') { mine.step = 'shelf'; mine.found = r.spell; mine.why = r.why; }
      else if (r.kind === 'ask') { mine.step = 'ask'; mine.questions = r.questions; mine.talk = r.questions.map(function (q) { return { q: q, a: '' }; }); }
      else { mine.step = 'draft'; mine.draft = Object.assign({ changes: '' }, r.draft); }
    }, function () { mine.busy = false; /* the toast says why */ }).then(function () {
      if (mine !== work) return;
      if (G.current() === 'library' && here === 'make') G.go('library', { page: 'make' }); else G.toast(t('lib.answered'));
    });
  }
  var here = ''; // the Library page on screen
  var shown = null; // the half-written spell on the screen, as its own page or in the question about it (`then`)
  function show(mine) { shown = mine; G.cleanup(function () { shown = null; }); }

  function make(params) {
    var c = G.state.wizardsVoice, v = { name: c || '', spell: work && work.name };
    function heading(box) { box.appendChild(el('div', 'h1', work.edit ? t('lib.edit') : work.from ? t('lib.versionOf', v) : t('lib.make'))); }
    if (params.then && work) { // a half-written spell is in the way: say which one, and whether it is a change or a version
      wizard(t('lib.sayingHalf'), {});
      var half = G.win(340, 398, 800, 126, 'scroll'); heading(half);
      half.appendChild(el('div', '', work.edit ? work.name : (work.draft && work.draft.title) || told(work)));
      // While that one is being kept it can't go yet: the answer may be no.
      show({ work: work, then: params.then, open: function () { G.go('library', params); } });
      G.menu(G.win(340, 536, 800, null), [
        { label: t('lib.goOn'), action: function () { G.go('library', { page: 'make' }); } },
        { label: t('lib.startOver'), disabled: !!work.keeping, action: function () { work = params.then; G.go('library', { page: 'make' }); } },
        { label: t('back'), action: function () { G.go('library'); } },
      ], { row: true, small: true });
      pageKeys(function () { G.go('library'); }); return;
    }
    if (!work) work = params.then;
    if (!work) { G.go('library'); return; } // it was kept while this page was on its way
    var w = work, inputs = [], items = [], back = function () { G.go('library'); };
    wizard(w.busy ? t('lib.thinking', v) : t({ wish: w.from ? 'lib.sayingVersion' : 'lib.sayingMake', ask: 'lib.sayingAsk', shelf: 'lib.sayingFound', draft: w.edit ? 'lib.sayingEdit' : 'lib.sayingDraft' }[w.step], v), { page: 'make' });
    var right = G.win(340, 8, 800, 516, 'scroll');
    heading(right);
    function field(label, value, rows, set, max) {
      right.appendChild(el('div', 'label', label));
      var f = el(rows ? 'textarea' : 'input'); if (rows) f.rows = rows; if (max) f.maxLength = max;
      f.value = value || ''; f.disabled = !!w.busy; f.setAttribute('aria-label', label); f.className = 'lib-field';
      f.addEventListener('input', function () { set(f.value); }); right.appendChild(f); inputs.push(f); return f;
    }
    // What the player has said so far stays in sight at every later step. None of it goes into the spell.
    function said(label, words) { if (words && words.trim()) { right.appendChild(el('div', 'label', label)); right.appendChild(el('div', 'lib-gist', words)); } }
    if (w.step !== 'wish') said(t('lib.wish'), w.wish);
    if (w.step !== 'ask') w.talk.forEach(function (x) { said(x.q, x.a); });
    var throwAway = { label: t('lib.throwAway'), disabled: !!w.busy, action: function () {
      function discard() { if (work === w && !w.busy) { work = null; G.go('library'); } }
      if (G.guided() && (w.wish || w.draft || w.talk.length))
        G.askFirst(t('sideGuide.discardAsk'), t('sideGuide.discardInfo'), t('sideGuide.discardYes'), discard);
      else discard();
    } };
    var alone = { label: t('lib.alone'), disabled: !!w.busy, action: function () { w.step = 'draft'; w.draft = w.draft || Object.assign({ title: '', plain: '', body: '', changes: '' }, w.base || {}); G.go('library', { page: 'make' }); } };
    function wizardButton(label, extra, ready) {
      return { label: t(label) + ' ' + t('lib.oneRun'), disabled: !c || !!w.busy, action: function () {
        if (ready && !ready()) return;
        function send() { if (work === w && !w.busy && c === G.state.wizardsVoice) ask(extra && extra()); }
        if (G.guided()) G.askFirst(t('sideGuide.wizardAsk', v), t('sideGuide.wizardInfo'), t('sideGuide.wizardYes'), send);
        else send();
      } };
    }

    if (w.step === 'wish') {
      right.appendChild(el('div', 'quiet', t(c ? 'lib.makeHelp' : 'lib.makeAlone', v)));
      var wish = field(t('lib.wish'), w.wish, 6, function (x) { w.wish = x; }, 2000);
      wish.placeholder = t(w.from ? 'lib.wishVersion' : 'lib.wishFor');
      items = [wizardButton('lib.askHim', null, function () { if (w.wish.trim()) return true; wish.focus(); return false; }), alone];
    } else if (w.step === 'ask') {
      w.talk.forEach(function (x) { field(x.q, x.a, 2, function (a) { x.a = a; }, 600); });
      items = [wizardButton('lib.answer'), alone];
    } else if (w.step === 'shelf') {
      var s = (G.state.spells || []).filter(function (x) { return x.id === w.found; })[0];
      if (!s) { w.step = 'wish'; G.go('library', { page: 'make' }); return; }
      right.appendChild(el('div', 'gold', titleOf(s))); right.appendChild(el('div', '', plainOf(s)));
      if (w.why) right.appendChild(el('div', 'lib-gist', w.why));
      items = [{ label: t('lib.read'), disabled: !!w.busy, action: function () { G.go('library', { spell: s.id }); } },
        { label: t('lib.own'), disabled: !!w.busy, action: function () { var on = shown; G.cmd('readSpell', { spell: s.id }).then(function (r) {
          // Every drawing of a page is its own `shown`. So this opens only from the page it was pressed on: not after another
          // question to the wizard, a draft, a second suggestion or a walk elsewhere, also within the same work.
          if (!on || shown !== on || work !== w) return;
          work = newWork({ from: s.id }, r.spell); work.wish = w.wish; work.talk = w.talk; G.go('library', { page: 'make' });
        }); } },
        wizardButton('lib.another', function () { return { fresh: true }; })];
    } else {
      var d = w.draft;
      if (w.branch) right.appendChild(el('div', 'gold', w.name)); else field(t('lib.itsName'), d.title, 0, function (x) { d.title = x; }, 60);
      field(t('lib.inALine'), d.plain, 0, function (x) { d.plain = x; }, 300);
      if (w.branch) field(t('lib.isDifferent'), d.changes, 0, function (x) { d.changes = x; }, 300);
      field(t('lib.theSpell'), d.body, 13, function (x) { d.body = x; }, 12000);
      if (c) field(t('lib.toChange'), w.change, 2, function (x) { w.change = x; }, 1000);
      items = [{ label: t('lib.keep'), disabled: !!w.busy, action: function () {
        if (w.keeping) return;
        // Until the answer is there, nothing here can be changed. The player can walk away, and is left alone then.
        w.keeping = true; lock();
        function answered() { w.keeping = false; return shown && shown.work === w ? shown : null; }
        G.cmd('makeSpell', { draft: d, from: w.from, edit: w.edit, stamp: w.stamp }).then(function (r) {
          var on = answered(); if (work === w) work = null;
          G.toast(t('lib.shelved', { spell: (w.branch ? w.name.replace(/ [IVXLC]+$/, '') : d.title) + (r.mark ? ' ' + r.mark : '') }));
          if (on) G.go('library', on.then ? { page: 'make', then: on.then } : { spell: r.id });
        }, function () { var on = answered(); if (on) on.open(); /* the toast says why */ });
      } }];
      // Trying it first beats guessing: the Sparring Ground fights the same small quest with it and without it.
      if (G.scenes.spar) items.push({ label: t('lib.sparWith'), disabled: !!w.busy || !d.body.trim(), action: function () {
        G.go('spar', { spell: { id: 'draft', key: 'draft', version: '1', title: d.title || w.name || t('lib.make'), plain: d.plain, body: d.body }, hero: hero() && hero().id });
      } });
      if (c) items.push(wizardButton('lib.changeIt', function () { return { draft: d, change: w.change }; }, function () { return !!(w.change || '').trim() || (G.toast(t('lib.sayWhat'), true), false); }));
    }
    items.push(throwAway, { label: t('back'), action: back });
    var off = items.map(function (it) { return !!it.disabled; }), menu = G.menu(G.win(340, 536, 800, null), items, { row: true, small: true });
    function lock() {
      inputs.forEach(function (f) { f.disabled = !!w.busy || !!w.keeping; });
      items.forEach(function (it, i) { it.disabled = off[i] || (!!w.keeping && it.action !== back); menu.el.children[i].disabled = it.disabled; });
    }
    lock(); show({ work: w, open: lock });
    pageKeys(back, right);
  }

  /** A spell from another player: read it first, then put it on the shelf. */
  function bring(params) {
    wizard(t('lib.sayingBring'), { page: 'bring' });
    var right = G.win(340, 8, 800, 516, 'scroll');
    right.appendChild(el('div', 'h1', t('lib.bring')));
    right.appendChild(el('div', 'quiet', t('lib.bringHelp')));
    var box = el('textarea'); box.rows = 8; box.setAttribute('aria-label', t('lib.code')); box.placeholder = t('lib.code'); box.value = params.code || ''; right.appendChild(box);
    var foot = G.win(340, 536, 800, null);
    function read(code) {
      if (!code.trim()) { box.focus(); return; }
      G.cmd('inspectSpell', { code: code }).then(function (r) {
        G.sceneEl.innerHTML = ''; backdrop(); wizard(t('lib.sayingPreview'), { page: 'bring', code: code });
        var paper = page(r.spell, r.spell.body, r.notes);
        G.menu(G.win(340, 536, 800, null), [
          { label: t('lib.add'), action: function () { G.cmd('addSpell', { code: code }).then(function (a) { G.toast(t('lib.shelved', { spell: titleOf(r.spell) })); G.go('library', { spell: a.id }); }); } },
          { label: t(G.guided() ? 'sideGuide.skip' : 'back'), action: function () { G.go('library'); } },
        ], { row: true, small: true, start: G.guided() ? 1 : 0 });
        pageKeys(function () { G.go('library'); }, paper);
      }, function () { /* the toast says why */ });
    }
    G.menu(foot, [
      { label: t('lib.read'), action: function () { read(box.value); } },
      { label: t('lib.file'), action: function () {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.md,.txt,text/markdown,text/plain';
        inp.addEventListener('change', function () { var f = inp.files && inp.files[0]; if (f) f.text().then(read); });
        inp.click();
      } },
      { label: t('back'), action: function () { G.go('library'); } },
    ], { row: true, small: true });
    pageKeys(function () { G.go('library'); });
  }

  function share(params) {
    wizard(t('lib.sayingShare'), params);
    var right = G.win(340, 8, 800, 516, 'scroll');
    right.appendChild(el('div', 'h1', t('lib.share')));
    right.appendChild(el('div', 'quiet', t('lib.shareHelp')));
    var box = el('textarea'); box.rows = 14; box.readOnly = true; box.value = params.code || ''; box.setAttribute('aria-label', t('lib.code')); right.appendChild(box);
    var mine = (G.state.sharing || {}).open && find(params.spell) && find(params.spell).yours;
    G.menu(G.win(340, 536, 800, null), (mine ? [{ label: t('lib.everyone'), action: function () { G.go('library', { page: 'public', spell: params.spell }); } }] : []).concat([
      { label: t('lib.copy'), action: function () {
        box.select();
        var done = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(box.value) : Promise.reject(new Error('no clipboard'));
        done.then(function () { G.toast(t('lib.copied')); }, function () { G.toast(t('lib.copyYourself'), true); });
      } },
      { label: t('back'), action: function () { G.go('library', { spell: params.spell }); } },
    ]), { row: true, small: true });
    pageKeys(function () { G.go('library', { spell: params.spell }); });
  }

  /** Going online for shared spells is a choice, made once and taken back as easily. */
  function shared() {
    if (!(G.state.sharing || {}).open) { G.go('library'); return; }
    var on = (G.state.sharing || {}).online;
    wizard(t(on ? 'lib.sayingOnline' : 'lib.sayingOffline'), { page: 'shared' });
    var right = G.win(340, 8, 800, 516, 'scroll');
    right.appendChild(el('div', 'h1', t('lib.shared')));
    ['lib.sharedWhat', 'lib.sharedSealed', 'lib.sharedLook'].forEach(function (k) { var d = el('div', '', '• ' + t(k)); d.style.margin = '8px 0'; right.appendChild(d); });
    G.menu(G.win(340, 536, 800, null), [
      { label: t(on ? 'lib.goOffline' : 'lib.goOnline'), action: function () { G.cmd('shelfOnline', { on: !on }).then(function () { return on ? null : G.cmd('refreshShelf'); }).then(function () { G.go('library'); }, function () { G.go('library'); }); } },
      { label: t(G.guided() ? 'sideGuide.skip' : 'back'), action: function () { G.go('library'); } },
    ], { row: true, small: true, start: G.guided() ? 1 : 0 });
    pageKeys(function () { G.go('library'); });
  }

  var signed = { name: '', hall: false }; // the name you want on a shared spell, for this visit
  /** Exactly what everyone will read. The game sends nothing: GitHub's form opens and you press Submit there. */
  function forEveryone(params) {
    if (!(G.state.sharing || {}).open) { G.go('library'); return; }
    var back = function () { G.go('library', { spell: params.spell }); };
    G.cmd('publicSpell', { spell: params.spell, name: signed.name, hall: signed.hall }).then(function (r) {
      if (G.current() !== 'library') return;
      var s = r.spell;
      wizard(t(r.blocked ? 'lib.sayingNotYet' : 'lib.sayingEveryone'), params);
      var right = G.win(340, 8, 800, 516, 'scroll');
      right.appendChild(el('div', 'h1', t('lib.everyone')));
      right.appendChild(el('div', 'label', t('lib.yourName')));
      var name = el('input', 'lib-field'); name.maxLength = 40; name.value = signed.name; name.placeholder = t('lib.noName'); name.setAttribute('aria-label', t('lib.yourName')); right.appendChild(name);
      var row = el('label', 'lib-check'), hall = el('input'); hall.type = 'checkbox'; hall.checked = signed.hall; row.appendChild(hall); row.appendChild(el('span', '', t('lib.hallToo'))); right.appendChild(row);
      var again = function () { signed = { name: name.value.trim(), hall: hall.checked && !!name.value.trim() }; G.go('library', params); };
      name.addEventListener('change', again); hall.addEventListener('change', again);
      r.problems.forEach(function (p) { right.appendChild(el('div', 'warn lib-small', '⚠ ' + t('lib.problem.' + p))); });
      right.appendChild(el('div', 'label', t('lib.allPublic')));
      [[t('lib.itsName'), s.title], [t('lib.inALine'), s.plain], [t('lib.isDifferent'), s.changes], [t('lib.from'), s.author], [t('lib.licence'), s.licence], [t('lib.alsoBy'), s.credits], [t('lib.source'), s.source]].forEach(function (x) { if (x[1]) right.appendChild(el('div', 'lib-small', x[0] + ': ' + x[1])); });
      right.appendChild(lesson(s.body));
      right.appendChild(el('div', 'quiet lib-small', t(r.paste ? 'lib.formPaste' : 'lib.formHelp')));
      G.menu(G.win(340, 536, 800, null), [
        { label: t('lib.openForm'), disabled: r.blocked, action: function () {
          var go = function () { window.open(r.url, '_blank', 'noopener'); };
          if (!r.paste) { go(); return; }
          navigator.clipboard.writeText(r.code).then(function () { G.toast(t('lib.copied')); go(); }, function () { G.toast(t('lib.pasteYourself'), true); G.go('library', { page: 'share', code: r.code, spell: params.spell }); });
        } },
        { label: t('back'), action: back },
      ], { row: true, small: true, start: G.guided() ? 1 : 0 });
      pageKeys(back, right);
    }, back);
  }

  /** The guild's records: lessons, past battles and how the Council has done. */
  function records() {
    var a = G.win(12, 8, 560, 300, 'scroll'); a.appendChild(el('div', 'h1', t('lore')));
    if (!G.state.lore.length) a.appendChild(el('div', 'quiet', t('noLore')));
    G.state.lore.forEach(function (l) { a.appendChild(el('div', /^House rule:/.test(l) ? 'gold' : /\(lesson from /.test(l) ? 'label' : '', '• ' + l)); });
    var b = G.win(12, 324, 560, 312, 'scroll'); b.appendChild(el('div', 'h1', t('recent')));
    if (!G.state.battles.length) b.appendChild(el('div', 'quiet', t('lib.noBattles')));
    G.state.battles.slice().reverse().slice(0, 12).forEach(function (x) {
      var q = G.quest(x.quest), rev = x.review === 'kept' || x.review === 'undone' ? t(x.review) : x.review === 'pending' ? t('review') : x.review;
      b.appendChild(el('div', x.outcome === 'victory' ? 'gold' : '', t('outcomes.' + x.outcome) + ' · ' + (q ? q.name : x.quest) + (rev ? ' · ' + rev : '')));
    });
    var c = G.win(584, 8, 556, 516, 'scroll'); c.appendChild(el('div', 'h1', t('council')));
    if (!G.state.council.length) c.appendChild(el('div', 'quiet', t('noCouncil')));
    G.state.council.forEach(function (r) {
      var d = el('div'); d.style.margin = '6px 0';
      d.innerHTML = '<div></div><div class="quiet"></div>';
      d.children[0].textContent = t('kinds.' + r.kind) + ' · ' + t('seats.' + r.seat);
      d.children[1].textContent = t('decided', { n: r.decided }) + (r.judged ? ' · ' + t('right') + ' ' + r.right + '/' + r.judged + ' (' + Math.round(100 * r.right / r.judged) + '%)' : '');
      c.appendChild(d);
    });
    G.menu(G.win(584, 536, 556, null), [
      { label: t('lib.toWizard'), action: function () { G.go('library'); } },
      { label: t('toTown'), action: function () { G.go('town'); } },
    ], { row: true, small: true });
    pageKeys(function () { G.go('library'); });
  }

  G.scenes.library = function (params) {
    params = params || {}; here = params.page || '';
    backdrop();
    if (!params.page && !params.spell) G.studyWindow();
    if (params.page === 'records') return records();
    if (params.page === 'bring') return bring(params);
    if (params.page === 'sky') return night(params);
    if (params.page === 'trouble') return trouble(params);
    if (params.page === 'shared') return shared();
    if (params.page === 'public') return forEveryone(params);
    if (params.page === 'make') return make(params);
    if (params.page === 'share') return share(params);
    if (params.spell) return spellPage(params.spell);
    return shelf();
  };
})();

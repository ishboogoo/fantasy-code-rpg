// Trophy Hall: 16-bit pixel trophies, the achievement board, and unlock banners.
// Drawn on the same 1152-wide stage as the rest of the guild. Sprites are
// original pixel grids, never copied from another game.
(function () {
  var G = window.G;
  if (!G) return;
  var t = G.t, el = G.el;

  var PAL = {
    ink: '#08081c', dim: '#1a1428', mute: '#3a3450',
    bronze0: '#4a2a18', bronze1: '#6c4028', bronze2: '#a07848', bronze3: '#c8a070',
    silver0: '#6c7890', silver1: '#a8b4c8', silver2: '#e0e8f0', silver3: '#ffffff',
    gold0: '#9a7018', gold1: '#e0b040', gold2: '#ffe090', gold3: '#fff6d0',
    myth0: '#2a1e44', myth1: '#5a38a0', myth2: '#9a68e0', myth3: '#d0a8ff',
    ember0: '#9a2a20', ember1: '#e05a38',
    lock: '#2a2838', lock2: '#3a3450',
  };

  function palFor(tier, locked) {
    if (locked) return { a: PAL.lock, b: PAL.lock2, c: PAL.mute, d: PAL.dim, o: PAL.ink };
    if (tier === 'mythic') return { a: PAL.myth0, b: PAL.myth1, c: PAL.myth2, d: PAL.gold3, o: PAL.ink };
    if (tier === 'gold') return { a: PAL.gold0, b: PAL.gold1, c: PAL.gold2, d: PAL.gold3, o: PAL.ink };
    if (tier === 'silver') return { a: PAL.silver0, b: PAL.silver1, c: PAL.silver2, d: PAL.silver3, o: PAL.ink };
    return { a: PAL.bronze0, b: PAL.bronze1, c: PAL.bronze2, d: PAL.bronze3, o: PAL.ink };
  }

  // 16x16 trophy sprites. Letters map onto the tier palette; '.' is empty.
  var SPRITES = {
    chalice: [
      '................',
      '....aaaaaaaa....',
      '...abccccccba...',
      '...abddddddba...',
      '...abccccccba...',
      '....abccccba....',
      '.....abccba.....',
      '......abba......',
      '.......aa.......',
      '.......aa.......',
      '......abba......',
      '.....abccba.....',
      '....abddddba....',
      '...aaaaaaaaaa...',
      '................',
      '................',
    ],
    crown: [
      '................',
      '...a..a..a..a...',
      '...ab.ab.ab.a...',
      '...abcabcabca...',
      '...abccccccba...',
      '...abddddddba...',
      '...abccccccba...',
      '...aaaaaaaaaa...',
      '....abbbbbba....',
      '....aaaaaaaa....',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    skull: [
      '................',
      '.....aaaaaa.....',
      '....abccccba....',
      '...abccddccba...',
      '...abc.dd.cba...',
      '...abccddccba...',
      '....abccccba....',
      '....a.b..b.a....',
      '.....aaaaaa.....',
      '......a..a......',
      '.....aa..aa.....',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    compass: [
      '................',
      '......aaaa......',
      '....aabccbaa....',
      '...abccddccba...',
      '...abc.dd.cba...',
      '..abccd..dccba..',
      '..abc.d..d.cba..',
      '..abccd..dccba..',
      '...abc.dd.cba...',
      '...abccddccba...',
      '....aabccbaa....',
      '......aaaa......',
      '................',
      '................',
      '................',
      '................',
    ],
    anvil: [
      '................',
      '................',
      '...aaaaaaaaaa...',
      '..abccccccccba..',
      '..abddddddddba..',
      '...aaaaaaaaaa...',
      '......abba......',
      '......abba......',
      '.....abccba.....',
      '....abccccba....',
      '...aaaaaaaaaa...',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    shield: [
      '................',
      '....aaaaaaaa....',
      '...abccccccba...',
      '...abccddccba...',
      '...abcddddcba...',
      '...abccddccba...',
      '...abccccccba...',
      '....abccccba....',
      '.....abccba.....',
      '......abba......',
      '.......aa.......',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    banner: [
      '................',
      '....a...........',
      '....abbbbbb.....',
      '....abccccba....',
      '....abcddcba....',
      '....abccccba....',
      '....abbbbbba....',
      '....a...........',
      '....a...........',
      '....a...........',
      '....a...........',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    gem: [
      '................',
      '......aaaa......',
      '.....abccba.....',
      '....abccccba....',
      '...abccddccba...',
      '....abccccba....',
      '.....abccba.....',
      '......abba......',
      '.......aa.......',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  };

  function paintTrophy(sprite, tier, locked, scale) {
    var grid = SPRITES[sprite] || SPRITES.chalice;
    var p = palFor(tier, locked);
    var map = { a: p.a, b: p.b, c: p.c, d: p.d, o: p.o };
    var k = scale || 3;
    var cv = el('canvas', 'px trophy-sprite' + (locked ? ' locked' : ' lit'));
    cv.width = 16 * k; cv.height = 16 * k;
    var ctx = cv.getContext('2d');
    for (var y = 0; y < 16; y++) for (var x = 0; x < 16; x++) {
      var ch = grid[y].charAt(x);
      if (ch === '.' || !map[ch]) continue;
      ctx.fillStyle = map[ch];
      ctx.fillRect(x * k, y * k, k, k);
    }
    if (!locked && (tier === 'gold' || tier === 'mythic')) {
      ctx.fillStyle = p.d;
      ctx.fillRect(4 * k, 2 * k, k, k);
    }
    cv.setAttribute('aria-hidden', 'true');
    return cv;
  }

  function loc(pair) {
    if (!pair) return '';
    return (G.lang() === 'ja' ? pair.ja : pair.en) || pair.en || '';
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    if (G.lang() === 'ja') return y + '年' + m + '月' + day + '日';
    return y + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }

  var toastTimer = 0, toasted = {}, toastQueue = [], toastBusy = false;
  function paintToast(trophy) {
    var old = document.getElementById('ach-toast');
    if (old) old.remove();
    var box = el('div', 'ach-toast win');
    box.id = 'ach-toast';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.appendChild(paintTrophy(trophy.sprite || 'chalice', trophy.tier || 'gold', false, 3));
    var text = el('div', 'ach-toast-text');
    text.appendChild(el('div', 'label', t('achievementUnlocked')));
    text.appendChild(el('div', 'h1 gold', loc(trophy.title) || trophy.id));
    var tier = el('div', 'quiet', t('tier.' + (trophy.tier || 'bronze')));
    text.appendChild(tier);
    box.appendChild(text);
    G.stage.appendChild(box);
    G.playSfx('trophy');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (box.parentNode) box.remove();
      toastBusy = false;
      pumpToast();
    }, 4200);
  }
  function pumpToast() {
    if (toastBusy) return;
    var next = toastQueue.shift();
    if (!next) return;
    toastBusy = true;
    paintToast(next);
  }
  G.showAchievementToast = function (trophy) {
    if (!trophy) return;
    if (trophy.id) {
      if (toasted[trophy.id]) return;
      toasted[trophy.id] = true;
    }
    toastQueue.push(trophy);
    pumpToast();
  };

  function toastNew(list) {
    (list || []).forEach(function (tr) { G.showAchievementToast(tr); });
  }

  /** One line for a thank-you letter, the same where it is written and where it hangs. */
  G.letterLine = function (x) { return t('helpers.line', { from: x.from === 'A grateful player' ? t('lib.nobody') : x.from, to: x.to, what: x.title }); };

  /** The Hall of Helpers: letters from players who were helped, newest first. No places, no totals. */
  function helpers() {
    var back = function () { G.go('trophies'); }, online = (G.state.sharing || {}).online;
    var head = G.win(12, 8, 1128, 88); head.classList.add('trophy-head');
    head.appendChild(el('div', 'h2', t('helpers.hall')));
    head.appendChild(el('div', 'quiet trophy-help', t('helpers.help')));
    var wall = G.win(12, 102, 1128, 428, 'scroll');
    var say = function (key) { wall.appendChild(el('div', 'quiet', t(key))); };
    if (!online) say('helpers.offline');
    else G.cmd('helpers').then(function (r) {
      if (G.current() !== 'trophies') return;
      if (!r.letters.length) say('helpers.none');
      r.letters.forEach(function (x) {
        var card = el('div', 'letter');
        card.appendChild(el('div', 'gold', G.letterLine(x)));
        if (x.words) card.appendChild(el('div', '', '“' + x.words + '”'));
        var foot = el('div', 'quiet lib-small', x.at + '  '), out = el('button', 'lib-link', t('helpers.takeOut')); out.type = 'button';
        out.addEventListener('click', function () { window.open(x.takeOut, '_blank', 'noopener'); });
        out.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
        foot.appendChild(out); card.appendChild(foot); wall.appendChild(card);
      });
    }, function () { say('helpers.closed'); });
    G.menu(G.win(12, 538, 700), (online ? [] : [{ label: t('helpers.toShelf'), action: function () { G.go('library', { page: 'shared' }); } }]).concat([{ label: t('back'), action: back }]), { row: true, small: true });
    G.onKey(function (e) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { wall.scrollTop += e.key === 'ArrowDown' ? 72 : -72; e.preventDefault(); return true; }
      if (e.key === 'Escape' || e.key === 'x' || e.key === 'X') { G.playSfx('cancel'); back(); e.preventDefault(); return true; }
      return false;
    });
  }

  G.scenes.trophies = function (params) {
    if (params && params.page === 'helpers' && (G.state.sharing || {}).open) { helpers(); return; }
    var head = G.win(12, 8, 1128, 88);
    head.classList.add('trophy-head');
    var title = el('div', 'h2', t('trophyHall'));
    head.appendChild(title);
    var count = el('div', 'gold trophy-count', t('trophiesLoading'));
    head.appendChild(count);
    var help = el('div', 'quiet trophy-help', t('trophyHelp'));
    head.appendChild(help);

    var shelfWin = G.win(12, 102, 1128, 150);
    shelfWin.classList.add('trophy-shelf-win');
    shelfWin.appendChild(el('div', 'label', t('trophyShelf')));
    var shelf = el('div', 'trophy-shelf');
    shelfWin.appendChild(shelf);

    var board = G.win(12, 258, 1128, 272, 'scroll');
    board.classList.add('trophy-board');
    var filters = el('div', 'trophy-filters');
    board.appendChild(filters);
    var grid = el('div', 'trophy-grid');
    board.appendChild(grid);

    var home = { label: t('toTown'), action: function () { G.go('town'); } };
    if ((G.state.sharing || {}).open) G.menu(G.win(12, 538, 700), [{ label: t('helpers.hall'), action: function () { G.go('trophies', { page: 'helpers' }); } }, home], { row: true, small: true });
    else G.menu(G.win(12, 538, 240), [home], { small: true });

    var current = 'all';
    var data = null;

    function paint() {
      if (!data) return;
      count.textContent = t('trophiesCount', { n: data.unlocked, total: data.total, p: data.percent });
      shelf.innerHTML = '';
      data.trophies.forEach(function (tr) {
        var cell = el('div', 'trophy-slot' + (tr.unlocked ? ' on' : ' off'));
        cell.appendChild(paintTrophy(tr.sprite, tr.tier, !tr.unlocked, 3));
        var name = el('div', 'trophy-slot-name', loc(tr.title));
        cell.appendChild(name);
        cell.title = loc(tr.title);
        shelf.appendChild(cell);
      });

      filters.innerHTML = '';
      var cats = ['all'].concat(data.categories || []);
      cats.forEach(function (c) {
        var b = el('button', 'trophy-filter' + (current === c ? ' sel' : ''), c === 'all' ? t('trophyAll') : t('trophyCat.' + c));
        b.type = 'button';
        b.addEventListener('click', function () { current = c; G.playSfx('blip'); paint(); });
        filters.appendChild(b);
      });

      grid.innerHTML = '';
      data.trophies.filter(function (tr) { return current === 'all' || tr.category === current; }).forEach(function (tr) {
        var card = el('div', 'trophy-card' + (tr.unlocked ? ' on' : ' off'));
        card.appendChild(paintTrophy(tr.sprite, tr.tier, !tr.unlocked, 2));
        var body = el('div', 'trophy-card-body');
        var row = el('div', 'trophy-card-row');
        row.appendChild(el('div', 'h1', loc(tr.title)));
        row.appendChild(el('span', 'badge trophy-tier ' + tr.tier, t('tier.' + tr.tier)));
        body.appendChild(row);
        body.appendChild(el('div', 'quiet trophy-desc', loc(tr.description)));
        var bar = el('div', 'bar trophy-bar');
        var fill = el('b');
        var pct = tr.target ? Math.min(100, Math.round(100 * tr.progress / tr.target)) : 0;
        fill.style.width = pct + '%';
        bar.appendChild(fill);
        body.appendChild(bar);
        var meta = el('div', 'quiet trophy-meta');
        meta.textContent = tr.progress + ' / ' + tr.target + (tr.unlocked && tr.unlockedAt ? ' · ' + t('unlockedOn', { d: fmtDate(tr.unlockedAt) }) : ' · ' + t('trophyLocked'));
        body.appendChild(meta);
        card.appendChild(body);
        grid.appendChild(card);
      });
    }

    G.api('/api/achievements').then(function (boardData) {
      data = boardData;
      paint();
      toastNew(boardData.newly);
    }).catch(function () {
      count.textContent = t('trophyFail');
    });
  };

  var refresh = G.refresh;
  G.refresh = function () {
    return refresh().then(function (s) {
      if (s && s.achievementsNew && s.achievementsNew.length) toastNew(s.achievementsNew);
      return s;
    });
  };
})();

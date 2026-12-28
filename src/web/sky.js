// The night window in the wizard's tower: how one spell has grown, as a constellation.
// The first spell hangs in the middle and a line joins each version to the one it came from.
// Further away means more different words, brighter means better proven in this guild. Neither is a rank.
(function () {
  var G = window.G;
  if (!G) return;
  var W = 782, H = 360, INNER = { x: 74, y: 40, w: W - 148, h: H - 96 };

  /** Give every star a place. The same family always gets the same sky. */
  G.skyPlaces = function (stars) {
    var at = {}, kids = {}, ids = {};
    stars.forEach(function (s) { ids[s.id] = true; });
    var roots = stars.filter(function (s) { return !s.from || !ids[s.from]; });
    stars.forEach(function (s) { if (roots.indexOf(s) < 0) (kids[s.from] = kids[s.from] || []).push(s); });
    function leaves(s) { return (kids[s.id] || []).reduce(function (n, k) { return n + leaves(k); }, 0) || 1; }
    // Each branch gets a slice of the circle as wide as the number of ends it has.
    function hang(s, x, y, from, to, seen) {
      at[s.id] = { x: x, y: y };
      var all = (kids[s.id] || []).filter(function (k) { return !seen[k.id]; }), sum = all.reduce(function (n, k) { return n + leaves(k); }, 0), a = from;
      all.forEach(function (k) {
        seen[k.id] = true;
        var wide = (to - from) * leaves(k) / sum, mid = a + wide / 2, r = 88 + 90 * Math.min(1, k.far || 0);
        hang(k, x + Math.cos(mid) * r * 1.5, y + Math.sin(mid) * r, Math.max(a, mid - 1.1), Math.min(a + wide, mid + 1.1), seen); a += wide;
      });
    }
    roots.forEach(function (r, i) { var seen = {}; seen[r.id] = true; hang(r, W / 2 + (i - (roots.length - 1) / 2) * 260, H / 2 - 12, -2.6, 3.68, seen); });
    // Push apart what sits too close to read, and keep every star inside the window.
    var list = stars.map(function (s) { return at[s.id] = at[s.id] || { x: W / 2, y: H / 2 }; });
    for (var turn = 0; turn < 80; turn++) {
      list.forEach(function (a, i) { list.forEach(function (b, j) {
        if (j <= i) return;
        var dx = (b.x - a.x) || (j - i), dy = (b.y - a.y) || 1, near = Math.max(Math.abs(dx) / 104, Math.abs(dy) / 58);
        if (near >= 1) return;
        var push = (1 - near) * 14, len = Math.hypot(dx, dy); dx = dx / len * push; dy = dy / len * push;
        if (i || roots.length > 1) { a.x -= dx; a.y -= dy; b.x += dx; b.y += dy; } else { b.x += 2 * dx; b.y += 2 * dy; } // the first spell stays in the middle
      }); });
      list.forEach(function (p) { p.x = Math.max(INNER.x, Math.min(INNER.x + INNER.w, p.x)); p.y = Math.max(INNER.y, Math.min(INNER.y + INNER.h, p.y)); });
    }
    return at;
  };

  var LIGHT = { unproven: 0, dim: 0, lit: 1, bright: 2, radiant: 3 };
  /** Draw the window: night, lines, then the stars, on a grid three times coarser than the screen. */
  G.paintSky = function (ctx, stars, at, chosen) {
    var w = Math.ceil(W / 3), h = Math.ceil(H / 3), i;
    function rect(x, y, a, b, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), a, b); }
    for (i = 0; i < h; i += 4) rect(0, i, w, 4, 'rgb(' + Math.round(8 + 14 * i / h) + ',' + Math.round(12 + 24 * i / h) + ',' + Math.round(56 + 64 * i / h) + ')');
    for (i = 0; i < 70; i++) rect((i * 97 + 31) % w, (i * 53 + 17) % h, 1, 1, i % 5 ? '#2a3c9c' : '#5a70d0');
    stars.forEach(function (s) { // a dotted line to the one it came from
      var a = at[s.id], b = s.from && at[s.from]; if (!b) return;
      var n = Math.floor(Math.hypot(a.x - b.x, a.y - b.y) / 9);
      for (var k = 2; k < n - 1; k++) rect((a.x + (b.x - a.x) * k / n) / 3, (a.y + (b.y - a.y) * k / n) / 3, 1, 1, s.yours ? '#80b060' : '#5a80d8');
    });
    stars.forEach(function (s) {
      var x = Math.round(at[s.id].x / 3), y = Math.round(at[s.id].y / 3), lv = LIGHT[s.record.light] || 0, first = !s.from, r = lv + 1 + (first && !lv ? 1 : 0);
      var c = s.yours ? '#c8e8a0' : first ? '#ffe090' : ['#6a80d0', '#90b8f0', '#d8f0ff', '#ffffff'][lv];
      if (lv) for (i = 5; i > 0; i--) { ctx.fillStyle = first ? 'rgba(255,200,90,.07)' : s.yours ? 'rgba(150,220,110,.07)' : 'rgba(130,180,255,.07)'; ctx.beginPath(); ctx.arc(x + .5, y + .5, (3 + 2 * lv) * i / 2.2, 0, 7); ctx.fill(); }
      if (s.record.light === 'dim') c = '#7a6a80';
      rect(x - r, y, 2 * r + 1, 1, c); rect(x, y - r, 1, 2 * r + 1, c); if (lv > 1) rect(x - 1, y - 1, 3, 3, c);
      if (s.yours) for (i = 0; i < 7; i++) { rect(x - 7 + i, y - i, 1, 1, '#80b060'); rect(x + 7 - i, y - i, 1, 1, '#80b060'); rect(x - 7 + i, y + i, 1, 1, '#80b060'); rect(x + 7 - i, y + i, 1, 1, '#80b060'); }
      if (s.id === chosen) [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { var cx = x + q[0] * 10, cy = y + q[1] * 10; rect(Math.min(cx, cx - q[0] * 3), cy, 4, 1, '#f2c96b'); rect(cx, Math.min(cy, cy - q[1] * 3), 1, 4, '#f2c96b'); });
    });
  };

  /** The window itself, with a real button on every star. `pick` is called with the star a player chooses. */
  G.sky = function (stars, chosen, label, pick) {
    var at = G.skyPlaces(stars), box = G.el('div', 'sky'), cv = G.el('canvas', 'px');
    cv.width = Math.ceil(W / 3); cv.height = Math.ceil(H / 3); cv.setAttribute('aria-hidden', 'true'); box.appendChild(cv);
    var ctx = cv.getContext('2d'); G.paintSky(ctx, stars, at, chosen);
    stars.forEach(function (s) {
      var b = G.el('button', 'sky-star' + (s.id === chosen ? ' sel' : '') + (s.yours ? ' yours' : ''), label(s)); b.type = 'button'; b.tabIndex = -1;
      b.style.left = at[s.id].x + 'px'; b.style.top = at[s.id].y + 'px'; b.setAttribute('aria-pressed', s.id === chosen ? 'true' : 'false');
      b.addEventListener('click', function () { pick(s); }); box.appendChild(b);
    });
    /** The nearest star in the direction of an arrow key, or null. */
    box.next = function (key) {
      var d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key], me = at[chosen], best = null, least = Infinity;
      stars.forEach(function (s) {
        var x = at[s.id].x - me.x, y = at[s.id].y - me.y, along = x * d[0] + y * d[1], off = Math.abs(x * d[1]) + Math.abs(y * d[0]);
        if (s.id !== chosen && along > 8 && off < along * 3 && along + 2 * off < least) { least = along + 2 * off; best = s; }
      });
      return best;
    };
    return box;
  };
})();

// Party portraits, 64 x 64. Early-2000s RPG busts: hair volume, expressive eyes, class gear.
// ES5 so the canvas page can load this file directly.
function portrait(pr) {
  var P = {
    ink: ['#08081c', '#1a1428', '#3a3450', '#6a6488'],
    night: ['#0a1148', '#142070', '#2a3c9c', '#6a80e0'],
    steel: ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'],
    ember: ['#9a2a20', '#e05a38', '#ff9a70', '#ffd0b0'],
    forest: ['#2c5020', '#4c8038', '#80b060', '#c8e8a0'],
    gold: ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'],
    ocean: ['#2458a8', '#4890e0', '#90d0ff', '#d8f0ff'],
    arcane: ['#2a1e44', '#5a38a0', '#9a68e0', '#d0a8ff'],
    earth: ['#4a2a18', '#6c4028', '#a07848', '#c8a070'],
    skin: ['#c07850', '#f0b088', '#ffd8b8', '#fff0e0'],
    umber: ['#6c4428', '#a06840', '#c89068', '#e8b890'],
    rose: ['#a03860', '#e06088', '#ff90b0', '#ffd0e0']
  };
  var job = pr.job || 'fighter';
  var tier = parseInt(pr.tier == null ? 2 : pr.tier, 10);
  if (!(tier >= 0)) tier = 0;
  var seed = String(pr.seed || 'aria');
  var adapter = pr.adapter || 'claude-code';
  var mood = pr.mood || 'neutral';

  var h = 2166136261;
  for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  if (h === 0) h = 7;
  function rnd() { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }

  var S = 64, W = S + 2, H = S + 2, g = [];
  for (var y = 0; y < H; y++) { var row = []; for (var x = 0; x < W; x++) row.push(null); g.push(row); }
  function set(x, y, c) { x = Math.round(x) + 1; y = Math.round(y) + 1; if (x >= 0 && x < W && y >= 0 && y < H && c) g[y][x] = c; }
  function span(y, x0, x1, c) {
    if (x1 < x0) { var t = x0; x0 = x1; x1 = t; }
    for (var x = Math.round(x0); x <= Math.round(x1); x++) set(x, y, typeof c === 'function' ? c(x, y) : c);
  }
  function oval(cx, cy, rx, ry, fn) {
    for (var yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++) {
      for (var xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
        var dx = (xx - cx) / Math.max(0.6, rx), dy = (yy - cy) / Math.max(0.6, ry);
        if (dx * dx + dy * dy <= 1.02) fn(xx, yy, dx, dy);
      }
    }
  }
  function tri(ax, ay, bx, by, cx, cy, fn) {
    var minX = Math.floor(Math.min(ax, bx, cx)), maxX = Math.ceil(Math.max(ax, bx, cx));
    var minY = Math.floor(Math.min(ay, by, cy)), maxY = Math.ceil(Math.max(ay, by, cy));
    for (var yy = minY; yy <= maxY; yy++) for (var xx = minX; xx <= maxX; xx++) {
      var d1 = (xx - bx) * (ay - by) - (ax - bx) * (yy - by);
      var d2 = (xx - cx) * (by - cy) - (bx - cx) * (yy - cy);
      var d3 = (xx - ax) * (cy - ay) - (cx - ax) * (yy - ay);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) fn(xx, yy);
    }
  }

  var RACES = ['human', 'elf', 'dwarf', 'beastkin', 'lizardfolk', 'demonkin', 'automaton', 'fae'];
  var race = pr.race && RACES.indexOf(pr.race) >= 0 ? pr.race : pick(RACES);
  var ELEM = { 'claude-code': P.ember, 'codex': P.ocean, 'gemini-cli': P.arcane, 'anthropic-api': P.rose, 'openai-compatible': P.steel, 'shell': P.earth };
  var elem = ELEM[adapter] || P.steel;
  var skin = pick([P.skin, P.skin, P.umber, P.earth]);
  var hair = pick([P.gold, P.ember, P.ink, P.steel, P.rose, P.ocean, P.arcane, P.earth]);
  var iris = pick([P.ocean, P.forest, P.arcane, P.ember]);
  if (race === 'lizardfolk') { skin = P.forest; iris = P.gold; }
  if (race === 'demonkin') { skin = [P.ink[2], P.ink[3], P.steel[1], P.steel[2]]; iris = P.ember; }
  if (race === 'automaton') { skin = P.steel; hair = P.steel; iris = elem; }
  if (race === 'fae') hair = pick([P.rose, P.ocean, P.arcane, P.gold]);
  if (race === 'dwarf') hair = pick([P.ember, P.earth, P.steel, P.gold]);
  var named = function (n) { return n === 'demon' ? [P.ink[2], P.ink[3], P.steel[1], P.steel[2]] : P[n]; };
  if (pr.hair && named(pr.hair)) hair = named(pr.hair);
  if (pr.skin && named(pr.skin)) skin = named(pr.skin);
  var fem = (pr.build || pick(['feminine', 'masculine'])) === 'feminine';
  var turn = pr.turn != null ? parseInt(pr.turn, 10) : -1;
  if (turn !== -1 && turn !== 0 && turn !== 1) turn = -1;
  var gaze = pr.gaze || 'ahead';
  var cx = 32 + turn * 2;
  var robe = pick([P.arcane, P.ocean]);
  var outfit = tier === 0 ? ['#26342a', '#46584a', '#748a7a', '#b4c4b8'] : ({ fighter: P.steel, mage: robe, cleric: P.steel, thief: P.forest, bard: P.ember })[job] || P.steel;
  var hooded = tier > 0 && job === 'thief';

  function hairShade(x, y, lit) {
    var c = lit ? hair[2] : hair[1];
    if (Math.round(x) % 5 === 0 && y > 10) c = hair[0];
    return c;
  }

  if (race === 'fae') {
    tri(18, 36, 2, 6, 10, 34, function (x, y) { set(x, y, (x + y) % 3 ? P.ocean[3] : P.ocean[2]); });
    tri(18, 40, 1, 28, 12, 50, function (x, y) { set(x, y, P.rose[2]); });
    tri(46, 36, 62, 6, 54, 34, function (x, y) { set(x, y, (x + y) % 3 ? P.ocean[2] : P.rose[3]); });
    tri(46, 40, 63, 28, 52, 50, function (x, y) { set(x, y, P.rose[2]); });
    set(7, 14, '#ffffff'); set(57, 16, '#ffffff');
  }

  // Back hair: a rounded mass, longer for feminine builds.
  if (!hooded && race !== 'automaton' && race !== 'lizardfolk') {
    var hairBot = fem ? 60 : 40;
    oval(cx, 24, fem ? 20 : 18, fem ? 22 : 16, function (x, y, dx, dy) {
      if (y > hairBot) return;
      if (y > 34 && Math.abs(x - cx) < 12) return;
      set(x, y, hairShade(x, y, dx < -0.15 && dy < 0.2));
    });
    if (fem) {
      for (var lk = 28; lk <= 58; lk++) {
        var wave = Math.round(Math.sin(lk * 0.35) * 1.4);
        span(lk, cx - 20 + wave, cx - 15 + wave, lk % 3 ? hair[1] : hair[2]);
        span(lk, cx + 15 - wave, cx + 20 - wave, lk % 3 ? hair[0] : hair[1]);
      }
    }
  }

  if (hooded) {
    oval(cx, 28, 22, 24, function (x, y, dx) {
      if (y < 6) return;
      var fdx = (x - cx) / 13, fdy = (y - 32) / 15;
      if (y > 18 && fdx * fdx + fdy * fdy < 1) return;
      set(x, y, dx < -0.25 ? outfit[2] : dx > 0.35 ? outfit[0] : outfit[1]);
    });
  }

  // Shoulders and class collar.
  for (var sy = 48; sy <= 63; sy++) {
    var sw = 8 + (sy - 48) * 1.15;
    span(sy, cx - sw, cx + sw, function (x, y) {
      if (y === 48) return outfit[0];
      return x < cx - 5 ? outfit[2] : x > cx + 7 ? outfit[0] : outfit[1];
    });
  }
  span(45, cx - 4, cx + 4, skin[0]);
  span(46, cx - 5, cx + 5, skin[1]);
  span(47, cx - 4, cx + 4, skin[2]);
  if (job === 'fighter' && tier > 0) {
    oval(cx - 16, 54, 7, 4, function (x, y, dx, dy) { set(x, y, dy < 0 ? P.steel[3] : P.steel[1]); });
    oval(cx + 16, 54, 7, 4, function (x, y, dx, dy) { set(x, y, dy < 0 ? P.steel[2] : P.steel[0]); });
    span(51, cx - 14, cx + 14, P.steel[2]);
    span(53, cx - 5, cx + 5, P.gold[2]);
    set(cx, 53, P.gold[3]);
  } else if (job === 'cleric') {
    span(50, cx - 12, cx + 12, P.steel[3]);
    span(51, cx - 10, cx + 10, P.gold[1]);
    span(54, cx - 1, cx + 1, P.gold[2]);
    span(56, cx - 3, cx + 3, P.gold[1]);
    set(cx, 58, P.gold[2]);
  } else if (job === 'mage') {
    span(50, cx - 11, cx + 11, outfit[0]);
    span(52, cx - 8, cx + 8, P.gold[1]);
    set(cx, 55, elem[3]); set(cx, 56, elem[2]);
  } else if (job === 'bard') {
    span(50, cx - 13, cx + 13, P.gold[1]);
    span(51, cx - 12, cx + 12, outfit[2]);
    set(cx + 9, 55, elem[3]);
  } else if (job === 'thief') {
    span(50, cx - 11, cx + 11, P.ember[1]);
    span(51, cx - 9, cx + 9, P.ember[0]);
  }

  // Face.
  oval(cx, 32, race === 'dwarf' ? 15 : 14, 16, function (x, y, dx, dy) {
    var c = skin[2];
    if (dx < -0.35 && dy < 0.15) c = skin[3];
    else if (dx > 0.5) c = skin[1];
    else if (dy > 0.62) c = skin[1];
    if (dy > 0.2 && dy < 0.48 && Math.abs(dx) > 0.5) c = skin[1];
    if (dx > 0.72) c = skin[0];
    set(x, y, c);
  });
  span(44, cx - 5, cx + 4, skin[1]);
  span(45, cx - 3, cx + 2, skin[0]);

  if (race === 'elf' || race === 'fae') {
    span(30, cx - 18, cx - 14, skin[2]);
    span(28, cx - 22, cx - 16, skin[2]);
    span(26, cx - 25, cx - 18, skin[1]);
    set(cx - 25, 25, skin[3]);
    span(30, cx + 14, cx + 17, skin[1]);
    span(28, cx + 16, cx + 20, skin[0]);
  } else if (race !== 'automaton' && race !== 'lizardfolk') {
    span(32, cx - 16, cx - 14, skin[1]);
    span(33, cx - 16, cx - 14, skin[0]);
    span(32, cx + 14, cx + 15, skin[0]);
  }

  function drawEye(ex, far) {
    if (gaze === 'closed') { span(31, ex, ex + 7, P.ink[1]); return; }
    span(23, ex + 1, ex + 6, hair[0]);
    span(25, ex, ex + 7, P.ink[0]);
    span(26, ex, ex + 7, '#ffffff');
    span(27, ex, ex + 7, '#ffffff');
    span(28, ex + 1, ex + 6, iris[2]);
    span(29, ex + 1, ex + 6, iris[1]);
    span(30, ex + 2, ex + 5, iris[0]);
    span(31, ex + 1, ex + 6, P.ink[1]);
    var px = ex + 3 + (gaze === 'aside' ? 1 : 0);
    set(px, 28, P.ink[0]); set(px + 1, 28, P.ink[0]);
    set(px, 29, P.ink[0]); set(px + 1, 29, P.ink[1]);
    set(ex + 2, 26, '#ffffff');
    set(ex + 5, 28, iris[3]);
    if (fem) { set(ex - 1, 27, P.ink[1]); set(ex + 8, 27, P.ink[0]); }
    if (!far) set(ex + 7, 28, P.ink[1]);
  }
  drawEye(cx - 12, true);
  drawEye(cx + 4, false);

  set(cx, 34, skin[1]); set(cx + 1, 35, skin[3]); set(cx + 2, 35, skin[0]);
  var lip = mood === 'happy' ? P.rose[2] : P.rose[1];
  span(40, cx - 3, cx + 3, lip);
  set(cx - 4, 39, lip); set(cx + 4, 39, lip);
  set(cx - 1, 41, skin[3]); set(cx + 1, 41, skin[3]);
  if (fem) { set(cx - 8, 36, P.rose[2]); set(cx + 9, 36, P.rose[1]); }
  if (mood === 'determined') { set(cx - 10, 23, hair[0]); set(cx + 8, 23, hair[0]); }

  // Front hair and bangs.
  if (race === 'automaton') {
    oval(cx, 16, 15, 8, function (x, y, dx) { set(x, y, dx < 0 ? P.steel[2] : P.steel[1]); });
    span(27, cx - 12, cx + 12, elem[2]);
    set(cx - 7, 14, '#ffffff'); set(cx + 8, 8, elem[3]);
  } else if (race === 'lizardfolk') {
    for (var cr = 0; cr < 5; cr++) {
      span(16 - (cr % 2), cx - 10 + cr * 4, cx - 7 + cr * 4, elem[2]);
      set(cx - 9 + cr * 4, 18, elem[1]);
    }
  } else if (!hooded) {
    oval(cx, 15, 17, 11, function (x, y, dx, dy) {
      if (y > 23 && Math.abs(x - cx) < 10) return;
      var c = hairShade(x, y, dx < -0.05 && dy < 0.2);
      if (Math.round(x - cx) % 4 === 0 && y > 8) c = hair[0];
      set(x, y, c);
    });
    var bangs = fem ? [cx - 12, cx - 7, cx - 2, cx + 3, cx + 8] : [cx - 11, cx - 5, cx + 1, cx + 7];
    for (var bi = 0; bi < bangs.length; bi++) {
      var mid = bangs[bi];
      var tip = 19 + (bi % 2) * 3 + (bi === 1 ? 3 : 0);
      for (var yy = 13; yy <= tip; yy++) {
        var prog = (yy - 13) / Math.max(1, tip - 13);
        var hb = Math.max(0, Math.round(2.4 * (1 - prog)));
        for (var xx = mid - hb; xx <= mid + hb; xx++) {
          var bc = yy >= tip - 1 ? hair[0] : xx === mid - hb ? hair[2] : xx === mid ? hair[0] : hair[1];
          set(xx, yy, bc);
        }
      }
    }
    set(cx - 7, 9, hair[3]); set(cx - 6, 8, hair[3]); set(cx - 5, 8, hair[2]);
    set(cx + 2, 8, hair[3]); set(cx + 3, 8, hair[2]); set(cx + 8, 10, hair[2]);
    if (!fem) {
      set(cx - 9, 6, hair[2]); set(cx - 8, 5, hair[3]);
      set(cx - 2, 5, hair[3]); set(cx + 4, 6, hair[2]); set(cx + 6, 5, hair[1]);
    } else {
      for (var sl = 20; sl <= 48; sl++) {
        set(cx - 16, sl, hair[2]); set(cx - 15, sl, sl % 3 ? hair[1] : hair[0]);
        set(cx + 15, sl, hair[1]); set(cx + 16, sl, hair[0]);
      }
    }
  }

  if (hooded) {
    // hood rim frames the face; eyes are redrawn so they stay readable
    span(20, cx - 13, cx + 13, outfit[0]);
    span(21, cx - 12, cx + 12, outfit[1]);
    span(22, cx - 4, cx + 4, hair[1]);
    drawEye(cx - 12, true);
    drawEye(cx + 4, false);
    set(cx + 1, 35, skin[3]);
    span(40, cx - 3, cx + 3, lip);
    if (race === 'beastkin') {
      tri(cx - 16, 18, cx - 6, 16, cx - 14, 2, function (x, y) { set(x, y, outfit[2]); });
      tri(cx - 14, 14, cx - 8, 13, cx - 13, 5, function (x, y) { set(x, y, P.rose[2]); });
      tri(cx + 16, 18, cx + 6, 16, cx + 14, 2, function (x, y) { set(x, y, outfit[1]); });
      tri(cx + 14, 14, cx + 8, 13, cx + 13, 5, function (x, y) { set(x, y, P.rose[1]); });
    }
  } else if (race === 'beastkin') {
    tri(cx - 15, 16, cx - 5, 14, cx - 13, 1, function (x, y) { set(x, y, hair[2]); });
    tri(cx - 13, 13, cx - 7, 12, cx - 12, 4, function (x, y) { set(x, y, P.rose[2]); });
    tri(cx + 15, 16, cx + 5, 14, cx + 13, 1, function (x, y) { set(x, y, hair[1]); });
    tri(cx + 13, 13, cx + 7, 12, cx + 12, 4, function (x, y) { set(x, y, P.rose[1]); });
  }
  if (race === 'dwarf') {
    for (var dy = 38; dy <= 56; dy++) {
      var dw = 5 + Math.floor((dy - 38) * 0.4);
      span(dy, cx - dw, cx + dw, function (x, y) { return (x + y) % 3 === 0 ? hair[0] : x < cx ? hair[2] : hair[1]; });
    }
    span(37, cx - 6, cx + 6, hair[1]);
  }
  if (race === 'demonkin') {
    for (var hn = 0; hn < 11; hn++) {
      set(cx - 11 - Math.floor(hn / 2), 16 - hn, hn > 8 ? P.steel[3] : P.steel[1]);
      set(cx + 11 + Math.floor(hn / 2), 16 - hn, hn > 8 ? P.steel[2] : P.ink[3]);
    }
  }

  if (tier > 0 && job === 'mage') {
    span(20, cx - 20, cx + 18, outfit[0]);
    span(19, cx - 18, cx + 16, P.gold[2]);
    span(18, cx - 16, cx + 14, P.gold[1]);
    for (var my = 1; my <= 18; my++) {
      var mh = Math.max(1, Math.round(my * 0.72));
      var midh = cx - 2 - Math.round((18 - my) * 0.45);
      span(my, midh - mh, midh + Math.ceil(mh * 0.75), function (x) { return x < midh ? outfit[2] : outfit[1]; });
    }
    set(cx - 4, 2, outfit[3] || outfit[2]);
    set(cx + 2, 10, elem[3]);
    // hair shows under the brim
    span(21, cx - 14, cx - 10, hair[2]);
    span(21, cx + 10, cx + 14, hair[1]);
  }
  if (tier > 0 && job === 'cleric') {
    span(16, cx - 12, cx + 12, P.gold[1]);
    span(17, cx - 11, cx + 11, P.gold[2]);
    set(cx, 15, elem[3]);
    span(18, cx - 14, cx - 12, P.steel[3]);
    span(18, cx + 12, cx + 14, P.steel[1]);
  }
  if (tier > 0 && job === 'bard') {
    span(15, cx - 14, cx + 12, P.ember[1]);
    span(14, cx - 12, cx + 10, P.ember[2]);
    span(16, cx - 13, cx + 11, P.gold[1]);
    set(cx - 13, 11, elem[2]); set(cx - 15, 8, elem[3]); set(cx - 16, 5, elem[2]);
  }
  if (job === 'fighter' && tier >= 1) {
    span(18, cx - 11, cx + 11, P.gold[1]);
    set(cx, 17, elem[3]);
  }

  var ink = P.ink[1];
  var out = [];
  for (var oy = 0; oy < H; oy++) {
    var orow = [];
    for (var ox = 0; ox < W; ox++) {
      var oc = g[oy][ox];
      if (!oc) {
        var n = (oy > 0 && g[oy - 1][ox]) || (oy < H - 1 && g[oy + 1][ox]) || (ox > 0 && g[oy][ox - 1]) || (ox < W - 1 && g[oy][ox + 1]);
        if (n && oy < H - 1) oc = (ox < 22 && oy < 28) ? P.ink[2] : ink;
      }
      orow.push(oc);
    }
    out.push(orow);
  }
  return { W: W, H: H, grid: out, race: race };
}
if (typeof module !== 'undefined') module.exports = portrait;

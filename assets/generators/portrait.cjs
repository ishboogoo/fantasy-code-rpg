// Party portraits, 64 x 64. Redrawn from scratch. ES5 for the canvas page.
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
  function triWing(ax, ay, bx, by, cx2, cy2, ramp) {
    var minX = Math.floor(Math.min(ax, bx, cx2)), maxX = Math.ceil(Math.max(ax, bx, cx2));
    var minY = Math.floor(Math.min(ay, by, cy2)), maxY = Math.ceil(Math.max(ay, by, cy2));
    for (var yy = minY; yy <= maxY; yy++) for (var xx = minX; xx <= maxX; xx++) {
      var d1 = (xx - bx) * (ay - by) - (ax - bx) * (yy - by);
      var d2 = (xx - cx2) * (by - cy2) - (bx - cx2) * (yy - cy2);
      var d3 = (xx - ax) * (cy2 - ay) - (cx2 - ax) * (yy - ay);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) set(xx, yy, (xx + yy) % 3 === 0 ? ramp[3] : ramp[2]);
    }
  }
  function oval(cx, cy, rx, ry, fn) {
    for (var yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++) {
      for (var xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
        var dx = (xx - cx) / rx, dy = (yy - cy) / ry;
        if (dx * dx + dy * dy <= 1.02) fn(xx, yy, dx, dy);
      }
    }
  }
  function hairAt(x, y, lit) {
    var band = Math.floor((x + Math.floor(y / 2)) / 3) % 3;
    var c = lit ? hair[2] : hair[1];
    if (band === 0) c = hair[0];
    if (lit && band === 2) c = hair[3];
    set(x, y, c);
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

  var build = pr.build || pick(['feminine', 'masculine']);
  var fem = build === 'feminine';
  var turn = pr.turn != null ? parseInt(pr.turn, 10) : -1;
  if (turn !== -1 && turn !== 0 && turn !== 1) turn = -1;
  var gaze = pr.gaze || 'ahead';
  var cx = 32 + turn * 2;
  var robe = pick([P.arcane, P.ocean]);
  var outfit = tier === 0 ? ['#26342a', '#46584a', '#748a7a', '#b4c4b8'] : ({ fighter: P.steel, mage: robe, cleric: P.steel, thief: P.forest, bard: P.ember })[job] || P.steel;
  var hooded = tier > 0 && job === 'thief';

  if (race === 'fae') {
    triWing(16, 34, 1, 4, 6, 32, P.ocean);
    triWing(16, 38, 0, 28, 8, 48, P.rose);
    triWing(16, 44, 2, 58, 12, 50, P.ocean);
    triWing(48, 34, 63, 4, 58, 32, P.ocean);
    triWing(48, 38, 64, 28, 56, 48, P.rose);
    triWing(48, 44, 62, 58, 52, 50, P.ocean);
  }

  // Hair mass behind the head, rounded rather than a slab.
  if (hooded) {
    oval(cx, 28, 20, 24, function (x, y, dx) { set(x, y, dx < -0.2 ? outfit[2] : dx > 0.4 ? outfit[0] : outfit[1]); });
    for (var hy = 36; hy <= 60; hy++) {
      var hoodW = 16 + Math.floor((hy - 36) * 0.15);
      span(hy, cx - hoodW, cx + hoodW, function (x) { return x < cx - 4 ? outfit[2] : x > cx + 6 ? outfit[0] : outfit[1]; });
    }
    // hair at the temples, under the hood
    span(26, cx - 12, cx - 8, hair[1]);
    span(27, cx - 12, cx - 9, hair[2]);
    span(26, cx + 8, cx + 12, hair[0]);
  } else if (race !== 'automaton' && race !== 'lizardfolk') {
    oval(cx, 26, fem ? 20 : 18, 18, function (x, y, dx, dy) { hairAt(x, y, dx < -0.15 && dy < 0.2); });
    if (fem) {
      for (var ly = 28; ly <= 58; ly++) {
        var flare = ly > 50 ? (ly - 50) : 0;
        span(ly, cx - 20 - Math.floor(flare / 3), cx - 13, function (x, y) { hairAt(x, y, x < cx - 17); });
        span(ly, cx + 13, cx + 20 + Math.floor(flare / 3), function (x, y) { hairAt(x, y, false); });
      }
    }
  }

  // Bust.
  for (var sy = 49; sy <= 63; sy++) {
    var sw = 8 + (sy - 49) * 1.15;
    span(sy, cx - sw, cx + sw, function (x, y) {
      var l = cx - 4 - x;
      if (y === 49) return outfit[0];
      return l > 6 ? outfit[2] : l < -8 ? outfit[0] : outfit[1];
    });
  }
  span(48, cx - 6, cx + 5, skin[0]);
  span(49, cx - 5, cx + 4, skin[1]);
  span(50, cx - 7, cx + 6, outfit[2]);
  if (job === 'fighter') {
    span(53, cx - 18, cx - 11, P.steel[3]);
    span(54, cx - 18, cx - 11, P.steel[1]);
    span(53, cx + 11, cx + 18, P.steel[2]);
    span(56, cx - 3, cx + 3, tier >= 2 ? P.gold[2] : P.gold[0]);
  } else if (job === 'cleric') {
    span(54, cx - 1, cx + 1, P.gold[2]);
    span(56, cx - 4, cx + 4, P.gold[1]);
    span(52, cx - 12, cx + 12, P.steel[3]);
  } else if (job === 'mage') {
    span(53, cx - 14, cx + 14, P.gold[1]);
    set(cx, 56, elem[3]);
  } else if (job === 'bard') {
    span(52, cx - 16, cx + 16, P.gold[1]);
    set(cx + 10, 55, elem[2]);
  } else if (job === 'thief') {
    span(52, cx - 10, cx + 10, P.ember[1]);
  }
  set(cx + 9, 57, elem[3]);

  // Face.
  var faceTop = race === 'dwarf' ? 22 : 18;
  for (var fy = faceTop; fy <= 47; fy++) {
    var half;
    if (fy < 30) half = 12;
    else if (fy < 38) half = 13;
    else half = 13 - (fy - 38) * 0.85;
    if (race === 'lizardfolk' && fy > 36) half += 1;
    span(fy, cx - half, cx + half, function (x, y) {
      if (x <= cx - half + 1) return skin[2];
      if (x >= cx + half - 1) return skin[0];
      if (y < 28 && x < cx) return skin[2];
      if (y > 36 && y < 42 && (x < cx - 7 || x > cx + 7)) return skin[0];
      if (y > 43) return skin[1];
      return skin[1];
    });
  }
  // jaw shadow
  span(45, cx - 6, cx + 5, skin[0]);
  span(46, cx - 4, cx + 3, skin[1]);

  if (race === 'elf' || race === 'fae') {
    span(30, cx - 17, cx - 13, skin[2]);
    span(28, cx - 20, cx - 14, skin[1]);
    span(26, cx - 23, cx - 16, skin[2]);
    span(24, cx - 25, cx - 19, skin[1]);
    set(cx - 25, 23, skin[2]);
    span(30, cx + 13, cx + 16, skin[1]);
    span(28, cx + 14, cx + 18, skin[0]);
  } else if (race !== 'automaton' && race !== 'lizardfolk') {
    span(31, cx - 15, cx - 13, skin[1]);
    span(32, cx - 15, cx - 13, skin[0]);
    span(31, cx + 13, cx + 14, skin[0]);
  }
  if (race === 'lizardfolk') {
    span(38, cx - 2, cx + 8, skin[2]);
    span(40, cx, cx + 9, skin[1]);
    set(cx + 8, 39, P.ink[1]);
  }

  function drawEye(ex, far) {
    var lid = gaze === 'glare' || mood === 'determined' ? 0 : 1;
    if (gaze === 'closed') {
      span(32, ex, ex + 6, P.ink[1]);
      set(ex + 1, 33, skin[0]);
      return;
    }
    // brow
    span(26 + lid, ex, ex + 6, hair[0]);
    if (!far) set(ex + 6, 27 + lid, hair[0]);
    // lash, white, iris, pupil, catchlight
    span(29, ex, ex + 6, P.ink[0]);
    span(30, ex + 1, ex + 5, '#ffffff');
    span(31, ex + 1, ex + 5, iris[2]);
    span(32, ex + 1, ex + 5, iris[1]);
    span(33, ex + 2, ex + 4, iris[0]);
    var px = ex + 3 + (gaze === 'aside' ? 1 : 0);
    set(px, 31, P.ink[0]); set(px, 32, P.ink[1]);
    set(ex + 2, 30, '#ffffff');
    set(ex + 4, 31, iris[3]);
    if (fem) { set(ex - 1, 29, P.ink[1]); set(ex + 7, 29, P.ink[1]); }
  }
  drawEye(cx - 12, true);
  drawEye(cx + 4, false);

  // nose and mouth
  set(cx, 36, skin[0]);
  set(cx + 1, 37, skin[2]);
  set(cx + 2, 37, skin[0]);
  set(cx - 1, 38, skin[0]);
  var lip = mood === 'happy' ? P.rose[1] : P.rose[0];
  span(41, cx - 3, cx + 3, lip);
  set(cx - 4, 41, skin[0]); set(cx + 4, 41, skin[0]);
  set(cx - 2, 42, skin[2]); set(cx + 2, 42, skin[2]);
  if (fem) { set(cx - 9, 37, P.rose[2]); set(cx + 9, 37, P.rose[1]); }

  // Front hair and bangs.
  if (race === 'automaton') {
    oval(cx, 20, 15, 10, function (x, y, dx) { set(x, y, dx < 0 ? P.steel[2] : P.steel[1]); });
    span(28, cx - 13, cx + 13, elem[1]);
    span(29, cx - 12, cx + 12, elem[2]);
    set(cx - 8, 16, '#ffffff');
    set(cx + 8, 10, elem[3]);
  } else if (race === 'lizardfolk') {
    for (var cr = 0; cr < 5; cr++) {
      span(16 - (cr % 2), cx - 10 + cr * 4, cx - 8 + cr * 4, elem[2]);
      set(cx - 9 + cr * 4, 15, elem[1]);
    }
  } else if (!hooded) {
    oval(cx, 16, 16, 10, function (x, y, dx, dy) { if (y < 24) hairAt(x, y, dx < 0 && dy < 0.3); });
    // bangs, split so both eyes stay open
    for (var bx = cx - 13; bx <= cx - 3; bx++) {
      var drop = 22 + Math.floor((bx - (cx - 13)) / 3);
      for (var yy = 18; yy <= drop; yy++) hairAt(bx, yy, bx < cx - 8);
    }
    for (var bx2 = cx + 2; bx2 <= cx + 12; bx2++) {
      var drop2 = 21 + Math.floor((cx + 12 - bx2) / 4);
      for (var yy2 = 18; yy2 <= drop2; yy2++) hairAt(bx2, yy2, false);
    }
    span(17, cx - 8, cx - 2, hair[3]);
    if (!fem) {
      set(cx - 6, 10, hair[2]); set(cx - 5, 9, hair[3]);
      set(cx + 4, 9, hair[2]); set(cx + 8, 11, hair[1]);
    }
  }

  if (race === 'dwarf') {
    for (var dy = 39; dy <= 54; dy++) {
      var dw = 5 + Math.floor((dy - 39) * 0.55);
      span(dy, cx - dw, cx + dw, function (x, y) { return (x + y) % 3 === 0 ? hair[0] : (x < cx ? hair[2] : hair[1]); });
    }
    span(41, cx - 4, cx + 4, hair[2]);
  }
  if (race === 'beastkin') {
    for (var ey = 0; ey < 13; ey++) {
      var ew = Math.max(1, 6 - Math.floor(ey / 2));
      span(16 - ey, cx - 17, cx - 17 + ew, ey > 8 ? hair[2] : hair[1]);
      span(16 - ey, cx + 17 - ew, cx + 17, hair[1]);
      set(cx - 15, 14 - ey, hair[0]);
    }
    span(10, cx - 15, cx - 13, P.rose[2]);
    span(11, cx - 15, cx - 12, P.rose[1]);
    span(10, cx + 13, cx + 15, P.rose[2]);
    span(11, cx + 12, cx + 15, P.rose[1]);
  }
  if (race === 'demonkin') {
    for (var hn = 0; hn < 9; hn++) {
      set(cx - 11 - Math.floor(hn / 2), 16 - hn, hn > 6 ? P.steel[2] : P.steel[1]);
      set(cx + 11 + Math.floor(hn / 2), 16 - hn, hn > 6 ? P.steel[3] : P.steel[2]);
    }
  }

  if (hooded) {
    // hood rim, then put the face back
    span(23, cx - 14, cx + 14, outfit[0]);
    span(24, cx - 13, cx + 13, outfit[2]);
    drawEye(cx - 12, true);
    drawEye(cx + 4, false);
    set(cx, 36, skin[0]); set(cx + 1, 37, skin[2]);
    span(41, cx - 3, cx + 3, lip);
  }
  if (tier > 0 && job === 'mage') {
    span(21, cx - 20, cx + 18, outfit[0]);
    span(20, cx - 19, cx + 17, P.gold[1]);
    span(19, cx - 17, cx + 15, P.gold[2]);
    for (var my = 0; my <= 19; my++) {
      var mh = Math.max(1, Math.round(my * 0.7));
      var mid = cx - 2 - Math.round((19 - my) * 0.45);
      span(my, mid - mh, mid + Math.ceil(mh * 0.75), function (x) { return x < mid ? outfit[2] : outfit[1]; });
    }
    set(cx - 7, 2, outfit[3] || outfit[2]);
    set(cx - 2, 9, elem[3]);
    // hair shows under the brim
    span(22, cx - 14, cx - 10, hair[1]);
    span(22, cx + 10, cx + 14, hair[0]);
  }
  if (tier > 0 && job === 'cleric') {
    for (var cy = 18; cy <= 48; cy++) {
      span(cy, cx - 17, cx - 14, P.steel[2]);
      span(cy, cx + 14, cx + 17, P.steel[1]);
    }
    span(15, cx - 12, cx + 12, P.gold[1]);
    span(16, cx - 11, cx + 11, P.gold[2]);
    set(cx, 14, elem[3]); set(cx - 1, 15, '#ffffff');
    set(cx - 8, 15, P.gold[3]); set(cx + 8, 15, P.gold[2]);
  }
  if (tier > 0 && job === 'bard') {
    span(17, cx - 17, cx + 15, P.ember[0]);
    span(16, cx - 15, cx + 13, P.ember[1]);
    span(15, cx - 12, cx + 10, P.ember[2]);
    set(cx - 14, 12, elem[2]); set(cx - 16, 9, elem[3]); set(cx - 17, 6, elem[2]); set(cx - 15, 8, elem[1]);
  }
  if (job === 'fighter' && tier >= 1) {
    span(20, cx - 13, cx + 13, tier >= 2 ? P.steel[2] : P.gold[1]);
    set(cx, 19, tier >= 2 ? P.steel[3] : P.gold[3]);
  }
  if (tier >= 4) {
    span(7, cx - 7, cx + 7, P.gold[1]);
    set(cx - 7, 5, P.gold[2]); set(cx, 4, P.gold[3]); set(cx + 7, 5, P.gold[2]);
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

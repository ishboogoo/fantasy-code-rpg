// Battle sprites, 42 x 54, three-quarter view facing right. Redrawn from scratch.
// ES5 so the canvas page can load this file directly.
function hero2(pr) {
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
  if (job !== 'fighter' && job !== 'mage' && job !== 'cleric' && job !== 'thief' && job !== 'bard') job = 'fighter';
  var tier = parseInt(pr.tier == null ? 2 : pr.tier, 10);
  if (!(tier >= 0)) tier = 0;
  var seed = String(pr.seed || 'aria');
  var adapter = pr.adapter || 'claude-code';
  var race = pr.race || 'human';
  var pose = pr.pose || 'idle';
  if (pose !== 'attack' && pose !== 'victory') pose = 'idle';
  var cursed = String(pr.cursed) === 'true';

  var h = 2166136261;
  for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  if (h === 0) h = 7;
  function rnd() { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }

  var W = 42, H = 54, g = [];
  for (var y = 0; y < H; y++) { var row = []; for (var x = 0; x < W; x++) row.push(null); g.push(row); }
  function set(x, y, c) {
    x = Math.round(x) + 1; y = Math.round(y) + 1;
    if (x >= 0 && x < W && y >= 0 && y < H && c) g[y][x] = c;
  }
  function get(x, y) {
    x = Math.round(x) + 1; y = Math.round(y) + 1;
    return (x >= 0 && x < W && y >= 0 && y < H) ? g[y][x] : null;
  }
  function span(y, x0, x1, c) {
    if (x1 < x0) { var t = x0; x0 = x1; x1 = t; }
    for (var x = Math.round(x0); x <= Math.round(x1); x++) set(x, y, typeof c === 'function' ? c(x, y) : c);
  }
  function rect(x0, y0, x1, y1, c) {
    for (var y = Math.round(y0); y <= Math.round(y1); y++) span(y, x0, x1, c);
  }
  function oval(cx, cy, rx, ry, fn) {
    for (var y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (var x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        var dx = (x - cx) / rx, dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1.02) fn(x, y, dx, dy);
      }
    }
  }
  function shadeOval(cx, cy, rx, ry, r) {
    oval(cx, cy, rx, ry, function (x, y, dx, dy) {
      var l = -dx * 0.75 - dy * 0.85;
      set(x, y, l > 0.45 ? r[2] : l < -0.35 ? r[0] : r[1]);
    });
  }
  function limb(a, b, t0, t1, r) {
    var len = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    var steps = Math.ceil(len * 3);
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      var cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      var rad = (t0 + (t1 - t0) * t) / 2;
      for (var oy = -4; oy <= 4; oy++) for (var ox = -4; ox <= 4; ox++) {
        if (ox * ox + oy * oy > rad * rad + 0.35) continue;
        var lit = -ox * 0.8 - oy * 0.6;
        set(cx + ox, cy + oy, lit > rad * 0.45 ? r[2] : lit < -rad * 0.45 ? r[0] : r[1]);
      }
    }
  }
  function tri(A, B, C, fn) {
    var minX = Math.floor(Math.min(A[0], B[0], C[0])), maxX = Math.ceil(Math.max(A[0], B[0], C[0]));
    var minY = Math.floor(Math.min(A[1], B[1], C[1])), maxY = Math.ceil(Math.max(A[1], B[1], C[1]));
    for (var yy = minY; yy <= maxY; yy++) for (var xx = minX; xx <= maxX; xx++) {
      var d1 = (xx - B[0]) * (A[1] - B[1]) - (A[0] - B[0]) * (yy - B[1]);
      var d2 = (xx - C[0]) * (B[1] - C[1]) - (B[0] - C[0]) * (yy - C[1]);
      var d3 = (xx - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (yy - A[1]);
      var neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) fn(xx, yy);
    }
  }

  var ELEM = { 'claude-code': P.ember, 'codex': P.ocean, 'gemini-cli': P.arcane, 'anthropic-api': P.rose, 'openai-compatible': P.steel, 'shell': P.earth };
  var elem = ELEM[adapter] || P.steel;
  var skin = pick([P.skin, P.skin, P.umber, P.earth]);
  var hair = pick([P.gold, P.ember, P.ink, P.steel, P.rose, P.ocean, P.arcane, P.earth]);
  var hairStyle = Math.floor(rnd() * 3);
  var build = pr.build || pick(['feminine', 'masculine']);
  var fem = build === 'feminine';
  if (fem) hairStyle = pick([1, 2, 2]);
  if (race === 'lizardfolk') skin = P.forest;
  if (race === 'demonkin') skin = [P.ink[2], P.ink[3], P.steel[1], P.steel[2]];
  if (race === 'automaton') { skin = P.steel; hair = P.steel; }
  if (race === 'dwarf') hair = pick([P.ember, P.earth, P.steel, P.gold]);
  var named = function (n) { return n === 'demon' ? [P.ink[2], P.ink[3], P.steel[1], P.steel[2]] : P[n]; };
  if (pr.hair && named(pr.hair)) hair = named(pr.hair);
  if (pr.skin && named(pr.skin)) skin = named(pr.skin);

  var robeTone = pick([P.arcane, P.ocean]);
  var novice = ['#26342a', '#46584a', '#748a7a', '#b4c4b8'];
  var outfit = tier === 0 ? novice : ({ fighter: P.steel, mage: robeTone, cleric: P.steel, thief: P.forest, bard: P.ember })[job];
  var pants = tier === 0 ? ['#141e18', '#26342a', '#46584a', '#748a7a'] : ({ fighter: P.night, mage: P.ink, cleric: P.night, thief: P.ink, bard: P.night })[job];
  var cape = job === 'bard' ? P.ember : (job === 'fighter' ? P.ember : elem);
  var robed = tier > 0 && (job === 'mage' || job === 'cleric');
  var dwarf = race === 'dwarf';
  var drop = dwarf ? 5 : 0;

  // Pose shifts the whole figure. Attack lunges right; victory lifts the weapon arm.
  var lean = pose === 'attack' ? 4 : 0;
  var crouch = job === 'thief' ? 4 : 0;
  var hx = 18 + lean, hy = 8 + drop + crouch;
  if (pose === 'victory') hy -= 1;
  var chestY = hy + 9;
  var hipY = chestY + (job === 'thief' ? 8 : 11);
  var ground = 50;

  // ---------- Behind the body ----------
  if (race === 'fae') {
    tri([hx - 2, chestY], [hx - 16, chestY - 14], [hx - 8, chestY + 2], function (x, y) {
      set(x, y, ((x + y) & 1) ? P.ocean[3] : P.ocean[2]);
    });
    tri([hx - 3, chestY + 2], [hx - 14, chestY + 8], [hx - 6, chestY + 12], function (x, y) {
      set(x, y, ((x + y) & 1) ? P.rose[3] : P.rose[2]);
    });
    set(hx - 12, chestY - 8, '#ffffff');
  }
  if (tier >= 2 || job === 'bard' || (job === 'fighter' && tier >= 1)) {
    var capeTop = chestY - 1;
    for (var cy = capeTop; cy <= hipY + 8; cy++) {
      var flare = 4 + Math.floor((cy - capeTop) * 0.55) + (pose === 'attack' ? 2 : 0);
      var left = hx - 6 - flare;
      var right = hx - 1;
      span(cy, left, right, function (x) {
        if (x <= left + 1) return cape[2];
        if ((x + cy) % 6 === 0) return cape[0];
        return x < hx - 4 ? cape[1] : cape[0];
      });
    }
  }
  if (race === 'beastkin' || race === 'lizardfolk' || race === 'demonkin') {
    var tail = race === 'beastkin' ? hair : skin;
    var tx = hx - 8, ty = hipY + 2;
    limb([hx - 3, hipY], [tx, ty + 4], race === 'lizardfolk' ? 4 : 3, 2, tail);
    limb([tx, ty + 4], [tx - 6, race === 'lizardfolk' ? ground - 1 : ty - 2], 2, 1, tail);
    if (race === 'beastkin') { set(tx - 6, ty - 3, hair[2]); set(tx - 7, ty - 2, hair[3]); }
    if (race === 'demonkin') { set(tx - 6, ty - 3, P.ember[2]); set(tx - 7, ty - 2, P.ember[1]); set(tx - 5, ty - 4, P.ember[2]); }
  }
  if (fem && race !== 'automaton' && race !== 'lizardfolk' && hairStyle === 2) {
    for (var hyy = hy + 2; hyy <= chestY + 8; hyy++) {
      var hw = 3 + Math.floor((hyy - hy) * 0.15);
      span(hyy, hx - 7 - hw, hx - 4, function (x, y) { return (x + y) % 4 === 0 ? hair[0] : hair[1]; });
    }
  }
  // Mage and cleric weapons sit behind the body so the robe does not swallow them.
  if (job === 'mage' && tier > 0) {
    var staffX = pose === 'victory' ? hx + 8 : (pose === 'attack' ? hx + 11 : 6);
    var staffTop = pose === 'victory' ? 1 : hy - 3;
    var staffBot = pose === 'victory' ? chestY + 2 : ground;
    limb([staffX, staffTop], [staffX + (pose === 'attack' ? 4 : 0), staffBot], 2, 2, P.earth);
    shadeOval(staffX, staffTop - 1, 3, 3, elem);
    set(staffX - 1, staffTop - 2, '#ffffff');
    if (pose === 'attack') {
      for (var bolt = 0; bolt < 8; bolt++) set(staffX + 6 + bolt, staffTop + 2 - (bolt % 2), bolt < 4 ? elem[3] : elem[2]);
    }
  }
  if (job === 'cleric' && tier > 0) {
    var crookX = pose === 'victory' ? hx + 7 : (pose === 'attack' ? 34 : 32);
    var crookTop = pose === 'victory' ? 2 : hy - 2;
    limb([crookX, crookTop], [pose === 'attack' ? crookX - 2 : crookX, pose === 'victory' ? chestY + 4 : ground], 2, 2, P.earth);
    span(crookTop - 2, crookX - 3, crookX + 3, P.gold[2]);
    span(crookTop, crookX - 1, crookX + 1, P.gold[1]);
    set(crookX, crookTop - 4, elem[3]);
    set(crookX, crookTop - 3, P.gold[3]);
  }

  // ---------- Legs ----------
  var fFoot = pose === 'attack' ? 30 : (job === 'thief' ? 28 : 26);
  var bFoot = pose === 'attack' ? 6 : (job === 'thief' ? 8 : 12);
  if (pose === 'victory') { fFoot = 27; bFoot = 13; }
  if (!robed) {
    var legR = fem && tier > 0 && (job === 'fighter' || job === 'bard') ? skin : pants;
    limb([hx - 3, hipY], [bFoot + 1, ground - 6], fem ? 4 : 5, 3, legR);
    limb([hx + 2, hipY], [fFoot - 1, ground - 6], fem ? 4 : 5, 3, legR);
    limb([bFoot + 1, ground - 6], [bFoot, ground - 1], 4, 3, P.earth);
    limb([fFoot - 1, ground - 6], [fFoot + 1, ground - 1], 4, 3, P.earth);
    span(ground, bFoot - 2, bFoot + 2, P.earth[0]);
    span(ground, fFoot - 1, fFoot + 3, P.earth[0]);
    set(fFoot + 2, ground - 2, P.earth[2]);
    if (job === 'fighter' && tier > 0) { set(fFoot - 1, ground - 7, P.steel[2]); set(fFoot, ground - 7, P.steel[3]); }
  }

  // ---------- Body ----------
  var shoulder = fem ? 6 : 7;
  if (robed) {
    for (var ry = chestY - 1; ry <= ground; ry++) {
      var t = (ry - chestY) / Math.max(1, ground - chestY);
      var half = 5 + t * 7;
      span(ry, hx - half, hx + half - 1, function (x, y) {
        var l = hx - x;
        var c = l > 3 ? outfit[2] : l < -3 ? outfit[0] : outfit[1];
        if (y >= ground - 1) c = outfit[0];
        if ((x + y * 2) % 9 === 0 && l < 2) c = outfit[0];
        return c;
      });
    }
    span(ground - 2, hx - 11, hx + 10, job === 'cleric' ? P.gold[1] : P.gold[0]);
    span(chestY + 2, hx - 4, hx + 3, outfit[0]);
    if (job === 'cleric') {
      span(chestY + 1, hx, hx, P.gold[2]);
      span(chestY + 3, hx - 2, hx + 2, P.gold[2]);
    }
    // feet under the hem
    span(ground, hx + 2, hx + 5, P.earth[0]);
  } else {
    for (var ty = chestY - 2; ty <= hipY; ty++) {
      var u = (ty - (chestY - 2)) / Math.max(1, hipY - (chestY - 2));
      var halfT = shoulder - (fem ? u * 1.5 : u * 0.4);
      span(ty, hx - halfT, hx + halfT, function (x) {
        var l = hx - x;
        return l > 2 ? outfit[2] : l < -2 ? outfit[0] : outfit[1];
      });
    }
    // belt
    span(hipY - 1, hx - shoulder + 1, hx + shoulder - 1, tier >= 2 ? P.gold[1] : P.earth[1]);
    set(hx, hipY - 1, tier >= 2 ? P.gold[3] : P.gold[1]);
    if (tier >= 1) { set(hx + 2, chestY + 1, elem[2]); set(hx + 3, chestY + 1, elem[1]); }
    if (fem && tier > 0 && (job === 'fighter' || job === 'bard')) {
      var skirt = job === 'fighter' ? P.steel : P.ember;
      for (var sy = hipY; sy <= hipY + 6; sy++) {
        var sw = 5 + (sy - hipY);
        span(sy, hx - sw, hx + sw - 1, function (x) { return x < hx - 1 ? skirt[2] : skirt[1]; });
      }
      span(hipY + 6, hx - 11, hx + 9, job === 'fighter' ? P.gold[1] : P.ember[3]);
    }
    if (job === 'fighter' && tier > 0) {
      shadeOval(hx - shoulder + 1, chestY - 1, 3, 2, P.steel);
      shadeOval(hx + shoulder - 1, chestY - 1, 3, 2, P.steel);
      set(hx + shoulder, chestY - 2, P.steel[3]);
    }
    if (job === 'thief' && tier > 0) {
      limb([hx - 1, hy + 6], [hx - 12, hy + 9], 3, 2, P.ember);
      set(hx - 12, hy + 8, P.ember[2]);
    }
  }

  // ---------- Back arm ----------
  var bHand = pose === 'attack' ? [hx - 8, chestY + 2] : [hx - 7, chestY + 8];
  if (pose === 'victory') bHand = [hx - 8, chestY + 4];
  limb([hx - shoulder + 1, chestY], [bHand[0], bHand[1]], 4, 3, outfit);
  set(bHand[0], bHand[1], skin[1]); set(bHand[0] - 1, bHand[1], skin[0]);

  // ---------- Head ----------
  // A larger head than the old sprite, so the face still reads at battle scale.
  shadeOval(hx, hy, 6, 6, skin);
  span(hy + 5, hx - 3, hx + 4, skin[1]);
  set(hx + 5, hy + 2, skin[2]);
  set(hx + 6, hy + 1, skin[2]);
  // neck
  span(hy + 6, hx - 1, hx + 2, skin[1]);
  span(hy + 7, hx - 1, hx + 2, skin[0]);

  // face, drawn before hair so bangs can overlap the forehead
  var eye = race === 'automaton' ? elem[2] : P.ink[0];
  var iris = race === 'automaton' ? elem[3] : (race === 'lizardfolk' || race === 'demonkin' ? P.gold[2] : P.ocean[1]);
  // far eye
  set(hx + 1, hy, eye); set(hx + 1, hy + 1, iris);
  // near eye, two pixels wide
  set(hx + 3, hy - 1, P.ink[1]); set(hx + 4, hy - 1, P.ink[1]);
  set(hx + 3, hy, eye); set(hx + 4, hy, eye);
  set(hx + 3, hy + 1, iris); set(hx + 4, hy + 1, '#ffffff');
  set(hx + 5, hy + 2, skin[0]);
  set(hx + 3, hy + 3, fem ? P.rose[1] : P.rose[0]);
  set(hx + 4, hy + 3, P.rose[0]);
  if (fem) { set(hx + 2, hy - 1, P.ink[1]); set(hx + 5, hy, P.ink[1]); }

  // ears and snout
  if (race === 'elf' || race === 'fae') {
    set(hx - 6, hy, skin[2]); set(hx - 7, hy - 1, skin[2]); set(hx - 8, hy - 2, skin[1]); set(hx - 9, hy - 3, skin[1]);
    set(hx - 6, hy + 1, skin[1]);
  } else if (race !== 'automaton' && race !== 'lizardfolk') {
    set(hx - 6, hy + 1, skin[1]); set(hx - 6, hy + 2, skin[0]);
  }
  if (race === 'lizardfolk') {
    span(hy + 1, hx + 5, hx + 8, skin[1]);
    span(hy + 2, hx + 5, hx + 8, skin[0]);
    set(hx + 8, hy + 1, skin[2]);
    set(hx + 7, hy + 2, P.ink[1]);
  }

  // hair
  if (race === 'automaton') {
    oval(hx, hy - 2, 6, 5, function (x, y, dx, dy) { if (dy < 0.35) set(x, y, dx < -0.2 ? P.steel[2] : P.steel[1]); });
    span(hy, hx - 1, hx + 5, elem[2]);
    set(hx + 4, hy, elem[3]);
    set(hx - 2, hy - 7, P.steel[2]); set(hx - 3, hy - 8, elem[2]);
  } else if (race === 'lizardfolk') {
    for (var cr = 0; cr < 4; cr++) { set(hx - 4 + cr * 2, hy - 6 - (cr % 2), elem[2]); set(hx - 4 + cr * 2, hy - 5, elem[1]); }
  } else {
    oval(hx - 1, hy - 2, 7, 6, function (x, y, dx, dy) {
      if (y > hy - 1 && x > hx - 2) return;
      if (y > hy + 1) return;
      set(x, y, dx < -0.35 ? hair[0] : (dx + dy < -0.7 ? hair[2] : hair[1]));
    });
    // bangs
    span(hy - 2, hx - 1, hx + 4, hair[1]);
    set(hx + 4, hy - 1, hair[0]);
    set(hx + 5, hy - 1, hair[1]);
    set(hx - 2, hy - 6, hair[3]);
    set(hx - 1, hy - 6, hair[2]);
    if (!fem && hairStyle === 1) {
      for (var sp = 0; sp < 3; sp++) {
        var sx = hx - 4 + sp * 3;
        set(sx, hy - 8, hair[2]); set(sx, hy - 7, hair[1]); set(sx + 1, hy - 7, hair[0]);
      }
    }
    if (fem || hairStyle === 2) {
      for (var lock = 0; lock < 7; lock++) set(hx - 6, hy + lock, lock % 2 ? hair[0] : hair[1]);
    }
  }
  if (race === 'dwarf') {
    for (var by = hy + 3; by <= hy + 11; by++) {
      var bw = 2 + Math.floor((by - hy - 3) * 0.45);
      span(by, hx - bw, hx + bw + 1, function (x, y) { return (x + y) % 3 === 0 ? hair[0] : hair[1]; });
    }
    set(hx + 2, hy + 4, hair[2]);
  }
  if (race === 'beastkin') {
    tri([hx - 5, hy - 4], [hx - 1, hy - 5], [hx - 4, hy - 12], function (x, y) { set(x, y, hair[1]); });
    tri([hx + 1, hy - 5], [hx + 4, hy - 4], [hx + 3, hy - 11], function (x, y) { set(x, y, hair[1]); });
    set(hx - 4, hy - 8, P.rose[2]); set(hx + 3, hy - 8, P.rose[2]);
  }
  if (race === 'demonkin') {
    limb([hx - 3, hy - 4], [hx - 6, hy - 9], 2, 1, [P.ink[2], P.ink[3], P.steel[1], P.steel[2]]);
    limb([hx + 2, hy - 5], [hx + 5, hy - 10], 2, 1, [P.ink[2], P.ink[3], P.steel[1], P.steel[2]]);
    set(hx - 6, hy - 9, P.steel[2]); set(hx + 5, hy - 10, P.steel[3]);
  }

  // job headgear, tier 1 and up
  if (tier > 0 && job === 'mage') {
    span(hy - 3, hx - 8, hx + 7, outfit[0]);
    span(hy - 4, hx - 7, hx + 6, P.gold[1]);
    for (var hatY = -1; hatY <= hy - 5; hatY++) {
      var hatHalf = Math.max(1, Math.round((hatY + 1) * 0.42));
      var hatMid = hx - 2 - Math.round((hy - 5 - hatY) * 0.35);
      span(hatY, hatMid - hatHalf, hatMid + hatHalf, function (x) { return x < hatMid ? outfit[2] : outfit[1]; });
    }
    set(hx - 2, 0, outfit[2]);
    set(hx + 1, hy - 8, elem[3]);
  }
  if (tier > 0 && job === 'thief') {
    oval(hx, hy - 1, 7, 6, function (x, y, dx, dy) {
      if (y > hy + 1 && x > hx - 1) return;
      if (y > hy + 2) return;
      set(x, y, dx < -0.2 ? outfit[0] : outfit[1]);
    });
    span(hy - 1, hx - 2, hx + 5, outfit[0]);
    // eyes stay visible under the hood
    set(hx + 1, hy, eye); set(hx + 1, hy + 1, iris);
    set(hx + 3, hy, eye); set(hx + 4, hy, eye);
    set(hx + 3, hy + 1, iris); set(hx + 4, hy + 1, '#ffffff');
  }
  if (tier > 0 && job === 'bard') {
    span(hy - 4, hx - 6, hx + 5, P.ember[1]);
    span(hy - 5, hx - 5, hx + 4, P.ember[2]);
    set(hx - 6, hy - 6, elem[2]); set(hx - 7, hy - 8, elem[3]); set(hx - 8, hy - 9, elem[2]);
  }
  if (tier > 0 && job === 'cleric') {
    oval(hx - 1, hy - 2, 7, 6, function (x, y, dx, dy) {
      if (y >= hy - 1 && x >= hx - 1 && x <= hx + 6 && y <= hy + 4) return;
      set(x, y, dx < 0 ? P.steel[2] : P.steel[1]);
    });
    span(hy - 4, hx - 5, hx + 2, P.gold[1]);
    // redraw the face over the hood opening
    set(hx + 1, hy, eye); set(hx + 1, hy + 1, iris);
    set(hx + 3, hy, eye); set(hx + 4, hy, eye);
    set(hx + 3, hy + 1, iris); set(hx + 4, hy + 1, '#ffffff');
    set(hx + 3, hy + 3, P.rose[1]);
  }
  if (job === 'fighter' && tier >= 2) {
    span(hy - 4, hx - 5, hx + 5, P.steel[2]);
    span(hy - 3, hx - 6, hx + 5, P.steel[1]);
    set(hx + 5, hy - 3, P.steel[3]);
  }
  if (tier >= 4) {
    span(hy - 7, hx - 3, hx + 3, P.gold[1]);
    set(hx - 3, hy - 8, P.gold[2]); set(hx, hy - 9, P.gold[3]); set(hx + 3, hy - 8, P.gold[2]);
  }

  // ---------- Front arm and weapon ----------
  var fHand;
  if (pose === 'attack') fHand = [Math.min(34, hx + 11), chestY + 1];
  else if (pose === 'victory') fHand = [hx + 5, hy + 1];
  else fHand = [hx + 8, chestY + 5];
  if (job === 'mage') fHand = pose === 'attack' ? [hx + 10, chestY - 1] : [hx + 8, chestY + 2];
  if (job === 'bard' && pose === 'idle') fHand = [hx + 8, chestY + 4];

  if (job === 'fighter' || tier === 0) {
    var tip, grip = fHand;
    if (tier === 0) tip = [fHand[0] + 6, fHand[1] - 8];
    else if (pose === 'attack') tip = [39, chestY];
    else if (pose === 'victory') tip = [fHand[0] + 1, -1];
    else tip = [Math.min(38, fHand[0] + 7), Math.max(1, fHand[1] - 13)];
    limb(grip, tip, tier === 0 ? 2 : 2, 1, tier === 0 ? P.earth : [P.steel[1], P.steel[2], P.steel[3], P.steel[3]]);
    if (tier > 0) {
      var dx = tip[0] - grip[0], dy = tip[1] - grip[1], dl = Math.max(1, Math.hypot(dx, dy));
      for (var gq = -3; gq <= 3; gq++) set(grip[0] + dx / dl * 2 - gq * dy / dl, grip[1] + dy / dl * 2 + gq * dx / dl, P.gold[1]);
      set(tip[0], tip[1], '#ffffff');
    }
  } else if (job === 'thief') {
    var dTip = pose === 'attack' ? [fHand[0] + 6, fHand[1] - 1] : [fHand[0] + 4, fHand[1] + 2];
    if (pose === 'victory') dTip = [fHand[0] + 1, fHand[1] - 6];
    limb(fHand, dTip, 2, 1, [P.steel[1], P.steel[2], P.steel[3], P.steel[3]]);
    set(dTip[0], dTip[1], '#ffffff');
  } else if (job === 'bard') {
    var lx = pose === 'victory' ? hx + 4 : hx + 6;
    var ly = pose === 'victory' ? chestY - 2 : chestY + 5;
    shadeOval(lx, ly, 5, 4, P.earth);
    set(lx, ly, P.ink[1]); set(lx + 1, ly, P.gold[1]);
    limb([lx + 3, ly - 2], [lx + 8, ly - 10], 2, 1, P.earth);
    set(lx + 8, ly - 11, P.gold[2]);
  } else if (job === 'mage' && pose !== 'attack') {
    shadeOval(fHand[0] + 1, fHand[1] - 2, 2, 2, elem);
    set(fHand[0] + 1, fHand[1] - 3, '#ffffff');
  }

  limb([hx + shoulder - 1, chestY], fHand, 4, 3, outfit);
  set(fHand[0], fHand[1], skin[2]); set(fHand[0] + 1, fHand[1], skin[1]);
  // Raised staves are drawn last so the victory pose reads at battle size.
  if (tier > 0 && pose === 'victory' && (job === 'mage' || job === 'cleric')) {
    var upX = hx + 8;
    limb([upX, chestY + 1], [upX, 2], 2, 2, P.earth);
    if (job === 'mage') { shadeOval(upX, 2, 3, 3, elem); set(upX - 1, 1, '#ffffff'); }
    else { span(1, upX - 3, upX + 3, P.gold[2]); set(upX, 0, elem[3]); }
    set(upX, chestY, skin[2]);
  }

  if (cursed) {
    set(hx - 8, hy - 3, P.arcane[3]); set(hx - 9, hy - 2, P.arcane[2]);
    set(hx - 8, hy - 1, P.arcane[2]); set(hx - 9, hy, P.arcane[1]);
  }

  var line = cursed ? P.arcane[1] : P.ink[1];
  var out = [];
  for (var yy = 0; yy < H; yy++) {
    var r2 = [];
    for (var xx = 0; xx < W; xx++) {
      var c3 = g[yy][xx];
      if (!c3) {
        var n = (yy > 0 && g[yy - 1][xx]) || (yy < H - 1 && g[yy + 1][xx]) || (xx > 0 && g[yy][xx - 1]) || (xx < W - 1 && g[yy][xx + 1]);
        if (n) c3 = line;
      }
      r2.push(c3);
    }
    out.push(r2);
  }
  return { W: W, H: H, grid: out };
}
if (typeof module !== 'undefined') module.exports = hero2;

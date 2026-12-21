// Battle sprites, 42 x 54, three-quarter view facing right.
// Early-2000s RPG language: hair silhouette, class gear, cel shading, readable poses.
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
  if (['fighter', 'mage', 'cleric', 'thief', 'bard'].indexOf(job) < 0) job = 'fighter';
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
  function limb(a, b, t0, t1, r) {
    var len = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    var steps = Math.ceil(len * 3);
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      var cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      var rad = (t0 + (t1 - t0) * t) / 2;
      for (var oy = -6; oy <= 6; oy++) for (var ox = -6; ox <= 6; ox++) {
        if (ox * ox + oy * oy > rad * rad + 0.35) continue;
        var lit = -ox * 0.85 - oy * 0.45;
        set(cx + ox, cy + oy, lit > rad * 0.28 ? r[2] : lit < -rad * 0.32 ? r[0] : r[1]);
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
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) fn(xx, yy);
    }
  }

  var ELEM = { 'claude-code': P.ember, 'codex': P.ocean, 'gemini-cli': P.arcane, 'anthropic-api': P.rose, 'openai-compatible': P.steel, 'shell': P.earth };
  var elem = ELEM[adapter] || P.steel;
  var skin = pick([P.skin, P.skin, P.umber, P.earth]);
  var hair = pick([P.gold, P.ember, P.ink, P.steel, P.rose, P.ocean, P.arcane, P.earth]);
  var build = pr.build || pick(['feminine', 'masculine']);
  var fem = build === 'feminine';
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
  var cape = job === 'bard' ? P.rose : job === 'fighter' ? P.ember : elem;
  var robed = tier > 0 && (job === 'mage' || job === 'cleric');
  var drop = race === 'dwarf' ? 3 : 0;
  var lean = pose === 'attack' ? 2 : 0;
  var crouch = job === 'thief' ? 2 : 0;
  var hx = 16 + lean, hy = 10 + drop + crouch;
  if (pose === 'victory') hy -= 1;
  var chest = hy + 9;
  var hip = chest + (robed ? 8 : job === 'thief' ? 7 : 9);
  var ground = 50;

  // Wings, cape, tail, and long hair sit behind the body.
  if (race === 'fae') {
    tri([hx - 1, chest + 1], [hx - 14, chest - 12], [hx - 6, chest + 2], function (x, y) {
      set(x, y, (x + y) % 3 === 0 ? P.ocean[3] : P.ocean[2]);
    });
    tri([hx - 2, chest + 3], [hx - 13, chest + 11], [hx - 4, chest + 8], function (x, y) {
      set(x, y, (x + y) % 2 ? P.rose[2] : P.rose[3]);
    });
    set(hx - 10, chest - 6, '#ffffff');
  }
  if (tier >= 1 && (job === 'fighter' || job === 'bard' || tier >= 3)) {
    var capeTop = chest - 1;
    var capeBot = hip + (pose === 'attack' ? 8 : 10);
    for (var cy = capeTop; cy <= capeBot; cy++) {
      var flare = 4 + Math.floor((cy - capeTop) * 0.7) + (pose === 'attack' ? 2 : 0);
      span(cy, hx - 4 - flare, hx - 2, function (x, y) {
        if (x <= hx - 3 - flare) return cape[2];
        if (y > capeBot - 2) return cape[0];
        return x < hx - 6 ? cape[2] : cape[1];
      });
    }
  }
  if (race === 'beastkin' || race === 'lizardfolk' || race === 'demonkin') {
    var tail = race === 'beastkin' ? hair : skin;
    limb([hx - 1, hip + 1], [hx - 9, hip + 4], 3, 2, tail);
    limb([hx - 9, hip + 4], [hx - 14, race === 'lizardfolk' ? ground - 3 : hip - 2], 2, 1, tail);
    if (race === 'beastkin') set(hx - 14, hip - 3, hair[3]);
    if (race === 'demonkin') { set(hx - 14, hip - 3, P.ember[2]); set(hx - 15, hip - 2, P.ember[1]); }
  }
  if (fem && race !== 'automaton' && race !== 'lizardfolk' && job !== 'thief') {
    for (var ly = hy + 2; ly <= chest + 12; ly++) {
      var sway = Math.round(Math.sin(ly * 0.4) * 1.2);
      span(ly, hx - 9 + sway, hx - 5 + sway, function (x, y) {
        return x <= hx - 8 + sway ? hair[2] : (y % 4 === 0 ? hair[0] : hair[1]);
      });
    }
    set(hx - 8, chest + 13, hair[0]);
  }

  // Legs.
  var fFoot = pose === 'attack' ? 28 : job === 'thief' ? 26 : 24;
  var bFoot = pose === 'attack' ? 8 : job === 'thief' ? 10 : 12;
  if (!robed) {
    var leg = fem && tier > 0 && (job === 'fighter' || job === 'bard') ? skin : pants;
    limb([hx - 2, hip], [bFoot + 1, ground - 6], fem ? 3.4 : 4.2, 2.6, leg);
    limb([hx + 2, hip], [fFoot - 1, ground - 6], fem ? 3.4 : 4.2, 2.6, leg);
    limb([bFoot + 1, ground - 6], [bFoot, ground - 1], 3.4, 3.2, P.earth);
    limb([fFoot - 1, ground - 6], [fFoot + 1, ground - 1], 3.6, 3.2, P.earth);
    span(ground, bFoot - 2, bFoot + 2, P.earth[0]);
    span(ground, fFoot - 1, fFoot + 3, P.earth[0]);
    set(fFoot + 1, ground - 2, P.earth[3]);
    if (job === 'fighter' && tier > 0) {
      span(ground - 7, fFoot - 2, fFoot + 1, P.steel[2]);
      span(ground - 7, bFoot, bFoot + 2, P.steel[1]);
    }
  }

  // Torso and class costume.
  var shoulder = fem ? 5.5 : 6.5;
  if (robed) {
    for (var ry = chest - 1; ry <= ground; ry++) {
      var t = (ry - chest) / Math.max(1, ground - chest);
      var half = 4.5 + t * 7.5;
      span(ry, hx - half, hx + half - 0.5, function (x, y) {
        var l = hx - x;
        var c = l > 2.5 ? outfit[2] : l < -2.5 ? outfit[0] : outfit[1];
        if (y > ground - 2) c = outfit[0];
        if (Math.abs(x - hx) < 0.6) c = outfit[0];
        return c;
      });
    }
    span(chest, hx - 4, hx + 3, outfit[2]);
    span(chest + 1, hx - 3, hx + 2, job === 'cleric' ? P.gold[2] : P.gold[1]);
    span(hip, hx - 5, hx + 4, P.gold[1]);
    span(ground - 1, hx - 11, hx + 9, job === 'cleric' ? P.gold[2] : P.gold[1]);
    if (job === 'cleric') {
      span(chest + 3, hx, hx, P.gold[2]);
      span(chest + 5, hx - 2, hx + 2, P.gold[2]);
    }
    span(ground, hx + 1, hx + 4, P.earth[0]);
  } else {
    for (var ty = chest - 2; ty <= hip; ty++) {
      var u = (ty - (chest - 2)) / Math.max(1, hip - (chest - 2));
      var halfT = shoulder - u * (fem ? 1.4 : 0.6);
      span(ty, hx - halfT, hx + halfT, function (x) {
        var l = hx - x;
        return l > 1.6 ? outfit[2] : l < -1.6 ? outfit[0] : outfit[1];
      });
    }
    span(chest - 2, hx - shoulder, hx + shoulder, outfit[2]);
    span(hip - 1, hx - shoulder + 1, hx + shoulder - 1, tier >= 2 ? P.gold[2] : P.earth[1]);
    set(hx + 1, hip - 1, P.gold[3]);
    set(hx + 2, chest + 1, elem[3]);
    if (job === 'fighter' && tier > 0) {
      oval(hx - shoulder - 0.5, chest - 1, 3.2, 2.4, function (x, y, dx, dy) {
        set(x, y, dy < -0.2 ? P.steel[3] : dx < 0 ? P.steel[2] : P.steel[1]);
      });
      oval(hx + shoulder + 0.5, chest - 1, 3.2, 2.4, function (x, y, dx, dy) {
        set(x, y, dy < -0.2 ? P.steel[3] : dx < 0 ? P.steel[2] : P.steel[0]);
      });
      span(chest + 1, hx - 3, hx + 3, P.steel[3]);
      span(chest + 2, hx - 3, hx + 3, P.steel[2]);
      span(chest + 4, hx - 2, hx + 2, P.night[1]);
      set(hx - 1, chest + 2, P.steel[3]);
    }
    if (fem && tier > 0 && (job === 'fighter' || job === 'bard')) {
      var skirt = job === 'fighter' ? P.steel : P.ember;
      for (var sy = hip; sy <= hip + 5; sy++) {
        var sw = 4.5 + (sy - hip) * 0.9;
        span(sy, hx - sw, hx + sw - 1, function (x) { return x < hx ? skirt[2] : skirt[1]; });
      }
      span(hip + 5, hx - 9, hx + 7, P.gold[1]);
    }
    if (job === 'thief' && tier > 0) {
      limb([hx + 1, hy + 7], [hx - 11, hy + 11], 2.4, 1.6, P.ember);
      set(hx - 12, hy + 10, P.ember[3]);
      set(hx - 11, hy + 12, P.ember[1]);
    }
    if (job === 'bard' && tier > 0) span(chest - 1, hx - 3, hx + 3, P.gold[2]);
  }

  // Back arm.
  var bHand = pose === 'attack' ? [hx - 8, chest + 2] : pose === 'victory' ? [hx - 7, chest] : [hx - 6, chest + 6];
  limb([hx - shoulder + 1, chest], bHand, 3.2, 2.4, outfit);
  set(bHand[0], bHand[1], skin[1]);

  // Head.
  oval(hx, hy, 7.2, 7.4, function (x, y, dx, dy) {
    var c = skin[2];
    if (dx < -0.4 && dy < 0.2) c = skin[3];
    else if (dx > 0.5 || dy > 0.62) c = skin[1];
    set(x, y, c);
  });
  span(hy + 6, hx - 2, hx + 3, skin[1]);
  set(hx + 6, hy + 1, skin[3]);
  set(hx + 7, hy + 2, skin[2]);

  var eyeDark = race === 'automaton' ? elem[1] : P.ink[0];
  var iris = race === 'automaton' ? elem[3] : (race === 'lizardfolk' || race === 'demonkin' ? P.gold[2] : P.ocean[2]);
  span(hy - 2, hx + 1, hx + 2, hair[0]);
  span(hy - 2, hx + 4, hx + 6, hair[0]);
  set(hx + 1, hy, '#ffffff'); set(hx + 2, hy, iris);
  set(hx + 1, hy + 1, iris); set(hx + 2, hy + 1, eyeDark);
  set(hx + 4, hy - 1, P.ink[0]); set(hx + 5, hy - 1, P.ink[0]); set(hx + 6, hy - 1, P.ink[1]);
  set(hx + 4, hy, '#ffffff'); set(hx + 5, hy, iris); set(hx + 6, hy, eyeDark);
  set(hx + 4, hy + 1, iris); set(hx + 5, hy + 1, '#ffffff'); set(hx + 6, hy + 1, eyeDark);
  set(hx + 5, hy + 2, skin[1]);
  set(hx + 4, hy + 3, fem ? P.rose[2] : P.rose[1]);
  set(hx + 5, hy + 4, pose === 'victory' ? P.rose[2] : skin[1]);
  if (fem) set(hx + 7, hy, P.ink[1]);

  if (race === 'elf' || race === 'fae') {
    set(hx - 7, hy, skin[2]); set(hx - 8, hy - 1, skin[2]); set(hx - 9, hy - 2, skin[1]); set(hx - 10, hy - 3, skin[3]);
  } else if (race !== 'automaton' && race !== 'lizardfolk') {
    set(hx - 7, hy + 1, skin[1]); set(hx - 7, hy + 2, skin[0]);
  }
  if (race === 'lizardfolk') {
    span(hy + 1, hx + 6, hx + 9, skin[1]);
    span(hy + 2, hx + 6, hx + 8, skin[0]);
    set(hx + 9, hy + 1, skin[2]);
  }

  // Hair silhouette.
  if (race === 'automaton') {
    oval(hx, hy - 2, 6.5, 5, function (x, y, dx, dy) { if (dy < 0.35) set(x, y, dx < 0 ? P.steel[2] : P.steel[1]); });
    span(hy, hx, hx + 5, elem[2]);
    set(hx + 4, hy, '#ffffff');
    set(hx - 1, hy - 8, elem[3]);
  } else if (race === 'lizardfolk') {
    for (var cr = 0; cr < 4; cr++) {
      set(hx - 3 + cr * 2, hy - 7 - (cr % 2), elem[2]);
      set(hx - 3 + cr * 2, hy - 6, elem[1]);
    }
  } else {
    oval(hx - 0.5, hy - 3, 8, 6.6, function (x, y, dx, dy) {
      if (y > hy && x > hx - 1) return;
      if (y > hy + 2) return;
      var c = dx < -0.1 ? hair[2] : hair[1];
      if (dx + dy < -0.55) c = hair[3];
      if ((Math.round(x) % 3 === 0) && dx < 0.15 && dy > -0.2) c = hair[0];
      set(x, y, c);
    });
    // bangs and a lit crown
    set(hx - 2, hy - 1, hair[2]); set(hx - 1, hy - 1, hair[1]); set(hx, hy, hair[1]);
    set(hx + 2, hy - 1, hair[0]); set(hx + 4, hy - 2, hair[1]); set(hx + 6, hy - 2, hair[0]);
    set(hx - 3, hy - 7, hair[3]); set(hx - 2, hy - 8, hair[3]); set(hx + 1, hy - 8, hair[2]);
    if (!fem) {
      set(hx - 6, hy - 8, hair[2]); set(hx - 5, hy - 10, hair[3]);
      set(hx - 1, hy - 10, hair[2]); set(hx, hy - 11, hair[3]);
      set(hx + 3, hy - 9, hair[1]); set(hx + 4, hy - 8, hair[2]);
    } else {
      set(hx - 7, hy - 6, hair[2]); set(hx + 2, hy - 9, hair[3]); set(hx + 3, hy - 8, hair[2]);
      for (var lock = 0; lock < 8; lock++) {
        set(hx - 8, hy + lock, lock % 2 ? hair[2] : hair[1]);
        set(hx - 7, hy + lock, hair[1]);
      }
    }
  }
  if (race === 'dwarf') {
    for (var by = hy + 3; by <= hy + 11; by++) {
      var bw = 2 + Math.floor((by - hy - 3) * 0.45);
      span(by, hx - bw, hx + bw + 1, function (x, y) { return (x + y) % 3 === 0 ? hair[0] : x < hx ? hair[2] : hair[1]; });
    }
  }
  if (race === 'beastkin') {
    tri([hx - 6, hy - 3], [hx - 2, hy - 5], [hx - 5, hy - 13], function (x, y) { set(x, y, y < hy - 9 ? hair[2] : hair[1]); });
    tri([hx + 1, hy - 5], [hx + 5, hy - 3], [hx + 3, hy - 12], function (x, y) { set(x, y, hair[2]); });
    set(hx - 5, hy - 9, P.rose[2]); set(hx + 3, hy - 8, P.rose[2]);
  }
  if (race === 'demonkin') {
    limb([hx - 3, hy - 5], [hx - 6, hy - 11], 2, 1, [P.ink[2], P.ink[3], P.steel[1], P.steel[2]]);
    limb([hx + 2, hy - 5], [hx + 6, hy - 12], 2, 1, [P.ink[2], P.ink[3], P.steel[1], P.steel[3]]);
  }

  // Class headgear. Faces stay visible.
  if (tier > 0 && job === 'mage') {
    span(hy - 3, hx - 8, hx + 7, outfit[0]);
    span(hy - 4, hx - 7, hx + 6, P.gold[2]);
    span(hy - 5, hx - 6, hx + 5, P.gold[1]);
    for (var hatY = 0; hatY <= hy - 6; hatY++) {
      var hatHalf = Math.max(1, Math.round((hatY + 1) * 0.42));
      var hatMid = hx - 1 - Math.round((hy - 6 - hatY) * 0.35);
      span(hatY, hatMid - hatHalf, hatMid + hatHalf, function (x) { return x < hatMid ? outfit[2] : outfit[1]; });
    }
    set(hx - 2, 1, outfit[3] || outfit[2]);
    set(hx + 1, hy - 7, elem[3]);
  }
  if (tier > 0 && job === 'thief') {
    oval(hx - 0.5, hy - 1.5, 7.4, 6.2, function (x, y, dx, dy) {
      if (y > hy + 1 && x > hx - 2) return;
      if (y > hy + 3) return;
      set(x, y, dx < -0.1 ? outfit[2] : outfit[1]);
    });
    span(hy - 1, hx - 1, hx + 5, outfit[0]);
    set(hx + 1, hy, eyeDark); set(hx + 2, hy, iris);
    set(hx + 4, hy, '#ffffff'); set(hx + 5, hy, iris); set(hx + 6, hy, eyeDark);
    set(hx + 5, hy + 1, '#ffffff');
    if (race === 'beastkin') {
      tri([hx - 6, hy - 4], [hx - 2, hy - 5], [hx - 5, hy - 12], function (x, y) { set(x, y, outfit[2]); });
      tri([hx + 1, hy - 5], [hx + 5, hy - 3], [hx + 3, hy - 11], function (x, y) { set(x, y, outfit[1]); });
      set(hx - 5, hy - 8, P.rose[2]);
    }
  }
  if (tier > 0 && job === 'bard') {
    span(hy - 4, hx - 6, hx + 5, P.ember[1]);
    span(hy - 5, hx - 5, hx + 4, P.ember[2]);
    span(hy - 3, hx - 6, hx + 5, P.gold[1]);
    set(hx - 6, hy - 6, elem[2]); set(hx - 7, hy - 8, elem[3]); set(hx - 8, hy - 10, elem[2]);
  }
  if (tier > 0 && job === 'cleric') {
    span(hy - 4, hx - 5, hx + 4, P.gold[2]);
    span(hy - 5, hx - 4, hx + 3, P.gold[1]);
    set(hx, hy - 6, elem[3]);
    span(hy - 1, hx - 7, hx - 5, P.steel[3]);
    span(hy + 1, hx - 7, hx - 6, P.steel[2]);
  }
  if (job === 'fighter' && tier >= 1) {
    span(hy - 3, hx - 5, hx + 5, P.gold[1]);
    set(hx + 1, hy - 4, elem[3]);
  }
  if (job === 'fighter' && tier >= 2) {
    span(hy - 4, hx - 6, hx + 5, P.steel[2]);
    span(hy - 3, hx - 6, hx + 5, P.steel[1]);
  }
  if (tier >= 4) {
    span(hy - 8, hx - 3, hx + 3, P.gold[1]);
    set(hx - 3, hy - 9, P.gold[2]); set(hx, hy - 10, P.gold[3]); set(hx + 3, hy - 9, P.gold[2]);
  }

  // Front arm and weapon. Attack and victory change the silhouette.
  var fHand;
  if (pose === 'attack') fHand = [Math.min(32, hx + 11), chest + 1];
  else if (pose === 'victory') fHand = [hx + 4, hy + 1];
  else fHand = [hx + 7, chest + 5];
  if (job === 'mage' || job === 'cleric') {
    fHand = pose === 'attack' ? [hx + 9, chest] : pose === 'victory' ? [hx + 5, hy + 2] : [hx + 7, chest + 3];
  }

  if (job === 'fighter' || tier === 0) {
    var tip;
    if (tier === 0) tip = [fHand[0] + 5, fHand[1] - 7];
    else if (pose === 'attack') tip = [39, chest];
    else if (pose === 'victory') tip = [fHand[0] + 1, 0];
    else tip = [Math.min(37, fHand[0] + 7), Math.max(1, fHand[1] - 13)];
    limb(fHand, tip, 2.2, 1.1, tier === 0 ? P.earth : [P.steel[1], P.steel[2], P.steel[3], '#ffffff']);
    if (tier > 0) {
      var dx = tip[0] - fHand[0], dy = tip[1] - fHand[1], dl = Math.max(1, Math.hypot(dx, dy));
      for (var gq = -3; gq <= 3; gq++) set(fHand[0] + dx / dl * 2 - gq * dy / dl, fHand[1] + dy / dl * 2 + gq * dx / dl, P.gold[2]);
      set(tip[0], tip[1], '#ffffff');
    }
  } else if (job === 'thief') {
    var dTip = pose === 'attack' ? [39, fHand[1] - 1] : pose === 'victory' ? [fHand[0], Math.max(0, fHand[1] - 9)] : [fHand[0] + 5, fHand[1] + 2];
    limb(fHand, dTip, 1.8, 1, [P.steel[1], P.steel[2], P.steel[3], '#ffffff']);
    set(fHand[0], fHand[1] + 1, P.gold[1]);
    set(dTip[0], dTip[1], '#ffffff');
  } else if (job === 'bard') {
    var lx = pose === 'victory' ? hx + 3 : pose === 'attack' ? hx + 9 : hx + 6;
    var ly = pose === 'victory' ? chest - 4 : pose === 'attack' ? chest + 1 : chest + 5;
    oval(lx, ly, 5, 3.6, function (x, y, dx, dy) {
      set(x, y, -dx - dy > 0.25 ? P.earth[3] : dy > 0.35 ? P.earth[0] : P.earth[2]);
    });
    set(lx, ly, P.ink[1]); set(lx - 1, ly, P.gold[2]); set(lx + 1, ly, P.gold[3]);
    set(lx - 2, ly + 1, P.earth[1]); set(lx + 2, ly - 1, P.gold[1]);
    var neckX = pose === 'victory' ? lx + 1 : lx + 4;
    var neckY = pose === 'victory' ? ly - 10 : ly - 9;
    limb([lx + 3, ly - 2], [neckX, neckY], 1.8, 1.2, P.earth);
    set(neckX, neckY - 1, P.gold[3]); set(neckX + 1, neckY, P.gold[2]);
    set(lx - 1, ly - 1, P.gold[1]);
  } else if ((job === 'mage' || job === 'cleric') && pose === 'idle') {
    var staffX = job === 'mage' ? 5 : 33;
    limb([staffX, hy - 3], [staffX, ground], 1.8, 1.6, P.earth);
    if (job === 'mage') {
      oval(staffX, hy - 5, 2.6, 2.6, function (x, y, dx, dy) { set(x, y, -dx - dy > 0.2 ? elem[3] : elem[1]); });
      set(staffX - 1, hy - 6, '#ffffff');
    } else {
      span(hy - 4, staffX - 3, staffX + 3, P.gold[2]);
      set(staffX, hy - 6, elem[3]);
    }
  }

  limb([hx + shoulder - 1, chest], fHand, 3.2, 2.4, outfit);
  set(fHand[0], fHand[1], skin[2]); set(fHand[0] + 1, fHand[1], skin[1]);

  if (tier > 0 && pose !== 'idle' && (job === 'mage' || job === 'cleric')) {
    var mx = pose === 'victory' ? hx + 7 : hx + 11;
    var mTop = pose === 'victory' ? 1 : hy - 1;
    limb([mx, chest + 2], [mx + (pose === 'attack' ? 4 : 0), mTop], 1.8, 1.6, P.earth);
    if (job === 'mage') {
      oval(mx + (pose === 'attack' ? 4 : 0), mTop - 1, 2.6, 2.6, function (x, y, dx, dy) { set(x, y, -dx - dy > 0.2 ? elem[3] : elem[1]); });
      set(mx, mTop - 2, '#ffffff');
      if (pose === 'attack') for (var bolt = 0; bolt < 5; bolt++) set(mx + 8 + bolt, mTop + (bolt % 2), bolt < 2 ? elem[3] : elem[2]);
    } else {
      span(mTop - 1, mx - 3, mx + 3, P.gold[2]);
      set(mx, mTop - 3, elem[3]);
    }
  }

  if (cursed) {
    set(hx - 9, hy - 3, P.arcane[3]); set(hx - 10, hy - 2, P.arcane[2]);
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

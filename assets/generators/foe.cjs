// Enemies, 74 x 74 (dragon 114 x 98). Facing left. Early-2000s RPG monsters: silhouette, face, cel shade.
// ES5 so the canvas page can load this file directly.
function foe2(pr) {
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
    rose: ['#a03860', '#e06088', '#ff90b0', '#ffd0e0'],
    stone: ['#3a3450', '#6a6488', '#a8b4c8', '#e0e8f0'],
    bone: ['#a07848', '#c8a070', '#e0e8f0', '#fff6d0']
  };
  var kind = pr.kind || 'goblin';
  var stage = parseInt(pr.stage || 0, 10);
  if (!(stage >= 0)) stage = 0;
  var biome = pr.biome || 'api';
  var flaky = String(pr.flaky) === 'true';
  var BIOME = { api: P.ember, ui: P.forest, core: P.ocean, auth: P.arcane, payments: P.gold, legacy: P.stone, docs: P.rose };
  var R = BIOME[biome] || P.forest;

  var big = kind === 'dragon';
  var W = big ? 114 : 74, H = big ? 98 : 74, g = [];
  for (var y = 0; y < H; y++) { var row = []; for (var x = 0; x < W; x++) row.push(null); g.push(row); }
  function set(x, y, c) { x = Math.round(x) + 1; y = Math.round(y) + 1; if (x >= 0 && x < W && y >= 0 && y < H && c) g[y][x] = c; }
  function span(y, x0, x1, c) {
    if (x1 < x0) { var t = x0; x0 = x1; x1 = t; }
    for (var x = Math.round(x0); x <= Math.round(x1); x++) set(x, y, typeof c === 'function' ? c(x, y) : c);
  }
  function oval(cx, cy, rx, ry, fn) {
    for (var yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++) {
      for (var xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
        var dx = (xx - cx) / Math.max(0.5, rx), dy = (yy - cy) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1.02) fn(xx, yy, dx, dy);
      }
    }
  }
  function blob(cx, cy, rx, ry, r) {
    oval(cx, cy, rx, ry, function (x, y, dx, dy) {
      var l = -dx * 0.7 - dy * 0.8;
      set(x, y, l > 0.5 ? r[3] : l > 0.08 ? r[2] : l > -0.35 ? r[1] : r[0]);
    });
  }
  function limb(a, b, t0, t1, r) {
    var len = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    var steps = Math.ceil(len * 3);
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      var cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      var rad = (t0 + (t1 - t0) * t) / 2;
      for (var oy = -8; oy <= 8; oy++) for (var ox = -8; ox <= 8; ox++) {
        if (ox * ox + oy * oy > rad * rad + 0.3) continue;
        var lit = -ox - oy * 0.6;
        set(cx + ox, cy + oy, lit > rad * 0.3 ? r[2] : lit < -rad * 0.3 ? r[0] : r[1]);
      }
    }
  }
  function tri(A, B, C, c) {
    var minX = Math.floor(Math.min(A[0], B[0], C[0])), maxX = Math.ceil(Math.max(A[0], B[0], C[0]));
    var minY = Math.floor(Math.min(A[1], B[1], C[1])), maxY = Math.ceil(Math.max(A[1], B[1], C[1]));
    for (var yy = minY; yy <= maxY; yy++) for (var xx = minX; xx <= maxX; xx++) {
      var d1 = (xx - B[0]) * (A[1] - B[1]) - (A[0] - B[0]) * (yy - B[1]);
      var d2 = (xx - C[0]) * (B[1] - C[1]) - (B[0] - C[0]) * (yy - C[1]);
      var d3 = (xx - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (yy - A[1]);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) set(xx, yy, typeof c === 'function' ? c(xx, yy) : c);
    }
  }
  function eye(x, y, glow) {
    set(x, y, '#ffffff'); set(x + 1, y, P.ink[0]);
    set(x, y + 1, glow || P.gold[2]); set(x + 1, y + 1, P.ink[0]);
    set(x - 1, y, P.ink[1]);
  }
  function crown(cx, top) {
    span(top + 2, cx - 5, cx + 5, P.gold[1]);
    set(cx - 5, top, P.gold[2]); set(cx, top - 1, P.gold[3]); set(cx + 5, top, P.gold[2]);
  }

  if (kind === 'slime') {
    var sz = 16 + stage * 3;
    blob(36, 50, sz + 2, sz * 0.85, R);
    for (var dx = -sz - 1; dx <= sz + 1; dx++) {
      var foot = 66 + Math.round(Math.sin(dx * 0.35));
      for (var fy = 54; fy <= foot; fy++) if (Math.abs(dx) < sz) set(36 + dx, fy, Math.abs(dx) > sz - 3 ? R[0] : R[1]);
    }
    blob(28, 44, 5, 3, ['#ffffff', '#ffffff', R[3], '#ffffff']);
    eye(27, 50); eye(39, 50);
    span(58, 31, 40, P.ink[1]);
    set(30, 57, P.ink[1]); set(41, 57, P.ink[1]);
    set(34, 59, P.rose[2]); set(37, 59, P.rose[1]);
    if (stage >= 2) crown(36, 24);
  }

  if (kind === 'goblin' || kind === 'orc') {
    var orc = kind === 'orc';
    var skinR = orc ? P.forest : (biome === 'ui' ? P.earth : R);
    var bx = 38, by = 66;
    // legs
    limb([bx - 4, by - 16], [bx - 12, by - 1], 6, 4, skinR);
    limb([bx + 6, by - 16], [bx + 12, by - 1], 6, 4, skinR);
    span(by, bx - 16, bx - 8, P.earth[0]);
    span(by, bx + 8, bx + 16, P.earth[0]);
    set(bx - 14, by - 1, skinR[2]); set(bx + 14, by - 1, skinR[1]);
    // torso
    blob(bx + 1, by - 26, orc ? 14 : 11, orc ? 12 : 10, skinR);
    span(by - 18, bx - 10, bx + 10, orc ? P.steel[1] : P.earth[1]);
    span(by - 17, bx - 9, bx + 9, P.gold[0]);
    if (orc) {
      blob(bx - 10, by - 34, 6, 4, P.steel);
      blob(bx + 11, by - 34, 6, 4, P.steel);
    }
    var hx = bx - 8, hy = by - 42;
    blob(hx, hy, orc ? 11 : 10, orc ? 9 : 8, skinR);
    if (!orc) {
      tri([hx - 4, hy - 1], [hx - 22, hy - 10], [hx - 5, hy + 4], skinR[2]);
      tri([hx + 4, hy - 2], [hx + 16, hy - 12], [hx + 6, hy + 3], skinR[1]);
      set(hx - 18, hy - 7, skinR[3]);
    }
    span(hy - 3, hx - 7, hx + 3, skinR[0]);
    eye(hx - 5, hy - 1); eye(hx + 2, hy - 1);
    tri([hx - 2, hy + 1], [hx - 10, hy + 4], [hx - 1, hy + 4], skinR[1]);
    span(hy + 5, hx - 6, hx + 3, P.ink[1]);
    for (var tooth = -5; tooth <= 2; tooth += 2) set(hx + tooth, hy + 6, '#fff6d0');
    if (orc) {
      set(hx - 6, hy + 6, P.bone[3]); set(hx - 7, hy + 8, P.bone[2]);
      set(hx + 4, hy + 6, P.bone[3]); set(hx + 5, hy + 8, P.bone[2]);
    }
    // weapon arm toward the party
    limb([bx - 6, by - 30], [bx - 20, by - 26], 5, 3.5, skinR);
    limb([bx - 20, by - 26], [bx - 26, by - 30], 3.5, 2.5, skinR);
    if (orc) {
      limb([bx - 26, by - 34], [bx - 22, by - 8], 2.4, 2.2, P.earth);
      tri([bx - 34, by - 40], [bx - 16, by - 36], [bx - 24, by - 26], P.steel[2]);
      tri([bx - 34, by - 40], [bx - 38, by - 32], [bx - 24, by - 28], P.steel[3]);
      set(bx - 36, by - 38, '#ffffff');
    } else {
      limb([bx - 26, by - 30], [bx - 32, by - 40], 1.8, 1.2, P.steel);
      set(bx - 33, by - 41, '#ffffff');
      set(bx - 25, by - 29, P.gold[1]);
    }
    limb([bx + 10, by - 30], [bx + 18, by - 22], 5, 3.5, skinR);
    if (stage >= 2) crown(hx, hy - 12);
  }

  if (kind === 'golem') {
    var rock = stage >= 1 ? P.stone : [P.earth[0], P.stone[1], P.stone[2], P.stone[3]];
    function slab(x0, y0, x1, y1) {
      for (var yy = y0; yy <= y1; yy++) span(yy, x0, x1, function (x, y) {
        if (x === x0 || y === y1) return rock[0];
        if (x <= x0 + 2 || y === y0) return rock[3];
        if (x >= x1 - 1) return rock[0];
        if ((x * 3 + y) % 11 === 0) return rock[0];
        return rock[1];
      });
    }
    slab(18, 50, 30, 67); slab(42, 50, 54, 67);
    slab(16, 28, 56, 52);
    slab(6, 30, 16, 54); slab(56, 30, 66, 52);
    slab(4, 50, 16, 60); slab(56, 48, 68, 58);
    slab(24, 8, 48, 30);
    span(18, 28, 44, rock[0]);
    eye(29, 18, R[3]); eye(38, 18, R[3]);
    span(24, 32, 40, rock[0]);
    blob(36, 40, 5, 5, R);
    set(34, 38, '#ffffff');
    set(22, 36, rock[0]); set(46, 34, rock[0]); set(30, 46, rock[0]);
    if (stage >= 2) crown(36, 2);
  }

  if (kind === 'wyvern') {
    var hide = stage >= 1 ? P.forest : R;
    tri([46, 26], [70, 4], [62, 22], hide[0]);
    tri([46, 30], [62, 22], [56, 38], hide[0]);
    limb([46, 28], [68, 6], 2, 1, P.bone);
    blob(40, 42, 15, 11, hide);
    blob(50, 46, 8, 7, hide);
    limb([28, 38], [16, 26], 7, 5, hide);
    blob(12, 22, 8, 6, hide);
    tri([6, 22], [0, 20], [6, 26], hide[2]);
    tri([6, 26], [1, 30], [8, 29], hide[1]);
    set(2, 24, P.ink[1]);
    set(4, 27, '#fff6d0');
    eye(9, 20);
    limb([13, 16], [16, 6], 2.4, 1, P.bone);
    limb([17, 16], [26, 8], 2.4, 1, P.bone);
    tri([34, 32], [4, 4], [14, 18], hide[2]);
    tri([34, 34], [14, 18], [10, 32], hide[1]);
    tri([34, 36], [10, 32], [20, 44], hide[2]);
    limb([34, 32], [6, 6], 2, 1, P.bone);
    limb([34, 48], [28, 64], 4.5, 3, hide);
    limb([48, 48], [52, 64], 4.5, 3, hide);
    span(65, 24, 32, hide[0]); span(65, 48, 56, hide[0]);
    limb([52, 44], [68, 54], 4, 2, hide);
    tri([64, 50], [72, 44], [70, 58], hide[2]);
    if (stage >= 2) crown(12, 4);
  }

  if (kind === 'lich') {
    var robe = stage >= 1 ? P.arcane : [P.ink[1], P.arcane[1], P.arcane[2], P.arcane[3]];
    limb([26, 36], [14, 46], 5, 3.5, robe);
    limb([44, 36], [56, 28], 5, 3.5, robe);
    for (var ry = 32; ry <= 67; ry++) {
      var half = 7 + (ry - 32) * 0.42;
      span(ry, 34 - half, 34 + half, function (x, y) {
        if (y > 63 && (Math.round(x) + y) % 3 === 0) return null;
        var c = x < 28 ? robe[2] : x > 42 ? robe[0] : robe[1];
        if (x === 31 || x === 38) c = robe[0];
        return c;
      });
    }
    blob(34, 20, 13, 12, robe);
    tri([33, 3], [20, 20], [46, 20], robe[1]);
    tri([33, 3], [20, 20], [28, 20], robe[2]);
    blob(32, 23, 8, 8, P.bone);
    span(28, 27, 38, P.bone[0]);
    span(19, 26, 31, P.ink[0]); span(20, 26, 31, P.ink[0]); span(21, 27, 30, P.ink[0]);
    span(19, 34, 39, P.ink[0]); span(20, 34, 39, P.ink[0]); span(21, 35, 38, P.ink[0]);
    set(27, 20, R[3]); set(28, 20, '#ffffff'); set(36, 20, R[3]); set(37, 20, '#ffffff');
    set(32, 24, P.ink[1]); set(31, 25, P.ink[0]); set(33, 25, P.ink[0]);
    for (var tth = 27; tth <= 38; tth++) set(tth, 29, tth % 2 ? P.ink[1] : '#fff6d0');
    span(31, 28, 36, P.bone[0]);
    set(26, 27, P.bone[0]); set(38, 27, P.bone[0]);
    set(12, 46, P.bone[3]); set(13, 47, P.bone[2]); set(14, 46, P.bone[3]);
    limb([56, 8], [54, 67], 2.4, 2, P.earth);
    blob(56, 8, 4.5, 4.5, R);
    set(54, 6, '#ffffff');
    set(52, 30, P.bone[3]);
    if (stage >= 2) crown(33, 0);
  }

  if (kind === 'mimic') {
    for (var by2 = 46; by2 <= 66; by2++) span(by2, 12, 60, function (x, y) {
      if (y > 63) return P.earth[0];
      if (x < 16 || x > 56) return R[0];
      if (y === 46) return R[3];
      return x < 36 ? R[2] : R[1];
    });
    span(52, 16, 56, P.gold[1]);
    set(36, 52, P.gold[3]);
    // open pages
    tri([14, 44], [36, 50], [34, 12], function (x, y) { set(x, y, y % 3 === 0 ? P.bone[1] : '#fff6d0'); });
    tri([58, 44], [36, 50], [38, 12], function (x, y) { set(x, y, y % 3 === 0 ? P.bone[1] : P.bone[2]); });
    tri([16, 46], [56, 46], [36, 60], function () { return '#3a1020'; });
    for (var tth2 = 0; tth2 < 8; tth2++) tri([18 + tth2 * 5, 46], [22 + tth2 * 5, 46], [20 + tth2 * 5, 52], '#fff6d0');
    limb([36, 54], [24, 62], 3.5, 2.5, P.rose);
    set(23, 62, P.rose[2]);
    eye(26, 24); eye(44, 24);
    set(22, 14, R[3]); set(48, 13, R[3]);
    if (stage >= 2) crown(36, 4);
  }

  if (kind === 'dragon') {
    var dr = stage >= 1 ? P.ember : R;
    tri([72, 38], [110, 6], [102, 26], dr[0]);
    tri([72, 42], [102, 26], [94, 52], dr[0]);
    limb([72, 40], [106, 8], 3, 1, P.bone);
    blob(58, 56, 24, 17, dr);
    blob(74, 62, 13, 10, dr);
    for (var bp = 0; bp < 6; bp++) span(62 + bp * 2, 48, 66, bp % 2 ? P.bone[1] : P.bone[2]);
    limb([42, 48], [28, 32], 8, 6, dr);
    blob(20, 28, 11, 8, dr);
    tri([10, 28], [1, 31], [10, 35], dr[2]);
    tri([10, 34], [2, 40], [14, 37], dr[1]);
    set(4, 32, P.ink[1]);
    set(8, 35, '#fff6d0'); set(12, 36, '#fff6d0');
    eye(16, 25);
    limb([22, 20], [26, 8], 3, 1, P.bone);
    limb([28, 20], [40, 12], 3, 1, P.bone);
    tri([54, 42], [10, 2], [20, 18], dr[2]);
    tri([54, 44], [20, 18], [14, 34], dr[1]);
    tri([54, 46], [14, 34], [32, 52], dr[2]);
    limb([54, 42], [12, 4], 3, 1, P.bone);
    limb([48, 68], [40, 88], 6, 4, dr);
    limb([74, 68], [82, 88], 6, 4, dr);
    span(90, 34, 46, dr[0]); span(90, 76, 90, dr[0]);
    set(38, 86, P.bone[3]); set(84, 86, P.bone[2]);
    limb([82, 58], [106, 72], 6, 2, dr);
    tri([100, 66], [112, 60], [108, 78], dr[2]);
    if (stage >= 2) crown(20, 6);
  }

  if (kind === 'hydra') {
    blob(40, 54, 16, 10, P.forest);
    for (var bp2 = 0; bp2 < 7; bp2++) set(34 + bp2 * 2, 58, P.bone[2]);
    var necks = [[14, 20], [28, 8], [44, 10], [56, 22]];
    for (var nk = 0; nk < necks.length; nk++) {
      limb([34 + nk * 4, 48], necks[nk], 5, 3, P.forest);
      blob(necks[nk][0], necks[nk][1], 6, 5, P.forest);
      eye(necks[nk][0] - 3, necks[nk][1] - 1);
      tri([necks[nk][0] - 4, necks[nk][1] + 1], [necks[nk][0] - 11, necks[nk][1] + 2], [necks[nk][0] - 4, necks[nk][1] + 4], P.forest[2]);
      set(necks[nk][0] - 9, necks[nk][1] + 2, '#fff6d0');
    }
    limb([50, 50], [62, 40], 4, 3, P.forest);
    blob(63, 38, 3, 3, P.ember);
    limb([28, 60], [22, 68], 5, 3, P.forest);
    limb([50, 60], [56, 68], 5, 3, P.forest);
  }

  if (kind === 'nurikabe') {
    for (var wy = 8; wy <= 64; wy++) span(wy, 10, 62, function (x, y) {
      if (x < 13 || y > 61) return P.stone[3];
      if (x > 59) return P.stone[0];
      if (y % 7 === 0 || (x + Math.floor(y / 7) * 5) % 11 === 0) return P.stone[0];
      return x < 30 ? P.stone[2] : P.stone[1];
    });
    span(8, 10, 62, P.forest[2]);
    span(9, 10, 62, P.forest[1]);
    limb([40, 14], [43, 34], 1, 1, [P.stone[0], P.stone[0], P.stone[0], P.stone[0]]);
    span(42, 22, 28, P.ink[1]); span(42, 44, 50, P.ink[1]);
    set(24, 43, P.ink[1]); set(46, 43, P.ink[1]);
    span(52, 30, 42, P.stone[0]);
    blob(16, 66, 5, 3, P.stone); blob(56, 66, 5, 3, P.stone);
    for (var ws = 0; ws < 10; ws++) set(30 + ws, 60, ws % 2 ? P.gold[2] : P.gold[3]);
  }

  if (kind === 'kasa') {
    for (var ky = 4; ky <= 38; ky++) {
      var kw = (ky - 4) * 0.9;
      span(ky, 36 - kw, 36 + kw, function (x) {
        var t = (x - 36) / Math.max(1, kw);
        return t < -0.35 ? P.ember[2] : t > 0.4 ? P.ember[0] : P.ember[1];
      });
    }
    for (var rib = -3; rib <= 3; rib++) limb([36, 5], [36 + rib * 9, 38], 1, 1, P.earth);
    span(38, 6, 66, P.ember[0]);
    blob(34, 24, 6, 5, P.bone);
    blob(33, 24, 3, 3, P.ember);
    set(32, 23, '#ffffff');
    span(20, 29, 38, P.ink[1]);
    limb([34, 30], [28, 46], 3, 2, P.rose);
    limb([36, 38], [37, 60], 3, 2, P.earth);
    for (var hair2 = 46; hair2 < 58; hair2 += 3) set(35, hair2, P.earth[0]);
    span(62, 28, 46, P.earth[2]);
    span(63, 28, 46, P.earth[1]);
    set(30, 65, P.earth[0]); set(44, 65, P.earth[0]);
  }

  if (kind === 'ouroboros') {
    for (var a2 = 0; a2 < Math.PI * 1.85; a2 += 0.04) {
      var tx = 36 + Math.cos(a2 - 2.1) * 22, ty = 38 + Math.sin(a2 - 2.1) * 22;
      var th = 4 + 2.5 * Math.sin(a2);
      blob(tx, ty, th, th, R);
    }
    var hx3 = 36 + Math.cos(-2.1) * 22, hy3 = 38 + Math.sin(-2.1) * 22;
    blob(hx3 - 1, hy3, 7, 6, R);
    tri([hx3 - 6, hy3 + 1], [hx3 - 12, hy3 + 3], [hx3 - 5, hy3 + 5], R[2]);
    set(hx3 - 4, hy3 - 2, P.gold[3]); set(hx3 - 3, hy3 - 2, P.ink[0]);
    set(hx3 - 8, hy3 + 3, '#fff6d0');
    for (var lg = 0; lg < 10; lg++) set(36 + Math.cos(lg) * 8, 38 + Math.sin(lg) * 8, lg % 2 ? R[3] : P.ocean[3]);
  }

  if (kind === 'wisp') {
    for (var yy4 = -16; yy4 <= 10; yy4++) for (var xx4 = -10; xx4 <= 10; xx4++) {
      var w2 = yy4 < 0 ? 8 * (1 + yy4 / 18) : Math.sqrt(Math.max(0, 64 - yy4 * yy4));
      if (Math.abs(xx4 + Math.sin(yy4 * 0.4) * 1.5) > w2) continue;
      var d4 = Math.abs(xx4) / 9 + Math.max(0, yy4) / 10;
      set(36 + xx4, 32 + yy4, d4 < 0.35 ? '#ffffff' : d4 < 0.7 ? P.ocean[3] : d4 < 1.05 ? P.ocean[2] : P.ocean[1]);
    }
    set(32, 30, P.ink[0]); set(33, 30, P.ink[1]); set(40, 30, P.ink[0]); set(41, 30, P.ink[1]);
    set(32, 29, '#ffffff'); set(40, 29, '#ffffff');
    span(36, 34, 38, P.ink[1]);
    blob(16, 48, 4, 6, P.ocean); blob(54, 46, 3, 5, P.ocean);
  }

  if (kind === 'kitsune') {
    var fur = [P.gold[0], P.gold[1], P.gold[2], P.gold[3]];
    var tails = [[58, 28], [66, 40], [62, 54], [50, 62]];
    for (var tl = 0; tl < tails.length; tl++) {
      limb([44, 50], tails[tl], 5, 3, fur);
      blob(tails[tl][0], tails[tl][1], 3, 3, [P.steel[1], P.steel[2], '#ffffff', '#ffffff']);
    }
    blob(34, 50, 12, 10, fur);
    limb([26, 56], [22, 68], 4, 3, fur); limb([38, 58], [42, 68], 4, 3, fur);
    blob(22, 34, 8, 7, fur);
    tri([14, 28], [16, 14], [22, 28], fur[2]);
    tri([22, 28], [28, 14], [30, 28], fur[1]);
    set(17, 20, P.rose[2]); set(27, 20, P.rose[1]);
    tri([16, 34], [6, 38], [16, 38], fur[2]);
    set(8, 37, P.ink[1]);
    eye(16, 32); eye(23, 32);
    blob(12, 50, 5, 6, P.steel);
    set(10, 48, P.ink[1]); set(14, 48, P.ink[1]);
    span(53, 10, 14, P.ember[1]);
    limb([24, 46], [16, 50], 3, 2, fur);
  }

  if (kind === 'chimera') {
    limb([54, 48], [66, 36], 4, 3, P.forest);
    blob(66, 30, 5, 4, P.forest);
    eye(63, 28);
    tri([62, 31], [56, 33], [62, 34], P.forest[2]);
    blob(40, 50, 16, 10, P.gold);
    limb([28, 56], [24, 68], 5, 3, P.gold);
    limb([38, 58], [38, 68], 5, 3, P.gold);
    limb([50, 56], [54, 68], 5, 3, P.gold);
    limb([44, 40], [46, 26], 4, 3, P.steel);
    blob(44, 22, 5, 5, P.steel);
    limb([42, 18], [36, 10], 2, 1, P.bone);
    limb([46, 18], [54, 12], 2, 1, P.bone);
    eye(41, 21);
    blob(20, 38, 12, 11, P.ember);
    blob(18, 40, 7, 6, P.gold);
    eye(14, 37); eye(20, 37);
    tri([12, 42], [18, 42], [15, 47], '#3a1020');
    set(13, 42, '#fff6d0'); set(17, 42, '#fff6d0');
  }

  if (kind === 'phoenix') {
    for (var ah = 0; ah < 20; ah++) span(64 + Math.abs(ah - 10) / 4, 26 + ah, 26 + ah, P.ink[2]);
    for (var wf = 0; wf < 5; wf++) {
      limb([34, 36], [8 + wf * 2, 8 + wf * 6], 4, 2, P.ember);
      limb([40, 36], [64 - wf * 2, 8 + wf * 6], 4, 2, P.gold);
    }
    blob(37, 40, 7, 9, P.ember);
    blob(34, 26, 5, 5, P.ember);
    tri([30, 26], [24, 29], [30, 29], P.gold[2]);
    eye(31, 24);
    for (var cr2 = 0; cr2 < 4; cr2++) limb([34 + cr2, 22], [32 + cr2 * 3, 12 - cr2], 1, 1, P.gold);
    limb([34, 48], [28, 62], 3, 1, P.ember);
    limb([38, 48], [42, 62], 3, 1, P.gold);
  }

  if (kind === 'sphinx') {
    var sand = [P.earth[1], P.earth[2], P.earth[3], P.gold[3]];
    blob(44, 52, 20, 10, sand);
    limb([24, 56], [10, 64], 5, 4, sand);
    limb([32, 58], [16, 66], 5, 4, sand);
    tri([42, 44], [64, 16], [66, 42], P.gold[2]);
    for (var fw = 0; fw < 4; fw++) limb([44, 44], [56 + fw * 2, 20 + fw * 5], 1, 1, P.gold);
    for (var hy3 = 16; hy3 <= 44; hy3++) {
      var hw = hy3 < 26 ? 7 + (hy3 - 16) * 0.55 : 12;
      span(hy3, 26 - hw, 26 + hw, function (x, y) { return y % 3 === 0 ? P.ocean[1] : P.gold[1]; });
    }
    blob(26, 32, 6, 7, sand);
    eye(22, 30); eye(28, 30);
    span(37, 24, 28, P.earth[0]);
    set(10, 10, P.arcane[3]); set(12, 8, P.arcane[2]); set(14, 10, P.arcane[3]);
    set(12, 12, P.arcane[2]); set(12, 16, P.arcane[3]);
  }

  if (flaky) {
    for (var fy3 = 0; fy3 < H; fy3++) for (var fx3 = 0; fx3 < W; fx3++) {
      if (g[fy3][fx3] && (fx3 + fy3) % 3 === 0) g[fy3][fx3] = null;
    }
  }

  var line = stage >= 2 ? P.ember[0] : P.ink[1];
  var out = [];
  for (var oy = 0; oy < H; oy++) {
    var orow = [];
    for (var ox = 0; ox < W; ox++) {
      var oc = g[oy][ox];
      if (!oc) {
        var n = (oy > 0 && g[oy - 1][ox]) || (oy < H - 1 && g[oy + 1][ox]) || (ox > 0 && g[oy][ox - 1]) || (ox < W - 1 && g[oy][ox + 1]);
        if (n && !flaky) oc = line;
      }
      orow.push(oc);
    }
    out.push(orow);
  }
  return { W: W, H: H, grid: out };
}
if (typeof module !== 'undefined') module.exports = foe2;

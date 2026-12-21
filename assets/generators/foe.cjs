// Enemies, 74 x 74 (dragon 114 x 98). Facing left, toward the party. Redrawn from scratch.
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
      set(x, y, l > 0.5 ? r[3] : l > 0.05 ? r[2] : l > -0.45 ? r[1] : r[0]);
    });
  }
  function limb(a, b, t0, t1, r) {
    var len = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    var steps = Math.ceil(len * 3);
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      var cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      var rad = (t0 + (t1 - t0) * t) / 2;
      for (var oy = -6; oy <= 6; oy++) for (var ox = -6; ox <= 6; ox++) {
        if (ox * ox + oy * oy > rad * rad + 0.3) continue;
        var lit = -ox - oy;
        set(cx + ox, cy + oy, lit > rad * 0.4 ? r[2] : lit < -rad * 0.4 ? r[0] : r[1]);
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
  function eye(x, y, white) {
    set(x, y, white || '#ffffff'); set(x + 1, y, P.ink[0]);
    set(x, y + 1, P.ink[0]); set(x + 1, y + 1, P.ink[1]);
  }
  function crown(cx, top) {
    span(top + 2, cx - 5, cx + 5, P.gold[1]);
    span(top + 3, cx - 5, cx + 5, P.gold[0]);
    set(cx - 5, top, P.gold[2]); set(cx, top - 1, P.gold[3]); set(cx + 5, top, P.gold[2]);
    set(cx, top + 2, P.ember[2]);
  }

  if (kind === 'slime') {
    var sz = 16 + stage * 3;
    blob(36, 62 - sz * 0.35, sz + 2, sz * 0.72, R);
    // pooled base
    for (var dx = -sz - 2; dx <= sz + 2; dx++) {
      var foot = 66 + Math.round(Math.sin(dx * 0.45) * 1.4);
      for (var fy = 58; fy <= foot; fy++) if (Math.abs(dx) < sz) set(36 + dx, fy, Math.abs(dx) > sz - 3 ? R[0] : R[1]);
    }
    blob(36 - sz * 0.4, 62 - sz * 0.85, 4, 3, ['#ffffff', '#ffffff', '#ffffff', '#ffffff']);
    var ey = Math.round(60 - sz * 0.45);
    eye(28, ey); eye(40, ey);
    span(ey + 6, 32, 39, P.ink[1]);
    set(31, ey + 5, P.ink[1]); set(40, ey + 5, P.ink[1]);
    if (stage >= 1) { set(24, ey - 2, R[3]); set(48, ey + 1, R[0]); }
    if (stage >= 2) crown(36, ey - 12);
  }

  if (kind === 'goblin' || kind === 'orc') {
    var orc = kind === 'orc';
    var skinR = orc ? P.forest : (biome === 'ui' ? P.earth : R);
    var s = orc ? 1.2 : 1.05;
    var bx = 38, by = 66;
    // legs, crouched and wide
    limb([bx - 2, by - 20], [bx - 14, by - 8], 8, 6, skinR);
    limb([bx - 14, by - 8], [bx - 10, by - 1], 6, 5, skinR);
    limb([bx + 8, by - 20], [bx + 16, by - 8], 8, 6, skinR);
    limb([bx + 16, by - 8], [bx + 14, by - 1], 6, 5, skinR);
    span(by, bx - 16, bx - 6, P.earth[0]);
    span(by, bx + 8, bx + 20, P.earth[0]);
    // torso
    blob(bx + 2, by - 30, 13 * s, 12 * s, skinR);
    span(by - 18, bx - 10, bx + 12, orc || stage >= 1 ? P.steel[1] : P.earth[1]);
    span(by - 17, bx - 10, bx + 12, orc || stage >= 1 ? P.steel[0] : P.earth[0]);
    if (orc || stage >= 1) {
      blob(bx - 6, by - 38, 7, 5, P.steel);
      blob(bx + 10, by - 38, 7, 5, P.steel);
      span(by - 36, bx - 8, bx + 12, P.steel[0]);
      set(bx + 2, by - 34, P.steel[3]);
    }
    // head, facing left
    var hx = bx - 8, hy = by - 46;
    blob(hx, hy, orc ? 11 : 10, orc ? 9 : 8, skinR);
    // ears
    tri([hx - 7, hy - 1], [hx - 20, hy - 8], [hx - 6, hy + 5], skinR[1]);
    tri([hx + 5, hy - 2], [hx + 16, hy - 10], [hx + 7, hy + 3], skinR[0]);
    set(hx - 16, hy - 4, skinR[2]);
    set(hx - 12, hy - 3, skinR[2]);
    // brow and eyes
    span(hy - 2, hx - 6, hx + 2, skinR[0]);
    eye(hx - 4, hy);
    eye(hx + 1, hy);
    // nose and mouth
    set(hx - 7, hy + 3, skinR[0]);
    span(hy + 5, hx - 5, hx + 1, P.ink[1]);
    if (orc) {
      span(hy + 6, hx - 7, hx - 6, P.bone[3]); set(hx - 7, hy + 8, P.bone[2]);
      span(hy + 6, hx + 2, hx + 3, P.bone[3]); set(hx + 3, hy + 8, P.bone[2]);
      span(hy - 7, hx - 6, hx + 5, P.forest[0]);
      span(hy + 4, hx - 6, hx + 2, P.ink[1]);
    } else {
      set(hx - 2, hy - 9, skinR[0]);
      set(hx - 4, hy + 6, skinR[2]);
    }
    // weapon arm, raised
    limb([bx + 8, by - 32], [bx + 14, by - 44], 5, 4, skinR);
    if (orc) {
      limb([bx + 16, by - 50], [bx + 14, by - 22], 3, 3, P.earth);
      tri([bx + 6, by - 58], [bx + 26, by - 52], [bx + 14, by - 42], P.steel[2]);
      tri([bx + 6, by - 58], [bx - 2, by - 50], [bx + 12, by - 42], P.steel[3]);
      set(bx + 4, by - 56, '#ffffff');
    } else {
      limb([bx + 16, by - 48], [bx + 18, by - 64], 5, 6, P.earth);
      blob(bx + 18, by - 62, 5, 4, P.earth);
      set(bx + 16, by - 64, P.earth[3]);
      set(bx + 22, by - 60, P.steel[2]);
    }
    if (stage >= 2) {
      tri([bx - 2, by - 36], [bx + 16, by - 34], [bx + 20, by - 8], P.ember[1]);
      crown(hx, hy - 12);
    }
  }

  if (kind === 'golem') {
    var rock = stage >= 1 ? P.stone : [P.earth[0], P.stone[1], P.stone[2], P.stone[3]];
    function slab(x0, y0, x1, y1) {
      for (var yy = y0; yy <= y1; yy++) span(yy, x0, x1, function (x, y) {
        if (x === x0 || y === y1) return rock[0];
        if (x <= x0 + 2 || y === y0) return rock[2];
        if (x >= x1 - 1) return rock[0];
        return rock[1];
      });
    }
    slab(18, 48, 30, 66);
    slab(42, 48, 54, 66);
    slab(16, 30, 56, 52);
    slab(8, 32, 18, 56);
    slab(54, 32, 66, 54);
    slab(6, 52, 18, 60);
    slab(54, 50, 66, 58);
    slab(22, 8, 50, 30);
    span(8, 26, 46, rock[3]);
    set(24, 10, rock[0]); set(46, 12, rock[0]);
    // brow and glowing eyes
    span(16, 26, 46, rock[0]);
    span(18, 28, 34, P.ink[0]); span(18, 38, 44, P.ink[0]);
    set(30, 18, R[3]); set(31, 18, '#ffffff'); set(40, 18, R[3]); set(41, 18, '#ffffff');
    span(24, 32, 40, rock[0]);
    // core and cracks
    blob(36, 40, 6, 6, R);
    set(34, 38, '#ffffff');
    set(22, 34, rock[0]); set(23, 36, rock[0]); set(24, 39, rock[0]); set(22, 42, rock[0]);
    set(48, 33, rock[0]); set(49, 36, rock[0]); set(47, 40, rock[0]);
    set(28, 12, rock[3]); set(40, 14, rock[0]);
    if (stage >= 1) { set(20, 36, P.forest[2]); set(50, 44, P.forest[1]); }
    if (stage >= 2) crown(36, 2);
  }

  if (kind === 'wyvern') {
    var hide = stage >= 1 ? P.forest : R;
    // far wing, scalloped
    tri([44, 28], [70, 2], [66, 22], hide[0]);
    tri([44, 30], [66, 22], [58, 38], hide[0]);
    limb([44, 30], [68, 4], 2, 1, hide[1]);
    // body and haunch
    blob(40, 44, 16, 12, hide);
    blob(50, 48, 9, 8, hide);
    // long neck and head
    limb([28, 40], [18, 30], 8, 6, hide);
    limb([18, 30], [12, 22], 6, 5, hide);
    blob(12, 20, 9, 7, hide);
    tri([6, 20], [0, 18], [6, 24], hide[2]);
    tri([6, 24], [0, 28], [8, 28], hide[1]);
    set(2, 22, P.ink[1]);
    set(4, 26, '#fff6d0');
    eye(10, 18);
    set(11, 18, '#ffffff');
    limb([14, 14], [18, 4], 3, 1, P.bone);
    limb([18, 14], [28, 6], 3, 1, P.bone);
    // near wing with a jagged trailing edge
    tri([32, 34], [2, 4], [10, 16], hide[2]);
    tri([32, 34], [10, 16], [6, 28], hide[1]);
    tri([32, 36], [6, 28], [18, 42], hide[2]);
    limb([32, 34], [4, 6], 2, 1, hide[0]);
    limb([32, 34], [8, 18], 1, 1, hide[0]);
    limb([32, 36], [16, 40], 2, 1, hide[0]);
    // legs, claws, tail
    limb([32, 50], [26, 64], 5, 3, hide);
    limb([46, 50], [52, 64], 5, 3, hide);
    span(65, 22, 30, hide[0]); span(65, 48, 56, hide[0]);
    set(22, 64, P.bone[2]); set(50, 64, P.bone[2]);
    limb([52, 44], [68, 54], 5, 2, hide);
    tri([64, 50], [72, 46], [70, 58], hide[2]);
    if (stage >= 2) crown(14, 6);
  }

  if (kind === 'lich') {
    var robe = stage >= 1 ? P.arcane : [P.ink[1], P.arcane[1], P.arcane[2], P.arcane[3]];
    // sleeves
    limb([24, 34], [12, 40], 5, 4, robe);
    limb([42, 34], [54, 30], 5, 4, robe);
    // robe with a ragged hem
    for (var ry = 30; ry <= 66; ry++) {
      var half = 8 + (ry - 30) * 0.34;
      span(ry, 34 - half, 34 + half, function (x, y) {
        var c = x < 28 ? robe[2] : x > 42 ? robe[0] : robe[1];
        if (x === 30 || x === 36 || x === 41) c = robe[0];
        if (y > 62 && (x % 3 === 0)) return null;
        if (y > 64) c = robe[0];
        return c;
      });
    }
    // hood, open at the front
    blob(34, 18, 14, 14, robe);
    tri([34, 2], [20, 16], [46, 16], robe[1]);
    tri([34, 2], [20, 16], [30, 16], robe[2]);
    for (var hy = 16; hy <= 32; hy++) span(hy, 26, 40, function (x, y) {
      if (y > 28 && x > 28 && x < 38) return null;
      return x < 32 ? robe[2] : robe[0];
    });
    // skull in the hood opening
    blob(33, 23, 7, 7, P.bone);
    span(20, 28, 32, P.ink[0]); span(21, 28, 32, P.ink[0]);
    span(20, 35, 39, P.ink[0]); span(21, 35, 39, P.ink[0]);
    set(29, 20, R[3]); set(30, 20, '#ffffff'); set(36, 20, R[3]); set(37, 20, '#ffffff');
    set(33, 24, P.ink[1]); set(32, 25, P.ink[0]);
    span(28, 29, 37, P.ink[1]);
    set(30, 28, P.bone[0]); set(33, 28, P.bone[0]); set(36, 28, P.bone[0]);
    // staff
    limb([56, 8], [54, 66], 3, 2, P.earth);
    blob(56, 8, 5, 5, R);
    set(54, 6, '#ffffff'); set(57, 7, R[3]);
    set(50, 32, P.bone[3]); set(49, 33, P.bone[2]); set(51, 34, P.bone[2]);
    if (stage >= 2) crown(34, 0);
  }

  if (kind === 'mimic') {
    // lower cover
    for (var py = 46; py <= 64; py++) span(py, 12, 60, function (x, y) {
      if (x < 16 || x > 56 || y > 61) return P.earth[0];
      return x < 22 ? P.forest[2] : P.forest[1];
    });
    span(64, 10, 62, P.earth[0]);
    // open mouth
    for (var my = 36; my <= 50; my++) span(my, 16, 56, '#3a1020');
    for (var pg = 50; pg <= 56; pg++) span(pg, 18, 54, pg % 2 ? '#fff6d0' : P.bone[2]);
    // lid
    tri([12, 36], [60, 36], [50, 12], P.forest[1]);
    tri([12, 36], [50, 12], [20, 14], P.forest[2]);
    span(14, 22, 48, P.gold[1]);
    span(36, 14, 58, P.gold[0]);
    // eyes
    blob(27, 24, 4, 3, '#fff6d0');
    blob(45, 24, 4, 3, '#fff6d0');
    set(26, 24, P.ink[0]); set(27, 23, '#ffffff'); set(44, 24, P.ink[0]); set(45, 23, '#ffffff');
    // teeth
    for (var th = 0; th < 8; th++) {
      tri([17 + th * 5, 36], [21 + th * 5, 36], [19 + th * 5, 42], '#fff6d0');
      tri([18 + th * 5, 50], [22 + th * 5, 50], [20 + th * 5, 44], P.bone[3]);
    }
    limb([38, 46], [32, 58], 4, 2, P.rose);
    set(31, 58, P.rose[2]);
    set(36, 58, P.gold[2]); set(37, 58, P.gold[3]);
    if (stage >= 2) crown(36, 2);
  }

  if (kind === 'dragon') {
    var dr = stage >= 1 ? P.ember : R;
    // far wing
    tri([70, 40], [110, 4], [104, 28], dr[0]);
    tri([70, 44], [104, 28], [96, 54], dr[0]);
    limb([70, 42], [106, 8], 3, 1, dr[1]);
    limb([72, 44], [100, 30], 2, 1, dr[1]);
    // body
    blob(58, 58, 26, 18, dr);
    blob(74, 64, 14, 11, dr);
    for (var bp = 0; bp < 6; bp++) span(64 + bp * 2, 46, 68, bp % 2 ? P.bone[1] : P.bone[2]);
    // neck and head
    limb([40, 50], [26, 34], 9, 7, dr);
    blob(20, 28, 12, 9, dr);
    tri([10, 28], [1, 32], [10, 36], dr[2]);
    tri([10, 34], [2, 40], [14, 38], dr[1]);
    set(4, 33, P.ink[1]);
    set(8, 36, '#fff6d0'); set(11, 37, '#fff6d0');
    eye(16, 25);
    set(17, 25, '#ffffff');
    limb([22, 20], [28, 8], 3, 1, P.bone);
    limb([28, 20], [40, 10], 3, 1, P.bone);
    span(18, 24, 32, dr[0]);
    // near wing with finger bones and a jagged edge
    tri([52, 44], [8, 2], [18, 18], dr[2]);
    tri([52, 44], [18, 18], [12, 34], dr[1]);
    tri([52, 46], [12, 34], [30, 54], dr[2]);
    limb([52, 44], [10, 4], 3, 1, dr[0]);
    limb([52, 44], [16, 20], 2, 1, dr[0]);
    limb([52, 46], [14, 34], 2, 1, dr[0]);
    limb([52, 46], [28, 52], 2, 1, dr[0]);
    // legs and tail
    limb([46, 70], [38, 88], 7, 5, dr);
    limb([74, 70], [84, 88], 7, 5, dr);
    span(90, 32, 46, dr[0]); span(90, 78, 92, dr[0]);
    set(33, 88, P.bone[2]); set(80, 88, P.bone[2]);
    limb([82, 60], [106, 74], 7, 2, dr);
    tri([100, 68], [112, 62], [108, 80], dr[2]);
    if (stage >= 2) crown(22, 6);
  }

  if (kind === 'hydra') {
    blob(38, 52, 16, 11, P.forest);
    var necks = [[18, 20], [34, 10], [50, 18]];
    for (var nk = 0; nk < necks.length; nk++) {
      limb([32 + nk * 6, 46], necks[nk], 5, 3, P.forest);
      blob(necks[nk][0], necks[nk][1], 6, 5, P.forest);
      eye(necks[nk][0] - 3, necks[nk][1] - 1);
      tri([necks[nk][0] - 5, necks[nk][1]], [necks[nk][0] - 10, necks[nk][1] + 2], [necks[nk][0] - 4, necks[nk][1] + 3], P.forest[2]);
    }
    limb([28, 58], [22, 66], 5, 3, P.forest);
    limb([48, 58], [54, 66], 5, 3, P.forest);
    if (stage >= 2) crown(34, 1);
  }

  if (kind === 'nurikabe') {
    for (var wy = 6; wy <= 66; wy++) span(wy, 8, 64, function (x, y) {
      if (x < 12 || x > 60 || y > 62) return P.stone[0];
      if (y % 8 === 0) return P.stone[0];
      if ((x + Math.floor(y / 8) * 6) % 12 === 0) return P.stone[0];
      return x < 26 ? P.stone[2] : P.stone[1];
    });
    span(6, 8, 64, P.forest[2]);
    span(7, 8, 64, P.forest[1]);
    // face
    span(28, 20, 30, P.ink[1]); span(27, 22, 28, P.ink[0]);
    span(28, 42, 52, P.ink[1]); span(27, 44, 50, P.ink[0]);
    span(42, 28, 44, P.ink[1]);
    set(30, 44, P.ink[0]); set(42, 44, P.ink[0]);
    if (stage >= 2) crown(36, 1);
  }

  if (kind === 'kasa') {
    tri([6, 30], [66, 30], [36, 4], P.ember[1]);
    tri([6, 30], [36, 4], [18, 30], P.ember[2]);
    span(30, 6, 66, P.ember[0]);
    span(29, 10, 62, P.ember[2]);
    blob(34, 20, 6, 6, P.bone);
    set(32, 19, '#ffffff'); set(33, 19, P.ink[0]); set(36, 20, P.ink[1]);
    limb([36, 30], [36, 62], 3, 3, P.earth);
    limb([36, 40], [28, 54], 4, 2, P.rose);
    set(27, 54, P.rose[2]);
    span(64, 26, 46, P.earth[0]);
    if (stage >= 2) crown(36, 1);
  }

  if (kind === 'ouroboros') {
    oval(36, 38, 26, 24, function (x, y, dx, dy) {
      var d = dx * dx + dy * dy;
      if (d < 0.42) return;
      var l = -dx * 0.8 - dy * 0.7;
      set(x, y, l > 0.35 ? P.forest[2] : l < -0.25 ? P.forest[0] : P.forest[1]);
    });
    blob(16, 26, 8, 6, P.forest);
    eye(13, 24);
    tri([10, 28], [4, 30], [12, 32], P.ember[2]);
    set(20, 22, P.forest[3]);
    if (stage >= 2) crown(36, 4);
  }

  if (kind === 'wisp') {
    blob(36, 30, 9, 12, P.ocean);
    blob(36, 24, 4, 6, ['#d8f0ff', '#ffffff', '#ffffff', '#ffffff']);
    eye(32, 28);
    set(40, 22, '#ffffff');
    blob(20, 48, 4, 6, P.ocean);
    blob(52, 46, 3, 5, P.ocean);
    set(36, 12, '#ffffff'); set(35, 14, P.ocean[3]);
    if (stage >= 2) crown(36, 2);
  }

  if (kind === 'kitsune') {
    var fur = P.gold;
    blob(32, 46, 14, 10, fur);
    blob(20, 32, 8, 7, fur);
    tri([14, 26], [10, 12], [22, 26], fur[2]);
    tri([22, 26], [28, 12], [30, 28], fur[1]);
    set(12, 16, P.rose[2]); set(26, 16, P.rose[1]);
    eye(16, 30);
    set(12, 34, P.ink[1]);
    limb([44, 42], [64, 24], 5, 2, fur);
    limb([46, 48], [66, 40], 5, 2, fur);
    limb([44, 52], [62, 60], 5, 2, fur);
    set(64, 22, fur[3]); set(66, 38, fur[3]); set(62, 60, fur[3]);
    limb([24, 54], [20, 66], 4, 3, fur);
    limb([38, 54], [42, 66], 4, 3, fur);
    if (stage >= 2) crown(20, 6);
  }

  if (kind === 'chimera') {
    blob(40, 48, 16, 10, P.gold);
    blob(20, 36, 10, 9, P.ember);
    blob(20, 36, 6, 6, P.gold);
    eye(16, 34);
    set(12, 38, P.ink[1]);
    blob(40, 22, 7, 6, P.steel);
    eye(36, 21);
    limb([38, 16], [34, 8], 2, 1, P.bone);
    limb([44, 16], [48, 8], 2, 1, P.bone);
    limb([54, 46], [68, 32], 4, 2, P.forest);
    blob(68, 28, 5, 4, P.forest);
    set(66, 27, P.ink[0]);
    limb([28, 56], [24, 66], 5, 3, P.gold);
    limb([48, 56], [54, 66], 5, 3, P.gold);
    if (stage >= 2) crown(20, 14);
  }

  if (kind === 'phoenix') {
    var fire = P.ember;
    blob(36, 40, 12, 11, fire);
    blob(22, 28, 8, 7, fire);
    eye(18, 26);
    tri([16, 28], [8, 31], [16, 34], P.gold[2]);
    tri([30, 36], [4, 14], [16, 46], fire[2]);
    tri([42, 36], [68, 12], [54, 48], fire[1]);
    limb([30, 36], [8, 16], 2, 1, P.gold[1]);
    limb([42, 36], [64, 14], 2, 1, fire[0]);
    limb([34, 48], [26, 66], 4, 1, fire);
    limb([38, 50], [42, 68], 4, 1, P.gold);
    limb([32, 50], [34, 64], 3, 1, fire);
    set(22, 18, P.gold[3]); set(20, 16, '#ffffff');
    if (stage >= 2) crown(22, 6);
  }

  if (kind === 'sphinx') {
    var sand = [P.earth[1], P.earth[2], P.earth[3], P.gold[3]];
    blob(44, 50, 20, 11, sand);
    limb([28, 56], [14, 66], 6, 4, sand);
    limb([40, 58], [34, 66], 5, 4, sand);
    limb([54, 56], [60, 66], 5, 4, sand);
    for (var hy3 = 14; hy3 <= 42; hy3++) {
      var hw = hy3 < 22 ? 7 + (hy3 - 14) * 0.6 : 13 - Math.max(0, hy3 - 36);
      span(hy3, 24 - hw, 24 + hw, function (x, y) { return (y % 3 === 0) ? P.ocean[1] : (x < 24 ? P.gold[2] : P.gold[1]); });
    }
    blob(24, 30, 7, 8, sand);
    eye(20, 28); eye(26, 28);
    span(36, 21, 27, P.earth[0]);
    tri([42, 42], [68, 14], [62, 46], P.gold[2]);
    limb([42, 42], [64, 18], 1, 1, P.gold[0]);
    if (stage >= 2) crown(24, 4);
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

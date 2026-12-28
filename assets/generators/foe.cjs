// Enemies. Converted pixel art, including the nurikabe wall. Evolved stages keep that art and change the silhouette. Slime, goblin, orc, dragon, wyvern, golem, lich, and mimic stages change silhouette, mass, and body color.
// ES5 so the canvas page can load this file directly.
// Detailed enemies, 72 x 72 (dragon 112 x 96). foe2 mirrors only the drawings that
// face left, so every battle sprite faces right toward the heroes. ES5.
function foeDrawn(pr) {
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
  var stage = parseInt(pr.stage || 0, 10);      // evolution from repeat escapes: 0, 1, 2
  var biome = pr.biome || 'api';
  var flaky = String(pr.flaky) === 'true';
  var BIOME = { api: P.ember, ui: P.forest, core: P.ocean, auth: P.arcane, payments: P.gold, legacy: P.stone, docs: P.rose };
  var R = BIOME[biome] || P.forest;
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  function dith(x, y, f) { return f * 16 > BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5; }

  var big = kind === 'dragon';
  var W = big ? 114 : 74, H = big ? 98 : 74, g = [];
  for (var y = 0; y < H; y++) { var row = []; for (var x = 0; x < W; x++) row.push(null); g.push(row); }
  function set(x, y, c) { x = Math.round(x) + 1; y = Math.round(y) + 1; if (x >= 0 && x < W && y >= 0 && y < H && c) g[y][x] = c; }
  function get(x, y) { x = Math.round(x) + 1; y = Math.round(y) + 1; return (x >= 0 && x < W && y >= 0 && y < H) ? g[y][x] : null; }
  // Shaded ellipse (light from the top-left)
  function blob(cx, cy, rx, ry, r, tex) {
    for (var yy = Math.floor(cy - ry); yy <= cy + ry; yy++) for (var xx = Math.floor(cx - rx); xx <= cx + rx; xx++) {
      var dx = (xx - cx) / rx, dy = (yy - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      var l = -dx * 0.7 - dy * 0.8;
      var c = l > 0.55 ? r[3] : l > 0.1 ? r[2] : l > -0.45 ? r[1] : r[0];
      if (l > 0.1 && l < 0.25 && dith(xx, yy, 0.5)) c = r[1];
      if (l > -0.55 && l < -0.4 && dith(xx, yy, 0.5)) c = r[0];
      if (tex && (xx * 3 + yy * 7) % tex === 0 && l < 0.5) c = r[Math.max(0, r.indexOf(c) - 1)] || r[0];
      set(xx, yy, c);
    }
  }
  function limb(a, b, t0, t1, r) {
    var len = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (var s2 = 0; s2 <= len * 2; s2++) {
      var t = s2 / (len * 2), cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      var rad = (t0 + (t1 - t0) * t) / 2;
      for (var oy = -4; oy <= 4; oy++) for (var ox = -4; ox <= 4; ox++) {
        if (ox * ox + oy * oy > rad * rad + 0.3) continue;
        var lit = -ox - oy;
        set(cx + ox, cy + oy, lit > rad * 0.6 ? r[2] : lit < -rad * 0.6 ? r[0] : r[1]);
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
  function fillTri(A, B, C, c1, c2) { tri(A, B, C, function (x, y) { set(x, y, c2 && dith(x, y, 0.45) ? c2 : c1); }); }
  function eye(x, y, c) { set(x, y, c[3] || '#ffffff'); set(x + 1, y, c[2]); set(x, y + 1, c[1]); set(x + 1, y + 1, c[0]); }
  function crown(cx, top, w, col) {
    for (var xx = cx - w; xx <= cx + w; xx++) { set(xx, top, col[1]); set(xx, top + 1, col[0]); }
    for (var k = -w; k <= w; k += Math.max(2, Math.floor(w / 2))) { set(cx + k, top - 1, col[2]); set(cx + k, top - 2, col[3]); }
    set(cx, top, '#d0a8ff');
  }
  function scar(x, y) { for (var k = 0; k < 6; k++) { set(x + k * 0.7, y + k, '#e05a38'); set(x + 1 + k * 0.7, y + k, '#ffd0b0'); } }

  if (kind === 'slime') {
    var sz = 15 + stage * 4;
    blob(36, 66 - sz * 0.7, sz, sz * 0.75, R);
    for (var dx = -sz; dx <= sz; dx++) { var foot = 66 + Math.round(Math.sin(dx * 0.6) * 1.2); for (var fy = 60; fy <= foot; fy++) if (Math.abs(dx) < sz - 1) set(36 + dx, fy, R[1]); }
    blob(36 - sz * 0.45, 66 - sz * 1.15, 3, 2, ['#ffffff', '#ffffff', '#ffffff', '#ffffff']);
    var ey = 66 - sz * 0.75;
    for (var e = 0; e < 2; e++) { var exx = 29 + e * 9; for (var yy2 = ey - 2; yy2 <= ey + 3; yy2++) { set(exx, yy2, P.ink[1]); set(exx + 1, yy2, P.ink[1]); } set(exx, ey - 1, '#ffffff'); }
    for (var m = 0; m < 6; m++) set(31 + m, ey + 6 + (m === 0 || m === 5 ? -1 : 0), P.ink[1]);
    if (stage >= 2) crown(36, Math.round(66 - sz * 1.5) - 2, 5, P.gold);
  }

  if (kind === 'goblin' || kind === 'orc') {
    var orc = kind === 'orc';
    var skinR = orc ? [P.forest[0], P.forest[1], P.forest[2], P.forest[3]] : [R[0], R[1], R[2], R[3]];
    if (!orc && biome === 'ui') skinR = [P.earth[0], P.earth[1], P.earth[2], P.earth[3]];
    var s = orc ? 1.25 : 1 + stage * 0.08;
    var bx = 38, by = 66;
    // legs (wide, crouched)
    limb([bx - 4 * s, by - 18 * s], [bx - 12 * s, by - 9 * s], 6 * s, 5 * s, skinR);
    limb([bx - 12 * s, by - 9 * s], [bx - 9 * s, by], 5 * s, 4 * s, skinR);
    limb([bx + 4 * s, by - 18 * s], [bx + 11 * s, by - 9 * s], 6 * s, 5 * s, skinR);
    limb([bx + 11 * s, by - 9 * s], [bx + 13 * s, by], 5 * s, 4 * s, skinR);
    for (var f2 = -3; f2 <= 3; f2++) { set(bx - 10 * s + f2, by, P.earth[0]); set(bx + 13 * s + f2, by, P.earth[0]); }
    if (stage >= 2) {
      fillTri([bx - 2 * s, by - 36 * s], [bx + 12 * s, by - 36 * s], [bx + 26 * s, by - 6 * s], P.ember[1], P.ember[0]);
      fillTri([bx - 2 * s, by - 36 * s], [bx + 26 * s, by - 6 * s], [bx + 8 * s, by - 2 * s], P.ember[0], P.ember[1]);
      for (var cf = 0; cf < 6; cf++) set(bx + (10 + cf * 3) * s, by - (4 + (cf % 2) * 2) * s, P.ember[2]);
    }
    // torso leaning forward (toward the left)
    blob(bx, by - 26 * s, 12 * s, 11 * s, skinR, 0);
    // belt / armour
    var arm = stage >= 1 || orc ? P.steel : P.earth;
    for (var ax = -11; ax <= 11; ax++) { set(bx + ax * s, by - 19 * s, arm[0]); set(bx + ax * s, by - 18 * s, arm[1]); }
    if (stage >= 1 || orc) { blob(bx + 7 * s, by - 34 * s, 6 * s, 4 * s, P.steel); for (var rv = 0; rv < 3; rv++) set(bx + (4 + rv * 3) * s, by - 33 * s, P.steel[0]); }
    // back arm with weapon raised
    limb([bx + 8 * s, by - 32 * s], [bx + 16 * s, by - 40 * s], 5 * s, 4 * s, skinR);
    limb([bx + 16 * s, by - 40 * s], [bx + 12 * s, by - 50 * s], 4 * s, 4 * s, skinR);
    if (orc) {
      limb([bx + 12 * s, by - 50 * s], [bx + 10 * s, by - 26 * s], 3, 3, P.earth);
      tri([bx + 12 * s, by - 56 * s], [bx + 24 * s, by - 52 * s], [bx + 14 * s, by - 44 * s], function (x, y) { set(x, y, x < bx + 15 * s ? P.steel[3] : P.steel[1]); });
      tri([bx + 12 * s, by - 56 * s], [bx + 3 * s, by - 52 * s], [bx + 11 * s, by - 44 * s], function (x, y) { set(x, y, P.steel[2]); });
    } else {
      limb([bx + 12 * s, by - 50 * s], [bx + 14 * s, by - 62 * s], 4, 5, P.earth);
      for (var sp = 0; sp < 4; sp++) set(bx + (13 + (sp % 2) * 2) * s, by - (54 + sp * 2) * s, P.steel[2]);
    }
    // head (big, jutting forward-left)
    var hx = bx - 10 * s, hy = by - 40 * s;
    blob(hx, hy, 10 * s, 9 * s, skinR, 0);
    // ears / tusks
    if (!orc) {
      fillTri([hx + 6 * s, hy - 4 * s], [hx + 9 * s, hy + 1 * s], [hx + 20 * s, hy - 10 * s], skinR[1], skinR[2]);
      fillTri([hx - 6 * s, hy - 5 * s], [hx - 9 * s, hy - 1 * s], [hx - 17 * s, hy - 12 * s], skinR[2], skinR[3]);
    }
    // brow, eyes, nose, grin
    for (var bw = -8; bw <= 4; bw++) set(hx + bw * s, hy - 3 * s, skinR[0]);
    eye(hx - 5 * s, hy - 2 * s, [P.ember[0], P.ember[1], P.gold[2], '#ffffff']);
    eye(hx + 1 * s, hy - 2 * s, [P.ember[0], P.ember[1], P.gold[2], '#ffffff']);
    tri([hx - 3 * s, hy], [hx - 11 * s, hy + 5 * s], [hx - 3 * s, hy + 4 * s], function (x, y) { set(x, y, skinR[1]); });
    for (var gm = -7; gm <= 4; gm++) { set(hx + gm * s, hy + 5 * s, P.ink[1]); if (gm % 2 === 0) set(hx + gm * s, hy + 6 * s, '#fff6d0'); }
    if (orc) { for (var tk = 0; tk < 4; tk++) { set(hx - 6 * s, hy + 4 * s - tk, P.bone[3]); set(hx + 3 * s, hy + 4 * s - tk, P.bone[2]); } }
    // front arm clawing forward
    limb([bx - 6 * s, by - 32 * s], [bx - 18 * s, by - 26 * s], 5 * s, 4 * s, skinR);
    limb([bx - 18 * s, by - 26 * s], [bx - 26 * s, by - 30 * s], 4 * s, 3 * s, skinR);
    for (var cl = 0; cl < 3; cl++) set(bx - 28 * s, by - (32 - cl * 2) * s, P.bone[3]);
    if (stage >= 1) { scar(hx + 1 * s, hy - 6 * s); }
    if (stage >= 2) { crown(hx, Math.round(hy - 11 * s), 5, P.gold); for (var sk = 0; sk < 5; sk++) { set(bx + (-6 + sk * 4) * s, by - 40 * s, P.bone[3]); set(bx + (-6 + sk * 4) * s, by - 41 * s, P.bone[2]); } }
  }

  if (kind === 'golem') {
    var gb = function (x0, y0, x1, y1) { for (var yy3 = y0; yy3 <= y1; yy3++) for (var xx3 = x0; xx3 <= x1; xx3++) { var c3 = (xx3 === x0 || yy3 === y0) ? P.stone[3] : (xx3 === x1 || yy3 === y1) ? P.stone[0] : (dith(xx3, yy3, 0.25) ? P.stone[2] : P.stone[1]); set(xx3, yy3, c3); } };
    gb(18, 52, 28, 70); gb(44, 52, 54, 70);
    gb(14, 24, 58, 52);
    gb(24, 8, 48, 26);
    gb(2, 26, 14, 50); gb(0, 50, 14, 62);
    gb(58, 26, 70, 48); gb(58, 48, 72, 60);
    // glowing core and runes
    blob(36, 38, 6, 6, [R[0], R[1], R[3], '#ffffff']);
    for (var rn = 0; rn < 14; rn++) { set(20 + rn * 2.5, 30 + (rn % 3), R[3]); }
    set(30, 16, R[3]); set(31, 16, '#ffffff'); set(40, 16, R[3]); set(41, 16, '#ffffff');
    for (var ck = 0; ck < 8; ck++) set(50 - ck, 28 + ck * 2, P.ink[1]);
    if (stage >= 1) for (var mo = 0; mo < 20; mo += 2) set(15 + mo, 24, P.forest[2]);
    if (stage >= 2) crown(36, 5, 8, P.gold);
  }

  if (kind === 'wyvern') {
    // far wing
    fillTri([40, 30], [62, 2], [70, 34], R[0], P.ink[2]);
    // body, tail
    blob(38, 42, 13, 9, R);
    for (var t2 = 0; t2 <= 1; t2 += 0.02) { var tx = 50 + t2 * 22, ty = 46 + Math.sin(t2 * 4) * 6 + t2 * 10, tr = 4 - t2 * 3.5; blob(tx, ty, tr, tr, R); }
    fillTri([71, 58], [74, 64], [66, 62], P.bone[2]);
    // legs gripping
    limb([34, 48], [30, 58], 4, 3, R); limb([30, 58], [27, 66], 3, 2, R);
    limb([44, 48], [46, 58], 4, 3, R); limb([46, 58], [44, 66], 3, 2, R);
    for (var tc = 0; tc < 3; tc++) { set(25 + tc * 2, 67, P.bone[3]); set(42 + tc * 2, 67, P.bone[3]); }
    // neck and head lunging left
    limb([30, 38], [16, 26], 6, 5, R);
    blob(12, 24, 7, 5, R);
    fillTri([6, 24], [-1, 27], [7, 28], R[1]);
    for (var tt = 0; tt < 4; tt++) set(1 + tt * 2, 27, '#fff6d0');
    eye(9, 21, [P.ember[0], P.gold[1], P.gold[2], '#ffffff']);
    limb([14, 20], [20, 12], 2, 1, P.bone);
    // near wing spread up
    fillTri([36, 34], [14, 0], [6, 30], R[1], R[2]);
    fillTri([36, 34], [6, 30], [20, 40], R[0], R[1]);
    limb([36, 34], [14, 0], 2, 2, P.bone);
    if (stage >= 1) scar(10, 18);
    if (stage >= 2) crown(13, 15, 4, P.gold);
  }

  if (kind === 'lich') {
    var rb = [P.arcane[0], P.arcane[1], P.arcane[2], P.arcane[3]];
    for (var ly = 26; ly <= 68; ly++) {
      var half = 6 + (ly - 26) * 0.42;
      for (var lx = -half; lx <= half; lx++) {
        if (ly > 62 && (Math.round(lx) + ly) % 5 < 2) continue;
        var l = -lx / half;
        set(36 + lx, ly, l > 0.45 ? rb[2] : l > -0.3 ? rb[1] : rb[0]);
      }
    }
    for (var fold = 0; fold < 4; fold++) for (var fy2 = 34; fy2 < 64; fy2++) set(30 + fold * 4 + (fy2 % 7 === 0 ? 1 : 0), fy2, rb[0]);
    // hood and skull
    blob(36, 22, 11, 11, rb);
    blob(35, 24, 7, 7, P.bone);
    set(32, 23, P.ink[0]); set(33, 23, P.ink[0]); set(32, 24, P.ink[0]); set(38, 23, P.ink[0]); set(37, 23, P.ink[0]); set(37, 24, P.ink[0]);
    set(32, 23, R[3]); set(37, 23, R[3]);
    for (var tth = 31; tth <= 38; tth++) set(tth, 29, tth % 2 ? P.ink[1] : P.bone[3]);
    // arms: bony hands, staff with orb
    limb([28, 34], [16, 40], 5, 4, rb); for (var bf = 0; bf < 4; bf++) set(12 + bf, 41 + (bf % 2), P.bone[3]);
    limb([44, 34], [56, 30], 5, 4, rb);
    limb([58, 8], [58, 66], 3, 3, P.earth);
    blob(58, 8, 5, 5, [R[0], R[1], R[3], '#ffffff']);
    for (var gl = 0; gl < 12; gl++) set(58 + Math.cos(gl) * 8, 8 + Math.sin(gl) * 8, R[3]);
    for (var gf = 0; gf < 3; gf++) set(54 + gf * 2, 31, P.bone[3]);
    // magic wisps
    for (var wsp = 0; wsp < 10; wsp++) set(14 + wsp * 2, 46 + Math.sin(wsp) * 3, R[2]);
    if (stage >= 2) crown(35, 10, 6, P.gold);
  }

  if (kind === 'mimic') {
    // a spellbook that lies: open tome with teeth and a tongue
    for (var by2 = 40; by2 <= 66; by2++) for (var bx2 = 10; bx2 <= 62; bx2++) {
      var c4 = bx2 < 36 ? (bx2 < 14 ? R[0] : R[1]) : (bx2 > 58 ? R[0] : R[1]);
      if (by2 > 63) c4 = P.earth[0];
      set(bx2, by2, c4);
    }
    // pages, gaping like a jaw
    tri([12, 40], [36, 46], [36, 20], function (x, y) { set(x, y, (y % 3 === 0) ? P.bone[1] : P.bone[3]); });
    tri([60, 40], [36, 46], [36, 20], function (x, y) { set(x, y, (y % 3 === 0) ? P.bone[1] : P.bone[2]); });
    tri([14, 42], [58, 42], [36, 58], function (x, y) { set(x, y, '#3a1020'); });
    for (var tth2 = 0; tth2 < 9; tth2++) { fillTri([16 + tth2 * 5, 42], [20 + tth2 * 5, 42], [18 + tth2 * 5, 47], '#fff6d0'); }
    limb([36, 52], [22, 62], 4, 3, P.rose);
    eye(26, 30, [P.ember[0], P.ember[1], P.gold[2], '#ffffff']); eye(44, 30, [P.ember[0], P.ember[1], P.gold[2], '#ffffff']);
    for (var cl2 = 0; cl2 < 4; cl2++) { set(14 + cl2, 64, P.gold[1]); set(55 + cl2, 64, P.gold[1]); }
    // lying glyphs floating off the pages
    var gl2 = [[20, 14], [48, 10], [8, 24], [62, 22]];
    for (var gi = 0; gi < gl2.length; gi++) { set(gl2[gi][0], gl2[gi][1], R[3]); set(gl2[gi][0] + 1, gl2[gi][1], R[2]); set(gl2[gi][0], gl2[gi][1] + 1, R[2]); }
    if (stage >= 2) crown(36, 16, 5, P.gold);
  }

  function wing(sh, tips, last, m1, m2, rim) {
    var all = tips.concat([last]);
    for (var wi = 0; wi < tips.length; wi++) {
      var a = all[wi], b = all[wi + 1];
      var mid = [(a[0] + b[0]) / 2 * 0.72 + sh[0] * 0.28, (a[1] + b[1]) / 2 * 0.72 + sh[1] * 0.28];
      fillTri(sh, a, mid, m1, m2); fillTri(sh, mid, b, m1, m2);
      limb(a, mid, 1, 1, [rim, rim, rim, rim]); limb(mid, b, 1, 1, [rim, rim, rim, rim]);
    }
    for (var wj = 0; wj < tips.length; wj++) limb(sh, tips[wj], 2, 1, P.bone);
  }
  if (kind === 'dragon') {
    var dr = [R[0], R[1], R[2], R[3]];
    wing([66, 42], [[88, 2], [104, 10], [112, 28], [112, 44]], [96, 52], dr[0], P.ink[2], dr[1]);
    blob(64, 58, 28, 20, dr, 11);
    for (var t3 = 0; t3 <= 1; t3 += 0.01) { var tx2 = 86 + t3 * 26, ty2 = 64 + Math.sin(t3 * 5) * 8 + t3 * 14, tr2 = 9 - t3 * 8; blob(tx2, ty2, tr2, tr2, dr); }
    limb([52, 70], [44, 90], 8, 6, dr); limb([74, 72], [80, 92], 8, 6, dr);
    for (var cl3 = 0; cl3 < 4; cl3++) { set(40 + cl3 * 2, 92, P.bone[3]); set(78 + cl3 * 2, 93, P.bone[3]); }
    for (var nk = 0; nk <= 1; nk += 0.02) blob(46 - nk * 22, 50 - nk * 26, 9 - nk * 2, 9 - nk * 2, dr);
    blob(20, 22, 15, 10, dr);
    fillTri([10, 24], [-1, 30], [12, 32], dr[1]);
    fillTri([12, 32], [0, 31], [8, 40], dr[0]);
    for (var ft = 0; ft < 5; ft++) { set(1 + ft * 2, 30, '#fff6d0'); set(2 + ft * 2, 33, '#fff6d0'); }
    eye(14, 17, [P.ember[0], P.gold[1], P.gold[2], '#ffffff']);
    limb([22, 14], [40, -1], 4, 2, P.bone); limb([28, 16], [44, 6], 3, 1, P.bone);
    // belly plates
    for (var bp = 0; bp < 6; bp++) for (var bxx = 48; bxx <= 64; bxx++) set(bxx + bp, 62 + bp * 3, P.bone[bp % 2 ? 1 : 2]);
    // near wing
    wing([62, 44], [[58, 2], [46, 6], [38, 20], [36, 36]], [46, 54], dr[1], dr[2], dr[3]);
    if (stage >= 1) for (var gr = 0; gr < 12; gr++) { set(56 + gr * 3, 52 + (gr % 2), P.ocean[2]); set(57 + gr * 3, 52 + (gr % 2), P.ocean[3]); }
  }


  function headL(x, y, r, eyeC) { // small reptile head facing left
    blob(x, y, 5, 4, r);
    fillTri([x - 3, y - 1], [x - 10, y + 1], [x - 3, y + 3], r[1]);
    fillTri([x - 3, y + 2], [x - 9, y + 3], [x - 3, y + 4], r[0]);
    set(x - 9, y + 1, '#fff6d0'); set(x - 7, y + 2, '#fff6d0');
    set(x - 2, y - 2, eyeC || P.gold[3]); set(x - 1, y - 2, P.ember[1]);
  }

  if (kind === 'hydra') {
    var hr = [P.forest[0], P.forest[1], P.forest[2], P.forest[3]];
    if (biome !== 'ui') hr = [R[0], R[1], R[2], R[3]];
    var heads = [[12, 22], [20, 10], [34, 6], [48, 12]];
    if (stage >= 1) heads.push([58, 26]);
    if (stage >= 2) { heads.push([6, 36]); heads.push([28, 18]); }
    for (var hi = 0; hi < heads.length; hi++) {
      var hb = [32 + hi * 3, 52], hh = heads[hi], mid = [(hb[0] + hh[0]) / 2 + 6, (hb[1] + hh[1]) / 2 + 4];
      limb(hb, mid, 6, 5, hr); limb(mid, [hh[0] + 3, hh[1] + 2], 5, 4, hr);
    }
    // the sealed stump: a head that was cut AND cauterized (the right way)
    limb([50, 52], [62, 40], 6, 5, hr);
    blob(62, 39, 3, 3, [P.ember[0], P.ember[1], P.gold[2], '#ffffff']);
    blob(38, 60, 18, 10, hr, 9);
    limb([24, 62], [20, 70], 5, 4, hr); limb([50, 62], [54, 70], 5, 4, hr);
    for (var hj = 0; hj < heads.length; hj++) headL(heads[hj][0], heads[hj][1], hr);
    for (var bp2 = 0; bp2 < 8; bp2++) set(32 + bp2 * 2, 64, P.bone[2]);
  }

  if (kind === 'nurikabe') {
    for (var ny = 6; ny <= 66; ny++) for (var nx = 8; nx <= 64; nx++) {
      var edge = (nx - 8) < 3 ? 3 : (64 - nx) < 3 ? 0 : 1;
      var c5 = edge === 3 ? P.stone[3] : edge === 0 ? P.stone[0] : (dith(nx, ny, 0.18) ? P.stone[3] : P.stone[2]);
      if (ny < 9) c5 = P.forest[ny % 2 ? 1 : 2];
      set(nx, ny + Math.round(Math.sin(nx * 0.3) * 0.6), c5);
    }
    // cracks
    var cr = [[40, 12], [42, 18], [39, 24], [43, 30], [41, 36]];
    for (var ci2 = 0; ci2 < cr.length - 1; ci2++) limb(cr[ci2], cr[ci2 + 1], 1, 1, [P.stone[0], P.stone[0], P.stone[0], P.stone[0]]);
    limb([18, 20], [24, 26], 1, 1, [P.stone[1], P.stone[1], P.stone[1], P.stone[1]]);
    // sleepy face low on the wall
    for (var lid = 0; lid < 5; lid++) { set(22 + lid, 46, P.ink[1]); set(44 + lid, 46, P.ink[1]); }
    set(24, 47, P.ink[1]); set(46, 47, P.ink[1]);
    for (var mo2 = 0; mo2 < 8; mo2++) set(31 + mo2, 54 + (mo2 > 1 && mo2 < 6 ? 1 : 0), P.stone[0]);
    // stubby feet and the glowing weak spot at the base
    blob(16, 68, 5, 3, P.stone); blob(56, 68, 5, 3, P.stone);
    for (var ws = 0; ws < 14; ws++) set(29 + ws, 64 + (ws % 2), ws % 3 ? P.gold[2] : '#ffffff');
    for (var sp2 = 0; sp2 < 4; sp2++) { set(26 + sp2 * 7, 60, P.gold[3]); set(26 + sp2 * 7, 59, P.gold[1]); }
  }

  if (kind === 'kasa') {
    var paper = [P.ember[0], P.ember[1], P.ember[2], P.ember[3]];
    if (biome === 'legacy') paper = [P.earth[1], P.earth[2], P.bone[1], P.bone[3]];
    // canopy cone
    for (var ky = 4; ky <= 40; ky++) {
      var kw = (ky - 4) * 0.85;
      for (var kx = -kw; kx <= kw; kx++) {
        var t3 = kx / Math.max(1, kw);
        var c6 = t3 < -0.5 ? paper[2] : t3 < 0.2 ? paper[1] : paper[0];
        if (Math.abs(Math.round(kx * 6 / Math.max(1, kw))) % 2 === 0 && dith(kx, ky, 0.15)) c6 = paper[3];
        set(36 + kx, ky, c6);
      }
    }
    for (var rib = -3; rib <= 3; rib++) limb([36, 4], [36 + rib * 10, 40], 1, 1, [P.earth[0], P.earth[0], P.earth[0], P.earth[0]]);
    for (var hem = 6; hem <= 66; hem++) set(hem, 40 + ((hem % 10) < 5 ? 1 : 0), paper[0]);
    // age: tears and patches
    fillTri([20, 30], [26, 36], [18, 38], '#2a1e44'); fillTri([50, 22], [55, 30], [49, 30], '#2a1e44');
    for (var pt2 = 0; pt2 < 6; pt2++) set(42 + pt2, 14 + (pt2 % 2), P.bone[2]);
    // one great eye and a long tongue
    blob(36, 22, 6, 5, [P.steel[1], P.steel[2], P.steel[3], '#ffffff']);
    blob(35, 22, 3, 3, [P.ink[0], P.ember[0], P.ember[1], P.ember[2]]);
    set(34, 21, '#ffffff'); for (var ll = 0; ll < 8; ll++) set(30 + ll, 16, P.ink[1]);
    limb([36, 32], [32, 46], 4, 3, P.rose);
    // single hairy leg with a wooden sandal
    limb([36, 40], [37, 62], 3, 3, P.skin || P.ember);
    for (var hair2 = 46; hair2 < 60; hair2 += 3) set(35, hair2, P.earth[0]);
    for (var gx = 28; gx <= 46; gx++) { set(gx, 64, P.earth[2]); set(gx, 65, P.earth[1]); }
    set(31, 66, P.earth[0]); set(43, 66, P.earth[0]); set(31, 67, P.earth[0]); set(43, 67, P.earth[0]);
  }

  if (kind === 'ouroboros') {
    var sr = [R[0], R[1], R[2], R[3]];
    for (var a2 = 0; a2 < Math.PI * 1.88; a2 += 0.02) {
      var rad2 = 22, tx2 = 36 + Math.cos(a2 - 2.2) * rad2, ty2 = 38 + Math.sin(a2 - 2.2) * rad2;
      var th = 4 + 3 * Math.sin(a2 / 1.88 * 0.5 * Math.PI * 1.9);
      blob(tx2, ty2, Math.max(2, th), Math.max(2, th), sr, 7);
    }
    // head biting its own tail
    var hx3 = 36 + Math.cos(-2.2) * 22, hy3 = 38 + Math.sin(-2.2) * 22;
    blob(hx3 - 2, hy3 - 1, 7, 6, sr);
    fillTri([hx3 - 6, hy3 + 1], [hx3 + 6, hy3 + 6], [hx3 - 3, hy3 + 6], P.ink[1]);
    set(hx3 - 4, hy3 - 3, P.gold[3]); set(hx3 - 3, hy3 - 3, P.ember[1]);
    for (var fang = 0; fang < 3; fang++) set(hx3 - 4 + fang * 3, hy3 + 3, '#fff6d0');
    // the loop counter glowing in the centre
    for (var lg = 0; lg < 12; lg++) set(36 + Math.cos(lg / 12 * 6.28) * 8, 38 + Math.sin(lg / 12 * 6.28) * 8, lg % 2 ? R[3] : P.ocean[3]);
    for (var ar = 0; ar < 4; ar++) set(43 - ar, 35 + ar, P.ocean[3]);
  }

  if (kind === 'wisp') {
    var wc = [P.ocean[0], P.ocean[1], P.ocean[2], P.ocean[3]];
    var flames = [[36, 30, 12], [14, 44, 6], [58, 50, 5]];
    for (var fi = 0; fi < flames.length; fi++) {
      var fx4 = flames[fi][0], fy4 = flames[fi][1], fr = flames[fi][2];
      for (var yy4 = -fr * 2; yy4 <= fr; yy4++) for (var xx4 = -fr; xx4 <= fr; xx4++) {
        var w2 = yy4 < 0 ? fr * (1 + yy4 / (fr * 2)) : Math.sqrt(Math.max(0, fr * fr - yy4 * yy4));
        if (Math.abs(xx4 + Math.sin(yy4 * 0.5) * (yy4 < 0 ? 2 : 0)) > w2) continue;
        var d4 = (Math.abs(xx4) / fr + Math.max(0, yy4) / fr);
        set(fx4 + xx4, fy4 + yy4, d4 < 0.35 ? '#ffffff' : d4 < 0.7 ? wc[3] : d4 < 1.1 ? wc[2] : wc[1]);
      }
      if (fi === 0) { blob(31, 30, 2, 3, [P.ink[0], P.ink[1], P.ink[1], P.ink[1]]); blob(40, 30, 2, 3, [P.ink[0], P.ink[1], P.ink[1], P.ink[1]]); for (var m3 = 0; m3 < 4; m3++) set(34 + m3, 37 - (m3 % 3 ? 0 : 1), P.ink[1]); }
    }
  }

  if (kind === 'kitsune') {
    var fur = [P.gold[1], P.gold[2], P.gold[3], '#ffffff'];
    var tails = 3 + stage * 3;
    for (var tl = 0; tl < tails; tl++) {
      var ang2 = -2.6 + tl * (1.9 / Math.max(1, tails - 1));
      var base2 = [46, 52], tip3 = [46 + Math.cos(ang2) * -26 + 18, 52 + Math.sin(ang2) * 30];
      limb(base2, tip3, 6, 7, fur);
      blob(tip3[0], tip3[1], 3, 3, [P.steel[1], P.steel[2], '#ffffff', '#ffffff']);
    }
    blob(34, 52, 12, 11, fur);
    limb([26, 58], [24, 68], 4, 3, fur); limb([38, 60], [40, 68], 4, 3, fur);
    blob(22, 32, 9, 8, fur);
    fillTri([14, 26], [18, 14], [22, 25], P.gold[2]); fillTri([22, 25], [28, 14], [30, 26], P.gold[1]);
    set(18, 19, P.rose[2]); set(27, 19, P.rose[2]);
    fillTri([16, 33], [6, 38], [16, 37], P.gold[2]); set(6, 38, P.ink[1]);
    set(17, 30, P.ink[1]); set(18, 30, P.ember[1]); set(24, 30, P.ink[1]); set(25, 30, P.ember[1]);
    for (var mk2 = 0; mk2 < 3; mk2++) { set(15 + mk2, 28, P.ember[1]); set(23 + mk2, 28, P.ember[1]); }
    // holding a mask: the disguise it wears
    blob(10, 50, 6, 7, [P.steel[1], P.steel[2], P.steel[3], '#ffffff']);
    set(8, 48, P.ink[1]); set(12, 48, P.ink[1]); for (var mm = 0; mm < 4; mm++) set(8 + mm, 53, P.ember[1]);
    limb([24, 46], [14, 50], 3, 3, fur);
    for (var sp3 = 0; sp3 < 5; sp3++) set(4 + sp3 * 13, 6 + (sp3 % 2) * 8, P.arcane[3]);
  }

  if (kind === 'chimera') {
    var lion = [P.gold[0], P.gold[1], P.gold[2], P.gold[3]];
    // snake tail head (rear)
    limb([54, 50], [66, 42], 4, 3, P.forest); limb([66, 42], [64, 30], 3, 3, P.forest); headL(66, 28, P.forest);
    blob(40, 48, 18, 11, lion);
    limb([28, 54], [26, 68], 5, 4, lion); limb([36, 56], [36, 68], 5, 4, lion); limb([48, 56], [50, 68], 5, 4, lion); limb([54, 54], [58, 68], 5, 4, lion);
    // goat head rising from the back
    limb([44, 40], [46, 26], 5, 4, [P.steel[0], P.steel[1], P.steel[2], P.steel[3]]);
    blob(44, 22, 5, 5, [P.steel[0], P.steel[1], P.steel[2], P.steel[3]]);
    limb([46, 18], [54, 12], 2, 1, P.bone); limb([42, 18], [36, 10], 2, 1, P.bone);
    set(41, 21, P.gold[3]); set(41, 22, P.ink[1]); limb([40, 25], [40, 29], 2, 1, P.steel);
    // lion head with mane (front)
    blob(20, 38, 13, 12, [P.ember[0], P.ember[1], P.ember[2], P.gold[2]], 6);
    blob(17, 40, 8, 7, lion);
    set(13, 37, P.ink[1]); set(14, 37, P.gold[3]); set(20, 37, P.ink[1]); set(21, 37, P.gold[3]);
    fillTri([10, 43], [18, 43], [14, 48], '#3a1020'); set(11, 43, '#fff6d0'); set(17, 43, '#fff6d0');
  }

  if (kind === 'phoenix') {
    var fire = [P.ember[0], P.ember[1], P.gold[2], P.gold[3]];
    // ash heap it keeps rising from
    for (var ah = 0; ah < 24; ah++) for (var ay2 = 62 + Math.abs(ah - 12) / 3; ay2 <= 70; ay2++) set(24 + ah, ay2, (ah + ay2) % 3 ? P.ink[3] : P.ink[2]);
    for (var em = 0; em < 6; em++) set(27 + em * 4, 63, P.ember[2]);
    // wings
    for (var wf = 0; wf < 6; wf++) { limb([36, 34], [6 + wf * 2, 4 + wf * 7], 5 - wf * 0.5, 2, fire); limb([38, 34], [66 - wf * 2, 4 + wf * 7], 5 - wf * 0.5, 2, fire); }
    blob(37, 38, 7, 10, fire);
    blob(36, 24, 5, 5, fire);
    fillTri([32, 24], [26, 27], [32, 27], P.gold[1]);
    set(34, 23, '#ffffff'); set(35, 23, P.ink[1]);
    for (var cr2 = 0; cr2 < 4; cr2++) limb([36 + cr2, 20], [34 + cr2 * 3, 12 - cr2], 1, 1, fire);
    for (var tf = 0; tf < 4; tf++) limb([36, 46], [30 + tf * 4, 60], 3, 1, fire);
  }

  if (kind === 'sphinx') {
    var sand = [P.earth[1], P.earth[2], P.earth[3], P.gold[3]];
    blob(42, 54, 22, 9, sand);
    limb([22, 58], [8, 62], 5, 4, sand); limb([30, 60], [14, 66], 5, 4, sand);
    fillTri([40, 44], [62, 14], [68, 40], P.gold[1], P.gold[2]);
    for (var fw = 0; fw < 5; fw++) limb([42, 44], [56 + fw * 2, 16 + fw * 5], 1, 1, [P.gold[0], P.gold[0], P.gold[0], P.gold[0]]);
    // headdress and calm face
    for (var hdy = 18; hdy <= 46; hdy++) { var hw2 = hdy < 26 ? 8 + (hdy - 18) * 0.6 : 13 - Math.max(0, hdy - 40); for (var hdx = -hw2; hdx <= hw2; hdx++) set(26 + hdx, hdy, (hdy % 3 === 0) ? P.ocean[1] : P.gold[1]); }
    blob(26, 30, 6, 8, [P.earth[1], P.earth[2], P.earth[3], P.bone[3]]);
    set(23, 28, P.ink[1]); set(29, 28, P.ink[1]); set(23, 27, P.ocean[1]); set(29, 27, P.ocean[1]);
    for (var lp = 0; lp < 4; lp++) set(24 + lp, 35, P.earth[0]);
    // the riddle
    var q = [[0, 0], [1, -1], [2, -1], [3, 0], [3, 1], [2, 2], [1, 3], [1, 5]];
    for (var qi = 0; qi < q.length; qi++) { set(8 + q[qi][0] * 2, 8 + q[qi][1] * 2, P.arcane[3]); set(9 + q[qi][0] * 2, 8 + q[qi][1] * 2, P.arcane[2]); }
  }

  // Flaky enemies are half-there
  if (flaky) for (var fy3 = 0; fy3 < H; fy3++) for (var fx3 = 0; fx3 < W; fx3++) if (g[fy3][fx3] && (fx3 + fy3) % 3 === 0 && dith(fx3, fy3, 0.7)) g[fy3][fx3] = null;

  // Outline (red for evolved nemeses)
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

// Finished pictures are packed one letter per pixel by scripts/pack-art.ts; opened the first time they're drawn.
function openArt(art) {
  if (!art || art.grid) return art;
  var letters = '', c, y, x, row, i;
  for (c = 33; c < 127; c++) if (c !== 34 && c !== 39 && c !== 46 && c !== 92) letters += String.fromCharCode(c);
  art.grid = [];
  for (y = 0, i = 0; y < art.H; y++) {
    row = [];
    for (x = 0; x < art.W; x++, i++) row.push(art.pixels[i] === '.' ? null : art.colors[letters.indexOf(art.pixels[i])]);
    art.grid.push(row);
  }
  return art;
}
var BAKED_FOES = {"slime":{"W":74,"H":74,"colors":["#1a1428","#1f8a3c","#0a3a1e","#80b060","#7dff9a","#c8e8a0","#fff6d0","#2c5020","#4c8038","#ffe090","#08081c"],"pixels":"...........................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................!!!!!!!!!!!!!!...........................................................!#############$!.......................................................!!!!##############!!!....................................................!$###%&&&&&&&&())&%*$#!.................................................!!!####&&((((((&()(&%###*!!!.............................................!###%&((&&))))))&&&&&()(&%*$$!.........................................!!!!#++%((((())((((&&&&&(((&%###!!!!!!...................................!###+&(,))))))))&&&&&&&&&&&&&&&&&+$$$$$!...............................!!!!###%(()))))))((&&&&&&&&&&&&&&&&&%%%%+#!!!!...........................!####&&&()))))))))(&&&&&&&&&&&&&&&&&&()))(&*$$$!.........................!!%%%%&(())))))))))((&&&&&&&&&&&&&&&&&(((((&%+##!!.......................!##&&&&&()))))))))))))&&&&&&&&&&&&&&&&&&&&&&&&&&%$$!.....................!!+%&(((&((()))))))((((&&&&&&&&&&&&&&&&&&&&&&&&&((+#!....................!$#%((())&&&()))))))(&&&&&&&&&&&&&&&&&&&&%#&&&&&(,(&%$!...................!$#%&((((&&&(((())((&&&&&&&&&&&&&&&&&&&&&%#%%%%&&((&%$!...................!$#%())&&&&&&&&&()(&&&&&&&&&&&&&&&&&&&&&&%#####&&&&&%$!!.................!$%%((((&&&&&&&&&(((&&&&&&&&&&&&&&&&&&&&&&&&%###%%&&&%##$!................!#%())(&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&%#####((&&&#$!................!#%(((&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&#####%&&&#$!...............!!#%(&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&######&&&#$!!.............!#%&((&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&#####%&%%#$!............!#%(((&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&######&&&#$!............!#%(((&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&######&&&#$!...........!!#%(((&&&&&&&&&&&&&%%%%&&&&&&&&&&&&&&&&%%%%&&&&&&&######&&&#*!!.........!#+((((&&&&&&&&&&&&&&*---%&&&&&&&&&&&&&&+---#&&&&&&&&&#####%&&&#$!........!#+(((&&&&&&&&&&&&&%%*---%%&&&&&&&&&&&&%#---#&&&&&&&&&######&&&#$!........!#+(((&&&&&&&&&&&&&##$---*#%&&&&&&&&&&%#$---#&&&&&&&&&&%####%&&#$!.......!!#%((&&&&&&&&&&&&&&##$---*#%&&&&&&&&&&%*$---#&&&&&&&&&&%#####%&##!!.....!##(((&&&&&&&&&&&&&&&#*$---*#%&&&&&&&&&&%$$---#&&&&&&&&&&&&%###%&&&*$!....!##(((&&&&&&&&&&&&&&&#*$---**%&&&&&&&&&&%$$---#&&&&&&&&&&&&%####%&&*$!....!##(((&&&&&&&&&&&&&&&#*$---*#%&&&&&&&&&&%$$---+&&&&&&&&&&&&%#####%&*$!....!##(&&&&&&%%%%&&&&&&&%#$---##&&&&&&&&&&&%#*---+&&&&&&&&&&&%######%%#$!!...!##(&&&&&&####&&&&&&&&&*---%&&&&&&&&&&&&&&+---#&&&&&&&&&&%##########$$$!.!!%%%&&&&&&####&&&&&&&&&++##%&&&&&&&&&&&&&&%###%&&&&&&&&&############$$$!!$*&&#%&&%%%####&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&############$$$!!$$###%&&%######&&&&&&&&&&&&&&&&&*******#&&&&&&&&&&&&&###############$$$$!!$$###%&&%######&&&&&&&&&&&&&&&&&$$---$$$&&&&&&&&&&&&&##############$$$$$!!$$######%########&&&&&&&&&&&&&*$------$$*#&&&&&&&&&################$$$$$!!$$######%########&&&&&&&&&&&&&$---$$$-$$$*&&&&&&&&&################$$$$$!!$$#################&&&&&&&&&##--%%%%%%#$-$##&&&&&&&#############*$$$$$$$!!$$#################&&&&&&&&&#*--&%&&&%#*-$##&&&&&&&#############$$$$$$$$!.!!$$$$###############&&&&&&&&&&&&&&&&&&&&&&&&&&#################$$$$$$!!...!$$$$*##############%%%&&&&&&&&&&&&&&&&&&&&%%%#################$$$$$$!....!$$$$$$##*#############%&##&&&&&&&&&&&&&&&%##################$$$$$$$$!....!$$$$$$$$$##############%##%%%%%%%%%%&&%%%##################$$$$$$$$-!.....!!-$$$$$$$$$$#######################&%####################$$$$$$--!!.......!$$$*#*$$$$$$$$####################%#################$$$$$*$$$---!.........!!$#%#$$$$$$$$$################################$$$$$$$$$###---!!..........!$$####$$$$$$$$$$$##########################$$$$$$$$$$$#####*$$!.........!$$######$$$$--$$$$$#####*$################$$$$$$$$$-$$########$$!........!$$######*$$--!!$$$$$$*$$$$########**$$$$$$$$$$$$$!!!!$$#######$$!........!$$#######$$--!!$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$!..!$$#######$$!.........!!$$$$$$$$$!!..!!$$$$$$$$$$$$$$$$$$$$$$$$$$!!!!!!...!$$$$$$$$$!!...........!$$$$$$$$$!....!$$$$$$$$$$$$$$$$$$$$$$$$$$!........!$$$$$$$$$!.............!!!!!!!!!......!!!!!!!!!!!!!!!!!!!!!!!!!!..........!!!!!!!!!......."},"goblin":{"W":74,"H":74,"colors":["#1a1428","#1f8a3c","#80b060","#2c5020","#4c8038","#c8e8a0","#0a3a1e","#e0b040","#ffe090","#fff6d0","#4a2a18","#6c4428","#c8a070","#08081c","#9a7018","#a07848","#6c4028","#c07850","#a06840","#c89068","#e8b890","#a8b4c8","#ff9a70","#f0b088"],"pixels":"..............................................!!......................................................................!!##!.!................................................!!!...............!###$%!#!..............................................!&$&!!!..........!!!&&$#&##%!!............!................................!&$($%!!.......!%$$((($$$$$&)!.........!!%!................................!&&*+(#!!....!&$$((+++++**+$%!.....!!!#(&!................................!&&%&(+$&!..!#$$$*(+++,++++($)!...!#$(*&!..................................!$&%%$(($!!)&$$(**++++++++**&!.!!$($&&)!..................................!&*&&%&$+(&)&$$$$(((+**+(*($$%!&$+$&&&!...................................!%*$$&)%$++$&$$$(++**(*$$(*$($%$(&%&$!.....................................!%*$&&%)$((&$&$*+++*$$((*(+++&&&%&*$!......................................!%**$%%)&($$&%%$(++($$$(++*$&%)&$$!.......................................!)***&&))$$$$%%-&*++*$&(+(&)%)&$*%!........................................!)&*$&)&$&$$&/*-%$*$&&$$%/-)%&*&!..........................................!!&*$%%$&$($/*01%&%$$%&!+2)&$&!.............................................!$*$&&&$+(&3*2-)&(+&22*$&&&!.............................................!!!%$*&&$*++&%%%$$(+*%%&($)!.............................................!)---)&)&&$$$$$$%*+*++&&$*&!.............................................!/-//4!11&$&)1&$+&%&*++&&&&)!...........................................!!/5563/-))%$&%1%$**$%&((&&%%!...........................................!-/%%2**5/-%)&$&&!72$*&%&$3-&)!...........................................!%&((&/*72-%%%$$$1&3-8-%%&7%%--!..........................................!&*++(2**5/-&%%$*----0!--!/&-//-!........................................!)$(++(&-6*3-&%)&$*--9!--!0&&-26/!........................................!)$$++$$&6556%&%)&$$3030-03$%-/55%!.......................................!%$$**$$%5675-&&%)&$***+$$$&-/666!.......................................!%$$$$$&&&46756%&&%)&$&&&&&$%//2-6-!......................................!&*&&$$&&&%6573/%&&%)&$(++*&-6/4-/!......................................!#$*$(+$&)%/-5*66-&&&%)%&&&&-/6--&-!......................................!$*$(+($%))445**6/-&&&%))-)-/6/-&&!......................................!)$$*+*$&1%%-425*73/%&&%)-4-/22/%&&!.....................................!#$*&$*$&)!1%--/27565-&%)//-//64-&$$#!...................................!%$+$&$$&)!1--4-//6556/%-/244/24-)&&$&!...................................!&(+*&&&)!!1---4/45652/-/62///2!1%%&&&&!.................................!%$(+*&&)!!)----/4/3////656242/-1!)%&&$*&!................................!&$*+$$$)!!%-1-4/422/--66264/2-!!!)&&&$+$!................................!&$+($$&)!.!-/----24--6/22///--4)!)&$$$++&!...............................!&$+*$$%!..!!-3/----4/-//-44---!!!)%&$$$+&!...............................!&(+$$&!..!)---656-----------2-!..!)&$$$+$!...............................!&(($&)!..!%----/306----5/-52/--!..!)&$$((#!.............................!)$(*$)!!!!)-4///---255/2-6-/---/)!..!)&$$+&!.............................!)*+$&)!%)!!--/26/4----/2-2/---//4!...!)&$((&!............................!&(+$%!-2/!!-4/256//---5---2-4422/)!...!)&$+$%!...........................!$++(&-2//!!-/6657///-3/----64/65//)!...!&$+(&!..........................!%$+++*%//!!!-/255*5/6-7/4/--5/26536/!...!&+++$)!.........................!&(++++&!-!!!/25*37*6/-/7//-63/565555-!.!&(+++*&!........................!%$+$$++&%)!!-/67627752--6//-3-65256///!.!$+*(+($%!.......................!#($&)$+&&&!!-/6/-/7562/--//---3645/&&--!!$$&$(+$&!.......................!%$&--%$(%%!!/43%$%326///4//4/6/244&(*&)!!$$))$+&&!........................!&-26-&$%!!--!/$+$///-26///426-4-%$++$%!!&&!!%($&%!.......................!-2*2-)%)!!--%$(+*&/--26/4//6/1-%&$(++&!!)/!!)$*&#!......................!%6:54-&&!!)-1&$(++$%1-/6-//26-))%&$$(++%!1%!))&*&)!.....................!-5**2/1!!..!!1&*++(&%1-42//-66!!!)%&&$++$!!!!%)$$%!...................!.!%5**5/-!.....!)$$++$&)!1-264)2/!..!%&&&$(&!.!1%%$&!...................!-!)6:;5/4!......!&$$++&&!!!-62!!4!..!%$&&%$$%!..!!%&)!..................!&;/3;*56/-!.....!&$&&$$&)!.!!2-!.!..!)&$$&&&%!....!11!...................!%63+*55/2!!....!%$$&&&%&)!..!-!.....!)&$&&&&)!.....!!...................!!-6;;**22-!.....!%$$$&%&%!....!......!)&&&&&%!..........................!%-2:06:542%!.....!#&$$&&&%!............!%&&&&)!.........................!6;6:+7**/4-!......!)&&&&&%!............!)&&&&)!..........................!/35+***2/2-!......!%&&&&&!.............!%&&&%!...........................!/3;*5**///-!......!%&&&&)!............!)&&&&&)!.........................!/7;*5:52/2-!......!)&&&&&!.............!%&$&&&&)!!......................!/*;*5:5/2/6-!......!)&$$&&)!...........!%&&&$***$#)!!!...................!65**:5/5/222!......!&$(($&)!...........!%&&&&$++$$$&&%!.................!-6263*626/4--!.....!%&*++($!............!%&&&&$$+$$*$$$%!................!-/22/5*/42/!!......!&$++++$#!............!%%%%&$++*&$$/6!................!)--22/62-2-!......!#$(++*++$)!............!!!)%&$$00%7--!.................!-///2//2/!......!)($(*+$$+(&!...............!!))&%3))!!...................!-///-//)!......!$*$$+(&$$*&!.................!!)11!!.....................!1-4-/-)!.......!0/&&+$%&+3&!...................!!!........................!!111!!........!%!%&8/)/86%!................................................!!!...........!!!)%!!)%)!..................................................................!!!.!!!........................................"},"orc":{"W":74,"H":74,"colors":["#1a1428","#0a3a1e","#6c4428","#4a2a18","#2c5020","#6c4028","#08081c","#a06840","#4c8038","#9a7018","#80b060","#e0b040","#ffe090","#c8a070","#a07848","#c89068","#ffd8b8","#9a2a20","#e8b890","#c07850","#6c7890","#ffd0b0","#a8b4c8","#c8e8a0","#fff6d0","#6a6488","#3a3450","#f0b088","#e0e8f0","#2a1e44","#fff0e0","#ff9a70"],"pixels":".................................!.!!!....................................................................!#!!$%!..................................................................!&$!$()!!.................................................................!$$**%$(%!!...............................................................!%(*((%%%%!!.............................................................!%$%$%()!%)!..............................................................!)(($%%)!%%!!..............................................................!%(%)&+#!%)!.............................................................!&!%)&,-,&))!.........................................................!!.!+/+%&/0/-,&!.!!......................................................!#-!&-0/%/0/--,+#!--!....!!....!...........................................!+++//000/0/+,++/&&!...!+1!..!2!..........................................!&+/0////00++,+-&++#!!!2$3!!!-1!...........................................!&&/0--00$)&,++#,+++&$3$%%%$42!...........................................!&%5,++2$5%+/+++++/-$6***$(21$)!.!!......................................!!&,%!//&%(+/-&,2&,/-21*777$(*%%!!8-!....................................!&+&-,+/&-+-//++&2&,-,1**763*$%%((29$!...................................!+/-&&-,,+//-++&+#%&,-$6$*77*3**$($92%!..................................!+//--&+/////-1+&,&&&,,23(***61$**$%2$)!!.................................!-//+1+221121$:&++&&,,%1$$$$24*%$2*(%%(*%!...............................!&///+-;$%(%%(2<&++&&+,#3(($$$2$%$*$$%27$%!...............................!+//-+24*=%5%260$,&&++&%2$%($%(%%$$$$1*%%)!...............................!+--,++271777621,,#+,-%%$2$$$(%%$$(31$!#)!................................!+,,&-++/-++///,,&&+-$$%%$=1$$%($(21(!&+&!................................!#++&-/&&&-/-+++&&+/-$$(%)122(%((*3$#&,-+&!...............................!#&&&+/-&&++--,&&+-/$*=$(%)%$2%%%1$%++,/-&!...............................!&&++&//-&&#&&#&&,/-$$(%$%&#!*!#%*%+/--//+&!..............................!-,-+#+//-++&&&+,/-11($$%+,+#))&&!+/0/-/-,&!..............................!,//,&&,///,&&&,/--$11(%+/+&##)#&+-000//-,+!..............................!+//,&)($--,+++++$$(%:>&,$&&&&#)&,/////,/-,&!............................!&&--,&#!%&&&-//+%%=%%=&++%&++&&##+,///-,//+,&!..........................!&/++++&&##&+///,$$%>1=%#&&&++&&&#)#+,/,+-0/-++!..........................!///&&&&&#)&+-,,$$$$%>%%(&+,+&&&&)!!#&&++/0//++#!........................!&///+&&&&!!#++$$*=$($#%$($&,+&+&#)!.!!#++///-,+#!........................!8;2-++++#!!)&%(%(((%,+%$(%(%&+&&!%!..!&+-211*$+&!.......................!!(162+,+&#!!%%%%(%%&-/-+#%(%%%%%%(!!..!&&*7*$(*$#!.......................!%(((2=&&&!.!%%%%%%&+---,&#!%%%%$(%)!..!#$(%$*(%$%!!......................!%$*$%($&#!.!!$$%%&&&&&+++&#%$*,%!%))!.!%%%$77$%%%!!.....................!>11$$(%!!!!.!!%$*$6166;%%%$*$(%%(%%)!!.!)%($2*$%%!)!....................!#++81$%%))!)!!)%(%2$%%%1($**(%%%%%%!%%)!.!!%*12$%%)!.....................!)&+&&>%))!%%!)%!%%$-$(%2%%%$(%%%%!%%%%%!.!!$722*%%)!.....................!#-/-+#!!)%(%)($%!%$$%(%2%%($%%!%%(%(%%%)!!%%%%%%$%)!.....................!+///,&#)%(%!%,*(%!%82221!)!))$!($($$(%%!!!#+/,+&!%%!.....................!-/0/+#)%%%))(*7$%%!!))%%!%%%%2$!***($%%%)&/0//-++)!!................!...!+-+0/&)&%%)!%*77%%(%%%%%%%%%(*1$)%77*$$%%&//0//-,+&!...............!!>!..!++#--#+&+)!!(77$!($,%(%%(%%($73%%%(3**$%!//////--+&!..............!=:>!..!&%%&/+++&)!%$(*%%$(*$%$((%$$$?$%((!*77$%&/+,/0/-/+&!.............!::+#!..!%*(!+,&&&!!%%&$%%((7*%%%%$$$*1!!((&&$*,%+-&&/0-/-,+!............!>@=>!!!!$7$%)&+&&!!)%+-,%+%(**(((%$(($7)&($,,&%*(&+&&//+/+-,!.............!8=>>A>,7,%)#+&#!..!&-/,,+%($*,%$%*$%(*)&&$-//+%%!&&,-+&,&+&!.............!>8+=88%$%)!##!!...!+-//-+&%)**$($*$%%%)&++//0-+&))+-,&+&&&#!.............!>81::>!%)!.!!....!#--,/,+&##$*($7$$)%!)&+-///,,&#!#++#+&&)!.............!%$84=>>))!........!+//+,++&&)%($$7(%)%!)&+-///-++#!!#))##!!.............!#**%8>>!)!.........!+-/+&++&#!!%%**$!!!!!!&++00/++&!!!!!!!...............!!$,%>>AA!..........!&,,+&+&&)!!!)*,()!)!!!#&&/0/++&&)!....................!%%)>!A>!!...!!....!#&+&++&&!)!.!$$(!.!...!#&+,,&++&%)!....................!)!=>>>>!..!>=!...!%#&&+&&%%!!.!%*%!......!&&&+&+&%(!!.....................!>1>>>>>!!>==!...!%$%&%%*(%%)!.!(!......!%#+&&&+$$%%!.....................!=1>>>=>>==8=!...!!($**$%%%%)!..!.......!%($&&&**(%%!....................!>:=>=>>==>=8!.....!!%%%%!%%)!...........!)%$*77*(%%)!....................!88>==>>=>>18!.....!!%%%%%%%)!............!!%%%(%%%%)!...................!8:>====>=>8:>!......!%((%%%)!..............!)!%%%(%%!!..................!:4====>===8:8!......!!($(%%%%!!..............!!%%$$%%%)!................!=B418=>==81::!......!)%%%($%%%)!..............!)%%$*$$%!!.................!:B4:81=::::=!....!!%$($(%!%%!%)!.............!)%$$%%%%%)!.................!:B4B:94:;=!....!%***(%$%%)!%%)!.............!!(%%$*(%!)!..................!8@B4B:8=!....!%$*77*%%%%!%%%)!.............!)!%*27$(%!!...................!!>>>A!!.....!%((($((%%%)!%))!.............!)%*7C37*(%)!....................!!!!.......!)%(%(%%%!)!!!!!..............!!(*C17**((!!................................!)!!%!))!!...................!%%*7**$$%%%!.................................!!!!!!!.....................!!%$($$(%%%!!.............................................................!)%(($((%%!)!..............................................................!!!!%!%!)!!.................................................................!!!!!!!............."},"golem":{"W":74,"H":74,"colors":["#1a1428","#6c7890","#6a6488","#3a3450","#a8b4c8","#ffffff","#e0e8f0","#e8ffe8","#08081c","#6c4428","#a07848","#c8a070","#c07850","#9a7018","#4a2a18","#2a1e44","#0a3a1e","#e0b040","#ffe090","#2c5020","#80b060","#4c8038","#c8e8a0","#fff6d0"],"pixels":"................................!!!!!!!!.................................................................!####$#$%!...............................................................!&(()))))#!!.............................................................!#)))))&)&&%!!...........................................................!&#&&))))&#&$&%!..........................................................!##)&#&&##*)&$%!.........................................................!%#&))&##&)&&&%%!.........................................................!$#))&&&)#&#&&%$+!........................................................!$#$#&&)&##&#%%$!!.......................................................!!$&!,-/&##$0123$%!!.....................................................!4$$&256523%25613$%+4!!............................................!!!!..!#(#%&#151$&&215,%$37897!..!!!!..................................!!!9897!!9&)#%$&/,-)&&#,,#%%!79187!!7897!!!.............................!!7885881779&&$%%$#$&&&&&$$%%!!%7189978555894!...........................!79585558999888$!%&$#&&&&&#$3#!!778997955558517!.........................!%858585191198999!%&%#$&#$$%#3$!47191778155888997!........................!&88858119997719977$$$&&&&##$!%4919977998851919994!......................!$)/9595198994858819!%$&&&##%%!478998977&&98119999$4!.....................!#(&899898#&778551819%!#$#$#3!!98189587%)8/998917##3!.....................!#&&99/89#&#!9589899&&%+!!++!%#11895194%&&#995977#$%!.....................!&&8888999##%881988:))&$%33$&&819119199!&&#8999979#$+!...................!%)#88&9999$$%&899&)))&&)$3%)))88918179$3#&&#999$99$%+!...................!%&&&#&9199#%%&998:))&&)&$%&)&&&88889$9#!$###$999#%$$+!...................!!$&##&999#$!%&&88&)&&#)##$#&)&&)&999&##+%$###999$%$%+!....................!%$####9$#$+78:)&)&&&&&#%$&&&&&&889&##$!!%##999%$%%!!......................!3%%$$9$$3+79#&&&&#&)###%&#&&&&899##$%%+%$$%97%3%!!!.....................!$#%%%47%$!+719#&&&&&&#&%%#&&&&&&89#$%%%+!%%%9477!%%!....................!%)&#*&$9%!!!+799$#&&&%#$%%3##&&&&$9$%%%3+!!!%8%#9%$$!!...................!%)$))&&9$3%!+7977&##$$$%#&%%%$##$%7$3%%3+33%#9#&8#$$!!...................!%&#)&&&#%%%+!%%97%$$%%$&)&&##%%$$%337%%3+!%$&9&&&#%%+!..................!!7%&&&&##%%%+!%%917%%!#&&&&&&&$!%37777%%!!+%%&8&&&#%%44!................!788!##&##3%%3!!!%99###!&&&&##&###!$7997%%+!!!$%&&##$!4197!..............!755894$%$%%%3+!.!377$#$3&#&&##$#$#37977%%!!.!!%%%%#%!75989!..............!955589%%3%%3+!..!+77$#%%$######$#%79777%3+!..!!3!%%%9585917!.............!885519##%!44!....!+3$$$%%#####$##!%7773!+!...!+7!7$)8155197!.............!88888:#&#977%!....!+!$$3%##$#$$$$!%7974+!....!7799))&815999+!............!9889&&&&#997%!....!773%%%$%$$$%$$!%7747%!....!7998)&)&97997!!............!8818&)&&9979%!...!711777%%%%%%%%3!77977%3!...!9919&)&&99179%!...........!$)898&&&&99%$%!...!7998117%#&&&&$379797$%!!...!$998&)))#9777%!...........!#&&88))&#$7$%!!...!779889%#)&&&#$%4979$%774!..!%$99/)))&97$$%!...........!#&)8&&))#%$$%+!..!9977999%#&&&&$$$!99%34997!..!!$&9#)&&&#99$$!...........!%&&9&#&&&%$%3!..!48158%49%##&#$$#%394%781994!.!!$#9#&)$#&79#%!...........!$#%9%%$#$%$%3!..!9158;&$4+%$#$#$$3!%%&/89194!..!%#$$&#$%$97$%!...........!%%%#)&%!!3%%+!..!9988&&&%!3$$$$%$!!%&&889997!..!3#%%%3$#%77%%!...........!+$&)))#%#$!!!...!989&&&&$3!%%%%$%!%$))&&#997!..!!%3$%#)&#973!!...........!%&)&))##&&$+!..!7898&&&&%%3+%%%%!3%$&&)&&897!...!!&)##))&#9$!!...........!#)&))&$$))##!..!7988&)&$%$%!+++++3%%&&&&&89$%!..!&&)##))&##$%!..........!%))#&)&#3&&)#!..!%8&&&&#%$%%3+!!!!3$998&&&8$#%!.!%&)&%$)&&$$$#3!.........!%&&&&)&$!%&&#%!.!%#&&&&$%$%%!!...!%$999&&&#$$%!.!#&)#!$&&)$$#$%!.........!%#)&&)&3%+$#$%!.!%$$&#&$%%%%+!...!!$$9#&##%%%%!.!$)#%!%&))%#$$%!.........!%$#$%%$#!!3#$%!.!$)(#%%$%3%%+!...!+%$7#$$#))%+!.!###!3%#$$%#%%%!.........!3%3%3#&&%%!%$!!!4)&))&$%%%%!!.....!!$9$%)))&&$!.!%$$%%#&#33%!%!!..........!%%$%$#&$%3%%!.!%)&))#$!3%!!.......!3%3#)&&&$#!!!!%%%%)&$3%3%%!............!%%$%$#%$!+!..!%&&&&#$!+!+!.......!+!!#)&##$$4!.!!4%###%%%%%!!............!!%%%%%$%+!..!49#####%!777!.......!797$####$%74!.!!!#$%3$%%3!..............!!4%!!!!!...!99%##$$%79977!.....!4989%###$$797!...!3%!!%++!.................!!!!!!....!897%%#%39997%+!....!%9187%$%%7799!....!!!!!!!............................!889#%%49897%%+!....!$99884%$$7997!.......................................!9898&)97977%%+!....!$#9197)##$77%!.......................................!999&&&9977%%%+!....!%$9799&&##97%!......................................!%97##&##977%$%!.....!%$$97#####97%4!.....................................!%99#####%77%%!!.....!4$$97####$%97%!.....................................!%9$##&&$%797%!.......!%$99###$$%77%!.....................................!!$$%%%$$%9%%!+!......!3$97%$%%3377!!....................................!#&))&#&%3!7%%3!!.....!!%%97%%##%#/8$%!..................................!#())&#)&)&%!%!$%4!....!%#%%%&())&#)&&&%!................................!%)))&$))))$%!!$$%4!....!%##3$))*))#$*))&3!...............................!&&*&$&))($%$33$%%!!....!$$#3$#))))&%&*&#%!...............................!&&&#%#&&#%$%%%$%%+!....!%$#!$$)&###%###$%!...............................!#&&$%#&&%$%$%!$%3!.....!3$%!$$&$###3$#$#%!...............................!###%%#&&%$%%!!3!!.......!!!!$$&$##$3%$$#%!...............................!%%$%!###%%3+!!!!.........!!+3%##$#$!%$$%%!................................!!!!!!!!++!!...............!!!33333!!!!!!......................................!!!!!...................!!!!!!......................."},"wyvern":{"W":74,"H":74,"colors":["#1a1428","#6c7890","#6a6488","#a8b4c8","#3a3450","#c8e8a0","#ffd8b8","#fff0e0","#e0e8f0","#c8a070","#2a1e44","#2c5020","#80b060","#e8b890","#ffffff","#5a38a0","#fff6d0","#ffd0b0","#4c8038","#a07848","#0a1148","#9a68e0","#6a80e0","#ffe090","#a06840","#08081c","#6c4428","#d0a8ff","#4a2a18","#2a3c9c","#c89068","#d8f0ff","#0a3a1e"],"pixels":".................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................!!!!.............................!......!............................!!!!!#$%#!!..........................!%!....!%!.......................!!!!$$#$&&&()*%!......!!...............!!+,!.!!!%(!................!....!!$$%#&---&---!/0%!...!!&&!!!...........!%*1!!!$%2)!................!%!.!!$%#&--&&3333&!!!!$!..!%%&&$#&!!...!....!#2)&!$+2456!.............!.!+0!!&%$&--&333$$$3!....!..!#&!---&##&!!!%!..!#+(7$,22),!!!............!%!%)!!##&8&&&$$$#999&!........!!!!&&--$:#-!%!..!%#$#7**;<&!!#!...........!(!4,&#$--&&3$$$9999$!.............!33&-8$#&$%!!#$#$%$%1<=-0*1!..........!%(&,-#&!&&&33$##9%99&!.............!3$33&-&#&1!&##%#&#&>&%($7/!!.........!%,&-$-!&&333$$$#9?9?#!.............!-9$33&--$&&##%$=$&&#)1&-&#+%!.......!#&&&$-&&&&&&&3$##99?9?&!.............!9#$3&&!-&&#%$7&#$$&>-8&$&,0!.......!-!-$$=!!!&&$$$$&3#99%99!............!$99$&&&&!-%#&&###$&$+#&&#$&!!........!!&$--!&&&&----$#$$$99?$!...........!993&&-8!$+#$##$-&#&@,<!&&#&)%!........!&&=---&&33333&-&#$$$99!...........!9$&&-&&&#$$#$&&-#&$%>76&$$$$)%!.......!$&!!-&&&3$$$$$3&-&$$$9#!.........!3$&-&333&&#$&$@&$$&!>#,1&$A$&!!........!$&!&-&&&33$$999$33&&#$#&!........!3&-33$33&-&$$@7$&=!!!71)#&#&&#!........!#&-&&-&&&$$$#9%999$&-&$3!.......!-&-3#9$9$3&--&<#&!!..!&440$&$&5$!......!-#&-&33-&&$$99999??99$&&$&!......!&&3#999993&--&##!!...!75*%$$&-/,!......!$#--3333-&&$9999%9?999$&&$-!....!-&3$3999993&-&-$&-!!..!,*4##A&&!!.......!:$--33$$3-&39?999??9$A&&&&$!....!&-8!!!#9993&&&&---&!..!4*2#$&&&0!..!...!$#$-&3$$933&&$9999?$!!!!!!-8&!...!-!!...!#99&&&33&!&&&!!,24%#$&!!!!!!#!!!#%$&-&3$#9#3&&&9999$!......!!&!!.!-!!.....!99&-333&-8&$&6**2%#&--6!##*!!&%:$&--33#999$3&&$999!.........!&!.!=!......!$9&&3#$3&--&&(2*4$#&&!-%,4,!#%#$&!!&3$$9999$3&399$!..........!...!........!#&&$9$$&&!8#*4**$&&&&#*7$&%##&-!&&&3$999999$&&#9!........................!3&3#99$3&--(222,##&&+#,&%&$$-!-&33&3999999993&3$!........................!3&399$933&,4244%:&&#)&&%,&$8!-&33$3$999999%9#&&$!........................!-&$$!!!$3$,**22%&$&*#$+7!-8=8&&3$#$$9$$!!$999&&3!........................!!&3!...!&##22241$$&%$*,&&===&3333##$$!!..!!$93&-!........................!&&-!...!-&14**24&&-##%&:&!=8&33333#3!......!&9&-!........................!&-!....!&&1)*221#$!$#$#A&&=!&333&!&&!.......!&&&!........................!&!!.....!-7422)*0&-!&&$&:$!!8&3&!!!&!........!8&!........................!!!!.....!!-;*)2*,&&!=!$:$#&!8=&!%#!!!.........!&!.........................!=!......!87122410&88=&#$$$!#&-&B&#+$!........!-!..........................!.......!8!,44541&&!8=!#$#%1!&--&(,!!!.......!!!.................................!&-8!,;4),1&&-=&%#$&!-&$-&&&0*(!.......!..................................!A&88=711)1,>&=###&(7&$&&8&&&1!!!!.......................................!-$---!!/,1,;77&%#&&&!$#$$&-&&&&%*#!......................................!$&-!!!.!=@,,17&%$&-=&##:&&88$&$#7!!!.........!!.........................!$$-=!!.!--==7,>##$!=!$#%$&&=8&&$$-%*#!.......!%%!.......................!&##-!..!&&&8=!>$##&@!-#%#$&->&&-$$$$0!!!.......!)+!......................!$#&$!.!&#$&88=&#%$!>!&:%:$&->77&&$$$&#*#!!.....!0*#!....................!&$&=#&!!#$&-8=&$%##!>>&#%$$&!<,B,-&&:$&7!!#!....!&5+!....................!&#-!#&!&#&--8&#&:$$=//!#C#&&=D7,1,&&&#$$$(0!!.!!!004!!..................!&7*-!/!!-&&&8-*&$$&#!!!!$%#&&&!!6,),$-$$#$$&#)!%$#&&,&*!..................!,%>&!..!88!&&)=%&-#!..!!&&-&&-!!/,)5,&&$$$#$#&#$$&$$$,!..................!6!6!....!!=!!7=*>!,!...!!888&-&!!!,141,&&&#$#&#&&>&$&&!...................!.!.......!!8!8,!!&!....!!==8-&!..!$1))1,$&&&&&7>!-#&#$!............................!&--8!/!!.......!!&&-!...!!6B51)1),17/!!&#$)!.........................!!!!&&&8=!!.........!8#&&!.....!!!6777&!!!.!##77!........................!&&-&&&&8&!..........!&#&#!........!!!!!...!&%&&!........................!*#%$-$$-=7&!.......!!$&#&#-!...............!##&&!.......................!%,%4$%%&!!!/!......!##-##!##!..............!$#&-!........................!#-476)7!!..!......!%*$$2$!#*&!............!&#&!!..........................!!!!6!!!..........!(7!(47=B*&!...........!&&!!!...............................!.............!$!!(,!!!)!.............!!!................................................!.!#!..!&!...................................................................!....!........................."},"lich":{"W":74,"H":74,"colors":["#1a1428","#a07848","#5a38a0","#2a3c9c","#9a68e0","#ffd0e0","#d0a8ff","#142070","#c8a070","#1f8a3c","#7dff9a","#4c8038","#c07850","#f0b088","#2c5020","#c8e8a0","#fff0e0","#80b060","#0a1148","#4a2a18","#e0b040","#ffffff","#fff6d0","#a8b4c8","#9a7018","#e8ffe8","#3a3450","#6a6488","#6c7890","#ffe090","#6c4428","#e8b890","#0a3a1e","#e0e8f0","#08081c","#2a1e44","#ffd8b8","#a06840","#6c4028","#c89068","#ffd0b0"],"pixels":".........................................................................................................................!!.......................................................!!!.............!##!....................................................!!$$%!!..........!##!!!!!..!.............................................!&&()&$*!.........!+!!,-,,!!/!...........................................!&(())&&$*!.......!012,343-,!5!..........................................!&)()))&&&$6!......!785399:35,!#!........................................!$));()))&$$*!......!!<5=99435,!+!........................................!&(>?@()&&&$$!.....!/!5,3=3:-,,2AB!......................................!*)?+4C@()&&$$6!....!/+B55-3555,3#D!......................................!&&?994;@(&&$$*!.....!C++25--/C#87!.......................................!&>3E99=+@)&$$*!.....!B18B,,,,+A<!!.......................................!&!>!EE>FB&)&$$*!.....!B1+7,,58<7!.......................................!$$F@>@E>>E>)&$$$!......!BA<FBAB7F!.......................................!&GF@9@+9EH!>)$$$%!.....!FI+B8IJ!!.......................................!%?6FF@E;9>BFF&&%$$6!.....!78C877!........................................!%?66F>4EE>@FF&&6*$6!.....!70A<7!.........................................!6&$*F>;E+EBFG&$*$6!......!CKKJ!...........................................!>&$6!;9E?F6&&**F*6!.....!+A<7!!!.........................................!**)$F!>!F*&&$6G$&$$!....!BAAB!/#!.......................................!$&$>)>FF>?)&66*&&))&$!...!!08+B8B!......................................!$)&$B$&!7?&$GBG&&)((&&*!...!7881<!.......................................!&))&I?$$;&$?B+$&)((&$$$!....!+0#!!.......................................!&&&$>C?&&$?CIK&)))&)&&$*!...!017!.......................................!$)&$&*?C&@++J+>)&&)&&)&&$6!.!7C<!!.......................................!$&$&&&$@:C#>$;$$)&&&)&$$&%!.!B1J!........................................!&$$&*&&CCK$&;?$%$)$&&$$$*$6!.!87!........................................!$$&$%&;KL#L;C$&$G&&$$&)&$*6!!2B?>!.......................................!*&&6*&&#+#?C$&&$6!$&&)&$$&$6@3=;;!.......................................!&&$G6&&?+I$$&)&$*F*&&&$&))&$@;;@E/!.....................................!*)$$*F&&&C>&&)&$$*F6$&$&))&;B+?3@3;!.....................................!&$$$*F$&&+$&)&$&$6F**$&&)))@@+>E=42!.....................................!$$&$$F$&$#$&&$&$$FF6$$&&)&(!@+>;@;2!.....................................!6&&&*!G$$G$$$$$*!!FF%&$))&)FF@>;+?!......................................!$&&$*7I>$;@*$*G#BJFF*&$&&&&FFFFJ!F!.....................................!%&&&$6FI#;&&?7#CB7FFF6$&&&)&FFF!87!......................................!$&)&$6*G+?();I#7G6**FF*$&&)&FF6J8B!......................................!&))&$6$$#$)&+BJG$$*$6F6$&&)?FF*B8<!.....................................!%&))&*6&$7K$$#I>$$$$*%FF$$&)$F6%JAB!.....................................!%)()&**&$BB++!B@&$&&%$FF*$$)$F*$G08B!....................................!$))&$6$&?#GKB*>@&$&&$$*FF$$)&6*$GI1B!...................................!*&(&&$6&$;?>II*>K&$&&$$*F6*$&)6**!887!...................................!*)$>&%*&$;$>+J$>+&&$)&$$!6F*&)6$*!C<!....................................!%&?9>6$&(#$>#I$$@&&$&&$$*F6*&)6$*!8<!....................................!&G;++F$)?+$$+I$$?;&&$&&$$F66$&*$!!87!....................................!$G4>;F&;$C$>+I$$G;&&&$&$$66**&$%!!87!....................................!%>;F;6#$&;$$#J$$*?E)&$$$$*F*6$&*!#8!!....................................!6*;/>*$&&@&$+J&$$$;)&&&$$$6*!$&6!#87!.....................................!%>;!$$&)%&$CI&$$$?()&&$$$**!6$!!I87!.....................................!**G*$&)&$&$++&$$&$;)&&$$$**!!%!!78<!......................................!!6$$&)&$&$+I&$$&&$))&&&$$*!!*!.!08!.......................................!$&$&)&$&$+I&$&)&&$))&&$$$6!!..!<87!.....................................!%&$$)&&&$&+B&&$)&&&$&)&$$$%!...!88!......................................!$&$&)&&&$&#$&&6&&&&$*))&$$$!...!8B!......................................!$&$&&&)&$&$$)&G&&&)&$$)&$$$!..!<82!.....................................!%&&$&$&)$*&&&&&G&)$&&&*$&&$$*!.!<0!!.....................................!$&$$&$&)*%&&&&&*&)&&)&$*&&$$$!.!<07!.....................................!&&$$&&))6$&&&&)$*)&$&)&%*&&$$6!!B8B!....................................!%)$*6$)))6%&&$&&$*))$$)&$*&&%$*!!787!....................................!&&*66&)))F%&&$&&&G))$$))$$$&$$$!.!07!....................................!&&*6*&&&&6$&&&&)&G))&$$)&*6$$*$!.!0<!...................................!$&*66&&$&>G$&&&&)&*$))$6&)$6$$*$$!!<02!..................................!&$!!6&&G&>G&$&)$&&$G))&*G)&*$$*6$!!B8B!..................................!&!.!6&&6?>G&$&)$&&$6&)&$F&&$6$$6**!D0I!!.................................!$!.!&&*F*GF$$&&$&&$*$)&G>F&&6*$*!!!!<0!!..................................!..!&$F6F!?G>&&$&&&6F)&>!F$&$6*$6!!78J!.....................................!*$6F6FF@>G$&$$&$FF$?>>F!&&6!$$!!I<7!.....................................!%!!!!!G>@!6&&$&$666>?!F!$&F!!*!!0J!.......................................!...!>;@?>F6$&%6!!!?;@!!!$$!.!.!07!..........................................!@EE@>>>F!$!!.!F?EE@!!!*!..!B<7!.........................................!?EE;?GF!F!!...!!@;9E?!!!...!7<B!.........................................!G>?>!!!!!.....!!?E9E?!!....!D<B!..........................................!!!!!..........!G@@?!F!.....!!!...........................................................!!!!!!..............................."},"mimic":{"W":74,"H":74,"colors":["#1a1428","#0a3a1e","#4c8038","#e0b040","#2c5020","#9a7018","#6c4428","#80b060","#ffe090","#1f8a3c","#4a2a18","#a07848","#c8a070","#08081c","#6c7890","#fff0e0","#ffffff","#ffd8b8","#c8e8a0","#a8b4c8","#e0e8f0","#6a6488","#a06840","#e8ffe8","#fff6d0","#c07850","#e8b890","#2a1e44","#6c4028","#3a3450","#ffd0b0","#a03860","#e06088","#ff90b0","#d0a8ff","#ffd0e0","#c89068","#9a68e0"],"pixels":"...............................!!.......................................................................!##!!....................................................................!$%%&#!!!!..............................................................!!$%%&(%&###!!!!.........................................................!#$%$))&#*++%$###!!!!....................................................!&+*,&##**$,&$%+%*#&&#!!!................................................!&+*$&&*******$$,,**%%*&&#!!!!...........................................!&+$,&,************$,&,*%%*&&&&!!!......................................!!&%*&#$************$*$$,&&,**%*%&&&!!!!.................................!&&%*,&$*****$********$$$$$$,,,&,$%%%&&&&!!!!............................!&*%$&&***************$$*$$**$$$$$,,,$****&&&&!!!........................!*%*$&&**%%***$$*****$$**********$$$**,&&&*(((%&&&!.....................!!*%*,#&$**+%%*$$$****$***************$$,,,$#-(/%%%*#!...................!&**$,&$*$$******,$*****************$**$,,,,,,#)0(/%$1!.................!!&**$&&$*$&$2*&$**$$$***************$$$,,,$,,,,#(((%$#1!................!&$**,#&$*$$23430$&**$$$*************$,,,,,,,,,,,&&&%$##1!...............!&**$&#&**$*5444446$&*$,$**************$,,,,,,,&&,&&*$###!..............!!&**$&&$***#644427447&$$,$*****$**%%%%***$,,,,,&$/)&($####!.............!#&**$##$**$$$8424#&743$#,,$***$*%+%%%*****$,,,,&///)0%-###1!!...........!&***$&#,$***&/34&91#$449#,$$$$**%+%**$&#&$$$$,,&(%)&70(-1##111!.........!#*+%$&&,,****,&54&112$43$#$$$$&*%%*$&$*7*$#,,$,,#(%/$+:--1###)1!........!#*****$***$***$&$671!278/&,$$*$#$$$&*773446$#,,$$&-)(%%--)1##)(1!........!#$&#&&$**6%****,&&$&##$$$$,$$$$&##*734444446&&,$$,#&&/(-*-1#)(-!.........!&,####&&$**%*6*$,,#$&&$$$$$$$$$,#$8282744443$#,$,&$*#-(-*)1-(-!.........!#$#1##--&,#,********,,$**$$*$$$*$#04#91&74447&#,$&$%$#1(-*)---!..........!#*#1----&##&,&&,**$$****$$**$$$$$,$8#11,944;2#,,,$*$##1(-*--!!...........!#*#1--!-)))####&,&##*******$$**$$*&2211$7432&&,,$%*###1(--)#!............!#*#1-11)%+0)-)##&&&,,#,*****%*$$$*$&*##&7**#,,,$**####1)-)-!.............!&*&111!/+<+(=%)-))&$&#&#&&*******$$$$,##&,&,$,,**#####1-)-!..............!)($--1-%<<+(++(/+%(--&&#&&&&&***%****$,,,$$$,,**&####11--!...............!)/(--1-+4<%)5/)>4+%)(/)-!#&&#&#,$0*%****$$$,,*%&###,#1111!...............!#%%--1)<45/!>-$<4<0)%3+%-)---&&,,#&*00%**$$$$%$###&#1##1!................!#)/-##)<30-1/194<+-164+/)0>%(!-&&&&&&#$0**%*%$###&&1####!................!#,#11#-></1!1194</11840-)<3+%(%()1#&,&&#$%66*###&&11###1!................!#$&11#1$<)11?1$<>-118<)1$34+(/<+>))!!#,&&##$*#&&&11####1!................!#$,11##)5$!1??)5$1!15/11)<</1*44+(@=+%11&&&$*#&,11##&##!.................!#*&1###1/$!1!?!*)1?10111)<+-!>4</1(+4+%@11&,$&,#11#&&##!.................!#$&####1!1!1#??:-!?!111119$1!>4%11*34<%%@(1&,,#!11#,&##!.................!#$&1###1!!!1##??1!?111!11))112+-11044+/!/%)#&11!1#&&##!..................!#*,####1!..!#&?A!A1!1?!111111/)111744%-!++/-11?!##&,##!..................!#$,1###1!..!#&!AAA1!1?11111111111174<(1-<B%-1!A!##&,###!.................!#$,####1!..!#&?A?A1!!111111111111104+!1?<>)11?A1#&&&###!.................!#$&####1!.!(##?A!A!?!111?!11111111/3-11?</111?C?&,&##&&#!................!#*&##&#1!.!01!?A!A?!1?ACCCA!1!A??1->111->-1!??C?*$&##,,#!................!)$&#&##1!!!6(!A??A!1?CDDDCAACACCAA!)111-/11!A!C?*,###&,#1!...............!)(/)&##1&$-6/-A!A?1ADDEEDCCDDDDCCCA?1111-11!A?C?$,##&&&&#!...............!#+%)-###/*)%/-??A!ADEFEDCCDDEEDDDCCA?111111?AAC&$&#&,#&&#!...............!#/%)-###07(/)!?A??DGGFEDDEEEEEDDCDCCC!11?1!??CA$*&#,&#,#!................!#$/-###->3:@?)!A1CEGGEDDEGGFEEDCCCCCA?11A-A??C?**##&#&&1!................!#*#1111)+30?A>1?!DGGGEDFGGGFEDDAACCC?11?!*/?AC&*$#&##&#1!................!#*&11&-)%<+-/5-1AE4GFEEGGGEEDCA!!ACC!$!A!7+!CA$*&#&###1!.................!#$&1#()-%++-<<:1CG4GEDGGGFEDCA111?AC1<-?$<5@A&**#&##&1!..................!#,#1&*$&(%%)4<H!I4GFEG4GFEDCA11!-1??)401/<+H!$*$#####!!!!................!#&&1#$*$&)-%<+%:7GGEE4GFEEDA!11?6111+46-0++0&*$#####1!1#&!!...............!#$&1#$*$&-(%+:DFGFEF4GEEDC1/1!$8-11345((%%-$*&####11#&$*&&!..............!#&$&##$**$&)/@DFGFDGGFFDC?!611+4*1!44<%)(-$%$##&#11#&$****#!..............!#&$#-(#$%%&#?DFFED3FFEDC!%8!14401(<4<%)-&%*##&#11##$**%%**1!..............!#&(-)###$**&DGGEE4FEEC?-%<()44+)(%++%-&%*#&&#11&#$$$$*%%*$#!.............!##1)(###&&#AEFEDEFFEDC1-%+/(<<+/-%+%)&**###&#11#&&##&$*%%$#!............!&**#1-(-#1##9GGEDGGEDC?1-/%-(+<+(!-%)#**##,#111#11111##$%%*$!...........!&**$&&#1AC?#!DEEEDGFEDC1&,&#--%+=-$#)#$*##&#11#&#!!!!!1##$*%$!..........!#**$,&##19GA1AEFEDFGEDDA1#*%*&#-(-&&**$*##&&1##&$$#!...!11#$*$!..........!&**$&###CGGE!DEEDEGEEDC1####*+%$##*++$%#####1#&*$%$#!...!!##&&!.........!#**$&&#1?DEFFCDDDEGGEDD?1#######(++*&&%&####1#&$$*%**#!....!!#!..........!#*$##11!?DDEGECCEGGEEDC1#######)(#####%##,&#1&&$*%**%&1!.....!...........!#$##1!!!!CDDEFGEFFEEDDA1#1#&&##%&#&###,#&&&11#&$$*%%*$#!.................!###1!...!?CDDDFFFEEDDC1!!!111#))-###&&$##&1!11#&&$*%%*$!..................!11!.....!ACCDEEEDCCC1!...!!!11-()&###$#$#!.!111#&$*+%$!...................!!......!1ACCDDDCCC!!.......!!11#&(((#$#1!..!!!1#&**%*&!...........................!11CCCCC!1!..........!!!!111111!......!##&$*%$!............................!!11111!!...............!!!!!!........!#1&$*$!..............................!!!!!................................!!#&$$!.....................................................................!##!.......................................................................!!..............."},"hydra":{"W":74,"H":74,"colors":["#1a1428","#80b060","#e8b890","#2a3c9c","#ffd8b8","#2458a8","#3a3450","#142070","#6a80e0","#5a38a0","#6c7890","#fff6d0","#a07848","#4890e0","#6a6488","#0a1148","#2a1e44","#e0b040","#6c4428","#9a68e0","#08081c","#6c4028","#a06840","#c8a070","#a8b4c8","#fff0e0","#c8e8a0","#2c5020","#4c8038","#4a2a18","#9a2a20","#a03860","#e05a38","#c89068","#ffe090","#c07850","#e06088","#0a3a1e","#90d0ff"],"pixels":"..............................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................!........................................................................!#!.!.!!!...............................................................!.!$!!%!#&#!.............................................................!(!#)*+,-/0!.!............................................................!+%1*!+*+2!!!%!..........................................................!%+1(!%3%(4,,%%!.........................................................!!%1((*53(%%,3*3!!.......................................................!1(11(360(,+,**(**,!......................................................!114+++,,+7,*,,4(%%!........!.....!.......................................!((++,,24))66*!*((3!.......!#!!..!2!.............................!...!!!..!))22)66896$:%%*((%%!......!#/-!!!;!............................!;!!!-&)!..!!!<!8!!9;$6)8%%((*!.....!!!0=-+*)<!!.........................!>?!,<&@!!!!...!!AB60$0AA63(((*!....!,*%40-%1%1%,!......................!!)-(7%;0!**,*!..!6BC0$0!A66)%((*%!...!3*,,)(*%%%1(,!....................!,%(,,(*(4,,**!!..!:D0;0!!A606*((*!...!!%(3%%%%8)((1(!....................!+1+7)3(%*,3(%*%!!<9E0;!.!A6:0)((*!..!,%1%%*,,(*;A((1*!!.................!*((,4E*(%%4*(((%*!?00$?!.!?000)((*%!.!*1(*,,%7++2)%1%(1(!...............!!11136#(,+%,,31(%!.!?0@!..!6:0$2(%*3!.!(1(*8)0),,,,++(%1%!..............!(1-1,+++,,)648*%1(*!!!!!...!:;F;%(%3!.!*1(%3*);;AA!2,++((%!..............!(1%++,2!AA;0,*3%(1%%*!....!?0;;;((*%!!%(1(*)4A0$:!!80)2223!..............!%%%,26)8A:$0!!A*(((*!.....!0FFF0(%*3!!3((()))!A0$A9A8-!!<!................!<2<!AA99$EA!A66%((*!....!?;;;;2(%3!..!11%,)4!!!0;6CA!..!..................!!!!ACC;0?!!A60)%1%%!...!;FFF$((**!.!%1(,,,)!.!!;0G9@!.......................!9H0;I!.!!:00(((3!..!?;$$;@(%**!.!%11,2)4!..!?;0C2!......................!2C0$?!...!600(((3!..!;FFF$-1*3!..!%1(22,!!...!0$:0!......................!;:$0!....!60;-1%*3!.!$/FFE1(*3!!!%(1(7,)!!....!00?!.......................!00!.....!0$$(((33!!#$$;;2(%**!*!3(1,22)!!.....!!!.........................!!......!0$;-1**!!!$/FF$21*3!**!*(1,72)!..........................................!;FF2((**3?$/F$0(%(*3%3!(1(2,,)!!!.......................................!@;F;21(*3!0$;;;01(**33%*11%272)!%,!......................................!@;;F2(%%*30FFFF0(%(*3**((1,2,)4*,%!.!!!..................................!?$F$0((**30FFF;0%(%**%*(1(,72,4,**!!+,*!..................................!0;;;%(%*3;;;;;;((****%((%2,,)3****+,%!...................................!0FF;)((*3;FF$;0)%(**%%1%,22,43%**,,%*!.!!................................!6;;00)**30;$;00)(**%((%*,,))!%%,,%*%3!!,%!................................!00;E6*%360000;:*%*%%(*)),)43*(%,,**3%7,!.................................!60000?3*AE;;;06)*%%%*))))43**((%%(%%,%*!..................................!6:00643!:EE000?3*%(3))44!3*%%(%(1(%***!!!................................!I:06:6!!6::000A4%%%,44433*(%%%(((1%(*!!%,!................................!!A::??6A00006:*%*,%**3***%%%*(*%(1(%3,,4!.................................!8AAA6606660;0)%%**((%%%**%%%**(((1(%**!..................................!38660:0E00$$0)%%%(1(1((%*%*%**(+,(1(**!!!................................!*360;00;$$F;0)%*(1(7+(1%******(++1((*%3,,!...............................!%*A0;E0;$$;0;63%(,7++1((3***3(1+J1,%%****!...............................!%*!00060;00;;6!%((7,+1(%*3**3(1+1(+%%*%%3!!!.............................!**36EE00;;;;06A%%1%++(1%*333*(111+((%*%((*,,!............................!3%*86006E;E000A3%%1((1((*338*11++(1%%3*(((%3!!!...........................!**3!:::6:000:6A*%((1((%%8!!%117+1((*3*((1(%!%,!..........................!**33A:06000:6:68**%(%(%%3)!*(1111%%38**((1((,*!!!.........................!***8!66A66:06AA83**(((%,,8*(1++((*383*%((11(*!**!........................!**3338A666:666AA83%++1%,483(1+,%%*8!43*(%1111%,3!!......................!*%**3438!AAA666AA!%(7,1**4!3*%,,%**3!4)4*%%(111%*!*!.....................!*(%*6??8!!!AAAAAA31++1(*,*A8*%,*%*%%344)))*%(1111%*!.....................!%%()66A!..!8!!!AA3(++1(*3!!83*****%%*844)),**%(111*!.....................!,((@6AI!...!3388831+,(%6!8!!!33****%*8!!4)),)**(11%,!...................!*%1%:6A!.....!3338*(+(()68!...!8333**%*!!!!!))))*(1(*!...................!%((266!!......!338(+7(%:?!.....!833*%%3!...!!!4))(11%3!................!!!((%06A!.....!!3333(+,(06I!.....!33%%%(8!.....!!!)(11%)!..............!!*%(1(-06A!....!3*333((+1206!.....!!**((((*!.......!*11()4!.............!))((1(1(@6A!...!)!)!3%(11((0?!....!3(%(1((1*!......!*111%)!!............!2-)--%)-()A!4!.!)!!)(1(11(112?!...!))(*-1%(1(!....!!(11(%)4!.............!2!2-)4<)*)!8!!..!!!-2(2+1%11%6!...!-)32<)*)<)*!..!*11(%,)4!..............!!!2)!))438!!!....!--)2<)(*<2()!..!))!8<243)<43!..!+%,))4!!................!!!!!!!!!!.......!-4!<2)32<)*8!..!!!!!2)8!!2!!..!,,)!!!!!...................!..............!4!!24!8))!8!....!..!!!!.!!!...!%3!!.......................................!.!4!!!!!!!.........!....!....!3!............................................!...!!......................!..........."},"dragon":{"W":114,"H":98,"colors":["#1a1428","#142070","#6a80e0","#d0a8ff","#9a68e0","#e0e8f0","#ffffff","#6a6488","#0a1148","#6c7890","#ffd0e0","#5a38a0","#2a3c9c","#a8b4c8","#2a1e44","#3a3450","#0a3a1e","#e8ffe8","#fff0e0","#08081c","#4a2a18","#c8a070","#9a7018","#9a2a20","#e0b040","#a07848","#e05a38","#c07850","#e8b890","#a06840","#6c4028","#2458a8"],"pixels":"..........................................................................................!!!!!!!!!!...................................................................................................!!!!!##########!!.............................................................................................!!!!####$%%%%%%&())*#!!........................................................................................!!!+##,--%%&////0##,11)),#!.....................................................................................!!###%%%&&//###########+2,()3!..........................................................................!.......!!00%%%&//0####00000000##!!++3%0!..............................................!........................!!2!....!!00%%&//0##00000//////#+!!..!!!++!.............................!!..............!2!......................!31*!...!#/%%&//0000/////////&/#!!.......!!.............................!33!............!13!.....................!3(1!..!!/&%&/0##0/////////&&&&#!.......................................!3(3!...........!*)3!.....................!1(3!.!/$%&/0###0//////&&&&&&&/!........................................!112!..........!4((3!....................!1),!.!*%&/##+#00/////&&&&&&&&&0!......................................!!1)3!...........!1),2!...................!0)(*+!/%&0####00////&&&&&&&&&&/!......................................!41)13!.........!!1)(3!....................!,)13#/%&0+##000/////&&&&&&&&&&+!.....................................!*))1*!.......!!!,))(,3!.....!!............!#))1/&%&0+##00/////&&&&&&&&&&&&!.....................................!1)51,!..!...!!*,1))(13!.....!30!....!!!!!..!0((,/%&0+###00////&&&&&&&&&&&&+!....................................!1))11!!.!#!.!*1()))(1*!......!1*!.!!!###++!!+%&&/&&/++#####000////&&&&&&&&&+!....................................!1)61*!.!$/!!,())))11*2!.....!11!!!##0&&&&0!!+&&//&/####0######000///&&&&&&&#!...................................!*)(1,!!!,&+!,5)))(113!!.....!*)1+#0&&&//0#!..!0//&/##///&&&&/&/0#0/////&&&&&&+!.................................!3))(137!*&021)))(6,,!!!......!1(*0&&&0000#!...!+////#++++++#0//&&&/00////&&&&&+!.................................!3)(13%+3%/#1))((1137!.!!!!..!#%&0///0000#!.....!#///#++#####++++/&&%&00//&&&&&&!.................................!*)(,1&#&/#,))6(1137!!!,(&+!.!#////000000+!.....!+0/0#0#+#0000#0##+#/&&/00//&&&&!................................!+11,*%/&&03())(1,*7/+#1(%0!..!+#///0////00+!.....!#&0#+0#+00////000##+0&&/00/&&&/!..............................!$+*&#&&&&0/%&,611,7#0#*&&/!..!!!++0//00/&//0#!....!#&/#+#/##00////////0#+0&&/0&&&/!.............................!+%##&*%&&//%%//11,2+0##*0/#!!!++!!!+0//00/&&//#!....!//####/##00/&&&&////0##/&&//&&/!............................!+%0&/%&&/&%&&#/,*37+#1(*##!#0((&+!.!#//000/&&&/#!...!0&###+#/##0//&&&&&////0#0&&//&&#!...........................!/&/&%&/&&&&0/0&/!!3&(%/+/0#/(%&+!...!#//00//&&&/#!..!0&####+0/##0//&&&&&&&///0#&&&/&/!..........................!/&/&%&&%%%&/#0//#2/%%/07//&/0&&+!....!+//00///&&//#!.!0&#####+//#0//&&&&&&&&///0#/%&//#!.........................!/&&%&&%%&/00/&/#2&%&/#+#//&&/0/+!!!!.!+0//00///&&&/#!!/&0+#####/00//&&&&&&&&&&//0#/&&/0!........................!,%&%&&)%&#+#/&&0/&&/#++#0//&%&/##&11,!.!#//00////&&&/+!/&/+######/00//&&&&&&&&&&&//#0&&/0!......................!+%&&&&)%&38+/&//&&&/+77++000/&&%/#%%&/!.!+//000////&&//+/&/+##000##/#///&&&&&&&&&&&//#0&&0!......................!+&/&/%%&!9:#&//&&/#!!3*111+///&%&/0&#!..!+0//000////&&/#/&/+##0000#0/0//&&&&&&&&&&&&//0/&&0!......................!#/&/&/!;<://&%%/#+31()113#///0&%&#0+!!..!#//000/////&/#&&/##0///0##/#//&&&&&&&&&&&&&//#0&&#!.....................!0&&/#7!:=&&&%&/#0&&,,*37#0#//0/&&/#/00!!!+//0000//////0%&/#+0/////0#&#//&&&&&&&&///&&&/#/&0!....................!0&%&//#///&&%&00/&&/2!77++#00////&&#/%%,#!+//00000////#&%&/0+0//&//0#//0//&&&&&&0!!!+///00&&#!................!!!0&%&//&&&&%&//00/&&#2!!233*#00///0&&&#/&/#!+//0##0#0///#%&//0+0//////0#&#//&&&&&#!...!!!#000&#!...............!3&0&(%//&&&&&//#7+/&&//1),33*,3#0/////&/###!!!+//0####000#&&&/00+0//&&///#//0/&&&&/!.......!+##//+!..............!0%&%1&/&&&&//,777//&&0/*1()***,*#/0&&0&&0+#!!#0/0####000#*%&&/###0//&&&&/0#&0/&&&/!.........!!+0&+!..............!0%%%2/&&&&/,3178!&&&/0++23,**11*00/&&0/&&#/#!#/0###+####/%&//#+#0//&&&&&//#////&&#!...........!+//!..............!#%&&3&&&//2(!77;2&&&0/37!2331111,0/&///&&#/%*#/0##,*+##/%&//#+##0/&&&&&&//0#&#/&/!.............!#&+!.............!#&&&&&&/#1*!8;81/&&/0/&/!!3*,,%(1///&/0&/#0//####113##/%%//#+##0//&&&&&&&//#///&/!..............!0+!.............!+/&&&/*3,*38;;,3&//0##++!!7**1((1/0/&/0//###+###,(/+#/%%//#+##0//&&&&&&&&&//#&0/0!..............!#+!..............!#/&/#(*!!7;>?*&&/##!!!!..!*1-1111/&/&0&/022+##*(&0+/%&&/#+##0///&&&&&&&&&&/0/00!................!+!...............!0&+!1,!38>>1*&/#!!......!3,11()1//&&0&/#3,3++(&/#*%%//0++#0///&&&&&&&&&&&////0!.................!.................!13!!!!*;>@2&/#!.......!+1,)))(,/&&/0&/#+337&%/#,%&&/#++#0////&&&&/##0/&&&/#&0!....................................!!..!,!A;(&&0+!.......!+%-))(11/&////0/#++/&/#&%&&/0++##/////&&/#+!!!!0/&/#/0!.......................................!,,3(B3&/#!........!31(11))1/$/&0&//#2&//#&%&//#++###///////+!!....!!0//#/!.......................................!(3B1,&&#!........!+1,1))))1//&&00/##1%/#0%&/00+++##0//////!!........!#0#/#!......................................!///*&&/+!........!+11)))(1*/&&//0##&%&#0&&//0#++###/////0+!..........!+#/0!......................................!#/&&&&0!.........!31())((11&&&//0#&%&/#/&&000#7+##00/0//+!.!!!!.......!#00!.......................................!#/&///#!........!11)(((()1&&///##%%//&///0##+7+##00/0#++!!21&+!.......!#0!.......................................!+0/&0++!........!1%1()))(1/&&/00%%//&&/00###7+#+##00#+3#+3%%/!..!!!...!#0!........................................!+0&0!!........!*(()))))(///&/#&%%/&%&&00##++###+#0#+#/0#&%/+!.!+++!...!#!.........................................!+0/+!.......!+/(())))(11/&/#&&-&&%%&&$00+##000#++7##/&/#/0!!!,(%#!...!+!..........................................!!!!........!+01)))(1()1/&/#%-%&%%&&&&$0##0//0##++0000//#++#&%&0!.....!......................................................!+#,1((1()))1/&#/&%&&-&&&&&/0+0///0/0#00//////0#0&&/!..!!!........................................................!#0,(11))))(1/&#&&&&%%&&&&//#+0//0//0#/00/&//0&0##/#!!!11/!......................................................!+/0*)()))))(1//0&&&%%&&%&/&/+#0////0#///&////&&/00#0#0%%&#!......................................................!+/03())))(1(),0#0//&%&&&&/&0+##////00/0/&/0/%%&&0/##0#/&#!.!!!...................................................!#/#31)))(1())10##///&&&&&&/###+00/0#//0$$0/&-%&&/00#0/00+!!###!..................................................!0/#*,1)1(()))%/##0///&&&///#&/##0/#0/#0/00&-%%&&$/0#00&00#,((%#!.................................................!#/#21,1())))(1*00#00/&&&&/#0&&0+00000#/0#&%%%%%&&&0##0/&/0&%&0!..................................................!+0#+,%,)))))11%#0#+00//&//#/%&/###0##00#/%-%-%%&/&00+00&&/0//!.!!!................................................!##++11)))(11(%,##+#00///0#&%&/0+####00#/%--%%%&//00+#0$%//0#!!CC#!...............................................!7##+,11(%,()(112##7+0#0//&&&&/#+#+#0###&%%%&%&&//00+##0&//&/#*((,!................................................!+##71,11))(%1,12##7+#&%%&//&&/#+####+#&%-%%%&///0/++#0///%&0,%&+!.................................................!+#+21,(((%1,11,+#++0/&%&//&&/#++,3++0%-%%%&////00++#00/&&&&0/#!.!................................................!+##+*,1%%1,1%1132#+#/&&%&/&%&/21(3+7/%%%%&&///0007++##/&&/%&0#!!+!!...............................................!##+73,,1,1%11,**3++#/&&&/&%&0,(&2+7&&%%%&&///00#7+###0//&%&&##,(%+!..............................................!+##++3*,1111,,1**33++0//&%%&/113++7/&%%&&&//000++33+#00//&%&/0&%/!...............................................!+###++!3,11*,1,****2!+#/%-%&///+3+7/&%&&&/&/0/#7333*3#0//$%/&///#!...............................................!0#0###+7!3*,,,,3*,*3!#/&-%&//##,1!7$&&%%&$/0/0+!333,,300////%&/#!!!!!...........!...............................!#00####+++773*33,,***!/&(%%/00#&&+27&&%%&///0/#77!3***,,00///%&//+#%&+!.........!#!..............................!#//######+!!!!7233**3#/&-%&//0/&2!27/&%&&&0/00++!!!33*,,*00//&&&&0&%/!.........!#1!.............................!+///#0####+!...!++7777#/%%&/&/0#+7++!#&&%&&00/0#0+!!!!3**1,00//&%&&0/#!!!.......!#(!.............................!#/$000##0#!...!+###++7#$%%&&&///#+7!!+/&&&&/#/0//#7!!!!3,1,*00/$&&%&#!!0#!......!1(/!............................!#&///0#0#7!...!+0###+++&%&&&&0//+7!..!#/&&/0#///00#!#+!!3*,1,00$$&%&/#/%,!.....!3(%/!............................!/&//0#00+!....!+00##++7&&/&&/0/+7!...!+#//0#00//0/0#/#!.!3,1,*0//&&&%//&+!!!..!#1)%/!...........................!+&///#00+!......!+0##++#&%&&&0/07++!...!+#0####00#//0/0!.!!3*11*0//&&%&&0+!+1!.!0)%&0!...........................!#&//0#0#!........!7##++0%%%&/00+++#+!...!+++++####0//0/+!.!!*&,,*0//&&&%//#%&!!0/(&//!...........................!0/&/#0#!..........!!!!+/%&&//0#7+###+!...!!!!!++##0//0/+!..!!*,11/#//$&%&&&/##0&%&&/&#!.........................!0//&000+!.............!+&&%&//0+++###+!........!7+#0///#!....!!*,,,,00/&&&%&&&/%&%&/&&#!.........................!0&&/00+!..............!0&%&&0##7+###+!..........!+#/&//+!.....!!*,11/#0///&&%%&%&//0&/!.........................!#&$//0#+!.............!+/&%&//#+++##+!...........!+0//&/+!......!7*,,1&#0////&&///00&&0!....................!!.!!#$&&&0//+!.........!!!!70&%%&//#++###!...........!+#/&/&/+!.......!!2,,,1/00///0000#&%/#!..................!!0#!#0/&/&&#//#+!......!!#+#+#&/&&/&0#7###7!...........!+0&%/&&#!........!!7*,,1,//0#####/%&/!..................!3,&/0&&$0/&/##//3!.....!23*3++/&&%&&&/#7##+!.........!!!+0/&&/&//+!.........!!!33*,&***3+#%%&#!.................!*((0*&&/#$&&/#+0,17!...!2,,+3#/&/%&&&&0+7##+!........!#00/0&&//&&/#!...........!!!333233!7&%&/!.................!2((1*((/0,&&/0#7!,17!...!3*3/&///&&//&&##7#+7!.......!0/&/0&%&0/%&/0!!.............!!!!!!!3&&/#!.................!,(1*()(//((//0#7!!17!...!23/%&0&%&/0&%/#037!!.......!,(1/#/&%/#&%&/0+!...................!1&&#!..................!113,)-131)1/0#7!.!3!....!*(1$#0&%&0/%&/##,2!.......!3()1#,)(&0+11&/0+!..................!$%$#!...................!12!1(,2!)1*2+7!...!....!3()(#*)%&/#$&&/#213!.......!1)1,3))(/#*)(//#+!.................!/&/#!....................!7!!1*!!7(3!!!!.........!1)(13)))/0,)1&/#!,3!......!!((*2,))1*+1)(*0+!.................!###!!......................!.!3!..!*!............!+((,3()(103()(//+!33!......!713!!161*371613+!...................!!!...........................!....!.............!+(*!!((1*23)(13#!.!!.......!73!.!1(3!!!11!!!.....................................................................!+*!!+(-3!!3)137!............!!..!1*!..!1*!!.......................................................................!!.!+(3!.!3(2!!.................!7!....!!.............................................................................!+!..!3*!....................!.....................................................................................!....!!.................................................................."},"kasa":{"W":74,"H":74,"colors":["#1a1428","#0a3a1e","#0a1148","#c8e8a0","#e8b890","#6c4428","#a07848","#3a3450","#08081c","#80b060","#2a1e44","#c8a070","#ffd8b8","#c89068","#a06840","#6c7890","#4c8038","#6a6488","#fff6d0","#ffe090","#fff0e0","#ffffff","#a8b4c8","#ffd0b0","#e0e8f0","#6c4028","#4a2a18","#2c5020","#a03860","#c07850","#ff9a70","#e06088","#9a2a20","#ff90b0","#ffd0e0","#2458a8","#f0b088","#e0b040","#142070"],"pixels":".......................................!!!...!!..............................................................!!!!#$$!!!$$!..........................................................!!!!!!!%%&(!()*!.........................................................!!+*,-/(0/&%/1)*!!....................................................!!!!***)))////%&//2(*#!................................................!!!3334)((4*))/)////1)(**!............................................!!!!453666&)5(*4-5*//*)/))(*(*!.........................................!!***)76666666/)&%(-*/15*5&))1*(-!....................................!!!!!!/0//6686666/&6666/!354(**5/!*(*!..................................!!!!!)766776886/901%6666667-*4*!-5)-!*)*!...............................!!!!/%%77777698888)&066666667&*!*))-5)*!**-!.............................!+-/&77&&776688880/&7&&&&766667/()77)-/*)***!!...........................!4,/76&//76088880///))((()&&6667/)/66&)()&1*((!!.........................!*/777&)/76888880/))/!55(5)1/%667//%667&-&7&)4)*!........................!*/77&1)/66868880/))2*5&:/:35//;671%666672/77/)))*!......................!*)&&/)(799866886///(!*<3***:%4&/672:996677(/7/)(/1*!....................!!1(=!+!*69666888)//>>/9*<-+*:9%!&172:866667(/77/()//!!...................!!>>!>=>+!!!/066)//&,*&95!+:::9<)!7(&6666667(/77&1(//!!....................!!!>=>>!!>>>**/)/77&)*95555:<98%+(/06886677&)&77/)1/)!!....................!+!>>!==>=>>!>2)&67&(5<55:<99%*2(7866666677)&777/)//)!!....................!!!!>>==>>>!!>1/&77)(3::<8:3)4)/66666666672/777&))//4!!....................!!>>>==>>!!!!)))////>3::/5>(///6666666666)17777/(///*!...................!!>-!>=>>!!!!>>>!!(/)/(?>?()//62666660%6&6&)/677&(///4#!..................!>!!!!>!>!!+>!>>>>>!!%//)////67)66666&)6/67)/6777))///4!..................!!!..!+>>!>=+>!!>=>>=++)77&/60(&6666&1;1966&&77777*1///*!..................!...!+=!>==>!!!>>>++!!++2&66&(/6666/)0(666/&77777()///4!.....................!!=!!===>>>>!>>+!!!!++!47)=776666&)666/)/77&(7/*)///4!....................!!-!!!*===>>!!!>>>>>!!+!4&+***/06608660/2/77&7&*)///4!.....................!!..!!-===>!>@AA@@>>>!!!4!!!!()/669666/2/77777)4))/)*!.........................!!*>=>*ABCCCC@D>!>!+>>>>++*,/0677&2)77777/-2)//4+!.........................!+!>=1EECAEC@=>>>>+!>>>+++!-)&77/2(/7777&*()1/)-!..........................!#!1FEBE;CD!!==!+>>!=!+!>>>++&7/(()/677&)()))/)$!..........................!!:FEEFC!!!++!>!>!>!+!>==>>++!)4()/66&&/=()1/)$!.........................!!:F;EFC->>=>!+!=>!>+!>>!!!+!>!!!!!*167//(())1)#!....................!!...!+:F;F&>!!=>=>>>>=>!+++!>!++>>!>>!!!!*-&7)=21//)$!..................!#!!..!+:EEFC!!!!=>!=2>>>+!!!!!!!+>>>>>>>!>+!(7)=21//)$!..................!33*!.!(EE;&(!..!-!!=2=>!!!!!!>>!+>==!!>!!>>>!5(>*)//)*!..................!3F/*!=CEFFA!!...!+>DD>!+>!!-===>+>==>!!!>(>>>-!!!*)/))!!.................!!/F/*CEFFE@#!...!-==>!+!+>==(==>+>==>!!>(A!=>=!!>!*)/)!!..................!-&F8BFFE@!!...!-)2>>>+>+++-===>>+====!(/!=>>>>+>>+*))!!.................!-ECEF88E@!.....!*>>>=!>!!!!+$!-=>+>====!!A!!>!>!!!>!!)!!................!$E*-@EEE=!.....!G-:&(>=+!...!!!$!=>!+!>==!!+>>!!>!!>!!+!!...............!-H*!!!**-!......!*))1)>>+!......!!=!!!#!!!>2>!!!+>!+!!!!!................!-*!...!!!.......!-,,)(=!!........!!!..!!!-22!!!.!!!!!.!...................!!..............!5,5((*$!.........!.....!!=>!....!.......................................!!,54**-!.................!!>!...........................................!G*,4,4-!!.................!2A>!........................................!!*50%*53*!!................!47IA+!....................................!!!-*%0/4,*4*!!................!4I>2!!...................................!!-5%6%,4!*54-+!.................!!(+!...................................!#,%%0%,34!44*!!..................!2!(!..................................!!3%00%,44-!*-!!..................!(I)(!!.................................!$%0%/,4*-!.!!!...................!*2A>>!.................................!!,%%,**!!........................!*)=(>!.................................!!5%%3*$!.........................!(I=A!!.................................!!4/%,*$!.........................!(A)2>!..................................!$,%/5#!........................!(A2I>(-!.................................!!3%%,5!!.......................!*2>I+2-!..................................!*,%%34$!......................!4/*I+1*!..................................!!5%%/5$!.......................!$$$!J!....................................!-3%/5$!........................!!!.!................................!!!...!*,/44!............................................................!*44!...!4/),!!..........................................................!-&%7*!..!*),4!!.........................................................!!,,47&*!!!**)?!!.........................................................!!)*)&)/)*-()?)*!!........................................................!!*44*,)))))4**)-!.........................................................!!**(*)4),)44&44!!.........................................................!----*((44)4/)4-!..........................................................!!!!!*--*4)4)4!!............................................................!+++!!-*4)*4!!.............................................................!!!!!!!*44!!...................................................................!$$$$!.....................................................................!!!!............................................."},"ouroboros":{"W":74,"H":74,"colors":["#1a1428","#2a3c9c","#5a38a0","#142070","#9a68e0","#0a1148","#d0a8ff","#6c7890","#6a80e0","#a8b4c8","#4890e0","#e0e8f0","#2458a8","#08081c","#2a1e44","#e0b040","#c8a070","#4a2a18","#a07848","#6a6488","#3a3450","#ffffff","#90d0ff"],"pixels":"......................................!!!.............................................................!!!!.....!#$%!...........................................................!####!!!..!%&&!!..!.......................................................!($&)##%!!.!%&&%!!#!.......................................................!($$))&#%!!%$&&!!$$!............................................!!!!.......!%$$$))&%(!%$&*(%+*!..!.......................................!%###!!!...!!(%$$$&))$%%%$+&$%&*!!%!......................................!(#))##%!!!(%((#($&$%)&%%#$#,,$&$%&#!......................................!($$&))#%(#$##%%(##%#))$((#$,,$++$)%!!.....................................!($$$&)$$$$-#%##%#(($&/)#%$$*/&&$)#!(!....................................!(#%$$#$+#!0!0##%%(1%$+)&%%##+/,+$&%&$!..................................!(#%%%%#$$!%#0#$%%((((%$$#$%%(%$)/&+$#&$!...........................!!!!..!!(%$#$$0-000#$#%2#%##(%#%#$#%11%+/)&+$&%!.........................!#$$$!!(%%$$+#!!0$##%&&&))&$+$%%##+$#%1!!+/)+$&%!.........................!%&))+%%#$$+%!!#$##$%(%++$&)$#$##$++$#233!#&,+$$#!!!.......................!%$+&&#$$+$!0$$##%%%%((#$$$$%%#$++&&+#4355%$$+&&##%!.......................!#$#%#+!#++$$#%%%%($#%(($$(#$##$,)))&$463((#$,/&),%!.....................!(##%#0--#$$###%7++#+$$%((%(#$#%%$++)&+$##$#+$%7,&&7!.....................!%#%##--$$#%#*,++,+#7*$#%%%%%$++$#%%#$++&&+++++8%++#!....................!(%#$!!#$$##$$)),7*+7%$%%$+#%%#$+++#1!787#*+,++++8+$%!................!!!!(%#$#0%#$##*)++,+777$(%(($%%(%%#$,,8!8!16!!7$&*++$##(!...............!$&*$##$$%#0$$7$))+7*+7%%!!!!!((%$%%%$+,*8!1(!(%71*72#8*%!................!#&)&$#$$$$+#$)++,+*##8!!.....!#$$%((%$+,722(%##%%,8((8,(!................!%$&&$#++$$#$,/)**+7%!!......!%##%!!((#$+*888%#$#07%0#%##!.................!#$$##0-$$$7,),+7#%!.........!!!!..!!(#$+778(#$$#%#0+%$$%!................!%$%000-$#,,*&+*#!!..................!(#+&*78%##$#$0++$&+%!................!%%0%#$#$//+*+#!.....................!(#++4822#$$#+!0!$&&%!...............!(##%#$#+//,*#!.......................!($&*!4!%#$$$!!#$&&#!..............!(%#+$$$7*,)++%!........................!%*+77%(%$$#+#-$$+$(!............!!(%$++$$,,+++#!..........................!#++#%!%%##$00$$$&$%!........!!!2(%$#$+$+/9,*7%!..........................!(%%%!.!%#$#$#!00+$%!.......!%%#&&$#0#+$*//)+#!............................!!!!..!%$$+#0!#$#$+%!......!%$&)&$#$+$#7&,&+%!..................................!(#++#+0#$#$$%!.......!%+&$#%!0$7+77+*%!...................................!#++$$+$+$$%!.........!%$$%%!-#+/,+*#!....................................!#$,7#+%#-#$%!........!%##%000$+//,+#!....................................!%**$$$0!#%+$%!........!%#%#0$$*))++#!....................................!(##++###%$#&%!.........!%%$$$#$+)&$!......................................!%+)+#$$##%&$%!.......!(%#$+$#++77%!......................................!%*,*$$###$&$%!........!%%#$$$)/))*!......................................!##$$*#+0#+$$%!......!!#$%$+$$,//)$!.....................................!($*),+$!00#+$%!.....!%#&$%#!-$+)))*%!.....................................!%+))+$00#%+%!.....!%)&&$%0!!#$*+*+$!.....................................!%$),$#0-#$$%!.....!%$$$##0#+$*))/)$!.....................................!%+*$#$$##$#(!......!%$$#%#-+$$,//)7!.....................................!$&/+#+$$#$#&%!......!%##%%#$+#+)),*%!...................................!($)),$+++#$&&%!.......!%#%%#$#$*&**,$!...................................!#,7)+$0!#%#&$(!........!((%%#$+#+)/)+%!..................................!+)/+#$0-0%$$%!..........!(%##$+$+)/))#!.................................!#,)/,$+####+#(!..........!%###!!0$,))*+%!................................!*+,)*$+###$#%!..........!#&##00!!$++*,/+(!..............................!#,)*+#++##%%$%!.........!%&&+##0#$$#+,/))7(!............................!%+)),#++0%%%%%!..........!%+$$##%#$+$+))/)7*!!..........................!%+++,+#+0-##%##!...........!%%$#%%#$++$*))*//*%!........................!%+,,++#+$####$+#!............!!%%%%$$#$+$**///,*#!!.....................!(*)+)+$$$#####$$%!..............!(%%%%##!##+)/)&+,7%!!!...............!!!$,7)&+7$!0##%%#$%!................!(%##0-0++#+),+//)+%%%!!!..........!!%%*&)/*+$$+--0%%%#%!..................!%$$%00$$&##*/)/)+,,+%%%!!!!!!!!!!%#+,+,))+#$+$0-%#%%%%!..................!$&$#%00$$&$#+))+,)/)*),%###%%%%#,/+)/)+,+#$+$#0%####%!..................!#&+$##%%#$$&+#$*+))/*)/),7:+++),+)/+&),+$#++%%#%%#%#%!...................!%$$##%%%####!+$%$+),$9)9)*/))+/,+))+*++##+$!!###$%$+#!....................!%%%%##%%%%!#-+&$#77#))),/)/,+),7+)+#%#+$#$000#+%$$#!......................!!!(%%#$#%0-#$$&&$##7++$,)++$++$###$&$0!#%##%%#$%%(!.........................!!(%#$#%%%#$$0!+###%%##$#%%%$$++$$-!0%#%%%%##(!!...........................!(%&$##%%##%!0#$&+++$&++$&$#!!-###0%##%%%$$%!.............................!($$$%%#%%%000#+$0!0#$!-#$$$00####%%#%%%##%!..............................!%%%%(%%%###%%###00%$$00#00##00%%%%####((!!................................!!!!!%(%%#%%#%%##%%###0%%##%%%%%%%%$$%(!.......................................!!%%$$$%%#%%%#%%%%%##%%%##%%%$%%(!..........................................!#$#%%%%%%#%%##%#%%%#$$%((%%!!!............................................!%(%((%%%%%###%%%%%###(!!!!................................................!!!!!(%(%#$#%%(%((%((!.........................................................!!!%%((!!!!!!!!!.............................................................!!!!...................................."},"wisp":{"W":74,"H":74,"colors":["#1a1428","#2458a8","#4890e0","#6c7890","#ffe090","#80b060","#e0b040","#c8e8a0","#2a3c9c","#7dff9a","#142070","#c8a070","#6a80e0","#e8ffe8","#a8b4c8","#e0e8f0","#fff6d0","#ffffff","#3a3450","#fff0e0","#a07848","#6a6488"],"pixels":".................................!!!!!!...................................................................!#####$!.................................................................!%&&&&&%#!...............................................................!%(%))))&*#!.............................................................!#(##())))))#!............................................................!#+!!$*)))))&#!............................................................!!.!$*))))&&&+!......................................................!!.....!#,)))))#+&+!.....................................................!-+!...!!%))))&%!#,+!....................................................!-%++!!!+%)))))%!.!#!....................................................!!+/&#++#)))))))%!..!....................................................!++()))%!())&//&)%+!.........!...........................................!##!()))))))&(!!())$#!.......!#!..........................................!!-!())))))&/!.!(&))$#!!!...!00#!........................................!%!!.!!))))!12!.!*&&),,##+!..!21!-!......................................!#$!!!.!*&&!!33!.!&&&*,,,,/!!!#24!!!......................................!#$**(!21!!..!!.!!!)&,,,)))(-#,&432#!.....................................!#$4&&*352!....!32!!!!(*))))((&&555!-!....................................!#$24&&45!.....!55!...!*)))*!&&5555!-!....................................!-$$!/&4!..!!..!55!....!*&&!!!5555!!+!...................................!!!+$#!*&!.!++!.!2!....!.!!!!22555!.!!...................................!#-!!+#!!!.!-++!..!....!-!!2225552!.!#!...................................!#(-!!#!...!#++!.......!#!!555552!.!#!...................................!+//-!!+!..!-#+++!..!..!++-!!5555!.!#-!..................................!-()%+!#!...!#++++!!!#!!++++!.!252!!#+!...................................!#)(!%+$!...!#++++######++++-!.!52!!#!..!!!...............................!#)!!2!!...!++(((++++++++((##!..!!..!..!+0-!..............................!#(!.!..!..!++())%+++++%()(##!...!.!#!..!3$!..............................!-#!...!2!.!##+())%+++%)))#+#!..!2!!##!.!3!#!..............................!##!...!...!#+#((%+++%((#++#!..!52!!!.!3!!#!...............................!##!!......!+++##+++#++###!...!552!!!35!!#!...............................!+##$!.....!##%-#++++#%#+!..!!!55555555!!#!................................!-#$#!.....!#(!#+!+#((6!..!55555555552!!#!.................................!-#$#!.....!+*2%!!()$!..!5743!255555!.!#!..................................!+#$#!!!...!$233!89#!.!!54&/!!25552!.!#!...............................!!..!+#$,))!..!##002#+!.!2!24&(!.!352!..!#!..............................!%#!!!++%*))*!..!!---!!!!3!5!&)!...!2!..!#-!.............................!-(,%+-++())))*!...!!!.!252!24*!.!...!..!#+!...............................!#,)%++!)))))&*!......!52!.!(!!!#!....!#+!................................!#$)/#6))))!8)))!....!22!...!!$$$#!..!!+!.................................!##%)())))!.!!))!...!25!....!!$#+##!!##!..................................!-##!))))*!..!!!...!252!...!)))$++#$$#!....................................!##!!))!!.!!5!...!552!...!))))$+++++!.....................................!#!..!!..!(!23!..!53!...!))))(##++-!......................................!##!....!!%*!23!!53!!!.!))))($###!!........................................!##!!!!#$$!.!2555!!#$!())*!$+##!#!...!.....................................!+###$$$$!.!!2552!#!.!(*$$###,)/+!.!(!.....................................!+#$$$$$$!((!355!!..!$$$$$#,*))(!.!#!......................................!+#####$$$$!!235!..!#$$$$,*,$%(!..!........................................!-++++$$$$!.!!3!!..!##$$,,$!!%!............................................!!-!!#$$#!!..!35!..!!$$$$#-!!...............................................!.!-+#$$#!.!255!..!$$$#++!...................................................!!+##$!.!233!!!!!##-!!......................................................!+##!!23!!!$$$++-!.......................................................!!!$!.!5!.!#$##+!!.......................................................!##$!.!33!!#$#++!........................................................!#$$!.!3!!!+$+#!!........................................................!#!!!.!3!.!$###+!...!!....................................................!#!!.!52!.!0#++!...!0(!...................................................!+0#!!33!!!#0#!...!#)!.....................................................!#0#!!!32!!$0#!..!+!.......................................................!+###!!!3!!+0#!!+!.........................................................!!!#+!.!35!+0#!!.............................................................!!#!!23!!##!................................................................!#!!!!##!..................................................................!..!+#!..................................................................!#!!+#!....................................................................!!$#!.....................................................................!+#!.....................................................................!!#!.....................................................................!+!!.......................................................................!............................................................................................................................................................................................"},"kitsune":{"W":74,"H":74,"colors":["#1a1428","#2a3c9c","#142070","#6c7890","#a8b4c8","#2a1e44","#ffffff","#5a38a0","#c8e8a0","#0a1148","#e0e8f0","#fff6d0","#3a3450","#6a6488","#ffd8b8","#d0a8ff","#9a68e0","#e8b890","#ffd0e0","#ffd0b0","#6a80e0","#fff0e0","#08081c","#c89068","#c8a070","#a07848","#4c8038","#6c4428","#4a2a18","#9a7018","#f0b088","#e0b040","#80b060","#e8ffe8"],"pixels":".................................................................................................................................................................................................................................................!!......................................................................!!#$!...................................................................!!#%&(!..................................................................!#%))&$!.................................................................!*)))+,!.........................!!!!....................................!#-))/+$!......................!!!$$$,!...................................!*)))+0!.....................!!##1---&$!.................................!#-)))/%!...................!!$1---))//2&!................................!#))))/&,!.................!$13-))))///&0!................................!#))))//%!................!#4-)))))///&0!............!!!!................!$3-)))-24*!..............!#4-)))))///50!.........!!!!$$$$!!..............!#33)))3&&4*!!............!1366)))//2+0!........!!$$$1----$$!.............!$43-)633444*,!..........!*4366)-)/&7&,!......!!$#3-&-))//$!.....!!.......!$433--334444*$!!!......!$4336333-44+#!......!,0&-)))))//%!.....!,,!......!$843363344344*$,,!.....!*3366333-4&+$!.....!#&-))))))//%!......!,*,!......!#*4333334434*$#$,!....!*3363333444&,!....!0&-))))))//&!.......!$#4,!.....!$**43333444*#**$,!...!$43333333444*,!...!#4)--))))//&0!.......!$$44$!.....!#*8433334*#8*%1$$!..!#43333334848$!...!$43-66))))//&!........!$4*44#!!...!$**843334$481-&**$!.!$8433333444*,!..!$*3336))-9///&!........!$31444*,!...!$**8434#48*3)3#48#!!$8433334488*$!.!,*4336))-3-2/24$!.......!$3/*444*$!..!!$$*8*#44*1-)3$448$,$84333444***#,!!#44366)-33&&/&4*!........!0)&4444*$!!,,*,$$#44819---$484*$$*4433444**#*,!!*43666-3334&24*#!........!$-9144**$,,&-*#$$44419-3-)0**8*#$*8444444**#*$!#433663333443&*#!........!,-)/+#**#*43)44*$*44*&)---)$#*84*$$*444444*$#**$*436633334434**$!.........!$&921#**43--44**44*19))-6&$#**44#$#*44448*$#**$446633334844**#!.....!!...!$&)21#444-)3444*4*#1/96331$$#*84*$#*848***$#*$*4333343488****#!....!1#!..!,17&$8443))344444*#1&/63%$,$##*4*$##*88***$#*$443334448*****#,!...!#-#!...!,10*443-)-4444444***&-%*#$$##*84#$#******#*#$443334448**#**$!...!$-)#!....!,$444-))3444444444*#0*#,,$###*4*,#*****#*#$44433444**##*4#,!..!$3))/#!...!:*4343--44443334448*#$,$$,$$#***,#*#***#*#$4433444***#*8#:!..!$3)))/#!...!$*4-44-344333344444*#$,(1,$$#****$*##*$#*$*433448****###,!.!!*3)))//#!...!$*4-44-344--3344444**#,;;,0,$##*#$**##$**$433448****$#$,!!!$1-))))//#!..!,$!*3-4444&-344*(*44*8*$1;<=,$$##$$**$$$*$*438****#*$$$,$$$#43-)))///#!..!$#!>04444*-440!?!8444444*0<0,,$#$,$*#$$#*$444***####$,,#44443-)))//6/#!..!!*02@0844*4*@A@B(44444*#05<%5,$#$$##$$##$*44**###$$,$**44333666-)/36*!..!$#**+?0844*#0)C@C14334**$15//1,$$$$#$$$#$,44***$#$,$**844333333399436#!...!$441<0444*(1-9<%43344**#0+)+00(,,$$,$$$$*4*##$$$$#**4433333333364*34$!....!034$43444*8444&--34**$1+/))921$###*#$,$**#$,,,$#*44433333344444**44,!.....!01&344433))))))/&*$0=59)/9+1#**444**$$##$,,$#*844444333433348**44#!.......!%1114-)))))))/+10;52/))9+0$#*8444448#$$$,##**84888*44433348**44*$!.......!%!0!&)))&1)925%557/9)9/)9%$***4444444#,,$*************4444**844#!........!%D:1E))&<9255522//9)))//92%**444444448$,##*###$$#**********444#!..........!D=52-<55%<572///))))))7111*4444433344*$$#$$,,,,$$##*****844*#!............!!=<<%01<572//9)))9)99/1$*444444333344*$,,,$*****#$##**44*#$!..............!!,0;<<72/9/9))))99/29&$*4444484333348#,$#**4434*#$$***#$!!................!05752///))))))))2/%%1***448**4333344*$#****44344*#$,!!!....!!............!<272///9)))))))95%1#*4488***#43333348$,#****444334#$!!...!!1%!..........!%252/9)/))))))/99%#*4444****1#4333344*$,$$#**84343334*#!!!0&&&!...........!(<//)9)))))))97-%#4444****15$4333434*$,$$$#**434436334%%%&))&!...........!,55/)/))))9)/9&%%*4444**#1&7$4333334*$,,$$$#**444436666))))/%!...........!:<1-//9)))/92+&#$4444*#$1&+=,*433344*#!!$$###**8443336))))/21!............!1!%5/29/9///<1#*4444*#0&+1,,#833344*#:!,$###***833333))///&!..............!!,<522///2/+0$**4448*050,$$$*433488#,!!,$#*##***833333222%!................!$0+/7///52<(**444**#(,$$$,#*43448*$!.!,$**###***4444&7%!.................!,$055+//5;51$**44444,$$$,!,#*848**#$!.!,,#**##**8463%#!...................!,$0%0555<1=,#*8444*,$$$$!!,#*******$!.!!,#****4444*,!....................!,$$,$11!10!!$*4444*,$$$$$!!,$$##**8#!...!,,$*##*#,,!.....................!$#$$$,,!!!.!$4434*,!,$$##,!!!!$##*44$!...!!!,,,,!!!......................!$*#$$,!....!$4334*!.!,$##,!...!$#*88,!......!!!!........................!,***$$!.....!#4334#!.!$##$!.....!$*44,!..................................!,***$,!.....!*333*,!!,###$!.....!$844,!..................................!$**##!.....!$4344*,!,$##$!......!$844*,!................................!,***#$!.....!$4344$!,11##$!......!#444*,!...............................!,***##,!.....!$444*,!0%1%#,!.....!066344,!..............................!#*4**#$:!....!,4444*,!0001$!.....!07/)/-4,!.............................!$*8*%**,!....!,-3-34*,!!:::!......!0+&-&9&,!.............................!$#*$4*$!....!,-/))94*,!.!!!.......!0%%+%/1!...............................!,$,$$!.....!,-1)<)/*,!............!(0000!.................................!!!!!......!,<0/197,!..............!!!!!..............................................!(,0,00!...................................................................!!!!!!............................................"},"chimera":{"W":74,"H":74,"colors":["#1a1428","#3a3450","#2c5020","#4c8038","#c8a070","#a07848","#6c7890","#c8e8a0","#e8b890","#a06840","#4a2a18","#ffd8b8","#0a3a1e","#ffd0b0","#6a6488","#6c4428","#08081c","#80b060","#c89068","#6c4028","#9a2a20","#e05a38","#2a1e44","#9a7018","#e0b040","#ffe090","#c07850","#9a68e0","#a8b4c8"],"pixels":"..................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................................!!!.....................................................................!!#$$!.....!!!!!!!......................................................!!%&(((#!..!!#)*&&($!....................................................!$&+,-!!-!.!#&/*&(((((!..................................................!0*1,#!!.!.!2/&&(3-!4!(%!.................................................!5+(3!....!%/++3-4!!!!!3$!................................................!6&,!!!!.!#/+&334!....!0$!...............................................!%/&34!!-!$++&334!......!4!...............................................!#&(-7-8-421&3#!!!!......!....!!!!!!!!!..................................!!3(-789---/&,3-4--!!!........!#)#!:::::!!!..............................!$7-8;8988-(&((-4-788-4!......!)+##))222)22:!!!..........................!--8-89878876((#-44-788-4!....!:)##2::::::##2&#4!.........................!-8-78887879;7-!7<<9--788-!....!!2#!########::2&#!!.......................!!77-8-;<;8888-3<;-;--87---!....!##:!:22##2222##22#!!.....................!!-<;-<<<<<7--8<--8;4-7;;-4!!...!##!#:::22#2)222##2&!!.....................!<<<<==<<<;887-48>!---7888!4!..!:2!####:#2#)&66)2#:2:!...................!(<<<==<379<;-7;77-4--88-7-4!...!:)!:######)#&&&&&)2#2:!..................!-;<;<;3(3<<;8778!4-88888--7-!..!#6!#:2#22##22&&+6#!!!2!!.................!-(=<--<(<<<;788;;---88-88---4!.!22:###2222#222+&!!.!!!#!...!.............!<==9;;(<=<9;7-8888!-898-8--4!.!4&#:##:2#))2#2266!....!4!..!#!.!!!.......!&=+<<=<<<<99;-8-98--!-78-!----!!)2:##2###)&6)#222!.....!..!)#!!#2:!.....!$22-6===<;<9;;8-888;--8-78!4--4!26::#222##26222#22!.......!)#4:?2:!!!!...!(--&====<9;;;7-7-9;77-8;-7-4!4!2)#!##222#222!!!:##!......!)2$#?2:4422:!..!3<3<==<<<<;;;7-77-98-!888--74!62#!##22222#2#!..!!2!!....!5#%5%:!0$0#:!....!33-;&344>;;;7-78-88---8--477-##!###2#44:##!....!:!!...!%5&5$00$%$%044!...!#&!4@#---<;-48-8--;---8---79;-!!###:!!!!!:!.....!!!..!4%5%;3$%00$%%$##!...!$!!-7877<;!4888----8---4-!9;;-4:#-;7!!!!4!......!...!%&%$;%%$$40%%$0:!....!!$86,2<;447-887-!79-4---;99;;-!-;;9;>;-!!!!.......!$&$55%$4;%444$%%4!....!028+33<-4--888---89-!47-;<<99;8;;9<<<<<<<;7!!.....!0$%%04-!<0!3-0%%$!....!!<<&(<;4----88-!788--47;<<<<<99;<<<<<<<<<<<34!.....!&!@!-83$!43;$$5$0!...!4;<<=<!----88-!-884---7<<<<<<<<<<<<<<<<<<<<9;4!....!2!!!83%!.!0;;0%%0!....!-3;<7!--8-;74-87-4---<<<<<99<<<<<<<<<<<<<<<<-0!....!.!76%0!..!;;$%%0!.....!--7---888;---8-4---;<<<<<;9<<<<<<<<99<<<<<<;0$!....!%3($!...!$<%%00!....!!-----7;-8-4----4--;9<<=<<;;<<<<<9<9;9<<=<<<;7$$!....!%$!....!$<%$$4!....!4!47--78-84-88-447-9<<<<<<;89<<<<<<9;9<<<<<<930$$!....!!.....!;<%$0!......!!--48-88!-78-44-!;9<<<<<977;99<99;;;;<<<<<<9;!0%$!.........!4=<$$0!.......!-4-848-!78-4!--!;<<<<9<<--;;99;;;;7;<<<<<9<;!0$50!........!%<5$$4!.......!4!--4---8---4-!7;9<<9<<<3-88;;;9;38;<<<<<9<;--0%%4!.......!(=($0!.........!!-7-4--8---47--;;9<<<<<97-;8;9;-44;<<<<<9<9--0$5$0!.....!$=<%$0!...........!-4-----47--747;9<<9<<;;-7;;7---4-9<<<<<9;!430%%%0!!!!!$&&%$04!............!!-4-4----!7-47;;9<<<;;;-;------!;<<<<<;;!!--0$5%%040%5+$%0$!...............!-!-!-4---7-48;<<<<;;7-!!-----!-;<<<99;4!!-$0$%555555%%0$!................!-7--4-4--!-!-9<<<9;;-!4-7777-!!;9<<<;;3!!!$$0$%%%5%$$03!..................!;;7---4-4-!7<<<<;;-4!478;8--!.!3;;;99;;-!!$3$00$$$0$3!...................!;;;7--!!!!47<=<<9;-!.!-8;;774!!!7;;;9<;;!!!0$330$$3$!....................!<9;8774!.!!-=<<<<3!...!-7;;774!!!!7;;<99-!.!!!!!!!!!.....................!<<9;7-!...!!=<<<;-!....!-8;;7-!..!!-8;<;!!...............................!<<<;8!!...!-=<<<;4!....!!;;;74!...!43;<9!!..............................!3<<<;-!....!>=<<97!.....!;;;7!!.....!-;<<-!..............................!;<<<;-!....!<<<<<-!...!!-;;;7!......!-9<<;!...........................!!!-<<<;;-!....!<<<<<-!..!--;;;3-!......!3<<<9!..........................!$;;<><<;;4!..!!;<<<<;-!.!3;9;9;74!.....!-;<<<<3!........................!:(><<<<9;-!..!3(<<<<<;!.!#-3;79;-!.....!(<<=><<-!........................!)-)>3<<;84!.!3<>=<>=<;!.!:4#-#;7!!....!#(;&<3<<-!.......................!!##2-)#98-!.!:);&<;<<<3!..!!4444!!.....!)-22;2(9-!........................!!!!4#4-!!..!2#3@,3)<<7!....!!!!.......!:!#:-2!-!...........................!!!!!!!...!:4##--2-7!.................!!4!!4!!.......................................!!!!!4!!!....................!..!...........................................!!.!!..............................................."},"phoenix":{"W":74,"H":74,"colors":["#1a1428","#6c4028","#9a7018","#9a2a20","#e0b040","#c07850","#e05a38","#a06840","#a03860","#ffe090","#6c4428","#fff6d0","#4a2a18","#3a3450","#80b060","#a07848","#f0b088","#ff9a70","#ffd8b8"],"pixels":"........!.......................................................!................!#!.....................................................!#!...............!!......................................................!$!..............!%!.!..................................................!.!$%!.............!&%!(!................................................!$!!$&!.............!&&!!.................................................!$!!&)!.............!)&!................................................!..!!&&)!.............!)&&!..!!..........................................!#!.!)&))!.............!))&&!!%*!........................................!))!!(&&))!.............!))&&)!%&*!......................................!+&)!!&&))%!.!!.......!!.!%)&&&!!&&!......................................!)&!!&&&))!.!))!.....!)&!.!)&&&&%)&%!....................................!#&)%&&&&)%!!%&)!......!&&!!%)&&&&)&&!..................!....!............!(&))&&&&)!.!&)!.......!)&&!!)&,&&))&)!................!)!..!+!........!..!&&)&&,,))!!&&%!.......!))&)))),,&&)&&!!!..........!!.!&$!.!&!........!-!!&&))&,/&)))&&)%!.......!%))&)))&,&&))&))&!........!%)!(&!!!&)!.......!#&))&&)&,/&)))&&))#!........!%)&,&))&,&))&&)&%!......!#&%)&)$)&)!........!)&)&&))&,&)))&&))%!.........!%)),,&))&&)))&&)&-!.....!$&),&&&&)%!!!.....!)&)&&))&&&))&,,&))!.........!.!))&,/&))&&)))&&&)!.....!&&,&&)))%!!&%!....!&&&&))&&&)&&,/&)))!.!......!*!.!))&,/&&))&)))&&,*!...!)&,&))&))&))*!....!&,&&))&&))&,,,&))%!.!*!......!!!!%))&,,,&))))))&,&!...!%&))),&))))%!....!-,,&))))))&,/,&)))!.!!!.......!%#!!!))&&/,&))))))&&!...!&)%)&,&&)%!!!....!),&)%)))&&//,&))%!!!%%!.......!)&*!!0%)&&/,&)))))&&!..!&&)))&&&))&*!1!...!)&)%)))&&/,&&))%!!*))!.........!)&&))))))&,&)))))&%!..!)%%%%))&&))&%!.....!&)%)))&/,&)))))))&)%!.........!%)&&&)&)))&&&))))&&!..!%!#)%%))&&)%!.....!*&)))))&,&))&&)&&&))!...........!)))&&/,&&))&)))%)&*!..!!%0!%%))&&&!.....!)&)%))&&))&&&/&&)))!.............!))))&,/,&))&))))&&!....!!!)))&&)))!...!*&)%))&))&&/,,&))))!...............!))))&&/,&)))))%)&&!!...!%))&&&))!...!*&&)%))))&&/,&&))))%!................!%))))&,,&))))%))&&%!!!)))&&&&)))!!!*&&)%%)))&,,&&))))%%!.................!!!%%)))&,&&)))%))&&%#2&&&&,&&)))%%&,&)%%)))&,,&))))%!!!!................!)#!!)))&&&,&&))%%))&))&&&&/&&))%))&&&)%%%))&,&&&&)))%!!)%!...............!#)))&)&,,&))))))%%%)))&/&,&)&)%))&&))%%)))))))&&,&)&&))%!.................!#)))&&&&)))))))))%%%)&,,,&))&%%))))%%))))&))))&&&&&)))!...................!%%)))))))&,&))%%%%%&&&/&&&)))%%)%%%%%))&&,&))))))))%!.....................!!0%))))&,&)))))%%%))&&&)&)))%%%%%%))))))&,&)))))#!!.....................!3!!!!%)&,&))))))%%%)))&))))))%%%%%%))&))))&,&))%!!..!....................!&!.!%)&&&)))&&)%))%%))&))))))%%%%%))))&)))))&&))%!.!&!....................!.!)&&&))%)&&))))))%%)))&)))%%%%%%)))))&&)%)))&&&)!.!........................!!%)%!%)&&))))))%%))))))%%%%%%))))))&&))!%))%!!.............................!!!!%&&)))&)))%0%%%)%)))%%%%%))&)))&&)#!!!!.................................!)&&))%))))%!!%%%%%%)))%%0#)))&)%))&&#!...................................!)&)%0!))%)#!%%%%%%%)&&)%%!%%%))!%))&)#!.................................!%))!!!%)%!%!!))%%%%%)&&)%%0!!!))%!#%))#!..................................!!!..!)%!.!.!&))%%%%))&))%%!..!%)!!!!!!.........................................!!..!!!%%%%%%%%))%%%%!!..!!..................................................!)%!#%%%%%%%)%%%%))%!....................................................!)))))%%%%%%))%%%%%)))!..................................................!#)%)%%!0!0))))%%%%)%#!...................................................!0%)%0%!!!%)%&%%%%)%)%!!!....!.............................................!!%!!%!!%%%%)%%%%))))))&!..!(!.........................................!....!..!!!)%%%%%%%))))))&%!.!$&!........................................!&!!....!!#))))%%%)%)))&)%!!..!&!..........................................!&)!..!%&&)))))))))))))&&%%!!#!...........................................!!&!.!!!)&))&&)))&)%&&))&&&)&&)!.........................................!*)&4!$5&&))&&))))))))&)))&,,&&&)!.......................................!*&)&&,,&&))&,&)))&&)))&&))))&)))&#!.....................................!*&)%))&&))&&,&))&)&&)))),&))%))!!))!.....................................!&)%!%))))&,&)))&&&,&))%)&,&%!0!.!#)!....................................!))%!.!!!)&,&))!))&,&&&)!)),,&%!...!%!....................................!)%!...!)&&&)%!%)&,,&&)%!%)&6,&%!..!!.....................................!%!...!&&&))%!!)&/,&&))!.!)))&,&%!!&!......................................!...!&&&)))!.!),,&))))!.!%)))&&)!!3!.........................................!)&&)%%%!!)&/&)))%%%!.!)!)&,&!.!.........................................!#)&))!#!.!&,,))!%)!%!!)%!%)&)!...........................................!%)&)%!!.!%&,&)%!%&$!..!!.!)&)!...........................................!#)&)!&!.!)&,))!!%)&%!....!))%!............................................!)))!!..!))&&%!.!%)&%!..!)))#!............................................!#))!...!%)&&)!..!!)$!..!))!!..............................................!%)%!...!%)&&%!...!*!.!%)%!................................................!%%!....!))&&!....!..!)#!..................................................!!......!%)&)!.......!!............................................................!%))!......................................................................!!)%!.......................................................................!!..................................."},"sphinx":{"W":74,"H":74,"colors":["#1a1428","#0a1148","#3a3450","#c8a070","#4a2a18","#6a6488","#e8b890","#6c4428","#c8e8a0","#a8b4c8","#fff6d0","#e0b040","#6c4028","#6c7890","#a07848","#ffe090","#4c8038","#ffd8b8","#fff0e0","#c07850","#2a1e44","#9a7018","#08081c","#142070","#e0e8f0","#f0b088","#c89068","#ffffff","#e05a38","#a06840","#2c5020","#0a3a1e","#80b060","#9a2a20","#ff9a70"],"pixels":"...................................................................................................................!!.......................................................................!##!.....................................................................!$%&!.....................................................................!()*!...............!....................................................!$+)*!..............!!!..................................................!$,-/0!.............!12!.................................................!$,-3/*4!...........!(5/!!.....................!!!!!!!!..................!$,63/72/#!........!!$-3/!!....................!########!!...............!!,6-3//3/#!.......!#!6-//8!...................!#+/-/0//9::!!............!#,6-3/733/#!......!#-663/&!!.................!!!//-/9/3///2!:!...........!!,-3//33/&!.....!!!-63339!!#!...............!;*/)/3/*3//3//9/*!.........!#,-3//33//&#!...!#$56333/0+/8!...............!$)/)/3993/3/////9&!........!,<-//33//9/8!..!!,+-33399)-38!..............!:73/%/39///3///99/9&!......!16-//33/////!!.!$,-333///%-3/8!..............!!///7//9//33//999//9&!....!1--//33//////8!!1%-=/////3-3/2!!..............!:/9/9//*//)///*9/99/9:!..!#--3//3//////9#(1-3/////3---/2!!...............!!/&//99///92/999999//!!..!$63/33//////9*$--3/9/923--33/*!!...............!!&*333/33//99/99*//3/*!!!#--333//////9*36-//999/--33399538!.............!!/!&&>33*!&&999/&0999/9!!!#-33///////94?-39/99///33339@-3/8!.............!!/&*&&)/&&09/@*&99*//-/9!!#33///////*(?-39999//9///@@3-33/8!.............!:@0!(&+/9(!1*/9*/9999//9!!#/3//////*(<-3/9////////335-3//&!.............!#//90/953339/3/@99999/33/*!!*3/////92+-3/99//99///3--33//*!..............!!//993>3333333/@/99*9////*!!#/////9A+-3/99///////33333/9*!...............!!//99/7//3--3//9999*9////9B!#*////*1-3/99//9/3/////////2(!...............!!3/9&//9/3333//9*9&9//353/*!!#////*1-3/9@@9////////7/33-38!..............!C/@9&//92333///*:&0999///9&!!#///90D-/@@99//999/@/3--6-3/8!.............!#3-3/9*992933//9&!9//336?3//&!#//9@*233/99/@/-+933663333/8!..............!#///900/99/33/@0&!*99@////99&!#/9@90D-/99//3339/3333///B!!...............!#/33/909353//9999&9//3353/9*!#29@9*253/999@/79@//////*&!!.................!4=//90&///9999/9&9///=3290&!!/999&%-3/99//=%*//3/333)%8!..................!9///9&*990E9//99/////9&&!#!*/99**+3/999//3%9//33-3--38!..................!:/3/9&::&99//9*//333/:!!!#B@99**)-3/99///99////333337!!...................!B//9&!:09///9*/////&!0*&!99***%33/999/339/33///////C!...................!#/-3/&&!9////9933-39:9990&:0*&+-3/999/9/9///3---3B##!....................!#///9&9&////9*9///@*09/999!&!%-3/999//9&933//33--3!!.....................!#!-/90/99////*/3-39&@///999!/-3/999999//9/333//333!!......................!!//*9/33//99*////&9/////9&233/999@///9/3//333/*$$!.......................!:3/&/3//////*//39*//////90/3/999/99/9//33=//338!!........................!92/&/3/3/3/99///99/33///@*///999//99/3//33//44!.........................!:/999//33////29999/333///@99/99999999/33//33%!!...........................!9@93-/=///=3/999//333///@9999999*9////3392D2!............................!*//3-3//3-633///33333///9&**999999/////3/&$8!!..........................!:/@3---3366633//333333///9&&*0999//////9//999BB!!........................!://3---36?--3//333333///@900&*9@99//9/2!!9/////&!!.......................!:///3-336?633/9333333///@99&&009/99/9&&99///3///@&!.......................!!/93-3/--3-3/933333///@99999&9&*/9:&99@@///333//@!!......................!:/9/33/3-3/3/9/////////999999&0&!&99///@/33333///@C!......................!&99/3//--3//9/////////@**99@@999@/@@@///33333////9!!........!!!..........!!@99/3//33//&9/////////009@//@@////@9@//33333////99C!......!:::!..........!09&/////3/99&9@///////9&99@//////9999/33333/////999!!....!!099&!.........!!9*&///9///9&09@@//////0*99@///@99999/3/33//////9*@!!...!#&9909&!.........!*9**9//@//9*&*9//3////9**99@/@@999*9//333/////99&99!!..!#*90&&*&!........!!@9&&*//9@/9&&9/33/////&099@9999*&&9//3/3/////99!9/*!..!#0&&&&99!!.......!!/@9&!*@@9@9&&9/333/9//&0999999&!!!&@/3///////99!0/@#!.!#&&&!!9@&!.......!!//@90!099*9&*/333//@/*&*99990&&&&&:9//3//////90!&9/#!..!!&!!!&@9!.......!!9//99&!!00&&*/333///9&&00&&!!&&0&&!&9////////9!!#9/*!...!!!.!!9/#!.......!*//@900&:!0&*/333///*&&&&::&&00*00&:9@///////@&!#09/:!.......!9/!!.......!*3//990&!!::9333///9*:::!!!00E**00&!:99@//@///@&!:9/B!......!C2/!!.......!*///99*&!.!!4333///9&!!!.!80999*00!!!#999@9///9/&!0@/C!.....!2//!!.......!43///9&:!..!9333//@*:!....!&999990&!!!:&9999@//9/9:9//#!....!2/9#!.......!43//@90:!..!933///9#!......!:&999900!!!::9999@///9#&9//#!!!!2//&!.......!$33///*!!...!233///9#!.......!!&9999*!!.!!##!09@//9##&9//!##2//0!........!B/3//9*#!..!433////9#!.......!:*99990!!...!!!@@//@0#!#&9@/////*!.......!!!B3///9*#!..!433///@!!....!!!!:*9@99*!!.....!!////9:!.!!!99//9&!.......!8!B////@9!!.!!&//////9:!...!!!!!*9@999!!...!!!#/////9:!...!######!......!$3/3//3@/9#!!C&/////3/9:!..!!99/99/@99&!...!#&9///3//&!.....!!!!!!......!C5/-3/-//99#!(333/-//3/9:!.!#99/@///99&!....!D/33@3//9!!................!:+/537?3//9!!$5=-/63F-3/9:!.!#9&/*//99*!!...!13=6/5-//9!!................!:%9+/*-//99!!$)%526%%-/@9:!.!#&&9!/99*&:!...!D/>3953/@9!!................!:9&//&//99!!!B/2/*3223/@0:!..!!::::::!#!....!992/&//@9&!..................!!#88#88!!!.!B9*/&/9*/@9!!....!!!!!!!!!.....!!!!B!BB&!!....................!!!!!!!!!...!##########!....................!!!!!!!!!..................................!!!!!!!!!!................................................."},"nurikabe":{"W":74,"H":74,"colors":["#1a1428","#4c8038","#80b060","#e0b040","#2c5020","#9a7018","#6a6488","#e0e8f0","#c8a070","#a07848","#a8b4c8","#ffffff","#c8e8a0","#3a3450","#ffe090","#6c7890","#e8ffe8","#0a3a1e","#08081c","#2a1e44"],"pixels":".....................!!........................!..............................................!#$!!!!!!..!.........!..!!!$!!..!!.......................................!$$%$&(%$$!!#!!!!!!!!!#!!$#%%$&!!))!.....................................!**+%$($$%%(,$+*------#%%%%%$%(($-/*-!...................................!++0+%$$$$%%#0*//*0+00$0,%$%%((#-0/00$1!.................................!#%%%%%$#((#$*/**/+%%%%%$2$#(%##-**0$$%$!.................................!$%(%%##3##$----/-0$(#$$%%%$#&)-*-$%%%$#&!................................!$,%(#&3--$(,---**4+#&#$$$#%(#-*--$%$#$##!................................!#-$(##3**$$#----***)--#(#3###-**$%%((###!.................................!-$#$#-***$----****1-*3#3-)(#-**-#$#&,#!..................................!--%$($$--3--33---)1---33-(($33--$#&$#&!..................................!$%%#$%#+$-3-****3-)3*--*-#$#3-*--#3$(#&!................................!#%%#-3#%($$3/*4//**1*4*/**+(#-/***3$###5!.................................!$$#3-#$$#$3/////**1*/4//**##-***-$(###!..................................!$$##-$(#--34////*31-*//*/*-#***-+%#33#!..................................!3-(,3$##3-)-**-*-1--****--3)3--+%%##3)!..................................!1$$#3#(#3-*--3-313/*---)3--*---#(((#)1!..................................!-+$#-),$*//*/-*-)*4*//4--******-##$,33!..................................!**##-3$*///*4-*/1*////*--*****-*)$##-3!..................................!-$$3*3/*/////-**-)///4/--**-**--3$#$-3!..................................!--#+-)-******3*-*)***4*33--**-*-)3(3-)!..................................!13$#3----33-----*313----*3-)3----$##)1!..................................!)4$$4*4/*--//////*1-4////**)-///*-##-3!..................................!3*$+//4//-**4////4-)/*////*-*44*/*33-3!..................................!3/-0*/*//-*/////***)/*/////-*4*/4*3--3!...................................!*--*****3-*//**//3--/4*/4*3-*****33-)!...................................!3--333333---**-*3)***-*-----3333333)1!..................................!)*/**3****4******3-***/**/**/**3****-3!..................................!3***-3*///4*))*/*--//*/-1-*****-****-3!..................................!3**-*3/*4/*3)6*4/*3*/*/171*****-**---3!..................................!)**-*3/**/*366*/4/--///!61*****3*-**-3!...................................!3--33----*-114/4*/-///36-***--333--31!...................................!-***4**--/-**/*/**-444**-**3*****3--1!..................................!)/*/*4**4-/////*//*-//*4*/**3/*/**-*-1!..................................!)4-/*//**-//*4//*---*//**/*4-/****---1!..................................!)****//*4-4//4*-766!!3******3*****---1!...................................!-*-*****3**4*-71---373****-)-****)3-1!...................................!1---)--**----*/*/*****-3---*--)3---3!....................................!-4**3/44//**-4*****-4*--*-****3****-1!...................................!-*4/3//****/-4**//3/**-*--****3**-*-1!...................................!-**/344****4-**-4-3***---***-*3*-**-1!...................................!3***)-****4*3-**-)-***3---*-*-)--*-31!...................................!1333---33-3---3331)3----333333-3333)!....................................!-/****/-3*-****-133*/4//**3-/****3--!....................................!-*****-*-******-13*/****-*-*****----1!...................................!--***--*3****-*-3)********-******3--1!...................................!3--**-*-3-******31**4*****)-***-*3--1!...................................!133----333-------1-------3333----))3!....................................!)**-))****--)--**31*-3)---**--)3*--)!....................................!-***--******3*/**-1/**3/*****-3/*--3!....................................!-***---****-3**/**3-*43*****--3***-3!....................................!-**4--**-*-*3*****-3**3****-*-3**--3!....................................!1-*-3)-*----)----*))--)-------)3--3)!.....................................!)33--333333----3)3*--*-33))3--33))7!....................................!1******-3****4**3)*******-3-****-)-3!....................................!1*-****--*******-1******-*3*----3--3!....................................!1*-***--3*******-1******--)-----3--3!....................................!7---**--)******-)-3***-*--)3----33-)!.....................................!)33-3-3-3-----33----33333--333333)7!....................................!1*4*3-/****-)**3*-***-3******33/*--)!....................................!1***----*---3*-)**3---3***---------3!....................................!1***--------3*-)**3---3*-----------3!....................................!1***-3------3-3--*----)-------)----)!.....................................!)3-))333333)3)33-)33))3333-3))33))7!.....................................!3-3**--3)-***--)1-**-*--3)3--*33-31!....................................!1**-**---3*-----31*-------)**--3--3)!....................................!1*-3**---)*------3--------)----333-)!....................................!7--)-*---)------31-------31----))33)!.....................................!13))33-31)3)3--)733333)))1333311)1!!.....................................!3**-)111)-*-11111)1111-*-31111---37!....................................!1**--3171-**-31!)33)77-*--3)713---31!.....................................!3--331!1----)1!)3))7!3---31!73--331!.....................................!7)111!.!1)111!.!!!!!.!)111!.!71))1!.......................................!!!!!...!!!!!.........!!!!...!!!!!...................."}};
function evolveSlime(baked, stage) {
  var grid = [], y, x;
  for (y = 0; y < baked.H; y++) grid.push(baked.grid[y].slice());
  if (stage <= 0) return grid;
  var W = baked.W, H = baked.H;
  function face(px, py) { return px >= 22 && px <= 54 && py >= 41 && py <= 60; }
  function span(yy) {
    var L = -1, R = -1, xx;
    for (xx = 0; xx < W; xx++) if (grid[yy][xx]) { if (L < 0) L = xx; R = xx; }
    return { L: L, R: R };
  }
  function bodyTop(cx) {
    var yy, dx, xx;
    for (yy = 0; yy < H; yy++) for (dx = -3; dx <= 3; dx++) {
      xx = cx + dx;
      if (xx >= 0 && xx < W && grid[yy][xx] && grid[yy][xx] !== '#1a1428') return yy;
    }
    return 19;
  }
  function carve(yy, dir, depth) {
    var s = span(yy), i, px;
    if (s.L < 0) return;
    for (i = 0; i < depth; i++) {
      px = dir < 0 ? s.L + i : s.R - i;
      if (px >= 0 && px < W && !face(px, yy)) grid[yy][px] = null;
    }
  }
  function spike(yy, dir, len, wide, color, tip) {
    var s = span(yy), i, dy, px, py, w;
    if (s.L < 0) return;
    var edge = dir < 0 ? s.L : s.R;
    for (i = 1; i <= len; i++) {
      px = edge + dir * i;
      if (px < 0 || px >= W) break;
      w = i > len - 2 ? 0 : Math.max(0, wide - Math.floor(i / 3));
      for (dy = -w; dy <= w; dy++) {
        py = yy + dy;
        if (py < 0 || py >= H || face(px, py)) continue;
        grid[py][px] = i >= len - 1 ? tip : color;
      }
    }
  }
  function topSpike(cx, h, wide, lean, color, tip) {
    var baseY = bodyTop(cx), i, dx, py, px, w, xx;
    for (i = 0; i < h; i++) {
      py = baseY - i;
      if (py < 0) break;
      px = cx + Math.round(lean * i / Math.max(1, h - 1));
      w = i > h - 3 ? 0 : Math.max(0, wide - Math.floor(i / 4));
      for (dx = -w; dx <= w; dx++) {
        xx = px + dx;
        if (xx < 0 || xx >= W || face(xx, py)) continue;
        grid[py][xx] = i >= h - 2 ? tip : color;
      }
    }
  }
  function outline(color) {
    var add = [], yy, xx, i;
    for (yy = 0; yy < H; yy++) for (xx = 0; xx < W; xx++) {
      if (grid[yy][xx]) continue;
      if ((xx + 1 < W && grid[yy][xx + 1]) || (xx > 0 && grid[yy][xx - 1]) || (yy + 1 < H && grid[yy + 1][xx]) || (yy > 0 && grid[yy - 1][xx])) add.push([xx, yy]);
    }
    for (i = 0; i < add.length; i++) if (!face(add[i][0], add[i][1])) grid[add[i][1]][add[i][0]] = color;
  }
  function tint(map) {
    var yy, xx, c;
    for (yy = 0; yy < H; yy++) for (xx = 0; xx < W; xx++) {
      c = grid[yy][xx];
      if (!c || c === '#1a1428' || c === '#08081c') continue;
      if (map[c]) grid[yy][xx] = map[c];
    }
  }
  if (stage === 1) {
    var rows1 = [30, 31, 38, 39, 62, 63, 68, 69];
    for (var r = 0; r < rows1.length; r++) { carve(rows1[r], -1, 5); carve(rows1[r], 1, 5); }
    spike(34, -1, 8, 2, '#3f8a38', '#e05a38');
    spike(34, 1, 8, 2, '#3f8a38', '#e05a38');
    spike(65, -1, 7, 2, '#2c6a30', '#e05a38');
    spike(65, 1, 7, 2, '#2c6a30', '#e05a38');
    topSpike(28, 10, 2, -2, '#3f8a38', '#e05a38');
    topSpike(46, 10, 2, 2, '#3f8a38', '#e05a38');
    topSpike(37, 12, 2, 0, '#4c9a40', '#ffd0b0');
    tint({ '#7dff9a': '#6fbf62', '#1f8a3c': '#2f6a32', '#80b060': '#5a8a48', '#c8e8a0': '#b7d48a' });
    outline('#e05a38');
  } else {
    var rows2 = [28, 29, 30, 36, 37, 38, 62, 63, 64, 68, 69];
    for (var r2 = 0; r2 < rows2.length; r2++) { carve(rows2[r2], -1, 7); carve(rows2[r2], 1, 7); }
    spike(33, -1, 10, 3, '#2a6a58', '#ffe090');
    spike(33, 1, 10, 3, '#2a6a58', '#ffe090');
    spike(66, -1, 9, 3, '#1e5048', '#ffe090');
    spike(66, 1, 9, 3, '#1e5048', '#ffe090');
    topSpike(24, 16, 3, -3, '#e0b040', '#fff6d0');
    topSpike(37, 18, 3, 0, '#ffe090', '#fff6d0');
    topSpike(50, 16, 3, 3, '#e0b040', '#fff6d0');
    tint({ '#7dff9a': '#3ec8a0', '#1f8a3c': '#1a6a58', '#0a3a1e': '#0a2e28', '#80b060': '#3a8a70', '#c8e8a0': '#b8e0c8', '#2c5020': '#1e4038' });
    outline('#ffe090');
  }
  return grid;
}

function cloneGrid(baked) {
  var grid = [], y;
  for (y = 0; y < baked.H; y++) grid.push(baked.grid[y].slice());
  return grid;
}
function foeKit(grid, W, H) {
  function inb(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  function set(x, y, c) { x = Math.round(x); y = Math.round(y); if (inb(x, y) && c) grid[y][x] = c; }
  function get(x, y) { x = Math.round(x); y = Math.round(y); return inb(x, y) ? grid[y][x] : null; }
  function ink(c) { return c === '#1a1428' || c === '#08081c'; }
  function tint(map) {
    var y, x, c;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      c = grid[y][x];
      if (!c || ink(c)) continue;
      if (map[c]) grid[y][x] = map[c];
    }
  }
  function outline(color, skip) {
    var add = [], y, x, i;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (grid[y][x]) continue;
      if ((x + 1 < W && grid[y][x + 1]) || (x > 0 && grid[y][x - 1]) || (y + 1 < H && grid[y + 1][x]) || (y > 0 && grid[y - 1][x])) add.push([x, y]);
    }
    for (i = 0; i < add.length; i++) if (!skip || !skip(add[i][0], add[i][1])) grid[add[i][1]][add[i][0]] = color;
  }
  function rect(x0, y0, x1, y1, c, skip) {
    var x, y, t;
    if (x0 > x1) { t = x0; x0 = x1; x1 = t; }
    if (y0 > y1) { t = y0; y0 = y1; y1 = t; }
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) if (!skip || !skip(x, y)) set(x, y, c);
  }
  function disc(cx, cy, r, c, skip) {
    var x, y;
    for (y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r + 0.2 && (!skip || !skip(x, y))) set(x, y, c);
    }
  }
  function horn(cx, baseY, h, lean, wide, color, tip, skip) {
    var i, dx, yy, xx, w;
    for (i = 0; i < h; i++) {
      yy = baseY - i;
      xx = cx + Math.round(lean * i / Math.max(1, h - 1));
      w = i > h - 3 ? 0 : Math.max(0, wide - Math.floor(i / 3));
      for (dx = -w; dx <= w; dx++) if (!skip || !skip(xx + dx, yy)) set(xx + dx, yy, i >= h - 2 ? tip : color);
    }
  }
  function spike(x, y, dirX, dirY, len, thick, color, tip, skip) {
    var i, t, px, py, ox, oy;
    for (i = 1; i <= len; i++) {
      px = x + dirX * i; py = y + dirY * i;
      t = i > len - 2 ? 0 : Math.max(0, thick - Math.floor(i / 3));
      for (oy = -t; oy <= t; oy++) for (ox = -t; ox <= t; ox++) {
        if (Math.abs(ox) + Math.abs(oy) > t + 1) continue;
        if (!skip || !skip(px + ox, py + oy)) set(px + ox, py + oy, i >= len - 1 ? tip : color);
      }
    }
  }
  function rowSpan(yy) {
    var L = -1, R = -1, x;
    if (yy < 0 || yy >= H) return { L: L, R: R };
    for (x = 0; x < W; x++) if (grid[yy][x]) { if (L < 0) L = x; R = x; }
    return { L: L, R: R };
  }
  function recolor(map, pred) {
    var y, x, c;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (pred && !pred(x, y)) continue;
      c = grid[y][x];
      if (!c || ink(c)) continue;
      if (map[c]) grid[y][x] = map[c];
    }
  }
  function contourTop(x0, x1, maxY) {
    var tops = [], x, y, c;
    for (x = x0; x <= x1; x++) {
      tops[x] = -1;
      for (y = 0; y <= maxY; y++) {
        c = get(x, y);
        if (c && !ink(c)) { tops[x] = y; break; }
      }
    }
    return tops;
  }
  function shadeBand(tops, x0, x1, band, ramp) {
    var x, i, top, yy, c;
    for (x = x0; x <= x1; x++) {
      top = tops[x];
      if (top < 0) continue;
      for (i = 0; i < band; i++) {
        yy = top - i;
        if (yy < 0) continue;
        c = i === 0 ? ramp[0] : (i === band - 1 ? ramp[2] : ramp[1]);
        set(x, yy, c);
      }
    }
  }
  function inkRim(mark) {
    var add = [], y, x, i;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (grid[y][x]) continue;
      if ((x + 1 < W && mark(x + 1, y)) || (x > 0 && mark(x - 1, y)) || (y + 1 < H && mark(x, y + 1)) || (y > 0 && mark(x, y - 1))) add.push([x, y]);
    }
    for (i = 0; i < add.length; i++) grid[add[i][1]][add[i][0]] = '#1a1428';
  }
  return { set: set, get: get, tint: tint, outline: outline, rect: rect, disc: disc, horn: horn, spike: spike, rowSpan: rowSpan, ink: ink, recolor: recolor, contourTop: contourTop, shadeBand: shadeBand, inkRim: inkRim };
}
function evolveGoblin(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var k = foeKit(grid, baked.W, baked.H);
  function club(x, y) { return x <= 24 && y >= 46; }
  function clubHead(x, y) { return club(x, y) && y >= 58; }
  function face(x, y) { return x >= 30 && x <= 50 && y >= 16 && y <= 28; }
  var skin1 = {
    '#c8e8a0': '#c8a070', '#80b060': '#a07848', '#4c8038': '#6c4428', '#2c5020': '#4a2a18', '#1f8a3c': '#6c4028', '#0a3a1e': '#2c5020'
  };
  var tunic1 = {
    '#c8a070': '#a8b4c8', '#a07848': '#6c7890', '#c89068': '#e05a38', '#a06840': '#9a2a20', '#c07850': '#e05a38',
    '#f0b088': '#ff9a70', '#e8b890': '#ff9a70', '#6c4428': '#3a3450', '#6c4028': '#3a3450', '#4a2a18': '#1a1428',
    '#e0b040': '#9a2a20', '#ffe090': '#e05a38', '#9a7018': '#3a3450', '#ff9a70': '#e05a38'
  };
  var ironClub = {
    '#f0b088': '#e0e8f0', '#ff9a70': '#a8b4c8', '#e0b040': '#a8b4c8', '#ffe090': '#e0e8f0', '#c07850': '#6c7890',
    '#a06840': '#6c7890', '#c89068': '#a8b4c8', '#a07848': '#6c7890', '#c8a070': '#a8b4c8', '#6c4428': '#3a3450',
    '#6c4028': '#3a3450', '#4a2a18': '#3a3450', '#9a7018': '#6c7890', '#2c5020': '#3a3450', '#80b060': '#6c7890',
    '#4c8038': '#3a3450', '#0a3a1e': '#3a3450', '#1f8a3c': '#6c7890', '#c8e8a0': '#a8b4c8'
  };
  var skin2 = {
    '#c8e8a0': '#d8f0ff', '#80b060': '#90d0ff', '#4c8038': '#4c8038', '#2c5020': '#0a3a1e', '#1f8a3c': '#2458a8', '#0a3a1e': '#0a1148'
  };
  var tunic2 = {
    '#c8a070': '#d0a8ff', '#a07848': '#9a68e0', '#c89068': '#9a68e0', '#a06840': '#5a38a0', '#c07850': '#9a68e0',
    '#f0b088': '#d0a8ff', '#e8b890': '#d0a8ff', '#6c4428': '#2a1e44', '#6c4028': '#2a1e44', '#4a2a18': '#2a1e44',
    '#e0b040': '#e0b040', '#ffe090': '#ffe090', '#9a7018': '#9a7018', '#ff9a70': '#9a68e0'
  };
  var glowHead = {
    '#f0b088': '#fff6d0', '#ff9a70': '#ffe090', '#e0b040': '#e0b040', '#ffe090': '#fff6d0', '#c07850': '#9a68e0',
    '#a06840': '#5a38a0', '#c89068': '#9a68e0', '#a07848': '#5a38a0', '#c8a070': '#d0a8ff', '#6c4428': '#2a1e44',
    '#6c4028': '#2a1e44', '#4a2a18': '#2a1e44', '#9a7018': '#9a7018'
  };
  var tops, x;
  if (stage === 1) {
    k.recolor(ironClub, club);
    k.recolor(tunic1, function (x, y) { return !club(x, y) && !face(x, y); });
    k.recolor(skin1);
    k.outline('#e05a38');
  } else {
    k.recolor(glowHead, clubHead);
    k.recolor({
      '#f0b088': '#c8a070', '#ff9a70': '#a07848', '#e0b040': '#9a7018', '#ffe090': '#e0b040', '#c07850': '#6c4428',
      '#a06840': '#6c4428', '#c89068': '#a07848', '#a07848': '#6c4028', '#6c4428': '#4a2a18', '#6c4028': '#4a2a18',
      '#4a2a18': '#2a1e44', '#9a7018': '#6c4028'
    }, function (x, y) { return club(x, y) && !clubHead(x, y); });
    k.recolor(tunic2, function (x, y) { return !club(x, y) && !face(x, y); });
    k.recolor(skin2);
    tops = k.contourTop(31, 49, 12);
    k.shadeBand(tops, 31, 49, 3, ['#9a7018', '#e0b040', '#ffe090']);
    for (x = 33; x <= 47; x += 7) {
      if (tops[x] < 0) continue;
      k.horn(x, tops[x] - 2, 5, x < 40 ? -1 : (x > 40 ? 1 : 0), 1, '#e0b040', '#fff6d0');
    }
    k.inkRim(function (x, y) {
      var c = k.get(x, y);
      return y <= 12 && (c === '#9a7018' || c === '#e0b040' || c === '#ffe090' || c === '#fff6d0');
    });
    k.outline('#ffe090');
  }
  return grid;
}
function evolveOrc(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var k = foeKit(grid, baked.W, baked.H);
  function axe(x, y) { return x <= 20 && y >= 40; }
  function pauldron(x, y) { return (x >= 14 && x <= 32 && y >= 20 && y <= 38) || (x >= 46 && x <= 68 && y >= 14 && y <= 34); }
  function belt(x, y) { return x >= 28 && x <= 52 && y >= 36 && y <= 48; }
  function face(x, y) { return x >= 28 && x <= 48 && y >= 14 && y <= 30; }
  var skin1 = {
    '#c8e8a0': '#ff9a70', '#80b060': '#c07850', '#4c8038': '#a06840', '#2c5020': '#6c4428', '#0a3a1e': '#4a2a18'
  };
  var iron1 = {
    '#c8a070': '#a8b4c8', '#a07848': '#6c7890', '#c89068': '#a8b4c8', '#a06840': '#6c7890', '#c07850': '#e05a38',
    '#e8b890': '#ff9a70', '#f0b088': '#ff9a70', '#6c4428': '#3a3450', '#6c4028': '#3a3450', '#4a2a18': '#3a3450',
    '#e0b040': '#e05a38', '#ffe090': '#ff9a70', '#9a7018': '#9a2a20'
  };
  var axe1 = {
    '#ffffff': '#ffd0b0', '#e0e8f0': '#ff9a70', '#a8b4c8': '#e05a38', '#6c7890': '#9a2a20', '#6a6488': '#9a2a20',
    '#3a3450': '#3a3450', '#ffd8b8': '#ff9a70', '#fff0e0': '#ffd0b0', '#ffd0b0': '#e05a38'
  };
  var skin2 = {
    '#c8e8a0': '#a8b4c8', '#80b060': '#6a6488', '#4c8038': '#3a3450', '#2c5020': '#2a1e44', '#0a3a1e': '#2a1e44'
  };
  var gold2 = {
    '#c8a070': '#ffe090', '#a07848': '#e0b040', '#c89068': '#ffe090', '#a06840': '#e0b040', '#c07850': '#ffe090',
    '#e8b890': '#fff6d0', '#f0b088': '#fff6d0', '#6c4428': '#e0b040', '#6c4028': '#e0b040', '#4a2a18': '#9a7018',
    '#e0b040': '#ffe090', '#ffe090': '#fff6d0', '#9a7018': '#e0b040', '#6c7890': '#e0b040', '#a8b4c8': '#ffe090',
    '#3a3450': '#9a7018', '#6a6488': '#e0b040'
  };
  var axe2 = {
    '#ffffff': '#fff6d0', '#e0e8f0': '#ffe090', '#a8b4c8': '#e0b040', '#6c7890': '#9a7018', '#6a6488': '#9a7018',
    '#3a3450': '#6c4028', '#ffd8b8': '#ffe090', '#fff0e0': '#fff6d0', '#ffd0b0': '#e0b040'
  };
  var tops;
  if (stage === 1) {
    k.recolor(axe1, axe);
    k.recolor(skin1);
    k.recolor(iron1, function (x, y) { return (pauldron(x, y) || belt(x, y)) && !axe(x, y) && !face(x, y); });
    k.outline('#e05a38');
  } else {
    k.recolor(axe2, axe);
    k.recolor(skin2);
    k.recolor(gold2, function (x, y) { return (pauldron(x, y) || belt(x, y) || axe(x, y)) && !face(x, y); });
    k.recolor({
      '#6c4428': '#6c7890', '#6c4028': '#3a3450', '#4a2a18': '#3a3450', '#a06840': '#a8b4c8', '#a07848': '#6c7890',
      '#c8a070': '#e0b040', '#e0b040': '#ffe090', '#ffe090': '#fff6d0', '#9a7018': '#e0b040'
    }, function (x, y) { return x >= 28 && x <= 50 && y <= 12; });
    tops = k.contourTop(30, 48, 12);
    k.shadeBand(tops, 32, 46, 2, ['#9a7018', '#e0b040', '#ffe090']);
    k.horn(33, (tops[33] >= 0 ? tops[33] : 8) - 1, 6, -2, 1, '#6c7890', '#ffe090');
    k.horn(45, (tops[45] >= 0 ? tops[45] : 8) - 1, 6, 2, 1, '#6c7890', '#ffe090');
    k.inkRim(function (x, y) {
      var c = k.get(x, y);
      return y <= 12 && (c === '#9a7018' || c === '#e0b040' || c === '#ffe090' || c === '#fff6d0' || c === '#6c7890');
    });
    k.outline('#ffe090');
  }
  return grid;
}
function evolveDragon(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var W = baked.W, H = baked.H, k = foeKit(grid, W, H);
  function eye(x, y) { return x >= 16 && x <= 30 && y >= 28 && y <= 40; }
  var x, y, span, i, c;
  if (stage === 1) {
    k.tint({
      '#d0a8ff': '#ff9a70', '#9a68e0': '#e05a38', '#5a38a0': '#9a2a20', '#2a1e44': '#4a2a18',
      '#6a80e0': '#e0b040', '#2a3c9c': '#6c4028', '#142070': '#4a2a18', '#0a1148': '#1a1428',
      '#e0e8f0': '#ff9a70', '#ffffff': '#ffd0b0', '#a8b4c8': '#e05a38', '#6c7890': '#9a2a20',
      '#ffd0e0': '#ffd0b0'
    });
    for (y = 8; y <= 52; y++) {
      span = k.rowSpan(y);
      if (span.L < 0) continue;
      if (y % 3 === 0) {
        k.spike(span.R, y, 1, -1, 6, 1, '#9a2a20', '#ff9a70', eye);
        k.spike(span.L, y, -1, 0, 5, 1, '#9a2a20', '#e05a38', eye);
      }
    }
    k.horn(24, 22, 12, -3, 2, '#9a2a20', '#ffd0b0', eye);
    k.horn(32, 20, 14, 2, 2, '#e05a38', '#ffe090', eye);
    k.horn(28, 18, 11, 0, 2, '#e0b040', '#fff6d0', eye);
    for (y = 56; y <= 74; y++) for (x = 46; x <= 72; x++) {
      c = grid[y][x];
      if (!c || k.ink(c) || eye(x, y)) continue;
      if (c === '#ff9a70' || c === '#ffd0b0' || c === '#e05a38' || c === '#fff6d0') grid[y][x] = y % 2 ? '#ff9a70' : '#e05a38';
    }
    k.outline('#e05a38');
  } else {
    k.tint({
      '#d0a8ff': '#90d0ff', '#9a68e0': '#4890e0', '#5a38a0': '#2458a8', '#2a1e44': '#0a1148',
      '#6a80e0': '#90d0ff', '#2a3c9c': '#2458a8', '#142070': '#0a1148', '#0a1148': '#0a1148',
      '#e0e8f0': '#d8f0ff', '#ffffff': '#ffffff', '#a8b4c8': '#90d0ff', '#6c7890': '#4890e0',
      '#ffd0e0': '#d8f0ff'
    });
    for (y = 6; y <= 54; y++) {
      span = k.rowSpan(y);
      if (span.L < 0) continue;
      if (y % 2 === 0) {
        k.spike(span.R, y, 1, -1, 6, 1, '#e0b040', '#fff6d0', eye);
        k.spike(span.L, y, -1, -1, 5, 1, '#4890e0', '#90d0ff', eye);
      }
    }
    k.horn(20, 20, 14, -4, 2, '#e0b040', '#fff6d0', eye);
    k.horn(26, 18, 16, -1, 3, '#ffe090', '#fff6d0', eye);
    k.horn(33, 18, 16, 2, 3, '#ffe090', '#fff6d0', eye);
    k.horn(40, 20, 14, 4, 2, '#e0b040', '#fff6d0', eye);
    k.disc(58, 62, 6, '#2458a8', eye);
    k.disc(58, 62, 4, '#4890e0', eye);
    k.disc(58, 62, 2, '#90d0ff', eye);
    k.set(58, 62, '#ffffff');
    for (i = 0; i < 10; i++) {
      k.set(46 + i * 3, 54 + (i % 3), '#7dff9a');
      k.set(47 + i * 3, 55 + (i % 3), '#e8ffe8');
    }
    k.outline('#ffe090');
  }
  return grid;
}
function evolveWyvern(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var W = baked.W, H = baked.H, k = foeKit(grid, W, H);
  function eye(x, y) { return x >= 24 && x <= 34 && y >= 20 && y <= 26; }
  function belly(x, y) { return x >= 30 && x <= 50 && y >= 40 && y <= 66; }
  var x, y, span, c, tops;
  if (stage === 1) {
    k.tint({
      '#d0a8ff': '#ff9a70', '#9a68e0': '#e05a38', '#5a38a0': '#9a2a20', '#2a1e44': '#4a2a18',
      '#6a80e0': '#e0b040', '#2a3c9c': '#9a2a20', '#142070': '#6c4028', '#0a1148': '#4a2a18',
      '#6a6488': '#e05a38', '#3a3450': '#9a2a20', '#6c7890': '#c07850', '#a8b4c8': '#ff9a70',
      '#e0e8f0': '#ffd0b0', '#ffffff': '#fff0e0', '#ffd0e0': '#ffd0b0'
    });
    k.recolor({
      '#c8a070': '#ff9a70', '#a07848': '#e05a38', '#fff0e0': '#ffd0b0', '#ffd8b8': '#ffd0b0',
      '#e8b890': '#ff9a70', '#fff6d0': '#ffe090'
    }, belly);
    for (y = 18; y <= 46; y++) {
      span = k.rowSpan(y);
      if (span.L < 0) continue;
      if (y % 3 === 0) {
        k.spike(span.R, y, 1, -1, 4, 1, '#9a2a20', '#ff9a70', eye);
        k.spike(span.L, y, -1, 0, 3, 1, '#9a2a20', '#e05a38', eye);
      }
    }
    tops = k.contourTop(22, 34, 24);
    k.horn(25, (tops[25] >= 0 ? tops[25] : 19), 6, -2, 1, '#9a2a20', '#ffd0b0', eye);
    k.horn(30, (tops[30] >= 0 ? tops[30] : 19), 7, 1, 1, '#e05a38', '#ffe090', eye);
    k.inkRim(function (px, py) {
      var col = k.get(px, py);
      return py <= 18 && (col === '#9a2a20' || col === '#e05a38' || col === '#ffd0b0' || col === '#ffe090');
    });
    k.outline('#e05a38', eye);
  } else {
    k.tint({
      '#d0a8ff': '#ffe090', '#9a68e0': '#e0b040', '#5a38a0': '#3a3450', '#2a1e44': '#1a1428',
      '#6a80e0': '#ffe090', '#2a3c9c': '#9a7018', '#142070': '#2a1e44', '#0a1148': '#08081c',
      '#6a6488': '#3a3450', '#3a3450': '#1a1428', '#6c7890': '#2a1e44', '#a8b4c8': '#e0b040',
      '#e0e8f0': '#ffe090', '#ffffff': '#fff6d0', '#ffd0e0': '#fff6d0'
    });
    k.recolor({
      '#c8a070': '#e0b040', '#a07848': '#9a7018', '#fff0e0': '#fff6d0', '#ffd8b8': '#ffe090',
      '#e8b890': '#e0b040'
    }, belly);
    for (y = 16; y <= 48; y++) {
      span = k.rowSpan(y);
      if (span.L < 0) continue;
      if (y % 2 === 0) {
        k.spike(span.R, y, 1, -1, 5, 1, '#9a7018', '#fff6d0', eye);
        k.spike(span.L, y, -1, -1, 4, 1, '#9a7018', '#ffe090', eye);
      }
    }
    tops = k.contourTop(22, 34, 24);
    k.horn(24, (tops[24] >= 0 ? tops[24] : 18), 8, -2, 1, '#e0b040', '#fff6d0', eye);
    k.horn(28, (tops[28] >= 0 ? tops[28] : 18), 9, 0, 1, '#ffe090', '#fff6d0', eye);
    k.horn(32, (tops[32] >= 0 ? tops[32] : 20), 8, 2, 1, '#e0b040', '#fff6d0', eye);
    for (y = 22; y <= 46; y++) for (x = 4; x <= 70; x++) {
      c = grid[y][x];
      if (!c || k.ink(c) || eye(x, y) || belly(x, y)) continue;
      if ((c === '#e0b040' || c === '#ffe090') && (x + y) % 5 === 0) grid[y][x] = '#fff6d0';
    }
    k.inkRim(function (px, py) {
      var col = k.get(px, py);
      return py <= 16 && (col === '#9a7018' || col === '#e0b040' || col === '#ffe090' || col === '#fff6d0');
    });
    k.outline('#ffe090', eye);
  }
  return grid;
}
function evolveGolem(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var k = foeKit(grid, baked.W, baked.H);
  function eye(x, y) { return x >= 30 && x <= 46 && y >= 8 && y <= 13; }
  var moss1 = {
    '#c8e8a0': '#ffd0b0', '#80b060': '#ff9a70', '#4c8038': '#e05a38', '#2c5020': '#9a2a20',
    '#0a3a1e': '#4a2a18', '#e8ffe8': '#ffd0b0', '#1f8a3c': '#e05a38', '#7dff9a': '#ff9a70',
    '#e0b040': '#ff9a70', '#9a7018': '#9a2a20', '#ffe090': '#ffd0b0'
  };
  var stone1 = {
    '#ffffff': '#a8b4c8', '#e0e8f0': '#6c7890', '#a8b4c8': '#3a3450', '#6c7890': '#2a1e44',
    '#6a6488': '#3a3450', '#3a3450': '#2a1e44', '#2a1e44': '#1a1428'
  };
  var moss2 = {
    '#c8e8a0': '#fff6d0', '#80b060': '#ffe090', '#4c8038': '#e0b040', '#2c5020': '#9a7018',
    '#0a3a1e': '#6c4428', '#e8ffe8': '#fff6d0', '#1f8a3c': '#e0b040', '#7dff9a': '#ffe090',
    '#e0b040': '#ffe090', '#9a7018': '#e0b040', '#ffe090': '#fff6d0'
  };
  var stone2 = {
    '#ffffff': '#fff6d0', '#e0e8f0': '#ffe090', '#a8b4c8': '#e0b040', '#6c7890': '#9a7018',
    '#6a6488': '#6c7890', '#3a3450': '#3a3450', '#2a1e44': '#2a1e44'
  };
  function thicken(y0, y1, extra, mid, edge) {
    var y, i, span;
    for (y = y0; y <= y1; y++) {
      span = k.rowSpan(y);
      if (span.L < 0) continue;
      for (i = 1; i <= extra; i++) {
        if (!k.get(span.L - i, y)) k.set(span.L - i, y, i === extra ? edge : mid);
        if (!k.get(span.R + i, y)) k.set(span.R + i, y, i === extra ? edge : mid);
      }
    }
  }
  var x, y, c, tops;
  if (stage === 1) {
    k.recolor(stone1, function (px, py) { return !eye(px, py); });
    k.recolor(moss1, function (px, py) { return !eye(px, py); });
    thicken(13, 24, 2, '#9a2a20', '#e05a38');
    for (y = 18; y <= 62; y++) for (x = 8; x <= 66; x++) {
      c = grid[y][x];
      if (!c || k.ink(c) || eye(x, y)) continue;
      if ((c === '#e05a38' || c === '#ff9a70' || c === '#9a2a20') && (x * 3 + y * 5) % 7 === 0) {
        grid[y][x] = y % 2 ? '#ffd0b0' : '#ff9a70';
      }
    }
    k.outline('#e05a38', eye);
  } else {
    k.recolor(stone2, function (px, py) { return !eye(px, py); });
    k.recolor(moss2, function (px, py) { return !eye(px, py); });
    thicken(12, 26, 2, '#9a7018', '#e0b040');
    tops = k.contourTop(28, 48, 8);
    k.shadeBand(tops, 30, 46, 3, ['#9a7018', '#e0b040', '#ffe090']);
    k.horn(34, (tops[34] >= 0 ? tops[34] : 2), 5, -1, 1, '#e0b040', '#fff6d0', eye);
    k.horn(42, (tops[42] >= 0 ? tops[42] : 2), 5, 1, 1, '#e0b040', '#fff6d0', eye);
    for (y = 16; y <= 58; y++) for (x = 10; x <= 64; x++) {
      c = grid[y][x];
      if (!c || k.ink(c) || eye(x, y)) continue;
      if ((c === '#e0b040' || c === '#ffe090' || c === '#9a7018') && (x + y * 2) % 6 === 0) grid[y][x] = '#fff6d0';
    }
    k.inkRim(function (px, py) {
      var col = k.get(px, py);
      return py <= 8 && (col === '#9a7018' || col === '#e0b040' || col === '#ffe090' || col === '#fff6d0');
    });
    k.outline('#ffe090', eye);
  }
  return grid;
}
function evolveLich(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var k = foeKit(grid, baked.W, baked.H);
  function skull(x, y) { return x >= 26 && x <= 40 && y >= 8 && y <= 20; }
  function staff(x, y) { return x >= 48; }
  function orb(x, y) { return x >= 50 && x <= 62 && y >= 3 && y <= 14; }
  var robe1 = {
    '#d0a8ff': '#ffffff', '#9a68e0': '#d0a8ff', '#5a38a0': '#9a68e0', '#2a1e44': '#5a38a0',
    '#6a80e0': '#d0a8ff', '#2a3c9c': '#9a68e0', '#142070': '#5a38a0', '#0a1148': '#2a1e44',
    '#c8a070': '#d0a8ff', '#a07848': '#9a68e0', '#6c4428': '#5a38a0', '#4a2a18': '#2a1e44'
  };
  var robe2 = {
    '#d0a8ff': '#6a80e0', '#9a68e0': '#2a3c9c', '#5a38a0': '#142070', '#2a1e44': '#0a1148',
    '#6a80e0': '#2a3c9c', '#2a3c9c': '#142070', '#142070': '#0a1148', '#0a1148': '#08081c',
    '#c8a070': '#e0b040', '#a07848': '#9a7018', '#6c4428': '#3a3450', '#4a2a18': '#1a1428',
    '#e0b040': '#ffe090', '#9a7018': '#e0b040', '#ffe090': '#fff6d0'
  };
  var bone2 = {
    '#ffffff': '#fff6d0', '#e0e8f0': '#ffe090', '#a8b4c8': '#e0b040', '#6c7890': '#9a7018',
    '#fff0e0': '#fff6d0', '#ffd8b8': '#ffe090', '#e8b890': '#e0b040', '#c8a070': '#e0b040'
  };
  var orb1 = {
    '#7dff9a': '#d0a8ff', '#1f8a3c': '#9a68e0', '#e8ffe8': '#ffffff', '#c8e8a0': '#d0a8ff',
    '#80b060': '#9a68e0', '#4c8038': '#5a38a0', '#2c5020': '#2a1e44'
  };
  var orb2 = {
    '#7dff9a': '#fff6d0', '#1f8a3c': '#e0b040', '#e8ffe8': '#ffffff', '#c8e8a0': '#ffe090',
    '#80b060': '#e0b040', '#4c8038': '#9a7018', '#2c5020': '#6c4428', '#d0a8ff': '#fff6d0',
    '#9a68e0': '#ffe090'
  };
  function halo(cx, cy, r, outer, inner) {
    var x, y, d, rr = r * r, ir = (r - 1.6) * (r - 1.6);
    for (y = cy - r - 1; y <= cy + r + 1; y++) for (x = cx - r - 1; x <= cx + r + 1; x++) {
      d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d <= rr + 0.4 && d >= ir && !k.get(x, y)) k.set(x, y, d > (r - 0.6) * (r - 0.6) ? outer : inner);
    }
  }
  var tops, x, y;
  if (stage === 1) {
    k.recolor(orb1, orb);
    k.recolor(robe1, function (px, py) { return !skull(px, py) && !staff(px, py); });
    tops = k.contourTop(24, 42, 10);
    k.shadeBand(tops, 26, 40, 3, ['#5a38a0', '#9a68e0', '#d0a8ff']);
    k.horn(28, (tops[28] >= 0 ? tops[28] : 4), 6, -1, 1, '#5a38a0', '#d0a8ff', skull);
    k.horn(33, (tops[33] >= 0 ? tops[33] : 3), 7, 0, 1, '#9a68e0', '#ffffff', skull);
    k.horn(38, (tops[38] >= 0 ? tops[38] : 5), 6, 1, 1, '#5a38a0', '#d0a8ff', skull);
    k.inkRim(function (px, py) {
      var col = k.get(px, py);
      return py <= 8 && (col === '#5a38a0' || col === '#9a68e0' || col === '#d0a8ff' || col === '#ffffff');
    });
    k.outline('#d0a8ff', skull);
  } else {
    k.recolor(orb2, orb);
    k.recolor(robe2, function (px, py) { return !skull(px, py); });
    k.recolor(bone2, skull);
    k.recolor({
      '#e0b040': '#ffe090', '#9a7018': '#e0b040', '#ffe090': '#fff6d0', '#6c4428': '#9a7018',
      '#a07848': '#e0b040', '#c8a070': '#ffe090', '#4a2a18': '#6c4428'
    }, staff);
    tops = k.contourTop(24, 42, 10);
    k.shadeBand(tops, 26, 40, 2, ['#9a7018', '#e0b040', '#ffe090']);
    halo(33, 6, 9, '#9a7018', '#ffe090');
    halo(33, 6, 8, '#e0b040', '#fff6d0');
    k.disc(56, 8, 5, '#9a7018', skull);
    k.disc(56, 8, 3, '#e0b040', skull);
    k.disc(56, 8, 2, '#fff6d0', skull);
    k.set(56, 8, '#ffffff');
    k.inkRim(function (px, py) {
      var col = k.get(px, py);
      return py <= 12 && (col === '#9a7018' || col === '#e0b040' || col === '#ffe090' || col === '#fff6d0');
    });
    k.outline('#ffe090', skull);
  }
  return grid;
}
function evolveMimic(baked, stage) {
  var grid = cloneGrid(baked);
  if (stage <= 0) return grid;
  var k = foeKit(grid, baked.W, baked.H);
  function eye(x, y) {
    var c = baked.grid[y] && baked.grid[y][x];
    if (!c || y < 14 || y > 24 || x < 14 || x > 46) return false;
    return c === '#ffffff' || c === '#e0e8f0' || c === '#a8b4c8' || c === '#6c7890' || c === '#08081c' || c === '#fff0e0' || c === '#ffd8b8' || c === '#1a1428';
  }
  function tongue(x, y) {
    var c = baked.grid[y] && baked.grid[y][x];
    return c === '#e06088' || c === '#a03860' || c === '#ff90b0' || c === '#ffd0e0' || c === '#d0a8ff' || c === '#9a68e0';
  }
  function mouth(x, y) { return y >= 28 && y <= 50 && x >= 10 && x <= 52; }
  var wood1 = {
    '#c8e8a0': '#c8a070', '#80b060': '#a07848', '#4c8038': '#6c4428', '#2c5020': '#4a2a18',
    '#0a3a1e': '#3a3450', '#1f8a3c': '#6c4028', '#7dff9a': '#c8a070', '#e8ffe8': '#e0e8f0'
  };
  var iron1 = {
    '#e0b040': '#a8b4c8', '#9a7018': '#6c7890', '#ffe090': '#e0e8f0', '#fff6d0': '#ffffff'
  };
  var tooth1 = {
    '#ffffff': '#e0e8f0', '#fff6d0': '#ffffff', '#ffe090': '#e0e8f0', '#e0b040': '#a8b4c8',
    '#fff0e0': '#ffffff', '#ffd8b8': '#e0e8f0'
  };
  var gold2 = {
    '#c8e8a0': '#fff6d0', '#80b060': '#ffe090', '#4c8038': '#e0b040', '#2c5020': '#9a7018',
    '#0a3a1e': '#6c4428', '#1f8a3c': '#e0b040', '#7dff9a': '#fff6d0', '#e8ffe8': '#ffffff',
    '#e0b040': '#ffe090', '#9a7018': '#e0b040', '#ffe090': '#fff6d0', '#fff6d0': '#ffffff',
    '#c8a070': '#ffe090', '#a07848': '#e0b040', '#6c4428': '#9a7018', '#4a2a18': '#6c4428'
  };
  var tooth2 = {
    '#ffffff': '#ffffff', '#fff6d0': '#fff6d0', '#ffe090': '#fff6d0', '#e0b040': '#ffe090',
    '#fff0e0': '#ffffff', '#e0e8f0': '#fff6d0', '#a8b4c8': '#ffe090'
  };
  function growFang(x, y, len, mid, tip) {
    var i;
    if (!k.get(x, y - 1) && !k.get(x, y)) return;
    for (i = 0; i < len; i++) k.set(x, y + i, i === len - 1 ? tip : mid);
  }
  var x, y, c;
  if (stage === 1) {
    k.recolor(wood1, function (px, py) { return !eye(px, py) && !tongue(px, py); });
    k.recolor(iron1, function (px, py) { return !eye(px, py) && !mouth(px, py) && !tongue(px, py); });
    k.recolor(tooth1, function (px, py) { return mouth(px, py) && !tongue(px, py) && !eye(px, py); });
    for (y = 4; y <= 26; y++) for (x = 6; x <= 66; x++) {
      c = baked.grid[y][x];
      if (c === '#e0b040' || c === '#9a7018' || c === '#ffe090' || c === '#fff6d0') {
        if (!eye(x, y) && grid[y][x] && !k.ink(grid[y][x])) grid[y][x] = (c === '#9a7018' || c === '#e0b040') ? '#6c7890' : '#e0e8f0';
      }
    }
    for (y = 7; y <= 23; y++) for (x = 8; x <= 64; x++) {
      c = grid[y][x];
      if (!c || k.ink(c) || eye(x, y) || tongue(x, y)) continue;
      if (y === 9 || y === 10 || y === 18 || y === 19) grid[y][x] = y % 2 ? '#6c7890' : '#a8b4c8';
    }
    growFang(20, 32, 4, '#e0e8f0', '#ffffff');
    growFang(28, 32, 5, '#a8b4c8', '#ffffff');
    growFang(36, 32, 4, '#e0e8f0', '#ffffff');
    growFang(42, 33, 4, '#a8b4c8', '#e0e8f0');
    k.outline('#e05a38', eye);
  } else {
    k.recolor(gold2, function (px, py) { return !eye(px, py) && !tongue(px, py); });
    k.recolor(tooth2, function (px, py) { return mouth(px, py) && !tongue(px, py); });
    growFang(18, 32, 4, '#ffe090', '#ffffff');
    growFang(26, 32, 5, '#fff6d0', '#ffffff');
    growFang(34, 32, 5, '#ffe090', '#ffffff');
    growFang(42, 33, 4, '#fff6d0', '#ffe090');
    for (y = 29; y <= 40; y++) for (x = 12; x <= 50; x++) {
      c = grid[y][x];
      if (c === '#ffffff' || c === '#fff6d0' || c === '#ffe090' || c === '#e0e8f0') grid[y][x] = y % 2 ? '#ffffff' : '#fff6d0';
    }
    k.disc(36, 7, 3, '#e0b040', eye);
    k.disc(36, 7, 2, '#ffe090', eye);
    k.set(36, 7, '#ffffff');
    k.outline('#ffe090', eye);
  }
  return grid;
}
function evolveFoe(baked, stage, kind) {
  var grid = [], y, x, t;
  for (y = 0; y < baked.H; y++) grid.push(baked.grid[y].slice());
  function solid(px, py) {
    return py >= 0 && py < baked.H && px >= 0 && px < baked.W && grid[py][px];
  }
  function aura(color) {
    var add = [];
    for (y = 0; y < baked.H; y++) for (x = 0; x < baked.W; x++) {
      if (grid[y][x]) continue;
      if (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1)) add.push([x, y]);
    }
    for (var i = 0; i < add.length; i++) grid[add[i][1]][add[i][0]] = color;
  }
  function wall() {
    var W = baked.W, H = baked.H;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (grid[y][x] === '#1a1428' || grid[y][x] === '#08081c') {
        var edges = [-1, 1, 2];
        for (var e = 0; e < edges.length; e++) {
          var nx = x + edges[e];
          if (nx >= 0 && nx < W && grid[y][nx] && grid[y][nx] !== '#1a1428') grid[y][nx] = '#3a3450';
        }
      }
    }
    var mossH = stage >= 2 ? 18 : 12;
    for (y = 0; y < mossH; y++) for (x = 0; x < W; x++) {
      if (grid[y][x] && grid[y][x] !== '#1a1428') grid[y][x] = (y % 2 === 0) ? '#4c8038' : '#2c5020';
    }
    if (stage >= 1) {
      for (y = 30; y < 42; y++) for (x = 0; x < W; x++) {
        if (grid[y][x] && grid[y][x] !== '#1a1428') { grid[y][x] = null; break; }
      }
    }
    if (stage >= 2) {
      for (y = 0; y < 12; y++) for (x = W - 20; x < W; x++) if (grid[y][x]) grid[y][x] = null;
      for (y = 40; y < 58; y++) for (x = W - 1; x >= 0; x--) {
        if (grid[y][x] && grid[y][x] !== '#1a1428') {
          grid[y][x] = null;
          if (x > 0 && grid[y][x - 1]) grid[y][x - 1] = null;
          break;
        }
      }
      for (y = 50; y < H; y++) for (x = 0; x < W; x++) {
        if (grid[y][x] === '#e0e8f0' || grid[y][x] === '#ffffff') grid[y][x] = '#a8b4c8';
        else if (grid[y][x] === '#a8b4c8') grid[y][x] = '#6c7890';
      }
    }
  }
  function bounds() {
    var L = baked.W, R = -1, T = baked.H, B = -1;
    for (y = 0; y < baked.H; y++) for (x = 0; x < baked.W; x++) if (grid[y][x]) {
      if (x < L) L = x; if (x > R) R = x; if (y < T) T = y; if (y > B) B = y;
    }
    return { L: L, R: R, T: T, B: B };
  }
  function scaleInto(scale) {
    var b = bounds();
    var bw = b.R - b.L + 1, bh = b.B - b.T + 1;
    var nw = Math.max(1, Math.round(bw * scale));
    var nh = Math.max(1, Math.round(bh * scale));
    var out = [], ox = Math.round((baked.W - nw) / 2), oy = baked.H - nh;
    for (y = 0; y < baked.H; y++) { out.push([]); for (x = 0; x < baked.W; x++) out[y].push(null); }
    for (y = 0; y < nh; y++) for (x = 0; x < nw; x++) {
      var sx = b.L + Math.min(bw - 1, Math.floor((x + 0.5) / scale));
      var sy = b.T + Math.min(bh - 1, Math.floor((y + 0.5) / scale));
      var dx = ox + x, dy = oy + y;
      if (dx >= 0 && dx < baked.W && dy >= 0 && dy < baked.H) out[dy][dx] = grid[sy][sx];
    }
    grid = out;
  }
  function horn(cx, top, h, lean, wide, color, tip) {
    for (var i = 0; i < h; i++) {
      var yy = top - 1 - i;
      var xx = cx + Math.round(lean * i / Math.max(1, h - 1));
      var w = i < 2 ? wide : (i > h - 3 ? 0 : Math.max(0, wide - 1));
      for (var dx = -w; dx <= w; dx++) {
        var px = xx + dx;
        if (px >= 0 && yy >= 0 && px < baked.W && yy < baked.H) grid[yy][px] = i >= h - 2 ? tip : color;
      }
    }
  }
  function rowEdge(yy, dir) {
    if (yy < 0 || yy >= baked.H) return -1;
    if (dir < 0) { for (x = 0; x < baked.W; x++) if (grid[yy][x]) return x; }
    else { for (x = baked.W - 1; x >= 0; x--) if (grid[yy][x]) return x; }
    return -1;
  }
  function spike(yy, dir, len, color) {
    var edge = rowEdge(yy, dir);
    if (edge < 0) return;
    for (var i = 1; i <= len; i++) {
      var px = edge + dir * i;
      if (px < 0 || px >= baked.W) break;
      grid[yy][px] = color;
      if (i < len - 1 && yy + 1 < baked.H) grid[yy + 1][px] = color;
    }
  }
  if (stage <= 0) return grid;
  if (kind === 'slime') return evolveSlime(baked, stage);
  if (kind === 'goblin') return evolveGoblin(baked, stage);
  if (kind === 'orc') return evolveOrc(baked, stage);
  if (kind === 'dragon') return evolveDragon(baked, stage);
  if (kind === 'wyvern') return evolveWyvern(baked, stage);
  if (kind === 'golem') return evolveGolem(baked, stage);
  if (kind === 'lich') return evolveLich(baked, stage);
  if (kind === 'mimic') return evolveMimic(baked, stage);
  if (kind === 'nurikabe') { wall(); return grid; }
  var needTop = stage === 1 ? 12 : 14;
  var needSide = stage === 1 ? 5 : 6;
  var box = bounds();
  if (box.R >= 0 && (box.T < needTop || Math.min(box.L, baked.W - 1 - box.R) < needSide)) {
    var scaleH = (baked.H - needTop) / (box.B - box.T + 1);
    var scaleW = (baked.W - 2 * needSide) / (box.R - box.L + 1);
    scaleInto(Math.min(0.96, scaleH, scaleW));
  }
  box = bounds();
  if (box.R < 0) return grid;
  var cx = Math.round((box.L + box.R) / 2);
  var shoulder = box.T + Math.round((box.B - box.T) * 0.38);
  if (stage === 1) {
    horn(cx, box.T, 12, 3, 2, '#e05a38', '#ffd0b0');
    spike(shoulder, -1, 5, '#e05a38');
    spike(shoulder, 1, 5, '#e05a38');
    aura('#e05a38');
  } else {
    horn(cx - 5, box.T, 13, -3, 2, '#e0b040', '#fff6d0');
    horn(cx + 5, box.T, 13, 3, 2, '#e0b040', '#fff6d0');
    spike(shoulder, -1, 6, '#e0b040');
    spike(shoulder, 1, 6, '#e0b040');
    spike(shoulder + 6, -1, 5, '#ffe090');
    spike(shoulder + 6, 1, 5, '#ffe090');
    aura('#ffe090');
  }
  return grid;
}
// Front-facing kinds already look toward the party.
var FOE_FRONT = { slime: 1, golem: 1, nurikabe: 1, wisp: 1, phoenix: 1, lich: 1, mimic: 1 };
// Baked goblin art is drawn facing right. The procedural goblin still faces left.
var BAKED_FACE_RIGHT = { goblin: 1 };
// These procedural fallbacks already face right; their baked art faces left.
var DRAWN_FACE_RIGHT = { hydra: 1, kasa: 1, kitsune: 1, chimera: 1, sphinx: 1 };
function flipFoe(spr) {
  var grid = [], y, x, row;
  for (y = 0; y < spr.H; y++) {
    row = [];
    for (x = spr.W - 1; x >= 0; x--) row.push(spr.grid[y][x]);
    grid.push(row);
  }
  return { W: spr.W, H: spr.H, grid: grid };
}
function foeFacesRight(kind, baked) {
  if (FOE_FRONT[kind]) return true;
  if (baked) return !!BAKED_FACE_RIGHT[kind];
  return !!DRAWN_FACE_RIGHT[kind];
}
function foe2(pr) {
  var stage = parseInt((pr && pr.stage) || 0, 10);
  var kind = (pr && pr.kind) || 'goblin';
  var baked = pr && BAKED_FOES[pr.kind];
  openArt(baked);
  var spr = baked
    ? { W: baked.W, H: baked.H, grid: stage > 0 ? evolveFoe(baked, stage, pr.kind) : baked.grid }
    : foeDrawn(pr);
  return foeFacesRight(kind, !!baked) ? spr : flipFoe(spr);
}
if (typeof module !== 'undefined') module.exports = foe2;

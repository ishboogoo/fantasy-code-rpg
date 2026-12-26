// Fantasy Code RPG key art: title screen poster at native 384 x 216.
const { Canvas } = require('./pixlib.cjs');
const hero2 = require('./hero.cjs');
const W = 384, H = 216;
const cv = new Canvas(W, H);
let seed = 4242;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) % 100000) / 100000; };
function tri(A, B, C, fn) {
  const minX = Math.floor(Math.min(A[0], B[0], C[0])), maxX = Math.ceil(Math.max(A[0], B[0], C[0]));
  const minY = Math.floor(Math.min(A[1], B[1], C[1])), maxY = Math.ceil(Math.max(A[1], B[1], C[1]));
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const d1 = (x - B[0]) * (A[1] - B[1]) - (A[0] - B[0]) * (y - B[1]);
    const d2 = (x - C[0]) * (B[1] - C[1]) - (B[0] - C[0]) * (y - C[1]);
    const d3 = (x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1]);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) fn(x, y);
  }
}
const poly = (pts, fn) => { for (let i = 1; i < pts.length - 1; i++) tri(pts[0], pts[i], pts[i + 1], fn); };
const line = (a, b, c, t = 1) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2); for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; for (let k = 0; k < t; k++) cv.set(x + k * 0.5, y + k * 0.5, c); } };

// ---------- Sky: deep twilight night, moon, stars, aurora and pixel clouds ----------
const INK = ['#08081c', '#1a1428', '#3a3450', '#6a6488'];
const NIGHT = ['#0a1148', '#142070', '#2a3c9c', '#6a80e0'];
const STEEL = ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'];
const CODE = ['#0a3a1e', '#1f8a3c', '#7dff9a', '#e8ffe8'];
const EARTH = ['#4a2a18', '#6c4028', '#a07848', '#c8a070'];
const UMBER = ['#6c4428', '#a06840', '#c89068', '#e8b890'];
const FOREST = ['#2c5020', '#4c8038', '#80b060', '#c8e8a0'];
const GOLD = ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'];
const ARCANE = ['#2a1e44', '#5a38a0', '#9a68e0', '#d0a8ff'];
const OCEAN = ['#2458a8', '#4890e0', '#90d0ff', '#d8f0ff'];
cv.gradient(0, 156, [INK[0], NIGHT[0], NIGHT[1], '#1a2878', NIGHT[2], '#243878']);
for (let y = 18; y < 70; y++) for (let x = 80; x < 300; x++) {
  const wave = Math.sin(x * 0.04 + y * 0.08) * 8;
  if (Math.abs(y - 38 - wave) < 5 && cv.dither(x, y, 0.45)) cv.set(x, y, y < 36 ? ARCANE[2] : OCEAN[2]);
}
// Moon with a cool halo and a warm rim on the lower-right
const mx = 58, my = 38, mr = 14;
cv.circle(mx, my, mr + 10, (x, y, d) => {
  if (d > mr && cv.dither(x, y, Math.max(0, 0.55 - (d - mr) / 12))) cv.set(x, y, NIGHT[2]);
});
cv.circle(mx, my, mr, (x, y, d) => {
  const lit = (x - mx) + (y - my) * 0.4;
  let c = d > mr - 1.4 ? STEEL[0] : lit < -4 ? STEEL[3] : lit < 2 ? STEEL[2] : STEEL[1];
  if (d < mr - 3 && ((x + y * 3) % 11 === 0)) c = STEEL[0];
  cv.set(x, y, c);
});
for (let i = 0; i < 90; i++) {
  const x = Math.floor(rnd() * W), y = Math.floor(rnd() * 118);
  if (Math.hypot(x - mx, y - my) < 22) continue;
  cv.set(x, y, rnd() < 0.18 ? STEEL[3] : rnd() < 0.5 ? STEEL[2] : NIGHT[3]);
}
// Soft moon-rays, dithered so they stay pixel-art
for (let y = 0; y < 150; y++) for (let x = 0; x < W; x++) {
  const a = Math.atan2(y - my, x - mx);
  const band = Math.sin(a * 11) > 0.62;
  const d = Math.hypot(x - mx, y - my);
  if (band && d > 22 && cv.dither(x, y, Math.max(0, 0.28 - d / 640))) {
    const cur = cv.get(x, y);
    if (cur === NIGHT[0] || cur === NIGHT[1] || cur === INK[0]) cv.set(x, y, NIGHT[2]);
  }
}
// Soft pixel clouds drifting under the moon
for (const [cx, cy, rw, rh] of [[110, 52, 28, 6], [168, 44, 22, 5], [250, 58, 34, 7], [300, 40, 18, 4]]) {
  for (let y = cy - rh; y <= cy + rh; y++) for (let x = cx - rw; x <= cx + rw; x++) {
    const d = ((x - cx) / rw) ** 2 + ((y - cy) / rh) ** 2;
    if (d < 1 && cv.dither(x, y, 0.7 - d * 0.3)) cv.set(x, y, d < 0.45 ? STEEL[2] : NIGHT[3]);
  }
}

// ---------- Distant mountains: far ridge, nearer ridge, moonlit citadel ----------
function ridge(base, amp, freq, phase, fill, shade, rim) {
  const top = [];
  for (let x = 0; x < W; x++) {
    const t = Math.round(base - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 3.1 + phase) * (amp * 0.35));
    top[x] = t;
    for (let y = t; y < H; y++) {
      const depth = y - t;
      let c = fill;
      if (depth > 8 && cv.dither(x, y, Math.min(0.7, depth / 40))) c = shade;
      if (x > 2 && top[x - 1] > t && depth < 6) c = rim; // top-left key light on the slope
      cv.set(x, y, c);
    }
    cv.set(x, t, rim);
  }
  return top;
}
ridge(128, 10, 0.018, 0.4, NIGHT[0], INK[0], NIGHT[2]);
const ridgeTop = ridge(140, 8, 0.03, 1.1, INK[1], INK[0], STEEL[0]);
for (let x = 0; x < W; x++) {
  const t = ridgeTop[x];
  for (let y = t + 5; y < Math.min(H, t + 28); y += 4) {
    if (cv.dither(x, y, 0.35)) cv.set(x, y, INK[2]);
  }
  if (x % 14 === 0) for (let y = t; y < Math.min(H, t + 32); y++) cv.set(x + Math.round((y - t) * 0.18), y, NIGHT[1]);
}
const cx0 = 332, by = 128;
function keep(x0, y0, x1, y1, lit) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const row = Math.floor((y - y0) / 3), off = row % 2 ? 2 : 0;
    const mortar = (y - y0) % 3 === 2 || ((x - x0 + off) % 5 === 4);
    let c = mortar ? INK[0] : (x < (x0 + x1) / 2 ? INK[2] : INK[1]);
    if (x === x0 || y === y0) c = lit;
    cv.set(x, y, c);
  }
}
keep(cx0 - 22, by - 8, cx0 + 22, by + 12, STEEL[0]);
for (const [tx, tw, th] of [[-20, 5, 22], [-10, 6, 34], [0, 8, 42], [12, 5, 26], [20, 4, 18]]) {
  keep(cx0 + tx, by - th, cx0 + tx + tw, by, STEEL[1]);
  for (let i = 0; i <= tw / 2; i++) cv.rect(cx0 + tx + i, by - th - (tw / 2 - i), cx0 + tx + tw - i, by - th - (tw / 2 - i), INK[1]);
  cv.set(cx0 + tx + 1, by - th - Math.floor(tw / 2), GOLD[2]);
}
for (const [wx, wy] of [[-16, -12], [-8, -24], [-2, -32], [2, -20], [8, -14], [16, -10], [-12, 0], [10, 2], [0, -8]]) {
  cv.set(cx0 + wx, by + wy, GOLD[2]);
  cv.set(cx0 + wx, by + wy + 1, GOLD[1]);
}
cv.set(cx0, by - 46, GOLD[3]);
cv.rect(cx0, by - 44, cx0, by - 38, GOLD[1]);
cv.set(cx0 - 1, by - 42, ARCANE[3]); cv.set(cx0 + 1, by - 42, OCEAN[2]);

// ---------- The Dragon (realistic pass: skeleton, volume, scales, backlit wings) ----------
const DK = '#08081c', RIM = '#e0e8f0', RIM2 = '#6c7890';
const PAL = { deep: '#08081c', dark: '#1a1428', mid: '#2a1e44', base: '#3a3450', lit: '#6a6488', hi: '#a8b4c8',
  belly: '#c8a070', bellyD: '#6c4428', bellyL: '#e8b890' };
const FAR = { deep: '#08081c', dark: '#0a1148', mid: '#1a1428', base: '#2a3c9c', lit: '#3a3450', hi: '#6a6488',
  belly: '#6c4428', bellyD: '#4a2a18', bellyL: '#a07848' };
// Tube along a spine: per-pixel shading from the local cross-section, so the form reads as round.
function tube(pts, radii, P, opt = {}) {
  const segs = []; let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push({ a, b, L, u0: acc, r0: radii[i], r1: radii[i + 1] }); acc += L; }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), R = Math.max(...radii) + 1;
  for (let y = Math.floor(Math.min(...ys) - R); y <= Math.max(...ys) + R; y++) for (let x = Math.floor(Math.min(...xs) - R); x <= Math.max(...xs) + R; x++) {
    let best = null;
    for (const s of segs) {
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
      let t = ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (s.L * s.L); t = Math.max(0, Math.min(1, t));
      const px = s.a[0] + dx * t, py = s.a[1] + dy * t, r = s.r0 + (s.r1 - s.r0) * t, dist = Math.hypot(x - px, y - py);
      if (!best || dist - r < best.k) { let nx = dy / s.L, ny = -dx / s.L; if (ny > 0) { nx = -nx; ny = -ny; } best = { k: dist - r, r, sd: (x - px) * nx + (y - py) * ny, u: s.u0 + t * s.L, uf: (s.u0 + t * s.L) / acc }; }
    }
    if (best.k > 0) continue;
    const s = -best.sd / Math.max(best.r, 0.5), u = best.u, v = best.sd;
    let c;
    if (s < -0.82) c = RIM2;
    else if (s < -0.5) c = cv.dither(x, y, (s + 0.82) / 0.32) ? P.lit : P.hi;
    else if (s < -0.1) c = cv.dither(x, y, (s + 0.5) / 0.4) ? P.base : P.lit;
    else if (s < 0.35) c = cv.dither(x, y, (s + 0.1) / 0.45) ? P.mid : P.base;
    else if (s < 0.75) c = P.mid; else c = P.dark;
    // scales: a diamond lattice that follows the body's own surface
    const m1 = ((Math.round(u + v * 1.2) % 4) + 4) % 4, m2 = ((Math.round(u - v * 1.2) % 4) + 4) % 4;
    if ((m1 === 0 || m2 === 0) && s > -0.82 && s < 0.6) c = c === P.hi ? P.lit : c === P.lit ? P.base : c === P.base ? P.mid : P.dark;
    // ventral scutes: pale banded belly plates
    if (opt.belly && best.uf >= opt.belly[0] && best.uf <= opt.belly[1] && s > 0.3) c = (Math.round(u) % 3 === 0) ? P.bellyD : (s > 0.7 ? P.bellyD : (s < 0.45 ? P.bellyL : P.belly));
    if (s > 0.9) c = opt.underglow ? RIM2 : P.deep;
    cv.set(x, y, c);
  }
  return { segs, acc };
}
function claws(x, y, dir, P) { for (let k = 0; k < 3; k++) { const cx = x + dir * k * 2, cy = y + k; cv.set(cx, cy, '#a8b4c8'); cv.set(cx + dir, cy + 1, '#6a6488'); cv.set(cx + dir * 2, cy + 1, '#3a3450'); } }
// Wing: arm (shoulder > elbow > wrist), fingers fanning from the wrist, membrane backlit by the code-glow sky.
function wing(sh, el, wr, tips, flank, dim) {
  const memA = dim ? '#08081c' : '#0a1148', memB = dim ? '#1a1428' : '#142070', memC = dim ? '#2a3c9c' : '#2a1e44';
  const fill = (A, B, C) => tri(A, B, C, (x, y) => { const g = Math.min(1, Math.hypot(x - wr[0], y - wr[1]) / 70); cv.set(x, y, cv.dither(x, y, g * 0.6) ? (cv.dither(x + 1, y, g * 0.35) ? memC : memB) : memA); });
  const all = tips.concat([flank]);
  for (let i = 0; i < all.length - 1; i++) {
    const a = all[i], b = all[i + 1], mid = [(a[0] + b[0]) / 2 * 0.74 + wr[0] * 0.26, (a[1] + b[1]) / 2 * 0.74 + wr[1] * 0.26];
    fill(wr, a, mid); fill(wr, mid, b); line(a, mid, dim ? RIM2 : RIM); line(mid, b, dim ? RIM2 : RIM);
  }
  fill(wr, flank, sh); fill(el, wr, sh);
  // arm bones with a lit leading edge
  tube([sh, el, wr], [4, 3, 2], dim ? FAR : PAL);
  tips.forEach((tp, i) => { line(wr, tp, dim ? '#08081c' : '#1a1428', i === 0 ? 2 : 1); line([wr[0], wr[1] - 1], [tp[0], tp[1] - 1], dim ? '#2a3c9c' : '#6a6488'); cv.set(tp[0], tp[1], '#a8b4c8'); });
  // wrist talon
  cv.set(wr[0], wr[1] - 2, '#a8b4c8'); cv.set(wr[0] - 1, wr[1] - 3, '#e0e8f0');
}
// far wing (behind body), then far legs
wing([280, 100], [304, 66], [330, 34], [[346, 6], [370, 26], [382, 58], [378, 92]], [334, 114], true);
tube([[320, 124], [330, 140], [322, 150], [328, 155]], [7, 5, 3, 2], FAR); claws(330, 155, 1, FAR);
tube([[272, 118], [278, 133], [272, 142]], [5, 3, 2], FAR); claws(270, 143, -1, FAR);
// body, neck and tail as one continuous spine
const SPINE = [[244, 88], [248, 96], [254, 105], [266, 113], [290, 119], [314, 121], [334, 127], [350, 137], [364, 135], [374, 123], [380, 110]];
const RAD = [6, 7, 9, 13, 15, 14, 10, 7, 5, 3, 1];
tube(SPINE, RAD, PAL, { belly: [0, 0.42], underglow: true });
// dorsal spines along the ridge, largest over the shoulders
{ let acc = 0; const segs = []; for (let i = 0; i < SPINE.length - 1; i++) { const a = SPINE[i], b = SPINE[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push({ a, b, L, u0: acc, r0: RAD[i], r1: RAD[i + 1] }); acc += L; }
  for (let u = 4; u < acc - 6; u += 6) {
    const s = segs.find(q => u >= q.u0 && u < q.u0 + q.L), t = (u - s.u0) / s.L, dx = (s.b[0] - s.a[0]) / s.L, dy = (s.b[1] - s.a[1]) / s.L;
    let nx = dy, ny = -dx; if (ny > 0) { nx = -nx; ny = -ny; }
    const r = s.r0 + (s.r1 - s.r0) * t, bx = s.a[0] + dx * u - dx * s.u0 + 0 + (s.a[0] - s.a[0]), px = s.a[0] + (s.b[0] - s.a[0]) * t, py = s.a[1] + (s.b[1] - s.a[1]) * t;
    const h = 2 + r * 0.35, ox = px + nx * (r - 1), oy = py + ny * (r - 1);
    tri([ox - dx * 2.5, oy - dy * 2.5], [ox + dx * 2.5, oy + dy * 2.5], [ox + nx * h + dx * h * 0.6, oy + ny * h + dy * h * 0.6], (x, y) => cv.set(x, y, PAL.lit));
    cv.set(Math.round(ox + nx * h + dx * h * 0.6), Math.round(oy + ny * h + dy * h * 0.6), RIM);
  }
}
// near wing, raised behind the head
wing([262, 102], [242, 64], [214, 32], [[196, 6], [168, 16], [150, 42], [148, 74]], [238, 110], false);
// near legs: hind leg tucked under, foreleg reaching
tube([[306, 120], [298, 140], [308, 150], [302, 156]], [10, 5, 3, 2], PAL, { underglow: true }); claws(300, 156, -1, PAL);
tube([[258, 114], [250, 130], [242, 139]], [6, 4, 2.5], PAL, { underglow: true }); claws(240, 139, -1, PAL);
// head: long wedge skull, heavy brow, open jaws toward the party (drawn at 1.4x around the skull base)
const HK = 1.4, T = (x, y) => [250 + (x - 250) * HK, 86 + (y - 88) * HK - 2], TP = pts => pts.map(p => T(p[0], p[1]));
const headMask = new Set(), hset = (x, y) => headMask.add(Math.round(x) + ',' + Math.round(y));
const upper = TP([[252, 80], [242, 75], [233, 76], [226, 80], [214, 83], [207, 86], [205, 90], [212, 91], [226, 92], [240, 93], [252, 90]]);
const lower = TP([[242, 93], [226, 97], [212, 102], [209, 105], [218, 107], [234, 103], [248, 97]]);
poly(upper, hset); poly(lower, hset);
const mouth = TP([[240, 93], [226, 92], [210, 91], [211, 101], [226, 97]]);
const [jx, jy] = T(240, 93), [bx0, by0] = T(240, 80);
for (const k of headMask) { const [x, y] = k.split(',').map(Number);
  const up = !headMask.has(x + ',' + (y - 1)), dn = !headMask.has(x + ',' + (y + 1)), jaw = y > jy + (jx - x) * 0.3 - 1;
  let c = jaw ? PAL.mid : (y < by0 + 3 ? PAL.lit : PAL.base);
  if (!jaw && y < by0) c = PAL.hi;
  const m1 = ((x + y * 2) % 5 + 5) % 5, m2 = ((x - y * 2) % 5 + 5) % 5;
  if ((m1 === 0 || m2 === 0) && !up) c = jaw ? PAL.dark : (c === PAL.hi ? PAL.lit : PAL.mid);
  if (up) c = RIM; else if (dn) c = jaw ? RIM2 : PAL.dark;
  cv.set(x, y, c);
}
const [mx0] = T(208, 0);
poly(mouth, (x, y) => cv.set(x, y, cv.dither(x, y, (x - mx0) / 44) ? '#3a0a10' : '#ff9a70'));
for (let x = 212; x <= 236; x += 2.5) { const [tx, ty] = T(x, 92); cv.set(tx, ty, '#fff6d0'); cv.set(tx, ty + 1, '#e0e8f0'); cv.set(tx, ty + 2, '#a8b4c8'); }
for (let i = 0; i < 7; i++) { const [tx, ty] = T(214 + i * 3.6, 101 - i * 1.0); cv.set(tx, ty, '#fff6d0'); cv.set(tx, ty - 1, '#e0e8f0'); }
// brow ridge, slit-pupil eye, nostril, cheek frills
line(T(224, 79), T(238, 76), PAL.hi, 2); line(T(225, 80.5), T(238, 77.5), PAL.deep);
{ const [ex, ey] = T(228, 81.5); cv.rect(ex, ey, ex + 5, ey + 1, '#ffe090'); cv.set(ex + 3, ey - 1, '#ffe090'); cv.set(ex + 2, ey, '#04100a'); cv.set(ex + 2, ey + 1, '#04100a'); cv.set(ex + 1, ey, '#fff6d0'); cv.set(ex + 5, ey + 1, '#e0b040'); }
{ const [nx, ny] = T(209, 87); cv.set(nx, ny, PAL.deep); cv.set(nx + 1, ny, PAL.deep); cv.set(nx + 1, ny - 1, PAL.hi); }
tri(T(248, 92), T(264, 99), T(252, 96), (x, y) => cv.set(x, y, PAL.lit)); tri(T(250, 88), T(266, 90), T(252, 92), (x, y) => cv.set(x, y, PAL.base));
for (let i = 0; i < 4; i++) { const [sx, sy] = T(214 + i * 6, 106 - i * 1); tri([sx, sy], [sx + 3, sy], [sx + 1, sy + 3], (x, y) => cv.set(x, y, PAL.lit)); }
// horns: ridged, curving back and up
function horn(x0, y0, cx, cy, x1, y1, w) { for (let t = 0; t <= 1; t += 0.015) { const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1, r = w * (1 - t) + 0.5;
  for (let oy = -r; oy <= r; oy++) cv.set(x, y + oy, oy < -r * 0.3 ? '#e0e8f0' : oy > r * 0.3 ? '#3a3450' : (Math.round(t * 40) % 3 === 0 ? '#6a6488' : '#a8b4c8')); } }
horn(...T(246, 80), ...T(258, 70), ...T(276, 60), 3.4); horn(...T(244, 84), ...T(258, 82), ...T(274, 76), 2.2);
// fire breath roaring toward the party, meeting the mage's bolt
for (let i = 0; i < 46; i++) {
  const t = i / 46, x = 196 - i * 1.8, y = 100 + i * 0.18 + Math.sin(i * 0.9) * 1.5;
  const r = 2 + t * 6;
  for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
    if (ox * ox + oy * oy > r * r) continue;
    const d = Math.hypot(ox, oy) / r;
    if (!cv.dither(Math.round(x + ox), Math.round(y + oy), 1.1 - d * 0.5)) continue;
    cv.set(x + ox, y + oy, d < 0.35 ? '#fff6d0' : d < 0.65 ? '#ffe090' : '#ff9a70');
  }
}
// clash flare where fire meets magic
for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, rr = k % 2 ? 7 : 12; line([112, 104], [112 + Math.cos(a) * rr, 104 + Math.sin(a) * rr], k % 2 ? '#d0a8ff' : '#ffffff'); }
cv.rect(110, 102, 114, 106, '#ffffff');
// ---------- Foreground crag with the party: warm earth, cool stone, moss ----------
const crag = [[0, 160], [30, 150], [70, 146], [120, 148], [168, 154], [214, 168], [240, 216], [0, 216]];
poly(crag, (x, y) => {
  const topLine = 156 + (x > 150 ? (x - 150) * 0.28 : 0) + Math.round(Math.sin(x * 0.21) * 1.4);
  const top = y < topLine + 3;
  const bp = y + Math.round(2 * Math.sin(x * 0.13) + Math.sin(x * 0.37));
  const band = Math.floor(bp / 6), inb = ((bp % 6) + 6) % 6;
  let c;
  if (top) {
    c = cv.dither(x, y, 0.35) ? FOREST[2] : FOREST[1];
    if (y < topLine) c = FOREST[3];
  } else {
    const warm = x < 90 + (y - 150) * 0.4;
    c = band % 2 ? (warm ? EARTH[2] : INK[2]) : (warm ? UMBER[1] : STEEL[0]);
    if (inb === 0) c = warm ? EARTH[0] : INK[0];
    if (inb === 1) c = x < 130 ? (warm ? UMBER[3] : STEEL[1]) : STEEL[0];
    if ((x * 3 + y * 5) % 17 === 0) c = warm ? EARTH[1] : INK[1];
    if (y > 196) c = cv.dither(x, y, (y - 196) / 20) ? INK[0] : c;
  }
  cv.set(x, y, c);
});
// Top-left key light along the mossy lip, cool shadow on the drop
for (let x = 0; x < 214; x++) {
  for (let y = 140; y < 200; y++) {
    const c = cv.get(x, y);
    if (c === FOREST[1] || c === FOREST[2] || c === FOREST[3]) {
      cv.set(x, y, FOREST[3]);
      if (cv.get(x, y + 1) && cv.get(x, y + 1) !== FOREST[3]) cv.set(x, y + 1, FOREST[2]);
      break;
    }
  }
}
for (let x = 168; x < 230; x++) {
  for (let y = 150; y < 216; y++) {
    if (cv.get(x, y) && !cv.get(x + 1, y)) { cv.set(x, y, INK[0]); break; }
  }
}

const party = [
  { job: 'mage', tier: 2, seed: 'mira', race: 'elf', build: 'feminine', adapter: 'anthropic-api', pose: 'attack', x: 6, gy: 150 },
  { job: 'cleric', tier: 2, seed: 'cass', race: 'fae', build: 'feminine', adapter: 'gemini-cli', pose: 'idle', x: 40, gy: 147 },
  { job: 'thief', tier: 2, seed: 'rook', race: 'beastkin', build: 'masculine', adapter: 'codex', pose: 'attack', x: 120, gy: 150 },
  { job: 'fighter', tier: 3, seed: 'aria', race: 'human', build: 'feminine', adapter: 'claude-code', pose: 'victory', x: 78, gy: 146 },
];
for (const p of party) {
  const { grid } = hero2(p);
  cv.stamp(grid, p.x, p.gy - grid.length + 2);
}
// magic bolt from the mage toward the dragon
for (let i = 0; i < 31; i++) { const x = 44 + i * 2.2, y = 112 - i * 0.27 + Math.sin(i * 0.8) * 1.5; cv.set(x, y, i % 3 ? '#d0a8ff' : '#ffffff'); if (i % 4 === 0) cv.set(x, y + 1, '#9a68e0'); }

// Ancient stones, a guild banner, and torchlight on the promontory
cv.rect(18, 138, 22, 150, STEEL[0]); cv.rect(16, 136, 24, 138, STEEL[1]);
cv.rect(150, 142, 154, 156, INK[2]); cv.rect(148, 140, 156, 142, STEEL[0]);
cv.rect(158, 128, 159, 150, EARTH[1]);
for (let fy = 0; fy < 10; fy++) cv.rect(160, 128 + fy, 168 - Math.floor(fy / 2), 128 + fy, fy < 3 ? GOLD[2] : '#9a2a20');
cv.rect(8, 132, 10, 148, STEEL[0]); cv.set(9, 130, GOLD[3]); cv.set(9, 131, '#ff9a70');
for (let i = 0; i < 70; i++) {
  const x = Math.floor(rnd() * W), y = 50 + Math.floor(rnd() * 140);
  if (rnd() < 0.45) { cv.set(x, y, GOLD[2]); }
  else if (rnd() < 0.7) { cv.set(x, y, STEEL[3]); }
  else { cv.set(x, y, ARCANE[3]); }
}

// ---------- Rendered title: emblem + sword behind, beveled gold wordmark, ribbon ----------
const GLYPHS = {
  G: ['.XXX.', 'X...X', 'X....', 'X.XXX', 'X...X', 'X...X', '.XXX.'], U: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  I: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', 'XXXXX'], L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  D: ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'], M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'], R: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X.X..', 'X..X.', 'X...X'],
  K: ['X...X', 'X..X.', 'X.X..', 'XX...', 'X.X..', 'X..X.', 'X...X'],
};
const SMALL = {
  E: ['XXX', 'X..', 'XX.', 'X..', 'XXX'], A: ['.X.', 'X.X', 'XXX', 'X.X', 'X.X'], R: ['XX.', 'X.X', 'XX.', 'X.X', 'X.X'], N: ['X.X', 'XXX', 'XXX', 'X.X', 'X.X'],
  T: ['XXX', '.X.', '.X.', '.X.', '.X.'], H: ['X.X', 'X.X', 'XXX', 'X.X', 'X.X'], I: ['XXX', '.X.', '.X.', '.X.', 'XXX'], U: ['X.X', 'X.X', 'X.X', 'X.X', 'XXX'],
  S: ['.XX', 'X..', '.X.', '..X', 'XX.'], O: ['.X.', 'X.X', 'X.X', 'X.X', '.X.'], Q: ['.X.', 'X.X', 'X.X', 'XX.', '.XX'], ' ': ['...', '...', '...', '...', '...'],
  ',': ['...', '...', '...', '.X.', 'X..'], '.': ['...', '...', '...', '...', '.X.'],
};
Object.assign(GLYPHS, {
  F: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'X....'], N: ['X...X', 'XX..X', 'X.X.X', 'X.X.X', 'X..XX', 'X...X', 'X...X'],
  T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'], S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
  Y: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'], C: ['.XXX.', 'X...X', 'X....', 'X....', 'X....', 'X...X', '.XXX.'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'], E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  R: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X.X..', 'X..X.', 'X...X'].map((r, i) => i === 4 ? 'X..X.' : i === 5 ? 'X...X' : i === 6 ? 'X...X' : r), P: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X....', 'X....', 'X....'], ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
});
function drawWord(word, PX, wy, palette) {
  const cells = []; let cx = 0;
  for (const ch of word) { const g = GLYPHS[ch]; for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r][c] === 'X') for (let dy = 0; dy < PX; dy++) for (let dx = 0; dx < PX + 1; dx++) cells.push([cx + c * PX + dx, r * PX + dy]); cx += ch === ' ' ? 3 * PX : 5 * PX + 1 + 3; }
  const ww = cx - 3, wh = 7 * PX, wx = Math.round((W - ww) / 2);
  const has = new Set(cells.map(([x, y]) => x + ',' + y));
  for (const [x, y] of cells) { cv.set(wx + x + 3, wy + y + 3, '#2a1e44'); cv.set(wx + x + 2, wy + y + 2, '#5a38a0'); }
  for (const [x, y] of cells) {
    const t = y / (wh - 1);
    let c = t < 0.2 ? palette[3] : t < 0.48 ? palette[2] : t < 0.55 ? palette[3] : t < 0.8 ? palette[1] : palette[0];
    if (!has.has((x - 1) + ',' + y) || !has.has(x + ',' + (y - 1))) c = '#ffffff';
    if (!has.has((x + 1) + ',' + y) && t > 0.4) c = palette[0];
    cv.set(wx + x, wy + y, c);
  }
  for (let y = wy - 1; y <= wy + wh + 4; y++) for (let x = wx - 1; x <= wx + ww + 4; x++) {
    if (has.has((x - wx) + ',' + (y - wy))) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => has.has((x - wx + dx) + ',' + (y - wy + dy)))) cv.set(x, y, '#08081c');
  }
  return { wx, ww, wh };
}
// Ornate crest: heraldic wings, crystal, and a sword behind the title
for (let y = 0; y <= 34; y++) { cv.set(191, y, y < 4 ? '#ffffff' : '#e0e8f0'); cv.set(192, y, '#a8b4c8'); cv.set(193, y, '#6c7890'); }
for (let x = 184; x <= 200; x++) { cv.set(x, 35, '#e0b040'); cv.set(x, 36, '#9a7018'); }
for (let i = 0; i < 18; i++) {
  cv.set(168 - i, 18 + Math.floor(i / 3), GOLD[2]); cv.set(168 - i, 19 + Math.floor(i / 3), GOLD[1]);
  cv.set(216 + i, 18 + Math.floor(i / 3), GOLD[2]); cv.set(216 + i, 19 + Math.floor(i / 3), GOLD[1]);
}
cv.rect(188, 8, 196, 14, ARCANE[2]); cv.set(192, 7, GOLD[3]); cv.set(192, 11, OCEAN[3]);
cv.rect(176, 56, 208, 58, GOLD[1]); cv.set(192, 57, GOLD[3]);
const GOLD4 = ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'];
const SILVER4 = ['#2458a8', '#90d0ff', '#e0e8f0', '#ffffff'];
const L1 = drawWord('FANTASY CODE', 3, 12, GOLD4);
const L2 = drawWord('RPG', 4, 40, SILVER4);
const wx = L1.wx, ww = L1.ww, wy = 12, wh = 7 * 4 + 28;
// sparkles on the title
for (const [sx, sy] of [[wx + 4, wy + 2], [wx + ww - 6, wy + 18], [L2.wx + L2.ww + 6, 44]]) { cv.set(sx, sy, '#ffffff'); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cv.set(sx + dx, sy + dy, '#ffe090'); cv.set(sx + 2, sy, '#e0b040'); cv.set(sx - 2, sy, '#e0b040'); cv.set(sx, sy + 2, '#e0b040'); cv.set(sx, sy - 2, '#e0b040'); }

cv.png(process.argv[2] || 'cover.png');
cv.scaled(3).png(process.argv[3] || 'cover@3x.png');
console.log('ok');

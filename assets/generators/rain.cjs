// Transparent starlight overlay at native 384 x 216.
const { Canvas } = require('./pixlib.cjs');
const W = 384, H = 216, cv = new Canvas(W, H);
let seed = 777; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) % 100000) / 100000; };
for (let i = 0; i < 90; i++) {
  const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H);
  const gold = rnd() < 0.35;
  cv.set(x, y, gold ? (rnd() < 0.5 ? '#f2c96b' : '#c8a45c') : (rnd() < 0.5 ? '#e8dcc4' : '#a8b8d8'));
  if (rnd() < 0.2) cv.set(x + 1, y, '#fff6d0');
}
cv.png(process.argv[2], '#000000', true);

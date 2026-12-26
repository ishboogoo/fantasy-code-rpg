// Opening vista: the handcrafted 640×360 mythical title painting, with live
// star sparkles, phoenix embers, rising crystal motes, and a soft sea shimmer.
(function () {
  var W = 640, H = 360;
  var P = {
    steel: ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'],
    gold: ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'],
    ocean: ['#2458a8', '#4890e0', '#90d0ff', '#d8f0ff'],
    arcane: ['#2a1e44', '#5a38a0', '#9a68e0', '#d0a8ff'],
    ember: ['#9a2a20', '#e05a38', '#ff9a70', '#ffd0b0'],
  };
  var vista = new Image();
  vista.src = '/scenes/title-vista.webp';

  function paint(ctx, t) {
    t = t || 0;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    if (vista.complete && vista.naturalWidth) ctx.drawImage(vista, 0, 0, W, H);
    else { ctx.fillStyle = '#0a1148'; ctx.fillRect(0, 0, W, H); }

    var stars = [[22, 12], [58, 26], [88, 9], [124, 20], [168, 7], [214, 16], [268, 11], [312, 22], [356, 8], [402, 18], [448, 10], [492, 24], [536, 13], [586, 28], [618, 15], [40, 42], [102, 36], [198, 40], [430, 38], [574, 46], [76, 54], [610, 52]];
    stars.forEach(function (s, i) {
      var tw = ((t / 7 + i * 3) | 0) % 8;
      if (tw > 2) return;
      ctx.fillStyle = tw === 0 ? P.steel[3] : P.gold[2];
      ctx.fillRect(s[0], s[1], 1, 1);
      if (tw === 0) {
        ctx.fillStyle = P.steel[2];
        ctx.fillRect(s[0] - 1, s[1], 1, 1);
        ctx.fillRect(s[0] + 1, s[1], 1, 1);
        ctx.fillRect(s[0], s[1] - 1, 1, 1);
      }
    });

    for (var e = 0; e < 14; e++) {
      var ex = 148 + ((e * 11 + ((t * (0.18 + (e % 3) * 0.05)) | 0)) % 92);
      var ey = 168 - ((t * (0.38 + (e % 4) * 0.07) + e * 13) % 78);
      ctx.fillStyle = e % 3 ? P.ember[2] : P.gold[2];
      ctx.fillRect(ex, ey, 1, 1);
      if (e % 4 === 0) { ctx.fillStyle = P.ember[3]; ctx.fillRect(ex, ey - 1, 1, 1); }
    }

    for (var i = 0; i < 22; i++) {
      var x = 268 + ((i * 13 + ((t * (0.12 + (i % 3) * 0.03)) | 0)) % 108);
      var y = 214 - ((t * (0.42 + (i % 3) * 0.08) + i * 17) % 150);
      ctx.fillStyle = i % 3 ? P.gold[2] : P.arcane[3];
      ctx.fillRect(x, y, 1, 1);
      if (i % 5 === 0) { ctx.fillStyle = P.gold[3]; ctx.fillRect(x, y - 1, 1, 1); }
    }

    for (var y2 = 248; y2 < 338; y2 += 3) {
      for (var x2 = 176; x2 < 468; x2 += 4) {
        if (((x2 + y2 + ((t / 4) | 0)) % 17) !== 0) continue;
        ctx.fillStyle = ((x2 + t) % 9) ? P.ocean[2] : P.gold[2];
        ctx.fillRect(x2, y2, 1, 1);
      }
    }
  }

  window.Title = { W: W, H: H, paint: paint, image: vista };
})();

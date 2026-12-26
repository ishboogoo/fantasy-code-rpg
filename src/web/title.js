// Opening vista: the handcrafted 640×360 title painting, with live star sparkles,
// rising crystal motes, and a soft sea shimmer layered on top.
(function () {
  var W = 640, H = 360;
  var P = {
    steel: ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'],
    gold: ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'],
    ocean: ['#2458a8', '#4890e0', '#90d0ff', '#d8f0ff'],
    arcane: ['#2a1e44', '#5a38a0', '#9a68e0', '#d0a8ff'],
  };
  var vista = new Image();
  vista.src = '/scenes/title-vista.png';

  function paint(ctx, t) {
    t = t || 0;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    if (vista.complete && vista.naturalWidth) ctx.drawImage(vista, 0, 0, W, H);
    else { ctx.fillStyle = '#0a1148'; ctx.fillRect(0, 0, W, H); }

    var stars = [[18, 14], [46, 28], [72, 10], [110, 22], [148, 8], [190, 18], [240, 12], [280, 26], [330, 9], [370, 20], [410, 7], [455, 16], [500, 11], [548, 24], [590, 13], [622, 30], [36, 48], [96, 40], [210, 44], [520, 42], [600, 50]];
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

    for (var i = 0; i < 26; i++) {
      var x = (i * 47 + ((t * (0.25 + (i % 4) * 0.04)) | 0)) % W;
      var y = 330 - ((t * (0.45 + (i % 3) * 0.08) + i * 19) % 250);
      ctx.fillStyle = i % 3 ? P.gold[2] : P.arcane[3];
      ctx.fillRect(x, y, 1, 1);
      if (i % 5 === 0) { ctx.fillStyle = P.gold[3]; ctx.fillRect(x, y - 1, 1, 1); }
    }

    for (var y2 = 250; y2 < 340; y2 += 3) {
      for (var x2 = 180; x2 < 470; x2 += 4) {
        if (((x2 + y2 + ((t / 4) | 0)) % 17) !== 0) continue;
        ctx.fillStyle = ((x2 + t) % 9) ? P.ocean[2] : P.gold[2];
        ctx.fillRect(x2, y2, 1, 1);
      }
    }
  }

  window.Title = { W: W, H: H, paint: paint, image: vista };
})();

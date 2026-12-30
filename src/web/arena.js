// Moonwatch causeway. The yard and the field look out over the same valley.
// Only decorative pixels live here. No battle command or result comes from a timer.
(function () {
  var ivory = '#fff6d0', gold = '#ffe090', ice = '#90d0ff';
  var round = Math.round, sin = Math.sin;
  function rect(c, x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(round(x), round(y), round(w), round(h));
  }
  function glow(c, x, y, r, color) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
    rect(c, x - r, y - r, 2 * r, 2 * r, g);
  }
  function fallback(c, w, h, floor) {
    var sky = c.createLinearGradient(0, 0, 0, floor);
    sky.addColorStop(0, '#0a1148'); sky.addColorStop(.7, '#5a38a0'); sky.addColorStop(1, '#ff9a70');
    rect(c, 0, 0, w, h, sky);
    for (var i = 0; i < w / 3; i++) rect(c, (i * 59) % w, (i * 31) % floor, 1, 1, ivory);
    for (var x = 0; x < w; x++) {
      var y = floor * (.79 + .12 * sin(x * .033) + .04 * sin(x * .32));
      rect(c, x, y, 1, floor, '#1a1428');
    }
    rect(c, 0, floor, w, h - floor, '#3a3450');
    for (var r = floor; r < h; r += 5) {
      rect(c, 0, r, w, 1, '#1a1428');
      for (var a = r * 3 % 20; a < w; a += 20) rect(c, a, r + 1, 17, 1, '#6a6488');
    }
  }

  // The original pose artwork and hit boxes stay intact. Stagger the breathing
  // and hovering cycles. An attack gathers weight, vaults, then lands.
  function poseActor(a) {
    if (a.node.dataset.species) return false; // Own pose clock and foot anchor.
    if (!a.node.isConnected) return false;
    var t = (performance.now() - a.at) * .001, phase = t * 3 + a.phase;
    var x = 0, y = 0;
    if (a.pose === 'attack') {
      var step = Math.min(1, t / a.duration);
      x = 4 * sin(step * Math.PI * 2 + .8) - 3;
      y = 3 * sin(step * Math.PI * 3) - 6 * sin(step * Math.PI);
    } else if (a.pose === 'victory') y = -10 * Math.max(0, sin(t * 9)) * Math.max(0, 1 - t / 2);
    else if (a.pose === 'flying') { x = sin(phase * .75) * 3; y = -4 + 4 * sin(phase); }
    else { x = sin(phase) * (a.pose === 'foe' ? 2 : 1); y = -Math.max(0, sin(phase + .7)) * 1.8; }
    a.node.style.translate = round(x) + 'px ' + round(y) + 'px';
    return true;
  }
  function trace(c, fx, h) {
    var u = (performance.now() - fx.at) / fx.duration;
    if (u >= 1) return false;
    var p = fx.from, q = fx.to;
    if (u < .65 && p.x !== q.x) {
      for (var j = 0; j < 16; j++) {
        var v = Math.min(1, u * 2.4 - j * .016);
        if (v < 0) break;
        var x = p.x + (q.x - p.x) * v, y = p.y + (q.y - p.y) * v - sin(v * Math.PI) * h * .18;
        if (!j) glow(c, x, y, 12, fx.color + 'cf');
        rect(c, x, y, 3, j > 8 ? 1 : 2, j > 3 ? fx.color : ivory);
      }
    }
    var progress = p.x === q.x ? u : (u - .4) / .6;
    if (progress < 0) return true;
    glow(c, q.x, q.y, 22 - progress * 20, fx.color + 'd0');
    for (var i = 0; i < 12; i++) {
      var r = (10 + i % 4 * 5) * Math.sqrt(progress);
      rect(c, q.x + r * sin(2.4 * i), q.y + r * Math.cos(2.4 * i) - progress * 6, 1, progress < .6 ? 3 : 1, fx.color);
    }
    return true;
  }
  G.arena = function (canvas, level) {
    var vista = G.artImage('arena'), w = canvas.width, h = canvas.height;
    var floor = round(h * level), actors = [], effects = [], zoom = 1, done = false;
    // Retain the painting's fine edges. Effects are on the native pixel grid.
    canvas.width *= 2; canvas.height *= 2;
    function stage(sprite, pose, index, ms) {
      sprite.style.background = 'radial-gradient(ellipse 42% 6% at 50% 95%,#08081cba 15%,transparent 100%)';
      sprite.style.filter = 'drop-shadow(0 -1px 0 #ffdeac94) drop-shadow(2px 4px 2px #08081c69)';
      if (!G.reduceMotion()) actors.push({ node: sprite, pose: pose, phase: (index || 0) * 1.8, duration: (ms || 520) / 1000, at: performance.now() });
      return sprite;
    }
    // Project the actual combatants into the canvas so a spark still finds
    // its target after reinforcements or a camera change.
    function strike(source, target, move, duration) {
      if (done || !source || !target || G.reduceMotion()) return;
      var frame = canvas.getBoundingClientRect();
      if (!frame.width || !frame.height) return;
      function locate(node) {
        var box = node.getBoundingClientRect();
        return { x: (box.left + box.width * .5 - frame.left) * w / frame.width,
          y: (box.top + box.height * .55 - frame.top) * h / frame.height };
      }
      effects.push({ from: locate(source), to: locate(target), at: performance.now(), duration: duration || 560,
        color: move === 'heal' ? '#7dff9a' : move === 'SCAN' || move === 'SCRY' ? ice :
          move === 'CAST' || move === 'SUMMON' || move === 'INVOKE' ? '#d0a8ff' : gold });
      if (effects.length > 5) effects.shift();
    }
    function frame(c, t) {
      c.save();
      c.scale(2, 2);
      // Keep the moon, distant citadel and the paving in every aspect ratio.
      // The panorama compresses the valley between the skyline and the floor.
      var crop = Math.max(0, zoom - .65) * .04, span = 1 - 2 * crop;
      var sky = round(floor * .42), end = Math.min(h, floor * 2);
      if (vista.naturalWidth) {
        var sw = vista.naturalWidth, sh = vista.naturalHeight;
        function band(start, stop, y, bottom) {
          c.drawImage(vista, sw * crop, sh * start, sw * span, sh * (stop - start), 0, y, w, bottom - y);
        }
        // Condense the empty sky on either side of the moon separately
        // so the disc stays round even in a very wide battle window.
        var moon = w * (.292 - crop) / span, radius = (.05 * sw) * sky / (.18 * sh);
        function strip(x0, x1, left, right) {
          c.drawImage(vista, x0 * sw, 0, (x1 - x0) * sw, .18 * sh, left, 0, right - left, sky);
        }
        var west = round((.18 - crop) * w / span), east = round((.42 - crop) * w / span);
        strip(crop, .18, 0, west);
        strip(.18, .242, west, round(moon - radius));
        strip(.242, .342, round(moon - radius), round(moon + radius));
        strip(.342, .42, round(moon + radius), east);
        strip(.42, 1 - crop, east, w);
        band(.18, .54, sky, floor);
        band(.54, 1, floor, end);
        if (end < h) {
          var shade = c.createLinearGradient(0, end - 22, 0, end);
          shade.addColorStop(0, '#1a142800'); shade.addColorStop(1, '#1a1428');
          rect(c, 0, end - 22, w, h, shade);
        }
      } else fallback(c, w, h, floor);
      var fire = sky + (floor - sky) * .48;
      var left = (.058 - crop) * w / span, right = (.955 - crop) * w / span;
      glow(c, left, fire, w * .058, sin(t * 7) > 0 ? '#ff903a48' : '#ff903a33');
      glow(c, right, fire, w * .058, sin(t * 9) > 0 ? '#ff903a48' : '#ff903a33');
      // Sparks carried up from the two fire bowls; sparse cool motes above.
      for (var i = 0; i < w / 9; i++) {
        var f = (t * (7 + i % 6) + i * 13) % floor;
        var edge = i % 2 ? left : right, x = edge + sin(i * 40) * 4 + f * .19 + 2 * sin(i + t * 3);
        c.globalAlpha = .55 + sin(i * 4 + t * 3) * .38;
        rect(c, x, fire - f, 1, 1, f < 14 ? gold : '#ff9a70');
        if (i % 3 === 0) rect(c, (i * 73) % w + sin(t + i) * 3, f * .67, 1, 1, ice);
      }
      c.globalAlpha = 1;
      if (!G.reduceMotion()) {
        actors = actors.filter(poseActor);
        effects = effects.filter(function (fx) { return trace(c, fx, h); });
      }
      c.restore();
    }
    var redraw = G.animateArt(canvas, frame, 24);
    if (!vista.complete) vista.addEventListener('load', redraw, { once: true });
    G.cleanup(function () {
      done = true; vista.removeEventListener('load', redraw);
      actors = []; effects = [];
    });
    return { actor: stage, strike: strike, zoom: function (z) { zoom = z; redraw(); } };
  };
}());

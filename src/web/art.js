// A room has one clock, however many paintings it contains. Time here never
// drives turns, costs or gameplay. Pausing a tab must not advance the scene.
(function () {
  var images = new Map(), tracks = new Map();
  var request = 0, previous = 0, active = false;
  G.artImage = function (name) {
    if (!images.has(name)) {
      var image = new Image();
      // An unassigned Image is complete with zero natural width. Every
      // painter already understands that state, and no request is made.
      if (!document.querySelector('meta[name="fcrpg-art"][content="classic"]')) {
        image.src = '/web/art/' + name + '.webp';
      }
      images.set(name, image);
    }
    return images.get(name);
  };
  // Electron may defer Image.decode() indefinitely while a window is
  // occluded. A completed load already permits a synchronous canvas draw.
  // Resolve on failure too so the built-in sprites remain available.
  G.waitForArt = function (name) {
    var image = G.artImage(name);
    if (image.complete) return Promise.resolve();
    return new Promise(function (resolve) {
      function finished() {
        image.removeEventListener('load', finished);
        image.removeEventListener('error', finished);
        resolve();
      }
      image.addEventListener('load', finished);
      image.addEventListener('error', finished);
    });
  };
  function start() {
    if (!request && tracks.size && !document.hidden && !G.reduceMotion()) {
      request = requestAnimationFrame(tick);
    }
  }
  function stop() {
    if (request) cancelAnimationFrame(request);
    previous = request = 0;
  }
  function tick(now) {
    request = 0;
    var elapsed = previous ? Math.min(now - previous, 100) : 0;
    previous = now;
    tracks.forEach(function (track, canvas) {
      if (!canvas.isConnected) { tracks.delete(canvas); return; }
      if (!canvas.getClientRects().length) return;
      track.time += elapsed;
      if (track.time < track.next) return;
      track.next += (1 + Math.floor((track.time - track.next) / track.interval)) * track.interval;
      track.draw();
    });
    start();
  }
  function visibility() { stop(); start(); }
  G.animateArt = function (canvas, paint, fps) {
    var ctx = canvas.getContext('2d');
    var interval = 1000 / (fps || 12);
    var track = { time: 0, next: interval, interval: interval, draw: redraw };
    function redraw() {
      if (track !== tracks.get(canvas)) return;
      ctx.save();
      try {
        ctx.imageSmoothingEnabled = false;
        paint(ctx, G.reduceMotion() ? 0 : track.time / 1000);
      } finally { ctx.restore(); }
    }
    if (!active) {
      active = true;
      document.addEventListener('visibilitychange', visibility);
      G.cleanup(function () {
        stop(); tracks.clear(); active = false;
        document.removeEventListener('visibilitychange', visibility);
      });
    }
    tracks.set(canvas, track);
    redraw(); start();
    return redraw;
  };
  // The large view is purely decorative. It cannot issue commands and
  // yields to a permission request or save point, just like room help.
  var openView = null;
  var rooms = { tavern: 'tavern', table: 'tavern', counter: 'tavern', board: 'terrace',
    queue: 'terrace', vault: 'vault', warroom: 'strategy', forge: 'forge', library: 'library',
    party: 'guild', gear: 'guild', setup: 'guild', raids: 'raid', spar: 'arena', trophies: 'terrace' };
  G.closeView = function () {
    if (!openView) return;
    var dialog = openView; openView = null;
    dialog.querySelectorAll('canvas').forEach(function (canvas) { tracks.delete(canvas); });
    dialog.close(); dialog.remove();
  };
  G.addViewButton = function (bar) {
    var kind = rooms[G.current()];
    if (!kind) return;
    addButton(false);
    if (G.current() === 'board') addButton(true);
    function addButton(guide) {
      var view = guide ? G.el('button', 'guild-view field-guide', G.lang() === 'ja' ? '魔物図鑑' : 'Monsters')
        : G.el('button', 'guild-view', G.t('viewScene'));
      view.type = 'button'; view.setAttribute('aria-haspopup', 'dialog');
      view.addEventListener('click', function () {
        if (openView || document.querySelector('[role=alertdialog],dialog[open]')) return;
        var dialog = G.el('dialog', 'art-view');
        var close = G.el('button', 'rt-btn', G.t('back'));
        close.type = 'button'; close.onclick = G.closeView;
        dialog.setAttribute('aria-label', view.textContent);
        dialog.addEventListener('cancel', function (e) { e.preventDefault(); G.closeView(); });
        dialog.addEventListener('keydown', function (e) {
          e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); G.closeView(); }
        });
        if (guide) G.fieldGuide(dialog, function (box) { tracks.delete(box.querySelector('canvas')); });
        else dialog.appendChild(G.roomPainting(kind, kind === 'guild' ? G.state.party : [], 960));
        dialog.appendChild(close);
        document.body.appendChild(dialog); openView = dialog;
        dialog.showModal(); close.focus();
      });
      bar.appendChild(view);
    }
  };
}());

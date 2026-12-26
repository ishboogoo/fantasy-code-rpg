// Automatic battle camera: fit every hero and enemy into a full-bleed viewport.
// ES5 so the canvas page can load this file directly. Node tests load the same file.
(function (root) {
  var MIN_ZOOM = 0.55;
  var MAX_ZOOM = 1;
  var CLASSIC_PARTY = 4;
  var MARGIN = 28;

  function clamp(z) {
    z = Number(z);
    if (!isFinite(z)) return MAX_ZOOM;
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  }

  function isClassicEncounter(partyCount, enemyCount) {
    return (partyCount || 0) <= CLASSIC_PARTY && (enemyCount || 1) <= 1;
  }

  function unionBounds(rects) {
    if (!rects || !rects.length) return null;
    var left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (var i = 0; i < rects.length; i++) {
      var rc = rects[i];
      if (!rc) continue;
      left = Math.min(left, rc.x);
      top = Math.min(top, rc.y);
      right = Math.max(right, rc.x + rc.w);
      bottom = Math.max(bottom, rc.y + rc.h);
    }
    if (!isFinite(left)) return null;
    return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
  }

  /** Preferred zoom from party and fleet size, before the live bounding box tightens it. */
  function countZoom(partyCount, enemyCount) {
    var partyN = partyCount || 0;
    var enemyN = enemyCount || 1;
    if (isClassicEncounter(partyN, enemyN)) return 1;
    if (partyN >= 8 || enemyN >= 5) return 0.60;
    if (partyN >= 6 || enemyN >= 3) return 0.72;
    return 0.85;
  }

  function fitZoom(viewport, bounds, margin) {
    if (!viewport || !bounds || !(bounds.w > 0) || !(bounds.h > 0)) return 1;
    var pad = margin == null ? MARGIN : margin;
    var zx = (viewport.w - pad * 2) / bounds.w;
    var zy = (viewport.h - pad * 2) / bounds.h;
    return Math.min(1, zx, zy);
  }

  /**
   * Ideal camera zoom for the live fight.
   * Small 1–4 hero vs 1 enemy fights stay at classic 16-bit scale (1.0).
   * Larger parties and fleets zoom out so every sprite, name, and HP bar fits.
   */
  function idealZoom(input) {
    var opts = input || {};
    var partyCount = opts.partyCount || 0;
    var enemyCount = opts.enemyCount || 1;
    if (isClassicEncounter(partyCount, enemyCount)) return 1;
    var desired = countZoom(partyCount, enemyCount);
    var fitted = fitZoom(opts.viewport, opts.bounds, opts.margin);
    return clamp(Math.min(desired, fitted));
  }

  function ease(current, target, alpha) {
    var a = alpha == null ? 0.2 : alpha;
    var next = current + (target - current) * a;
    if (Math.abs(target - next) < 0.004) return target;
    return next;
  }

  function worldSize(viewport, zoom) {
    var z = clamp(zoom || 1);
    var vp = viewport || { w: 1152, h: 240 };
    return { w: vp.w / z, h: vp.h / z };
  }

  var Camera = {
    MIN_ZOOM: MIN_ZOOM,
    MAX_ZOOM: MAX_ZOOM,
    MARGIN: MARGIN,
    CLASSIC_PARTY: CLASSIC_PARTY,
    clamp: clamp,
    isClassicEncounter: isClassicEncounter,
    unionBounds: unionBounds,
    countZoom: countZoom,
    fitZoom: fitZoom,
    idealZoom: idealZoom,
    ease: ease,
    worldSize: worldSize,
  };
  root.BattleCamera = Camera;
  if (typeof module !== 'undefined' && module.exports) module.exports = Camera;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

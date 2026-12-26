// Diagonal battle echelons: heroes on the right face left, enemies on the left face right.
// ES5 so the canvas page can load this file directly. Node tests load the same file.
(function (root) {
  var LABEL_H = 22;
  var BUBBLE_H = 28;
  var DIAG_Y = 26;
  var GAP = 10;

  function heroScale(n) {
    return 2;
  }

  function heroBox(n, zoom) {
    var z = zoom || 1;
    var scale = heroScale(n);
    var sprW = Math.round(42 * scale * z);
    var sprH = Math.round(54 * scale * z);
    var tagW = Math.round(78 * z);
    return {
      scale: scale,
      sprW: sprW,
      sprH: sprH,
      boxW: Math.max(sprW, tagW),
      boxH: sprH + Math.round(LABEL_H * z),
      bubble: Math.round(BUBBLE_H * z),
    };
  }

  function ranksFor(n) {
    if (n <= 4) return 1;
    if (n <= 8) return 2;
    return 3;
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function heroSlots(list, opt) {
    opt = opt || {};
    var members = list || [];
    var n = members.length;
    var z = opt.zoom || 1;
    var viewW = opt.viewW || 1152;
    var viewH = opt.viewH || 204;
    if (!n) return [];
    var box = heroBox(n, z);
    var ranks = ranksFor(n);
    var per = Math.ceil(n / ranks);
    var stepX = Math.round(Math.max(26 * z, box.boxW + GAP * z));
    var stepY = Math.round(DIAG_Y * z);
    var rankSpan = (per - 1) * stepX + box.boxW;
    var rankGap = Math.round(rankSpan + 28 * z);
    var groupW = (ranks - 1) * rankGap + rankSpan;
    var groupH = (per - 1) * stepY + box.boxH + box.bubble;
    var originX = Math.max(8, viewW - groupW - 22);
    var originY = box.bubble + 2;
    var floor = viewH - 4;
    var spanY = (per - 1) * stepY + box.boxH;
    if (originY + spanY > floor) {
      stepY = Math.max(12, Math.floor((floor - originY - box.boxH) / Math.max(1, per - 1)));
      spanY = (per - 1) * stepY + box.boxH;
    }
    originY = Math.max(2, Math.min(originY, floor - spanY));
    if (originY + spanY > floor) originY = Math.max(2, floor - spanY);
    var slots = [];
    for (var i = 0; i < n; i++) {
      var rank = Math.floor(i / per);
      var idx = i % per;
      var x = originX + rank * rankGap + idx * stepX;
      var y = originY + idx * stepY;
      slots.push({
        c: members[i],
        x: x,
        y: y,
        w: box.boxW,
        h: box.boxH,
        sprW: box.sprW,
        sprH: box.sprH,
        scale: box.scale,
        rank: rank,
        idx: idx,
      });
    }
    return slots;
  }

  function enemySlots(members, opt) {
    opt = opt || {};
    var foes = members || [];
    var n = foes.length;
    var z = opt.zoom || 1;
    var viewW = opt.viewW || 1152;
    var viewH = opt.viewH || 204;
    if (!n) return [];
    if (n === 1) {
      var only = foes[0];
      return [{
        m: only.m || only,
        x: Math.round(28 * z),
        y: Math.max(2, viewH - only.h - 10),
        w: only.w,
        h: only.h,
        rank: 0,
        idx: 0,
      }];
    }
    var ranks = n <= 3 ? 1 : 2;
    var per = Math.ceil(n / ranks);
    var stepY = Math.round(DIAG_Y * z);
    var slots = [];
    var rankWidths = [];
    var rankSteps = [];
    var r, i, idx, foe, maxW, maxStep;
    for (r = 0; r < ranks; r++) {
      maxW = 0;
      maxStep = Math.round(26 * z);
      for (i = 0; i < per; i++) {
        idx = r * per + i;
        if (idx >= n) break;
        maxW = Math.max(maxW, foes[idx].w);
        maxStep = Math.max(maxStep, foes[idx].w + Math.round(GAP * z));
      }
      rankWidths.push(maxW);
      rankSteps.push(maxStep);
    }
    var rankGap = Math.round(22 * z);
    var totalW = 0;
    for (r = 0; r < ranks; r++) {
      var countR = 0;
      for (i = 0; i < per; i++) if (r * per + i < n) countR++;
      totalW += rankWidths[r] + Math.max(0, countR - 1) * rankSteps[r] + (r ? rankGap : 0);
    }
    var left = Math.round(12 * z);
    var cursor = left;
    // Back rank sits further left; front rank steps toward the heroes.
    for (r = ranks - 1; r >= 0; r--) {
      var rankW = rankWidths[r];
      var stepX = rankSteps[r];
      var count = 0;
      for (i = 0; i < per; i++) if (r * per + i < n) count++;
      var groupH = 0;
      for (i = 0; i < count; i++) groupH = Math.max(groupH, foes[r * per + i].h);
      groupH += (count - 1) * stepY;
      var originY = Math.max(2, viewH - groupH - 8);
      if (originY + groupH > viewH - 2) originY = Math.max(2, viewH - groupH - 2);
      for (i = 0; i < count; i++) {
        foe = foes[r * per + i];
        // Down-and-left: later members drop and shift toward the left edge.
        var x = cursor + (count - 1 - i) * stepX;
        var y = originY + i * stepY;
        slots[r * per + i] = {
          m: foe.m || foe,
          x: x,
          y: y,
          w: foe.w,
          h: foe.h,
          rank: r,
          idx: i,
        };
      }
      cursor += rankW + Math.max(0, count - 1) * stepX + rankGap;
    }
    return slots;
  }

  function slotRects(slots, extraTop) {
    var top = extraTop || 0;
    return (slots || []).map(function (s) {
      return { x: s.x, y: Math.max(0, s.y - top), w: s.w, h: s.h + top };
    });
  }

  function anyOverlap(slots) {
    for (var i = 0; i < slots.length; i++) {
      for (var j = i + 1; j < slots.length; j++) {
        if (overlaps(slots[i], slots[j])) return true;
      }
    }
    return false;
  }

  var Formation = {
    LABEL_H: LABEL_H,
    DIAG_Y: DIAG_Y,
    heroScale: heroScale,
    heroBox: heroBox,
    ranksFor: ranksFor,
    heroSlots: heroSlots,
    enemySlots: enemySlots,
    slotRects: slotRects,
    overlaps: overlaps,
    anyOverlap: anyOverlap,
  };
  root.BattleFormation = Formation;
  if (typeof module !== "undefined" && module.exports) module.exports = Formation;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));

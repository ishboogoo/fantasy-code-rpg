// Guild Town walking: collision, click-pathing, follower trails, doors, reduce-motion jumps.
// ES5 so the canvas page can load this file directly. Node tests load the same file.
(function (root) {
  var CELL = 4;
  var SPEED = 52;
  var RADIUS = 3.2;
  var TRAIL_GAP = 16;
  var DOOR_REACH = 22;
  var TRAIL_MAX = 240;

  function hypot(x, y) { return Math.sqrt(x * x + y * y); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /** Door centres in native town pixels, matching the painted doorways. */
  function doorsOf(buildings) {
    var spec = {
      counter: { dx: 32, dy: 0, side: 'south' },
      board: { dx: 18, dy: 0, side: 'south' },
      warroom: { dx: 30, dy: 0, side: 'south' },
      gate: { dx: 28, dy: 2, side: 'south' },
      vault: { dx: 29, dy: 0, side: 'north' },
      library: { dx: 29, dy: 0, side: 'north' },
      tavern: { dx: 33, dy: 0, side: 'north' },
      inn: { dx: 36, dy: 0, side: 'north' },
    };
    return (buildings || []).map(function (b) {
      var s = spec[b.id] || { dx: b.w / 2, dy: 0, side: b.plate === 'above' ? 'north' : 'south' };
      var x = b.x + s.dx, y = s.side === 'south' ? b.y + b.h + 2 : b.y - 2;
      return { id: b.id, x: x, y: y, side: s.side, building: b };
    });
  }

  function solidsOf(buildings) {
    var solids = (buildings || []).map(function (b) {
      // Keep a strip at the doorway so the leader can stand in front of the door.
      if (b.plate === 'above') return { x: b.x, y: b.y + 4, w: b.w, h: b.h - 2 };
      return { x: b.x, y: b.y, w: b.w, h: Math.max(8, b.h - 2) };
    });
    solids.push({ x: 230, y: 126, w: 12, h: 30 }); // plaza fountain
    solids.push({ x: 328, y: 176, w: 40, h: 32 }); // art forge workshop
    return solids;
  }

  function inRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function blocked(map, x, y) {
    if (x < map.minX || x > map.maxX || y < map.minY || y > map.maxY) return true;
    for (var i = 0; i < map.solids.length; i++) {
      var s = map.solids[i];
      if (x >= s.x - RADIUS && x <= s.x + s.w + RADIUS && y >= s.y - RADIUS && y <= s.y + s.h + RADIUS) return true;
    }
    return false;
  }

  function makeMap(buildings, W, H, spec) {
    W = W || 384; H = H || 216;
    spec = spec || {};
    var wide = H > 216 || W > 384;
    return {
      W: W, H: H,
      minX: spec.minX != null ? spec.minX : 8,
      maxX: spec.maxX != null ? spec.maxX : W - 8,
      minY: spec.minY != null ? spec.minY : (wide ? 8 : 126),
      maxY: spec.maxY != null ? spec.maxY : H - 6,
      solids: spec.solids || solidsOf(buildings),
      doors: spec.doors || doorsOf(buildings),
      buildings: buildings || [],
    };
  }

  function nearestWalkable(map, x, y) {
    x = clamp(x, map.minX, map.maxX); y = clamp(y, map.minY, map.maxY);
    if (!blocked(map, x, y)) return { x: x, y: y };
    var best = null, bestD = Infinity;
    for (var r = CELL; r <= (map.W > 384 ? 96 : 48); r += CELL) {
      for (var a = 0; a < 16; a++) {
        var ang = a / 16 * Math.PI * 2;
        var nx = clamp(x + Math.cos(ang) * r, map.minX, map.maxX);
        var ny = clamp(y + Math.sin(ang) * r, map.minY, map.maxY);
        if (blocked(map, nx, ny)) continue;
        var d = hypot(nx - x, ny - y);
        if (d < bestD) { bestD = d; best = { x: nx, y: ny }; }
      }
      if (best) return best;
    }
    return { x: 192, y: 140 };
  }

  function keyOf(ix, iy) { return ix + ',' + iy; }

  function findPath(map, x0, y0, x1, y1) {
    var start = nearestWalkable(map, x0, y0);
    var goal = nearestWalkable(map, x1, y1);
    var sx = Math.round(start.x / CELL), sy = Math.round(start.y / CELL);
    var gx = Math.round(goal.x / CELL), gy = Math.round(goal.y / CELL);
    var cols = Math.ceil(map.W / CELL), rows = Math.ceil(map.H / CELL);
    var open = [{ x: sx, y: sy, g: 0, f: 0 }];
    var came = {}, gScore = {};
    gScore[keyOf(sx, sy)] = 0;
    var seen = 0, limit = map.W > 384 ? 24000 : 1800;
    function h(x, y) { return Math.abs(x - gx) + Math.abs(y - gy); }
    function pop() {
      var bi = 0;
      for (var i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      return open.splice(bi, 1)[0];
    }
    while (open.length && seen < limit) {
      seen++;
      var cur = pop();
      if (cur.x === gx && cur.y === gy) {
        var path = [{ x: goal.x, y: goal.y }];
        var k = keyOf(cur.x, cur.y);
        while (came[k]) {
          var p = came[k];
          path.push({ x: p.x * CELL, y: p.y * CELL });
          k = keyOf(p.x, p.y);
        }
        path.reverse();
        if (!path.length || hypot(path[0].x - start.x, path[0].y - start.y) > 1) path.unshift(start);
        return path;
      }
      var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (var d = 0; d < dirs.length; d++) {
        var nx = cur.x + dirs[d][0], ny = cur.y + dirs[d][1];
        if (nx < 0 || ny < 0 || nx > cols || ny > rows) continue;
        var wx = nx * CELL, wy = ny * CELL;
        if (blocked(map, wx, wy)) continue;
        if (dirs[d][0] && dirs[d][1] && (blocked(map, cur.x * CELL + dirs[d][0] * CELL, cur.y * CELL) || blocked(map, cur.x * CELL, cur.y * CELL + dirs[d][1] * CELL))) continue;
        var step = (dirs[d][0] && dirs[d][1]) ? 1.414 : 1;
        var ng = cur.g + step;
        var nk = keyOf(nx, ny);
        if (gScore[nk] != null && ng >= gScore[nk]) continue;
        gScore[nk] = ng;
        came[nk] = { x: cur.x, y: cur.y };
        open.push({ x: nx, y: ny, g: ng, f: ng + h(nx, ny) });
      }
    }
    return [start, goal];
  }

  function slide(map, x, y, dx, dy) {
    var nx = x + dx, ny = y + dy;
    if (!blocked(map, nx, ny)) return { x: nx, y: ny, moved: dx || dy ? true : false };
    if (!blocked(map, nx, y)) return { x: nx, y: y, moved: dx !== 0 };
    if (!blocked(map, x, ny)) return { x: x, y: ny, moved: dy !== 0 };
    return { x: x, y: y, moved: false };
  }

  function facingOf(dx, dy, prev) {
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return prev || 'down';
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
  }

  function doorNear(map, x, y, reach) {
    reach = reach == null ? DOOR_REACH : reach;
    var best = null, bestD = reach;
    map.doors.forEach(function (d) {
      var dist = hypot(d.x - x, d.y - y);
      if (dist <= bestD) { bestD = dist; best = d; }
    });
    return best;
  }

  function doorById(map, id) {
    for (var i = 0; i < map.doors.length; i++) if (map.doors[i].id === id) return map.doors[i];
    return null;
  }

  function onWalkable(map, x, y) {
    if (!map) return { x: x, y: y };
    if (!blocked(map, x, y)) return { x: x, y: y };
    return nearestWalkable(map, x, y);
  }

  function spawnTrail(map, x, y, n, face) {
    face = face || 'down';
    // Seed along the street, never up a building wall. Facing down/up still trails sideways.
    var bx = face === 'left' ? 1 : face === 'right' ? -1 : 0;
    if (!bx) bx = (!map || !blocked(map, x + 16, y)) ? 1 : -1;
    var trail = [];
    var steps = Math.max(64, (n || 1) * 24);
    var px = x, py = y;
    for (var i = 0; i < steps; i++) {
      if (i) {
        var nx = px + bx * 0.7;
        if (!map || !blocked(map, nx, py)) px = nx;
        else {
          var alt = px - bx * 0.7;
          if (!map || !blocked(map, alt, py)) { px = alt; bx = -bx; }
        }
      }
      var stand = onWalkable(map, px, py);
      trail.push({ x: stand.x, y: stand.y, face: face });
    }
    return trail;
  }

  function pushTrail(trail, x, y, face) {
    var last = trail[0];
    if (last && hypot(last.x - x, last.y - y) < 0.6) { last.face = face; return trail; }
    trail.unshift({ x: x, y: y, face: face });
    if (trail.length > TRAIL_MAX) trail.pop();
    return trail;
  }

  function sampleTrail(trail, dist) {
    if (!trail.length) return { x: 0, y: 0, face: 'down' };
    var left = dist;
    for (var i = 0; i < trail.length - 1; i++) {
      var a = trail[i], b = trail[i + 1];
      var seg = hypot(a.x - b.x, a.y - b.y);
      if (seg >= left) {
        var t = seg ? left / seg : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, face: a.face || b.face };
      }
      left -= seg;
    }
    return trail[trail.length - 1];
  }

  // Pass the neutral pose between left and right footfalls. Measure actual
  // distance travelled so diagonal steps and sliding along walls stay planted.
  function stride(distance) {
    return [0, 1, 0, 2][Math.floor(distance / 5) % 4];
  }

  function followersOf(state) {
    var n = Math.max(0, (state.partySize || 1) - 1);
    var out = [];
    for (var i = 1; i <= n; i++) {
      var p = sampleTrail(state.trail, TRAIL_GAP * i);
      var stand = onWalkable(state.map, p.x, p.y);
      out.push({ x: stand.x, y: stand.y, face: p.face || 'down', frame: state.reduce || !state.moving ? 0 : stride(state.anim + i * 7) });
    }
    return out;
  }

  function create(opts) {
    opts = opts || {};
    var map = makeMap(opts.buildings, opts.W, opts.H, opts.spec);
    var start = nearestWalkable(map, opts.x == null ? (opts.W > 384 ? 480 : 192) : opts.x, opts.y == null ? (opts.H > 216 ? 280 : 140) : opts.y);
    var state = {
      map: map,
      x: start.x, y: start.y,
      face: opts.face || 'down',
      frame: 0, anim: 0,
      moving: false,
      path: null, pathI: 0,
      trail: spawnTrail(map, start.x, start.y, opts.partySize || 1, opts.face || 'down'),
      partySize: opts.partySize || 1,
      reduce: !!opts.reduce,
      ignoreDoor: opts.ignoreDoor || 0,
      enter: null,
      cursor: opts.cursor || 0,
    };
    return state;
  }

  function setReduce(state, on) { state.reduce = !!on; if (on) state.frame = 0; }

  function walkTo(state, x, y, thenEnter) {
    if (state.reduce) {
      var dest = nearestWalkable(state.map, x, y);
      state.x = dest.x; state.y = dest.y;
      state.path = null; state.moving = false;
      state.trail = spawnTrail(state.map, state.x, state.y, state.partySize, state.face);
      var door = doorNear(state.map, state.x, state.y, DOOR_REACH + 2);
      if (thenEnter && door) state.enter = door.id;
      return state;
    }
    state.path = findPath(state.map, state.x, state.y, x, y);
    state.pathI = 0;
    state.thenEnter = thenEnter || null;
    return state;
  }

  function jumpToDoor(state, id) {
    var d = doorById(state.map, id);
    if (!d) return state;
    var stand = nearestWalkable(state.map, d.x, d.side === 'south' ? d.y + 4 : d.y - 4);
    state.x = stand.x; state.y = stand.y;
    state.face = d.side === 'south' ? 'up' : 'down';
    state.path = null; state.moving = false; state.frame = 0;
    state.trail = spawnTrail(state.map, state.x, state.y, state.partySize, state.face);
    var idx = 0;
    state.map.buildings.forEach(function (b, i) { if (b.id === id) idx = i; });
    state.cursor = idx;
    return state;
  }

  function tick(state, dt, input) {
    input = input || {};
    dt = Math.max(0, Math.min(0.05, dt || 0));
    state.enter = null;
    if (state.ignoreDoor > 0) state.ignoreDoor -= dt;
    var dx = 0, dy = 0;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;
    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    if (dx || dy) { state.path = null; state.thenEnter = null; }

    if (state.reduce) {
      state.moving = false;
      state.frame = 0;
      return state;
    }

    var pathDist = 0;
    if (state.path && state.path.length) {
      var tgt = state.path[Math.min(state.pathI, state.path.length - 1)];
      var ox = tgt.x - state.x, oy = tgt.y - state.y;
      pathDist = hypot(ox, oy);
      if (pathDist < 1.2) {
        state.pathI++;
        if (state.pathI >= state.path.length) {
          state.path = null;
          if (state.thenEnter) {
            var at = doorNear(state.map, state.x, state.y, DOOR_REACH + 3);
            if (at && at.id === state.thenEnter) state.enter = at.id;
            state.thenEnter = null;
          }
        }
      } else {
        dx = ox / pathDist; dy = oy / pathDist;
      }
    }

    var moving = !!(dx || dy);
    if (moving) {
      var len = hypot(dx, dy) || 1;
      var step = SPEED * dt;
      if (pathDist > 0) step = Math.min(step, pathDist);
      var slid = slide(state.map, state.x, state.y, dx / len * step, dy / len * step);
      if (slid.moved) {
        state.face = facingOf(slid.x - state.x, slid.y - state.y, state.face);
        state.anim = (state.anim + hypot(slid.x - state.x, slid.y - state.y)) % 20;
        state.frame = stride(state.anim);
        state.x = slid.x; state.y = slid.y;
        pushTrail(state.trail, state.x, state.y, state.face);
      }
      state.moving = slid.moved;
    } else if (!state.path) {
      // Passing a waypoint takes one tick. Keep the stride through it.
      state.moving = false;
    }
    if (!state.moving) { state.frame = 0; state.anim = 0; }

    if (state.ignoreDoor <= 0 && !state.thenEnter && !state.path && !state.enter) {
      var door = doorNear(state.map, state.x, state.y);
      // Enter only when walking into the doorway, not when passing it on the street.
      if (door && moving) {
        var into = door.side === 'south' ? state.face === 'up' : state.face === 'down';
        if (into) state.enter = door.id;
      }
    }
    return state;
  }

  function nearestDoorInDir(map, fromId, dx, dy) {
    var from = doorById(map, fromId) || map.doors[0];
    var best = from, bestScore = Infinity;
    map.doors.forEach(function (d) {
      if (d.id === from.id) return;
      var ox = d.x - from.x, oy = d.y - from.y;
      var along = dx ? ox * dx : oy * dy, across = Math.abs(dx ? oy : ox);
      if (along <= 4) return;
      if (dx && across > Math.max(24, along)) return;
      var score = along + across * 2;
      if (score < bestScore) { bestScore = score; best = d; }
    });
    return best;
  }

  var Walk = {
    CELL: CELL, SPEED: SPEED, RADIUS: RADIUS, TRAIL_GAP: TRAIL_GAP, DOOR_REACH: DOOR_REACH,
    doorsOf: doorsOf, solidsOf: solidsOf, makeMap: makeMap, blocked: blocked,
    nearestWalkable: nearestWalkable, findPath: findPath, slide: slide,
    facingOf: facingOf, doorNear: doorNear, doorById: doorById,
    spawnTrail: spawnTrail, pushTrail: pushTrail, sampleTrail: sampleTrail,
    followersOf: followersOf, create: create, setReduce: setReduce,
    walkTo: walkTo, jumpToDoor: jumpToDoor, tick: tick, nearestDoorInDir: nearestDoorInDir,
  };
  root.Walk = Walk;
  if (typeof module !== 'undefined' && module.exports) module.exports = Walk;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

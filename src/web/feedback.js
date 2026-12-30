// Presentation only. No commands, inferred tool results, permissions or quest state.
(function (root) {
  var moves = { SCAN: 'search', SCRY: 'search', FORGE: 'forge', CAST: 'spell',
    TRIAL: 'trial', SUMMON: 'portal', INVOKE: 'portal' };

  function create(paint, play, clock) {
    var battle, hp, copies, active, previous, workers, timer, sounds, paused;
    function stop() { clearTimeout(timer); timer = null; }
    function reset(e) {
      stop();
      battle = e.battle;
      hp = e.quest.hp;
      copies = Object.create(null);
      sounds = Object.create(null);
      active = previous = null;
      workers = new Map();
      paused = new Set();
      paint(null);
    }
    function wait() {
      stop();
      if (active && !paused.size) timer = setTimeout(function () {
        paint({ kind: 'thinking', hero: active, last: workers.get(active) });
      }, 6000);
    }
    function observe(e) {
      if (e.type === 'battle_start') { reset(e); return; }
      if (!copies || (e.battle && e.battle !== battle)) return;
      var hero = e.hero || active, kind, sound, from, before = hp;
      switch (e.type) {
        case 'turn':
          active = hero;
          workers.set(hero, null);
          if (e.transfer === 'delivered') { kind = sound = 'relay'; from = previous; }
          else kind = 'turn';
          previous = hero;
          break;
        case 'action':
          if (e.allowed === false) kind = sound = 'ward';
          else {
            kind = Object.hasOwn(moves, e.move) ? moves[e.move] : 'work';
            var now = clock();
            if (!e.replay && kind !== 'work' && (sounds[hero] == null || now - sounds[hero] >= 500)) {
              sound = kind;
              sounds[hero] = now;
            }
          }
          break;
        case 'ask': case 'checkpoint':
          paused.add(e.ask || e.id);
          kind = 'prompt';
          break;
        case 'answer': case 'checkpoint_end':
          if (e.ask || e.id) paused.delete(e.ask || e.id);
          else paused.clear(); // Older checkpoints had no end id.
          if (e.expired || e.decision === 'deny') kind = sound = 'ward';
          else kind = active ? 'turn' : null;
          break;
        case 'turn_end':
          workers.delete(hero);
          if (hero !== active) return;
          active = Array.from(workers.keys()).pop();
          kind = active ? 'turn' : 'checking';
          if (active) hero = active;
          break;
        case 'progress':
          copies[e.copy] = e.hp;
          hp = Math.min.apply(null, Object.values(copies));
          kind = 'steady';
          break;
        case 'enemy_heal':
          // A per-copy recovery is already counted by progress, even in Pincer.
          if (e.copy != null || e.hp <= hp) return;
          hp = e.hp;
          break;
        case 'verdict':
          stop();
          active = null;
          hp = e.hp;
          kind = 'judged';
          break;
        case 'save_point':
          kind = sound = 'save';
          break;
        case 'battle_end': case 'idle':
          stop();
          active = null;
          if (e.type === 'battle_end' && e.review === 'pending') kind = sound = 'pending';
          copies = null;
          break;
        default: return;
      }
      var delta = hp - before;
      if (delta < 0) { kind = 'hit'; sound = delta < -1 ? 'crit' : 'slash'; }
      else if (delta > 0) kind = sound = 'heal';
      if (workers.has(hero) && kind && kind !== 'turn' && kind !== 'prompt') {
        workers.set(hero, { kind: kind, hero: hero, from: from, delta: delta, expired: e.expired });
      }
      wait();
      if (!paused.size || kind === 'prompt') {
        paint(kind ? { kind: kind, hero: hero, from: from, delta: delta, expired: e.expired, live: !e.replay } : null);
        if (sound && !e.replay) play(sound);
      }
      return { hp: hp, delta: delta };
    }
    return { observe: observe, stop: stop };
  }

  function enabled(mode, name, focused) {
    return focused && mode !== 'off' && (mode !== 'questions' || name === 'prompt' || name === 'pending');
  }

  var api = { create: create, enabled: enabled };
  root.Feedback = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);

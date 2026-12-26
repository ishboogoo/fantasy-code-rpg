// Battle juice helpers: popup text, Reduce Motion gating, SFX names for events.
// ES5 so the canvas page can load this file directly. Node tests load the same file.
(function (root) {
  function motionOn(reduce) { return !reduce; }

  function popupDamage(n) { return '-' + Math.abs(n | 0); }
  function popupHeal(n) { return '+' + Math.abs(n | 0); }
  function popupCombo() { return 'COMBO!'; }
  function popupOverdrive() { return 'OVERDRIVE!'; }
  function popupCleanse() { return 'CLEANSED!'; }

  /** Which visual effects a live battle event may play. Reduce Motion keeps static HUD only. */
  function plan(event, reduce) {
    var e = event || {};
    var live = e.live !== false && !e.replay;
    var motion = live && motionOn(reduce);
    var out = { motion: motion, pops: [], flash: null, anims: [], sfx: null, banner: null };

    if (e.type === 'battle_start' && live) {
      out.sfx = null;
      if (motion) out.anims.push({ who: 'foe', cls: 'enter', ms: 700 });
      out.flash = e.quest && e.quest.name ? e.quest.name : null;
    } else if (e.type === 'combo' || e.type === 'combo_ready') {
      out.sfx = live ? 'combo' : null;
      out.banner = popupCombo();
      if (motion) {
        out.pops.push({ text: popupCombo(), cls: 'combo' });
        out.flash = popupCombo();
      }
    } else if (e.type === 'overdrive' && e.spent) {
      out.sfx = live ? 'overdrive' : null;
      out.banner = popupOverdrive();
      if (motion) {
        out.pops.push({ text: popupOverdrive(), cls: 'overdrive' });
        out.flash = popupOverdrive();
      }
    } else if (e.type === 'status' && live) {
      out.sfx = 'status';
      if (motion) out.pops.push({ text: e.label || 'STATUS', cls: 'hurt' });
    } else if (e.type === 'esuna' && live) {
      out.sfx = 'heal';
      if (motion) out.pops.push({ text: popupCleanse(), cls: 'cleanse' });
    } else if (e.type === 'action' && live) {
      var spell = e.move === 'FORGE' || e.move === 'CAST' || e.move === 'SUMMON' || e.move === 'INVOKE';
      out.sfx = e.allowed === false ? 'cancel' : spell ? 'spell' : 'slash';
      if (motion) out.anims.push({ who: 'hero', cls: 'lunge', ms: 520 });
      if (motion) out.anims.push({ who: 'foe', cls: spell ? 'peek' : 'hit', ms: 360 });
    } else if (e.type === 'progress') {
      var d = e.change != null ? e.change : 0;
      if (d < 0) {
        var crit = -d >= 2;
        out.sfx = live ? (crit ? 'crit' : 'slash') : null;
        if (motion) {
          out.pops.push({ text: popupDamage(-d), cls: crit ? 'crit' : '' });
          out.anims.push({ who: 'foe', cls: 'hurt', ms: 600 });
          out.anims.push({ who: 'foe', cls: 'hitflash', ms: 180 });
        }
      } else if (d > 0) {
        out.sfx = live ? 'heal' : null;
        if (motion) {
          out.pops.push({ text: popupHeal(d), cls: 'heal' });
          out.anims.push({ who: 'foe', cls: 'healing', ms: 900 });
        }
      }
    } else if (e.type === 'verdict') {
      if (e.outcome === 'victory') out.sfx = live ? 'victory' : null;
      else if (e.outcome === 'defeat' || e.outcome === 'critical') out.sfx = live ? 'defeat' : null;
      if (motion && e.dmg > 0) {
        out.pops.push({ text: popupDamage(e.dmg), cls: '' });
        out.anims.push({ who: 'foe', cls: 'hurt', ms: 600 });
      }
      if (motion && e.outcome === 'victory') out.anims.push({ who: 'foe', cls: 'defeat', ms: 1600 });
    } else if (e.type === 'hurt' && live) {
      out.sfx = 'slash';
      if (motion) {
        out.pops.push({ text: popupDamage(e.n || 1), cls: 'hurt' });
        out.anims.push({ who: 'hero', cls: 'knock', ms: 450 });
        out.anims.push({ who: 'hero', cls: 'hitflash', ms: 180 });
      }
    }
    if (!motion) {
      out.pops = [];
      out.flash = null;
      out.anims = [];
    }
    return out;
  }

  function overlaps(a, b) {
    if (!a || !b) return false;
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  var Juice = {
    motionOn: motionOn,
    popupDamage: popupDamage,
    popupHeal: popupHeal,
    popupCombo: popupCombo,
    popupOverdrive: popupOverdrive,
    popupCleanse: popupCleanse,
    plan: plan,
    overlaps: overlaps,
  };
  root.Juice = Juice;
  if (typeof module !== 'undefined' && module.exports) module.exports = Juice;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

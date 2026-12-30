// Boot: load the world, follow the live events, open the title screen.
(function () {
  G.refresh().then(function () {
    G.onEvent(function (e) {
      if (e.replay) return;
      if (e.type === 'battle_start' && G.current() !== 'battle') {
        G.toast(G.t('battleBegins'));
        G.refresh().then(function () { G.drawBar(); });
      }
      if (e.type === 'achievement' && G.showAchievementToast) {
        G.showAchievementToast({ id: e.id, title: { en: e.title, ja: e.titleJa || e.title }, tier: e.tier, sprite: e.sprite });
      }
      // A fight just ended: the town and the bar show what it left to look at.
      if (e.type === 'idle') {
        // Never under an open menu or talk: that would close it while the player is choosing.
        var talk = document.querySelector('.talk-box');
        if (G.current() === 'town' && !(talk && talk.style.display !== 'none')) G.go('town');
        else G.refresh().then(function () { G.drawBar(); });
      }
      if (e.type === 'checks') {
        G.toast(G.t('checksFailedToast'), true);
        var menuOpen = document.querySelector('.talk-box');
        if (G.current() === 'town' && !(menuOpen && menuOpen.style.display !== 'none')) G.go('town'); else G.refresh();
      }
      if (e.type === 'ask') G.refresh().then(function (s) { G.showAsk(s.asks.filter(function (a) { return a.id === e.ask; })[0]); });
      if (e.type === 'answer') G.closeAsk(e.ask);
      if (e.type === 'checkpoint') G.refresh().then(function (s) { if (G.showCheckpoint) G.showCheckpoint((s.checkpoints || []).filter(function (c) { return c.id === e.id; })[0] || e); });
      if (e.type === 'checkpoint_end' && G.closeCheckpoint) G.closeCheckpoint();
    });
    G.connect();
    G.go('title').then(function () { 
      // A page opened or reloaded mid-battle still shows what the battle is waiting for.
      if (G.state.asks && G.state.asks.length) G.showAsk(G.state.asks[0]);
      else if (G.state.checkpoints && G.state.checkpoints.length && G.showCheckpoint) G.showCheckpoint(G.state.checkpoints[0]);
    });
  });
})();

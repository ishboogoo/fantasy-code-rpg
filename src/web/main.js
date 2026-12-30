// Boot: load the world, follow the live events, open the title screen.
(function () {
  G.refresh().then(function () {
    // Resolve prompts against current state. A late refresh must never reopen an
    // answered request, and historical events never grant permission or knock.
    var revision = 0, unheard = new Set();
    function questions(liveId) {
      if (liveId) unheard.add(liveId);
      var mine = ++revision;
      G.refresh().then(function (state) {
        if (mine !== revision) return;
        var ask = (state.asks || [])[0], cp = (state.checkpoints || [])[0];
        var waiting = (state.asks || []).concat(state.checkpoints || []);
        unheard.forEach(function (id) {
          if (!waiting.some(function (entry) { return entry.id === id; })) unheard.delete(id);
        });
        if (!ask) G.closeAsk();
        if (!cp || ask) G.closeCheckpoint();
        if (ask) G.showAsk(ask, unheard.delete(ask.id));
        else if (cp) G.showCheckpoint(cp, unheard.delete(cp.id));
      });
    }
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
      if (e.type === 'ask' || e.type === 'checkpoint') questions(e.ask || e.id);
      if (e.type === 'answer') { G.closeAsk(e.ask); questions(); }
      if (e.type === 'checkpoint_end') { G.closeCheckpoint(e.id); questions(); }
    });
    G.connect(function () { unheard.clear(); questions(); });
    G.go('title');
  });
})();

// Where a project lives: a private home on GitHub, or only this computer. Asked once for a new project, and always in Settings.
(function () {
  var el = G.el, t = G.t;
  var COMMANDS = {
    'needs-git': { win32: 'winget install --id Git.Git', darwin: 'xcode-select --install', linux: 'sudo apt install git' },
    'needs-gh': { win32: 'winget install --id GitHub.cli', darwin: 'brew install gh', linux: 'sudo apt install gh' },
  };
  function os() { return /Win/i.test(navigator.platform) ? 'win32' : /Mac/i.test(navigator.platform) ? 'darwin' : 'linux'; }
  function link(url, text) {
    var a = el('a', '', text || url.replace(/^https:\/\//, '')); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.color = 'var(--gold)'; return a;
  }
  function copyRow(text) {
    var row = el('div', 'cmdrow'); row.appendChild(el('code', '', text));
    var copy = el('button', 'copybtn', t('copyCmd')); copy.type = 'button';
    copy.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { G.toast(t('copied')); }).catch(function () { G.toast(text); });
      else G.toast(text);
    });
    row.appendChild(copy); return row;
  }

  G.scenes.home = function (params) {
    if (G.paintBackdrop) G.paintBackdrop('hall');
    var alive = true, busy = false, guided = G.guided();
    G.cleanup(function () { alive = false; G.cmd('homeSignInStop').catch(function () {}); });
    var w = G.win(216, 88, 720, 420, 'scroll');
    var head = el('div', 'h1', t('homeTitle')); w.appendChild(head);
    var body = el('div'); w.appendChild(body);
    var note = el('div', 'quiet home-note'); note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite'); note.style.margin = '10px 0';
    function leave() { G.go(params.from === 'settings' ? 'settings' : 'town', params.from === 'settings' ? { from: 'town' } : {}); }
    function here() { G.cmd('homeHere').then(function (r) { G.toast(window.tEngine ? window.tEngine(r.message) : r.message); leave(); }); }
    var back = { label: params.from === 'settings' ? t('back') : t('enterTown'), action: leave };
    // A project that has its home keeps it: "only on this computer" is a choice for a project without one.
    var own = G.state && G.state.settings && G.state.settings.home;
    var stay = own && own.on === 'github' ? back : { label: t('homeHere'), action: here };
    function say(text) { note.textContent = window.tEngine ? window.tEngine(text) : text; }
    /** A little air between the words and the choices. */
    function menu(items, opts) { var gap = el('div'); gap.style.height = '12px'; body.appendChild(gap); G.menu(body, items, opts || {}); }
    function clear() { body.innerHTML = ''; body.appendChild(note); say(''); }

    /** Nothing leaves while something looks wrong: show it, and let the player decide. */
    function look(r, again) {
      clear(); say(r.message);
      if (guided) head.textContent = t('firstSteps.warning');
      menu([
        { label: t('homeStop'), action: function () { G.go('home', params); } },
        { label: t('homeAnyway'), action: again },
      ], {});
    }
    function made(r) {
      clear(); say(r.message);
      var where = el('div'); where.style.margin = '10px 0'; where.appendChild(link(r.url)); body.appendChild(where);
      menu([{ label: params.from === 'settings' ? t('back') : t('enterTown'), action: leave }], {});
    }
    function run(cmd, extra, then, agreed) {
      if (busy || !alive) return;
      if ((guided || G.guided()) && !agreed && !extra.looked && (cmd === 'homeMake' || cmd === 'homeSend')) {
        var making = cmd === 'homeMake';
        G.askFirst(making ? t('firstSteps.make', { name: extra.name }) : t('firstSteps.send'),
          t('firstSteps.history'), t('firstSteps.upload'), function () { run(cmd, extra, then, true); });
        return;
      }
      busy = true; say(t('homeWorking'));
      G.cmd(cmd, extra).then(function (r) {
        busy = false; if (!alive) return;
        if (r.state === 'look') look(r, function () { run(cmd, Object.assign({}, extra, { looked: true }), then); }); else then(r);
      }).catch(function (e) { busy = false; if (alive) say(e.message); });
    }

    function signIn() {
      clear(); say(t('homeWorking'));
      G.cmd('homeSignIn').then(function tick() {
        if (!alive) return null;
        return G.cmd('homeSignInStatus').then(function (s) {
          if (!alive) return null;
          if (s.done) { if (s.failed) G.toast(s.failed, true); G.go('home', params); return null; }
          if (s.code && !document.getElementById('home-code')) {
            clear(); say(t('homeCodeHelp'));
            var row = copyRow(s.code); row.id = 'home-code'; row.firstChild.style.fontSize = '28px'; body.appendChild(row);
            var where = el('div'); where.style.margin = '12px 0'; where.appendChild(link('https://github.com/login/device', t('homeOpenGithub'))); body.appendChild(where);
            menu([{ label: t('cancel'), action: function () { G.go('home', params); } }], { small: true });
          }
          return new Promise(function (next) { setTimeout(next, 1500); }).then(tick);
        });
      }).catch(function (e) { if (alive) say(e.message); });
    }

    /** What GitHub's own checks say. Each failure can go back to the hero who did the work, one press each. */
    function checks() {
      if (busy) return;
      busy = true; say(t('homeWorking'));
      G.cmd('homeChecks').then(function (r) {
        busy = false; if (!alive) return;
        clear(); head.textContent = t('homeChecks'); say(t('checks.' + r.state, { n: r.failed.length, passed: r.passed, running: r.running }));
        var items = [];
        if (r.state === 'failed') {
          body.appendChild(el('div', 'quiet', r.hero ? t('checksWhose', { hero: r.hero.name, quest: r.hero.quest }) : t('checksNobody')));
          r.failed.forEach(function (f) {
            var row = el('div'); row.style.margin = '6px 0'; row.appendChild(el('span', '', '✖ ' + f.name + '  '));
            if (f.url) row.appendChild(link(f.url, t('checksSee')));
            body.appendChild(row);
            items.push(f.quest ? { label: t('checksOnBoard', { name: f.name }), action: function () { G.go('warroom', { id: f.quest }); } }
              : { label: r.hero ? t('checksSend', { name: f.name, hero: r.hero.name }) : t('checksQuest', { name: f.name }), action: function () {
                run('checkSendBack', { id: f.id }, function (x) { G.toast(window.tEngine(x.message)); G.go('warroom', { id: x.quest }); });
              } });
          });
          body.appendChild(el('div', 'quiet', t('checksCost')));
        } else items.push({ label: t('homeAgain'), action: checks });
        var mine = G.state.settings && G.state.settings.home;
        if (mine && mine.on === 'github') items.push({ label: t('homeSend'), action: function () { run('homeSend', {}, function (sent) { G.cmd('homeStatus').then(function (s) { if (alive) { paint(s); say(sent.message); } }); }); } });
        items.push({ label: t('back'), action: function () { params.checks = false; G.cmd('homeStatus').then(function (s) { if (alive) paint(s); }); } });
        menu(items, { small: r.failed.length > 1 });
      }).catch(function (e) { busy = false; if (alive) say(e.message); });
    }

    function paint(s) {
      clear(); head.textContent = t('homeTitle');
      var mine = G.state.settings && G.state.settings.home;
      if (s.step === 'has-home') {
        if (guided) head.textContent = t('homeButton');
        say(t('homeStep.' + s.step));
        if (s.url) { var where = el('div'); where.style.margin = '10px 0'; where.appendChild(link(s.url)); body.appendChild(where); }
        var items = [];
        if (mine && mine.on === 'github') {
          body.appendChild(el('div', 'quiet', t('homeSendHelp')));
          items.push({ label: t('homeSend'), action: function () { run('homeSend', {}, function (r) { paint(s); say(r.message); }); } });
        }
        if (mine && mine.on === 'github') items.push({ label: t('homeChecks'), action: checks });
        items.push({ label: params.from === 'settings' ? t('back') : t('enterTown'), action: leave });
        menu(items, guided ? { start: items.length - 1 } : {});
        if (params.checks) checks();
        return;
      }
      if (guided && !params.explore && s.step !== 'wrong-folder') {
        say(t('homeWhy'));
        menu([stay, { label: t('firstSteps.show'), action: function () { params.explore = true; paint(s); } }]);
        return;
      }
      if (s.step === 'needs-trust') {
        say(s.message);
        menu([{ label: t('homeToSettings'), action: function () { G.go('settings', { from: 'town' }); } }, stay], {});
        return;
      }
      if (!guided) body.insertBefore(el('div', '', t('homeWhy')), note);
      else head.textContent = t('firstSteps.online');
      if (s.step === 'ready') {
        var l = el('label'); l.style.cssText = 'display:grid;grid-template-columns:160px 1fr;align-items:center;margin:14px 0;gap:8px';
        l.appendChild(el('span', 'label', t('homeName'))); var name = el('input'); name.value = s.name; name.maxLength = 80; l.appendChild(name); body.appendChild(l);
        body.appendChild(el('div', 'quiet', t('homeReady', { account: s.account })));
        menu([
          { label: t('homePrivate'), action: function () { run('homeMake', { name: name.value }, made); } }, stay,
        ], guided || G.state.askHome ? { start: 1 } : {});
        return;
      }
      say(t('homeStep.' + s.step));
      if (s.step === 'needs-sign-in') {
        body.appendChild(el('div', 'quiet', t('homeSignInHelp')));
        menu([{ label: t('homeSignIn'), action: signIn }, stay], guided || G.state.askHome ? { start: 1 } : {});
        return;
      }
      if (COMMANDS[s.step]) {
        body.appendChild(el('div', '', t('homeInstall')));
        body.appendChild(copyRow(COMMANDS[s.step][os()]));
        var more = el('div'); more.style.margin = '10px 0'; more.appendChild(link(s.step === 'needs-gh' ? 'https://cli.github.com' : 'https://git-scm.com/downloads')); body.appendChild(more);
        menu([{ label: t('homeAgain'), action: function () { G.go('home', params); } }, stay], {});
        return;
      }
      menu([stay], {});
    }

    clear(); say(t('homeLooking'));
    G.cmd('homeStatus').then(function (s) { if (alive) paint(s); }).catch(function (e) { if (alive) { say(e.message); menu([stay], {}); } });
  };
})();

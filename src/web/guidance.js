// Brief help for this room, or one confirmation before an action. A native
// dialog keeps Tab inside it. Permission and save-point requests take priority.
(function () {
  var current = null;
  var t = function (k, vars) { return G.t('basics.' + k, vars); };
  G.closeGuide = function () {
    G.closeJourney();
    G.closeView();
    if (!current) return;
    var box = current;
    current = null;
    box.close(); box.remove();
  };
  function display(title, detail, yesLabel, onYes, noLabel) {
    if (current || document.querySelector('[role=alertdialog],dialog[open]')) return false;
    var box = G.el('dialog', 'guild-question');
    box.setAttribute('aria-labelledby', 'guide-title');
    box.setAttribute('aria-describedby', 'guide-body');
    var question = G.el('h2', '', title); question.id = 'guide-title';
    var body = G.el('div', 'guide-body', detail); body.id = 'guide-body';
    var actions = G.el('div', 'guide-buttons');
    var back = G.el('button', 'rt-btn', noLabel || t('no'));
    back.type = 'button'; back.dataset.close = 'yes'; back.onclick = G.closeGuide;
    actions.appendChild(back);
    if (onYes) {
      var ok = G.el('button', 'rt-btn', yesLabel);
      ok.type = 'button'; ok.dataset.proceed = 'yes';
      ok.onclick = function () {
        if (current !== box || !box.open) return;
        G.closeGuide();
        if (!document.querySelector('[role=alertdialog]')) onYes();
      };
      actions.appendChild(ok);
    }
    box.append(question, body, actions);
    box.addEventListener('cancel', function (e) { e.preventDefault(); G.closeGuide(); });
    box.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); G.closeGuide(); }
    });
    current = box;
    document.body.appendChild(box);
    box.showModal();
    if (body.scrollHeight > body.clientHeight) body.tabIndex = 0;
    back.focus();
    return true;
  }
  G.askFirst = function (question, detail, yesLabel, onYes, noLabel) {
    return display(question, detail, yesLabel, onYes, noLabel);
  };
  G.roomHelp = function (params) {
    var scene = G.current(), topic = scene;
    if (scene === 'counter' && params.reply) topic = 'followUp';
    if (scene === 'table') {
      if (document.querySelector('.advisor')) topic = 'invite';
      else if (document.querySelector('.chain-head')) topic = 'chain';
      else if (document.querySelector('.sk-board')) topic = 'sketch';
      else if (document.querySelector('.guide-head')) topic = 'guide';
    }
    var copy = t('help.' + topic);
    if (!copy) return;
    if (scene === 'town') copy = G.nextStep().text + '\n\n' + copy;
    display(t('helpTitle'), copy, '', null, t('gotIt'));
  };
}());

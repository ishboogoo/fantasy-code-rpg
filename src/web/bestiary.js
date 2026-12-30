// Artwork and display names only. Family, strength, weaknesses and permissions
// stay with the quest. Use its title so that the same boss appears in battle.
(function () {
  var variants = {
    dragon: ['hydra', /\b(?:hydra|repeat(?:ed|ing)?|recurring|regressions?|keeps? (?:coming back|returning|crashing))\b|ヒドラ|再発|繰り返|何度も/i],
    wyvern: ['phoenix', /\b(?:phoenix|recover(?:y|ing)?|restor(?:e|ing|ation)|rebuild|revive)\b|フェニックス|復元|復旧|作り直/i],
    golem: ['treant', /\b(?:treant|trees?|branches|folders?|hierarch(?:y|ies)|nested)\b|トレント|ツリー|階層|入れ子|フォルダ/i],
    slime: ['wisp', /\b(?:wisp|flicker(?:s|ing)?|blink(?:s|ing)?|flash(?:es|ing)?|intermittent)\b|ウィスプ|ちらつ|チラつ|点滅|時々/i],
    goblin: ['spider', /\b(?:spider|(?:hyper)?links?|crawlers?|crawling|webhooks?)\b|クモ|リンク|クローラ|ウェブフック/i],
    orc: ['minotaur', /\b(?:minotaur|maze|labyrinth|navigation|routing|dead ends?)\b|ミノタウロス|迷路|迷宮|経路|行き止まり/i],
    lich: ['specter', /\b(?:spect(?:er|re)|ghosts?|phantom|stale|orphan(?:ed)?|lingering)\b|亡霊|幽霊|消した通知|残像|消えない/i],
    mimic: ['grimoire', /\b(?:grimoire|recipes?|cookbooks?|handbooks?|manuals?|reference|glossary)\b|魔導書|レシピ|ハンドブック|マニュアル|用語集/i],
  };
  var japanese = {
    hydra: 'ヒドラ', phoenix: 'フェニックス', treant: 'トレント', wisp: 'ウィスプ',
    spider: 'クモ', minotaur: 'ミノタウロス', specter: '亡霊', grimoire: '魔導書',
  };
  G.species = function (q) {
    var family = q.kind, variant = Object.hasOwn(variants, family) && variants[family];
    return variant && !q.custom && variant[1].test(q.name || q.title || '') ? variant[0] : family;
  };
  G.speciesName = function (q) {
    var species = G.species(q);
    if (G.lang() === 'ja') return Object.hasOwn(japanese, species) ? japanese[species] : G.kind(species);
    return species.charAt(0).toUpperCase() + species.slice(1);
  };
}());

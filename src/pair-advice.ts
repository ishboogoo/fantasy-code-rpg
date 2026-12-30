// A suggestion is a hint for the War Room. It cannot select a worker, teach
// a tactic or change a quest. Only stable keys go back to the screen.
import { PRACTICE_SPECIALISTS } from "./roster.ts";
import { knowsTactic } from "./specialties.ts";
import { knowsPair, pairTeachers } from "./synergy.ts";
import type { Enemy, Synergy, World } from "./types.ts";

const reasons = {
  empty: "regression", crash: "regression", bug: "regression", boundary: "regression",
  flow: "blueprint", feature: "blueprint",
  newcomer: "launch", recovery: "launch",
} as const satisfies Record<string, Synergy>;
type Reason = keyof typeof reasons;

// Specific signals beat the general quest type. An ambiguous request can
// always use the manual picker. Ordinary proof words like "test" don't vote.
function clues(text: string, writing: boolean): Reason[] {
  const hits: Reason[] = [];
  if (!writing) {
    if (/\b(?:empty|blank|missing) (?:email|input|field|value|name|password)\b|未入力|空欄|(?:欄|入力|値|メール)が空/u.test(text)) hits.push("empty");
    else if (/\b(?:crash(?:es|ed|ing)?|freez(?:e|es|ing))\b|クラッシュ|異常終了|フリーズ|(?:画面|アプリ)が落ち/u.test(text)) hits.push("crash");
    else if (/\b(?:bugs?|broken|fails?|failing|failure|reproduce|regressions?(?! tests?\b)|doesn['’]t work)\b|不具合|バグ|再発|再現手順|動かない|リンク切れ/u.test(text)) hits.push("bug");
    if (/\b(?:boundary|edge case|out of range|invalid input|negative (?:number|count))\b|境界値|上限|下限|範囲外/u.test(text)) hits.push("boundary");
    if (/\b(?:data flow|pipeline|end[- ]to[- ]end|inputs?.{0,36}(?:outputs?|results?)|trace (?:the |an? )?(?:flow|input|data|path))\b|データの?流れ|入出力|入力.{0,20}(?:結果|出力)/u.test(text)) hits.push("flow");
  }
  if (/\b(?:first[- ](?:run|time|use|launch)|new (?:users?|install)|newcomers?|onboarding|getting started|quick ?start|setup guide|installation guide|walkthrough)\b|初回|初めて|使い始め|初心者|入門|セットアップ|導入手順/u.test(text)) hits.push("newcomer");
  if (/\b(?:roll[ -]?back|backups?|back up|recovery (?:steps|plan|instructions)|migrat(?:e|ion)|upgrad(?:e|ing))\b|ロールバック|バックアップ|復旧手順|失敗時の対処|移行|アップグレード/u.test(text)) hits.push("recovery");
  return hits;
}

function matchPair(q: Enemy) {
  const type = q.questType;
  if (q.closed || q.questions?.length || q.needs === "read" || type === "explore" ||
      (q.status !== "lurking" && q.status !== "enraged")) return;
  const open = q.criteria.filter(c => !c.met && c.proof !== "human");
  if (!open.length) return;
  // Expedition requests append full Tavern pins, and even generated feature
  // steps request a regression test. Stick to this step's deliverable.
  const request = q.expedition ? open.find(c => c.id === "deliver")?.description : q.request || q.description;
  const goal = [q.name, request].join("\n").toLowerCase();
  const hits = clues(goal, type === "write");
  if (!hits.length && !q.expedition) {
    for (const c of open) hits.push(...clues(c.description.toLowerCase(), type === "write"));
  }
  const matches = new Set(hits.map(key => reasons[key]));
  if (matches.size > 1) return;
  // Old quests can lack a type. A monster's appearance isn't a recommendation.
  const fallback = type === "fix" ? "bug" : type === "build" ? "feature" : undefined;
  const reason = hits.length ? hits[0] : fallback;
  return reason && { pair: reasons[reason], reason };
}

export function recommendPair(world: World, q: Enemy) {
  const hint = matchPair(q);
  return hint && knowsPair(world, hint.pair) ? hint : undefined;
}

/** Never invite a substitute or offer half of a pair that cannot be completed. */
export function recommendRecruits(world: World, q: Enemy) {
  const hint = matchPair(q);
  if (!hint) return;
  const missing: string[] = [];
  for (const skill of pairTeachers(hint.pair)) {
    if (knowsTactic(world, skill)) continue;
    const mentor = PRACTICE_SPECIALISTS.find(p => p.specialty === skill);
    if (!mentor || world.party.some(c => c.id === mentor.id || c.name.toLowerCase() === mentor.name.toLowerCase())) return;
    missing.push(mentor.id);
  }
  return missing.length ? { ...hint, missing } : undefined;
}

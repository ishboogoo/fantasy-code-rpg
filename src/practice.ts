// The practice guild (`fcrpg play --demo`) may stage things for show: call in reinforcements, reveal a
// boss's next form, heal it, enrage it, or open new land. In a real guild, danger and progress come only
// from real work: a boss changes by itself when its task grows or a check fails, and land opens by playing.

import { scaleEnemy } from "./threat.ts";
import type { Enemy, EnemyKind, QuestType, World } from "./types.ts";

export function isPractice(world: World): boolean { return world.practice === true; }

export function practiceOnly(world: World): void {
  if (!isPractice(world)) throw new Error("That only works in the practice guild (fcrpg play --demo). In a real guild, bosses and new lands come from real work.");
}

// Six posters fit the opening board. Build later pages from the same families
// and proof rules. The artwork follows the task, never the quest number.
type Words = [en: string, ja: string];
interface Poster {
  id: string; kind: EnemyKind; type: QuestType; title: Words;
  checks?: [Words, Words, Words];
}
const posters: Poster[] = [
  { id: "q1", kind: "goblin", type: "fix", title: ["Login page crashes on empty email", "メール欄が空だとログイン画面が落ちる"] },
  { id: "q2", kind: "lich", type: "fix", title: ["Checkout fails for some users", "一部のお客さんが支払いできない"] },
  { id: "q3", kind: "mimic", type: "write", title: ["Update the setup guide", "使い始めの手順を直す"] },
  { id: "q4", kind: "golem", type: "build", title: ["Sort books by title", "本を題名順に並べる"], checks: [
    ["Books appear in title order", "本が題名順に並ぶ"],
    ["A test checks that two books with the same title both appear", "同じ題名の本が2冊あっても両方表示されることをテストで確認する"],
    ["Can you find a book easily?", "探したい本がすぐに見つかりますか？"],
  ] },
  { id: "q5", kind: "wyvern", type: "improve", title: ["Load photos faster", "写真を早く表示する"], checks: [
    ["The first photo appears sooner", "最初の写真が前より早く表示される"],
    ["A test checks that every photo still loads", "全ての写真が表示されることをテストで確認する"],
    ["Do the photos still look clear?", "写真は今もはっきり見えますか？"],
  ] },
  { id: "q6", kind: "dragon", type: "build", title: ["Build a team calendar", "みんなの予定表を作る"], checks: [
    ["Two people can see the same event", "2人が同じ予定を見られる"],
    ["A test checks that the event appears on its new date", "日付を変えると新しい日に予定が表示されることをテストで確認する"],
    ["Is it easy to see who is coming?", "誰が参加するかすぐに分かりますか？"],
  ] },
  { id: "q7", kind: "slime", type: "write", title: ["Fix the café sign", "喫茶店の看板を直す"], checks: [
    ["The café name is spelled correctly", "店名が正しく表示される"],
    ["A test checks the sign on a phone", "スマホでも看板が見えることをテストで確認する"],
    ["Can you read the whole sign?", "看板の文字を全部読めますか？"],
  ] },
  { id: "q8", kind: "orc", type: "build", title: ["Show stock levels", "商品の残りの数を表示する"], checks: [
    ["Selling an item lowers the count by one", "1個売ると残りが1個減る"],
    ["A test checks that the count stops at zero", "残りが0個で止まることをテストで確認する"],
    ["Can you tell what sold out?", "何が売り切れか分かりますか？"],
  ] },
  { id: "q9", kind: "dragon", type: "fix", title: ["Stop repeat crashes", "繰り返す異常終了を直す"], checks: [
    ["The app opens even after a failed save", "保存に失敗してもアプリが開く"],
    ["A test tries opening it three times", "3回続けて開くテストをする"],
    ["Is your last saved work still there?", "前に保存した内容が残っていますか？"],
  ] },
  { id: "q10", kind: "wyvern", type: "fix", title: ["Recover lost drafts", "下書きを復元する"], checks: [
    ["Closing the page saves a draft", "ページを閉じると下書きが保存される"],
    ["A test reopens the draft and checks its words", "開き直しても文章が残ることをテストで確認する"],
    ["Can you pick up where you left off?", "続きから書けますか？"],
  ] },
  { id: "q11", kind: "golem", type: "build", title: ["Build a folder tree", "フォルダーを木の形で表示する"], checks: [
    ["Each folder shows the folders inside it", "フォルダーの中にあるフォルダーが見える"],
    ["A test opens and closes a folder", "フォルダーを開いて閉じるテストをする"],
    ["Can you tell where a file belongs?", "ファイルの場所が分かりますか？"],
  ] },
  { id: "q12", kind: "slime", type: "fix", title: ["Stop button flicker", "ボタンのちらつきを直す"], checks: [
    ["The button stays visible while the page loads", "読み込み中もボタンが見える"],
    ["A test checks that one click sends one order", "1回押すと注文が1件だけ入ることをテストで確認する"],
    ["Does the button stay still?", "ボタンの位置は安定していますか？"],
  ] },
  { id: "q13", kind: "goblin", type: "fix", title: ["Fix broken links", "リンク切れを直す"], checks: [
    ["The help link opens the right page", "ヘルプのリンクで正しいページが開く"],
    ["A test follows every help link", "ヘルプのリンクを全て開くテストをする"],
    ["Can you get back to the start?", "最初のページに戻れますか？"],
  ] },
  { id: "q14", kind: "orc", type: "improve", title: ["Simplify a menu maze", "迷路のようなメニューを整理する"], checks: [
    ["Settings opens in two clicks or fewer", "2回以内の操作で設定が開く"],
    ["A test checks every old option is still there", "今までの項目が全て残ることをテストで確認する"],
    ["Is it easy to find the sound controls?", "音の設定はすぐに見つかりますか？"],
  ] },
  { id: "q15", kind: "lich", type: "fix", title: ["Remove ghost alerts", "消した通知の再表示を止める"], checks: [
    ["A dismissed alert stays gone after a restart", "再起動しても消した通知が戻らない"],
    ["A test checks new alerts still appear", "新しい通知が出ることをテストで確認する"],
    ["Do you see only the alerts you expect?", "必要な通知だけが見えますか？"],
  ] },
  { id: "q16", kind: "mimic", type: "write", title: ["Write a recipe book", "レシピ集を書く"], checks: [
    ["Each recipe lists the ingredients first", "各レシピの最初に材料が載っている"],
    ["A test checks every recipe has steps", "全てのレシピに手順があることをテストで確認する"],
    ["Can you follow a recipe from start to finish?", "最初から最後まで作り方が分かりますか？"],
  ] },
];
const originalChecks: Words[] = [["It works", "正しく動く"], ["Tests cover it", "テストで確認できる"], ["It looks right to you", "自分で見て問題がない"]];
const ids = ["works", "tests", "looks"];

/** Fresh enemies only for a newly created practice guild. */
export function practiceEnemies(): Enemy[] {
  return posters.map(({ id, kind, type, title: [name], checks = originalChecks }) => scaleEnemy({
    id, name, kind, questType: type, description: name, request: name, level: 2, status: "lurking",
    budget: { gold: 1, maxTurns: 6 }, approved: true,
    criteria: checks.map(([description], i) => ({ id: ids[i], description, proof: i === 2 ? "human" : "judge", met: false })),
  }, { keepKind: true }));
}

/** Only translate supplied text in the Japanese practice view. Leave the
 * saved quest and any player edits alone. */
export function translatePracticePoster(q: {
  id: string; name: string; kind: EnemyKind; request: string; conditions: { id: string; text: string }[];
}): void {
  const poster = posters.find((p) => p.id === q.id && p.kind === q.kind && p.title[0] === q.name);
  if (!poster) return;
  if (q.request === q.name) q.request = poster.title[1];
  q.name = poster.title[1];
  for (const k of q.conditions) {
    const check = (poster.checks ?? originalChecks)[ids.indexOf(k.id)];
    if (check && k.text === check[0]) k.text = check[1];
  }
}

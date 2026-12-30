// Deliberately plain text. Progress is a private bookmark, separate from
// the instructions. Nothing here opens an app, runs a tool or proves a quest.
export interface Walkthrough {
  title: string;
  steps: { action: string; expect: string; stuck: string }[];
}
const invalid = "Give the guide a title and complete every field for each step.";

function text(input: unknown, limit = 140) {
  if (typeof input !== "string" || !input.trim() || input.length > limit || /[\u0000-\u001f\u007f]/.test(input))
    throw new Error(invalid);
  return input.trim();
}

export function walkthrough(input: unknown): Walkthrough {
  if (!input || typeof input !== "object" || Object.keys(input).sort().join() !== "steps,title")
    throw new Error(invalid);
  const { title, steps } = input as Walkthrough;
  if (!Array.isArray(steps) || !steps.length || steps.length > 8) throw new Error(invalid);
  return { title: text(title, 48), steps: steps.map(s => {
    if (!s || typeof s !== "object" || Object.keys(s).sort().join() !== "action,expect,stuck") throw new Error(invalid);
    return { action: text(s.action), expect: text(s.expect), stuck: text(s.stuck) };
  }) };
}

export function guideText(guide: Walkthrough, lang: "en" | "ja") {
  const ja = lang === "ja";
  return [(ja ? "手順書" : "Guide") + " · " + guide.title, ...guide.steps.map((s, i) =>
    (i + 1) + ". " + s.action + (ja ? "\n確認 · " : "\nExpect · ") + s.expect +
    (ja ? "\n困ったら · " : "\nIf stuck · ") + s.stuck)].join("\n");
}

export function guidePrompt(ja: boolean) {
  return (ja
    ? "アプリ外でプレイヤーが行う手順を日本語で JSON だけで提案する。題名は48文字以内。各手順は具体的な操作、目に見える結果、困った時の安全な対処を各140文字以内で。1〜4手順。秘密や支払いを求めず、完了したと決めつけない。"
    : "Propose a manual guide for the player outside the game. English JSON only. Title up to 48 characters. Give 1–4 steps, each with a specific action, visible expected result and safe fallback. Each field at most 140 characters. Never request secrets or payment or claim completion.") +
    '\n{"title":"…","steps":[{"action":"…","expect":"…","stuck":"…"}]}';
}

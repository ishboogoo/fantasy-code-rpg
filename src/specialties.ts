// A lesson changes the order of investigation, never assignments or proof.
import { PRACTICE_SPECIALISTS } from "./roster.ts";
import type { Character, Criterion, Enemy, Specialty, World } from "./types.ts";
import type { Handoff } from "./memory.ts";

export function knowsTactic(world: World, value: unknown): value is Specialty {
  const guest = PRACTICE_SPECIALISTS.find(p => p.specialty === value);
  return !!guest && world.party.some(c => c.adapter === "mock" && c.id === guest.id &&
    c.job === guest.job && c.specialty === guest.specialty);
}

export function learnedTactic(world: World, value: unknown): Specialty | undefined {
  if (value === undefined) return;
  if (!knowsTactic(world, value)) throw new Error("Choose a tactic from a specialist in your guild.");
  return value;
}

const lessons: Record<Specialty, { clue: RegExp; opening: string; follow: string; report: string }> = {
  cartographer: {
    clue: /input|output|data|format|save|load|import|export|入力|出力|保存|読み込|データ/i,
    opening: "Trace one concrete input through its transformations to the output. Locate the consumer before editing the producer.",
    follow: "Trace the changed path through the next consumer and check that the same example still arrives intact.",
    report: "Name the affected functions and the first uncertain connection.",
  },
  mason: {
    clue: /first|basic|minimum|simple|create|add|start|最初|基本|最小|作成|追加|開始/i,
    opening: "Build the smallest working path for one example. Check that slice before extending it. Defer unrelated refactors.",
    follow: "Try the existing slice first. Add only the next missing piece and check the combined path.",
    report: "Give the smallest working example and what remains outside it.",
  },
  tracker: {
    clue: /repro|regress|crash|error|fail|bug|再発|再現|不具合|エラー|失敗/i,
    opening: "Capture a minimal failing case before editing. Isolate the cause, then replay the identical case after the fix.",
    follow: "Replay the earlier failing case on this revision before changing anything else. Narrow any difference to its cause.",
    report: "Give exact reproduction steps and both observations. If it never failed, say so.",
  },
  sentinel: {
    clue: /empty|limit|invalid|missing|edge|negative|boundary|timeout|空|上限|不正|境界|範囲外|未入力/i,
    opening: "Pair a normal example with a boundary or missing-value case. Check both for unintended changes.",
    follow: "Challenge the changed path at its nearest boundary, then repeat the ordinary path as a control.",
    report: "Give both inputs, expected behavior and observations. Label untested cases.",
  },
  herald: {
    clue: /user|help|first.time|newcomer|walkthrough|onboard|guide|初心|初めて|手順|案内|使い方/i,
    opening: "Walk the requested path from a new user's starting point without assuming saved state. Find the first confusing step.",
    follow: "Follow the revised steps as a newcomer. Check the first place a user might get stuck.",
    report: "Give plain-language steps and expected visible results. Leave subjective decisions to the player.",
  },
  navigator: {
    clue: /restore|rollback|back.?up|revert|upgrade|migrat|recover|復元|復旧|戻す|移行|更新/i,
    opening: "Identify what state could change and a reversible local path. Check prerequisites and define a smoke test before making changes.",
    follow: "Review the changed files for state a simple revert would miss. Verify the local smoke test if permitted.",
    report: "List a safe local rollback plan, what to preserve, and how to confirm recovery. Do not revert, publish or deploy.",
  },
};

function preference(id: Specialty, c: Criterion): number {
  if (lessons[id].clue.test(c.description)) return 2;
  if (id === "herald") return Number(c.proof === "human");
  if (id === "tracker" || id === "sentinel") return Number(!!c.check);
  return Number(!c.check && c.proof !== "human");
}

/** Use only the worker's own conditions. Keep the original list and check numbers intact. */
export function tacticBrief(id: Specialty, hero: Character, enemy: Enemy, memory?: Handoff, part?: string[],
    checks: { id: string; n: number }[] = []): string {
  const lesson = lessons[id];
  const owners = memory?.team?.owners;
  const scope = enemy.criteria.filter(c => !c.met && (part ? part.includes(c.id)
    : !owners?.length || owners.some(o => o.condition === c.id && o.hero === hero.id)));
  const available = scope.filter(c => !memory?.passing?.includes(c.id));
  const priority = (c: Criterion) => memory?.failing?.includes(c.id) ? 3 : preference(id, c);
  const focus = available.sort((a, b) => priority(b) - priority(a))[0];
  const continuing = memory?.turns.some(t => t.state === "current");
  const check = focus && checks.find(k => k.id === focus.id);
  const when = id === "tracker" ? "before and after the fix" : id === "mason" ? "after the smallest slice" : "to verify the example";
  const target = focus ? "Start with condition " + (enemy.criteria.indexOf(focus) + 1) +
    " in the original list" + (memory?.failing?.includes(focus.id) ? " (failed here)." : ".")
    : "Support your assignment. Do not take over someone else's work.";
  return [
    "## Player tactic · " + id,
    target,
    continuing ? lesson.follow : lesson.opening,
    hero.tier === 0 ? "Read only. Describe proposed changes instead of editing." : "",
    "Stay within your assignment and permissions. If a step is unavailable, report the gap.",
    check ? "Use `fcrpg check " + check.n + "` " + when + " within your existing budget." : "",
    "Handoff request. " + lesson.report,
  ].filter(Boolean).join("\n");
}

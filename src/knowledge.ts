// Knowledge-level modes: the same facts, told at five depths.
// Beginner is everyday English with analogies. Hardcore is dense metrics.
// The engine stores facts; this layer chooses the words. Pure, no I/O.

export const KNOWLEDGE_LEVELS = ["beginner", "apprentice", "adventurer", "veteran", "hardcore"] as const;
export type KnowledgeLevel = (typeof KNOWLEDGE_LEVELS)[number];

export const KNOWLEDGE_LABELS: Record<KnowledgeLevel, string> = {
  beginner: "Beginner",
  apprentice: "Apprentice",
  adventurer: "Engineer", // saved as "adventurer"; shown with a name the play style of that name doesn't share
  veteran: "Veteran",
  hardcore: "Hardcore",
};

export function isKnowledgeLevel(value: unknown): value is KnowledgeLevel {
  return typeof value === "string" && (KNOWLEDGE_LEVELS as readonly string[]).includes(value);
}

/** The saved id for what someone typed: an id, or the name a level is shown with. */
export function knowledgeId(typed: string): KnowledgeLevel | undefined {
  return KNOWLEDGE_LEVELS.find((id) => id === typed || KNOWLEDGE_LABELS[id].toLowerCase() === typed.toLowerCase());
}

export function knowledgeOf(settings?: { knowledge?: string } | null): KnowledgeLevel {
  return isKnowledgeLevel(settings?.knowledge) ? settings!.knowledge as KnowledgeLevel : "adventurer";
}

/** How a hooked-up hero should write its battle summary. */
export function summaryStyle(level: KnowledgeLevel): string {
  switch (level) {
    case "beginner":
      return "Write your handoff in plain everyday English. No jargon. If you mention a test, a type check, or a rollback, say what that means in one short sentence.";
    case "apprentice":
      return "Write your handoff in approachable developer language. Name the files you touched and whether checks passed, without assuming expert vocabulary.";
    case "adventurer":
      return "Write a practical engineering handoff: files changed, checks run, remaining risk.";
    case "veteran":
      return "Write a concise architecture and risk handoff: coupling, blast radius, what is proven vs claimed.";
    case "hardcore":
      return "Write a terse tactical handoff: exact paths, symbols, failing assertions, exit codes, and diff stats. No pep talk.";
  }
}

export interface ExplainVars {
  [key: string]: string | number | boolean | undefined;
}

function n(v: ExplainVars, key: string, fallback = 0): number {
  const x = Number(v[key]);
  return Number.isFinite(x) ? x : fallback;
}
function s(v: ExplainVars, key: string, fallback = ""): string {
  return v[key] === undefined || v[key] === null ? fallback : String(v[key]);
}

type Lines = Record<KnowledgeLevel, string>;

function pick(level: KnowledgeLevel, lines: Lines, vars: ExplainVars = {}): string {
  return lines[level].replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? "" : String(vars[k])));
}

/** Affinity one-liners. `id` is the mechanical trait, e.g. "weak-tests". */
export function explainAffinity(level: KnowledgeLevel, id: string, vars: ExplainVars = {}): string {
  const table: Record<string, Lines> = {
    "weak-tests": {
      beginner: "This quest is weak to tests. A test is a small check that proves the work still behaves. {tests} test file(s) already exist, so a careful hero can use them as a safety net.",
      apprentice: "Weak to tests: {tests} test file(s) are present. Running them after each change will catch breakage early.",
      adventurer: "Weak: Tests — {tests} test file(s) on disk. Prefer a Cleric or a test-gate weapon.",
      veteran: "Weak: Tests. {tests} test files; checks can prove HP without a judge. Regression risk is measurable.",
      hardcore: "Weak:Tests tests={tests} checks={checks} paths={paths}",
    },
    "armor-coupling": {
      beginner: "This file is used by {callers} other parts of your app, so changing it carefully prevents surprises. Think of it as a hallway many rooms open onto.",
      apprentice: "High coupling: about {callers} other file(s) import or call this area. A small edit can ripple.",
      adventurer: "Armor: High-Coupling — {callers} caller(s). Guard the hot files before a Fighter turn.",
      veteran: "Armor: High-Coupling. Fan-in {callers} on {paths}. Prefer Mage contract + locked scope.",
      hardcore: "Armor:High-Coupling fan-in={callers} hot={paths}",
    },
    "status-flaky": {
      beginner: "Some checks here look flaky: they can fail even when the code is fine, like a door that sticks on humid days. Re-run before trusting a single red result.",
      apprentice: "Trouble: Flaky. {signals} sign(s) of timing or retry-sensitive tests. Confirm a failure twice.",
      adventurer: "Trouble: Flaky — {signals} fragility signal(s). Foresight before spending a full turn.",
      veteran: "Trouble: Flaky. Signals={signals} in {paths}. Do not treat one red run as proof.",
      hardcore: "Trouble:Flaky signals={signals} paths={paths}",
    },
    "immune-diff": {
      beginner: "This quest shrugs off huge dumps of changes. A giant rewrite is hard to review, like trying to spot one typo in a whole notebook at once. Small, focused edits work better.",
      apprentice: "Immune to big diffs: the area is already large ({loc} lines). Keep the change small.",
      adventurer: "Immune: Big Diffs — ~{loc} LOC in play. Armor with a diff cap.",
      veteran: "Immune: Big Diffs. Surface ~{loc} LOC. Large patches hide regressions; cap the turn.",
      hardcore: "Immune:Big-Diffs loc={loc} files={files}",
    },
    "armor-types": {
      beginner: "This code is strict about types. A type is a label that says what kind of value belongs where, like a mailbox that only accepts letters of one size. Guessing names will bounce.",
      apprentice: "Type-strict: {types} type/interface declaration(s). Match the existing shapes.",
      adventurer: "Armor: Type-Strict — {types} type declaration(s). Mage contract first.",
      veteran: "Armor: Type-Strict. {types} named types; hallucinated APIs will fail typecheck.",
      hardcore: "Armor:Type-Strict decls={types} ts={ts}",
    },
  };
  const lines = table[id] ?? {
    beginner: s(vars, "label", id),
    apprentice: s(vars, "label", id),
    adventurer: s(vars, "label", id),
    veteran: s(vars, "label", id),
    hardcore: s(vars, "label", id),
  };
  return pick(level, lines, vars);
}

export function explainTelegraph(level: KnowledgeLevel, vars: ExplainVars = {}): string {
  return pick(level, {
    beginner: "Before this turn: changing these files could surprise {callers} other part(s) of the app. {tests} test(s) watch this area. {risk}",
    apprentice: "Telegraph: {files} file(s) in the blast radius, {callers} caller(s), {tests} related test(s). {risk}",
    adventurer: "Telegraph — blast radius {files} file(s), fan-in {callers}, tests {tests}. {risk}",
    veteran: "Telegraph: radius={files} fan-in={callers} tests={tests} critical={critical}. {risk}",
    hardcore: "TELEGRAPH files={files} fan-in={callers} tests={tests} critical={critical} loc={loc} {risk}",
  }, vars);
}

export function explainStatus(level: KnowledgeLevel, id: string, vars: ExplainVars = {}): string {
  const table: Record<string, Lines> = {
    "scope-creep": {
      beginner: "Scope Creep: the work spilled outside the agreed area, like painting past the tape on a wall. Later heroes should stay inside {scope}.",
      apprentice: "Scope Creep: edits landed outside the battlefield ({files}).",
      adventurer: "Trouble: Scope Creep — {files} outside {scope}.",
      veteran: "Scope Creep. Off-field paths: {files}. Battlefield={scope}.",
      hardcore: "TROUBLE scope-creep files={files} scope={scope}",
    },
    "tunnel-vision": {
      beginner: "Tunnel Vision: the same check failed {n} turns in a row. Repeating the same swing is not helping; try a different hero or a scout look.",
      apprentice: "Tunnel Vision: `{check}` failed {n} consecutive turn(s).",
      adventurer: "Trouble: Tunnel Vision — `{check}` ×{n}.",
      veteran: "Tunnel Vision. Check `{check}` failed {n} turns; last exit {code}.",
      hardcore: "TROUBLE tunnel-vision check={check} n={n} exit={code}",
    },
    "hallucinated-api": {
      beginner: "Hallucinated API: the code mentions a name that does not exist, like calling a shop that is not on this street. A type check is the spell that catches made-up names.",
      apprentice: "Hallucinated API: typecheck/import error — {detail}",
      adventurer: "Trouble: Hallucinated API — {detail}",
      veteran: "Hallucinated API. Missing symbol/import: {detail}",
      hardcore: "TROUBLE hallucinated-api {detail}",
    },
    "over-engineered": {
      beginner: "Over-Engineered: the change is much bigger than this small quest needs ({loc} lines for a level {level} job). Extra machinery makes later fixes harder.",
      apprentice: "Over-Engineered: {loc} lines changed on a Lv {level} quest (budget ~{budget} lines).",
      adventurer: "Trouble: Over-Engineered — {loc} LOC vs Lv {level} (cap {budget}).",
      veteran: "Over-Engineered. Diff {loc} LOC / {files} files on Lv {level}; expected ≤{budget} LOC.",
      hardcore: "TROUBLE over-engineered loc={loc} files={files} lv={level} cap={budget}",
    },
  };
  return pick(level, table[id] ?? { beginner: id, apprentice: id, adventurer: id, veteran: id, hardcore: id }, vars);
}

export function explainCombo(level: KnowledgeLevel, id: string, vars: ExplainVars = {}): string {
  const table: Record<string, Lines> = {
    "contract-strike": {
      beginner: "Contract Strike: the Mage writes a clear promise (types and a failing test) first, then the Fighter builds exactly to that promise without rewriting the test. Like drawing the outline before painting.",
      apprentice: "Contract Strike (Mage + Fighter): Mage adds types and a failing acceptance test; Fighter implements against that contract and leaves the test alone.",
      adventurer: "Combo: Contract Strike — Mage locks types/tests, Fighter implements. Cross-provider preferred.",
      veteran: "Contract Strike. Mage emits interface + red test; Fighter must not mutate contract tests. Pair {a}/{b} vendors {va}/{vb}.",
      hardcore: "COMBO contract-strike mage={a} fighter={b} cross={cross}",
    },
    "adversarial-cleanse": {
      beginner: "Adversarial Cleanse: after the Fighter's work passes the existing checks, a Cleric from another helper tries to break it with extra edge-case tests before the turn closes.",
      apprentice: "Adversarial Cleanse (Fighter + Cleric): once current tests pass, a Cleric writes regression tests that try to break the diff.",
      adventurer: "Combo: Adversarial Cleanse — Cleric attacks the Fighter's green diff with edge cases.",
      veteran: "Adversarial Cleanse. Post-green Cleric adds failing-first edge tests. Cross-provider={cross}.",
      hardcore: "COMBO adversarial-cleanse fighter={a} cleric={b} cross={cross}",
    },
  };
  return pick(level, table[id] ?? { beginner: id, apprentice: id, adventurer: id, veteran: id, hardcore: id }, vars);
}

export function explainCommand(level: KnowledgeLevel, id: string, vars: ExplainVars = {}): string {
  const table: Record<string, Lines> = {
    continue: {
      beginner: "Continue: let the next hero take their turn from this save point.",
      apprentice: "Continue to the next turn.",
      adventurer: "Continue.",
      veteran: "Continue from save {sha}.",
      hardcore: "CMD continue sha={sha}",
    },
    "tag-in": {
      beginner: "Tag-In: swap the hero who just fought for someone on the bench, starting from this same save point. They get a short note of what was tried and what failed, like handing a teammate the map.",
      apprentice: "Tag-In: bench {from} and bring in {to} on this save point, with a Chronicle summary.",
      adventurer: "Tag-In {from} → {to} at save {sha}.",
      veteran: "Tag-In: replace {from} with {to}; restore worktree to {sha}; pass failure summary.",
      hardcore: "CMD tag-in from={from} to={to} sha={sha}",
    },
    guard: {
      beginner: "Guard / Lock Scope: freeze files that already pass so later heroes cannot accidentally undo that good work. Like putting a glass case over a finished puzzle.",
      apprentice: "Guard: lock {files} so later turns cannot change them.",
      adventurer: "Guard locked: {files}.",
      veteran: "Guard: freeze {files} at content hash; subsequent diffs restore on drift.",
      hardcore: "CMD guard files={files} sha={sha}",
    },
    phoenix: {
      beginner: "Rewind: take the battle back to the previous save point. A rollback means putting the files back the way they were, like using undo on the whole turn.",
      apprentice: "Rewind: restore the worktree to save {sha} without ending the battle.",
      adventurer: "Rewind → {sha}.",
      veteran: "Rewind: git reset --hard {sha}; later save points discarded; battle continues.",
      hardcore: "CMD rewind to={sha} from={from}",
    },
    libra: {
      beginner: "Foresight (Scout): a cheap look at the current changes to guess whether the checks will pass, before spending another full turn. Like peeking at the recipe before baking.",
      apprentice: "Foresight: read-only scout of the diff. Prediction: {predict}. {detail}",
      adventurer: "Foresight: {predict}. {detail}",
      veteran: "Foresight scout: predict={predict} checks={checks} typecheck={typecheck} loc={loc}. {detail}",
      hardcore: "FORESIGHT predict={predict} checks={checks} tsc={typecheck} loc={loc} exit={code} {detail}",
    },
    esuna: {
      beginner: "Clean Sweep: a focused cleanup that treats the current trouble before the judges score the battle. Like wiping mud off boots before coming inside.",
      apprentice: "Clean Sweep: tidy up {status} with a short, targeted pass.",
      adventurer: "Clean Sweep vs {status}.",
      veteran: "Clean Sweep: revert noise from {status}; keep proven files.",
      hardcore: "CMD sweep trouble={status}",
    },
    overdrive: {
      beginner: "Rally: the party's special meter is full. Spend it on a tough quest so several helpers try solutions at once and a judge picks the strongest.",
      apprentice: "Rally ready ({meter}%). Spend it on a 3-API Council Pincer or an extended reasoning burst.",
      adventurer: "Rally {meter}% — Council Pincer available on bosses / high-level quests.",
      veteran: "Rally {meter}%. Spend unlocks 3-provider parallel propose + judge select.",
      hardcore: "RALLY meter={meter} spend=council-pincer providers={providers}",
    },
  };
  return pick(level, table[id] ?? { beginner: id, apprentice: id, adventurer: id, veteran: id, hardcore: id }, vars);
}

export function explainGear(level: KnowledgeLevel, slot: string, name: string, vars: ExplainVars = {}): string {
  return pick(level, {
    beginner: "{slot}: {name}. {plain}",
    apprentice: "{slot} {name} — {plain}",
    adventurer: "{slot}: {name}. {tech}",
    veteran: "{slot}={name}. {tech}",
    hardcore: "GEAR {slot}={id} {tech}",
  }, { slot, name, ...vars });
}

export function explainCouncil(level: KnowledgeLevel, vars: ExplainVars = {}): string {
  return pick(level, {
    beginner: "The judges looked at the work. Result: {outcome}. {notes}",
    apprentice: "Council verdict: {outcome} ({correct}% of the goals). {notes}",
    adventurer: "Verdict {outcome} · correctness {correct}% · judged by {who}. {notes}",
    veteran: "Council {outcome} correctness={correct} quality={quality} by {who}. {notes}",
    hardcore: "VERDICT {outcome} c={correct} q={quality} by={who} {notes}",
  }, vars);
}

export function knowledgeBanner(level: KnowledgeLevel): string {
  return pick(level, {
    beginner: "Knowledge level: Beginner — plain words, everyday analogies.",
    apprentice: "Knowledge level: Apprentice — approachable developer explanations.",
    adventurer: "Knowledge level: Engineer — practical engineering terms.",
    veteran: "Knowledge level: Veteran — architecture and risk.",
    hardcore: "Knowledge level: Hardcore — metrics, paths, exit codes.",
  });
}

// Cross-API combo techs: named handoff chains when compatible jobs pair in battle.
// The registry is data; battle.ts applies the prompts and records outcomes.

import type { AdapterKind, Character, JobLine } from "./types.ts";
import { vendor } from "./party.ts";

export interface ComboDef {
  id: string;
  name: string;
  jobs: [JobLine, JobLine];
  /** Prefer two different AI companies. */
  crossProvider: boolean;
  summary: string;
}

export const COMBOS: ComboDef[] = [
  {
    id: "contract-strike",
    name: "Contract Strike",
    jobs: ["mage", "fighter"],
    crossProvider: true,
    summary: "Mage writes strict types and failing acceptance tests; Fighter implements against that contract.",
  },
  {
    id: "adversarial-cleanse",
    name: "Adversarial Cleanse",
    jobs: ["fighter", "cleric"],
    crossProvider: true,
    summary: "After the Fighter's checks pass, a Cleric writes edge-case tests that try to break the diff.",
  },
];

export function comboById(id: string): ComboDef | undefined {
  return COMBOS.find((c) => c.id === id);
}

export function registerCombo(def: ComboDef): void {
  const i = COMBOS.findIndex((c) => c.id === def.id);
  if (i >= 0) COMBOS[i] = def;
  else COMBOS.push(def);
}

export interface ComboMatch {
  combo: ComboDef;
  first: Character;
  second: Character;
  cross: boolean;
}

function jobsMatch(a: Character, b: Character, jobs: [JobLine, JobLine]): boolean {
  return (a.job === jobs[0] && b.job === jobs[1]) || (a.job === jobs[1] && b.job === jobs[0]);
}

/** Combos the assembled party can fire, in registry order. */
export function eligibleCombos(party: Character[]): ComboMatch[] {
  const out: ComboMatch[] = [];
  for (const combo of COMBOS) {
    for (let i = 0; i < party.length; i++) {
      for (let j = i + 1; j < party.length; j++) {
        const a = party[i], b = party[j];
        if (!jobsMatch(a, b, combo.jobs)) continue;
        const first = a.job === combo.jobs[0] ? a : b;
        const second = first === a ? b : a;
        out.push({ combo, first, second, cross: vendor(first.adapter) !== vendor(second.adapter) });
      }
    }
  }
  return out;
}

/** Combo that should shape this hero's turn, given who acted last. */
export function comboForTurn(hero: Character, previous: Character | undefined, party: Character[]): ComboMatch | undefined {
  const pool = previous ? [previous, hero] : party;
  const hits = eligibleCombos(pool).filter((m) => m.first.id === hero.id || m.second.id === hero.id);
  if (!hits.length) return eligibleCombos(party).find((m) => m.first.id === hero.id || m.second.id === hero.id);
  // Prefer the ordered pair: previous then current.
  if (previous) {
    const ordered = hits.find((m) => m.first.id === previous.id && m.second.id === hero.id)
      ?? hits.find((m) => m.second.id === previous.id && m.first.id === hero.id);
    if (ordered) return ordered;
  }
  return hits[0];
}

export function comboPrompt(match: ComboMatch, hero: Character): string {
  const cross = match.cross ? " Cross-provider pair: keep the handoff explicit." : "";
  if (match.combo.id === "contract-strike") {
    if (hero.job === "mage") {
      return [
        "",
        "COMBO: CONTRACT STRIKE (you open).",
        "Write strict types/interfaces for the change, then write failing acceptance tests that encode the contract.",
        "Do not implement the production behaviour yet. Leave the tests red on purpose.",
        "Name the contract files in your handoff so the Fighter can implement against them without editing the tests.",
        cross,
      ].join("\n");
    }
    return [
      "",
      "COMBO: CONTRACT STRIKE (you close).",
      "Implement strictly against the Mage's types and acceptance tests.",
      "Do not alter the contract tests. If the contract is wrong, say so in the handoff instead of rewriting it.",
      cross,
    ].join("\n");
  }
  if (match.combo.id === "adversarial-cleanse") {
    if (hero.job === "cleric") {
      return [
        "",
        "COMBO: ADVERSARIAL CLEANSE.",
        "The Fighter's existing checks passed. Write edge-case and regression tests that try to break the current diff.",
        "Do not rewrite the implementation unless a test proves a real bug. Prefer a different provider's eye.",
        cross,
      ].join("\n");
    }
    return [
      "",
      "COMBO: ADVERSARIAL CLEANSE (you open).",
      "Make the existing checks pass with a focused change. A Cleric will try to break your diff afterwards.",
      cross,
    ].join("\n");
  }
  return `\nCOMBO: ${match.combo.name}. ${match.combo.summary}${cross}`;
}

export interface ComboOutcome {
  id: string;
  name: string;
  first: string;
  second: string;
  cross: boolean;
  ok: boolean;
  detail: string;
}

/** Contract Strike fails if the Fighter edited the Mage's test files. */
export function scoreContractStrike(mageTests: string[], fighterChanged: string[]): { ok: boolean; detail: string } {
  const touched = fighterChanged.filter((f) => mageTests.includes(f) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(f) && mageTests.some((t) => t === f));
  if (touched.length) return { ok: false, detail: `Fighter altered contract tests: ${touched.join(", ")}` };
  if (!mageTests.length) return { ok: false, detail: "Mage left no contract test files." };
  return { ok: true, detail: `Contract held across ${mageTests.length} test file(s).` };
}

export function scoreAdversarialCleanse(clericChanged: string[], checksPassed: boolean): { ok: boolean; detail: string } {
  if (!checksPassed) return { ok: false, detail: "Fighter checks had not passed, so the cleanse did not open." };
  const tests = clericChanged.filter((f) => /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\./.test(f));
  if (!tests.length) return { ok: false, detail: "Cleric wrote no edge-case tests." };
  return { ok: true, detail: `Cleric added ${tests.length} adversarial test file(s).` };
}

export function comboBanner(match: ComboMatch): string {
  return `⚡ ${match.combo.name}! ${match.first.name} + ${match.second.name}${match.cross ? " (cross-API)" : ""}`;
}

export function providersOf(party: Character[]): AdapterKind[] {
  return [...new Set(party.map((c) => c.adapter))];
}

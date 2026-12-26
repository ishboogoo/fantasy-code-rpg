// Live code-smell statuses detected from the battle diff and check history.

export type SmellId = "scope-creep" | "tunnel-vision" | "hallucinated-api" | "over-engineered";

export interface Smell {
  id: SmellId;
  label: string;
  vars: Record<string, string | number>;
}

export const SMELL_LABELS: Record<SmellId, string> = {
  "scope-creep": "Scope Creep",
  "tunnel-vision": "Tunnel Vision",
  "hallucinated-api": "Hallucinated API",
  "over-engineered": "Over-Engineered",
};

export interface SmellInput {
  changed: string[];
  battlefield?: string[];
  onField: (file: string) => boolean;
  failStreak: { check: string; n: number; code: number } | null;
  output: string;
  loc: number;
  files: number;
  questLevel: number;
}

const HALLUCINATION = /cannot find (module|name)|is not defined|TS2304|TS2307|ERR_MODULE_NOT_FOUND|Module not found|ImportError|unresolved import/i;

export function locBudget(level: number): number {
  return Math.max(40, level * 25);
}

export function detectSmells(input: SmellInput): Smell[] {
  const out: Smell[] = [];
  if (input.battlefield?.length) {
    const stray = input.changed.filter((f) => !input.onField(f));
    if (stray.length) out.push({ id: "scope-creep", label: SMELL_LABELS["scope-creep"], vars: { files: stray.join(","), scope: input.battlefield.join(",") } });
  }
  if (input.failStreak && input.failStreak.n >= 2) {
    out.push({ id: "tunnel-vision", label: SMELL_LABELS["tunnel-vision"], vars: { check: input.failStreak.check, n: input.failStreak.n, code: input.failStreak.code } });
  }
  if (HALLUCINATION.test(input.output)) {
    const detail = input.output.split("\n").find((l) => HALLUCINATION.test(l))?.slice(0, 160) ?? "missing symbol";
    out.push({ id: "hallucinated-api", label: SMELL_LABELS["hallucinated-api"], vars: { detail } });
  }
  const budget = locBudget(input.questLevel);
  if (input.loc > budget * 1.8 && input.loc >= 60) {
    out.push({ id: "over-engineered", label: SMELL_LABELS["over-engineered"], vars: { loc: input.loc, files: input.files, level: input.questLevel, budget } });
  }
  return out;
}

export function esunaPrompt(smells: Smell[]): string {
  const names = smells.map((s) => s.label).join(", ") || "noise";
  return [
    "",
    `CLEAN SWEEP: cure ${names}.`,
    "Do a focused cleanup only. Revert unrelated files, shrink the diff, restore missing imports to real symbols,",
    "and do not add new features. Keep passing tests passing.",
  ].join("\n");
}

export function canCastEsuna(job: string): boolean {
  return job === "cleric" || job === "thief";
}

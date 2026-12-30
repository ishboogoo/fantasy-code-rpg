// What the sparring tests share: a guild with heroes on a stand-in AI, and a match from start to payment.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { payFor, planMatch, readyMatch, runMatch, type MatchPick } from "../../src/spar.ts";
import { Store } from "../../src/store.ts";
import type { Character } from "../../src/types.ts";
import { standInClaude } from "./stand-in-claude.ts";

export const GROUND = join(import.meta.dirname, "..", "..", "assets", "sparring");
// The Chrome launcher needs system tools even while the heroes see only stand-ins.
export const browserPath = process.env.PATH;
const { log } = standInClaude(GROUND);

export const hero = (id: string, extra: Partial<Character> = {}): Character => ({ id, name: id[0].toUpperCase() + id.slice(1), adapter: "claude-code", job: "fighter", tier: 0, level: 3, xp: 5, totalXp: 5, records: {}, status: [], recruitedAt: "",
  mp: { max: 100, current: 100, refillHours: 5, lastRefill: new Date().toISOString() }, ...extra });

export function guild(...party: Character[]): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), "sp-spar-")), store = new Store(dir);
  store.init();
  const w = store.load(); w.party.push(...party); store.save(w);
  return { dir, store };
}

export async function match(dir: string, store: Store, pick: MatchPick) {
  const plan = planMatch(store.load(), store.root, pick);
  await readyMatch(store, plan, dir);
  const out = await runMatch({ store, plan, pace: 5 });
  const w = store.load(); payFor(w, out.costs); store.save(w);
  return { plan, ...out };
}

/** Every time the stand-in AI was started, and with what. */
export const starts = () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { me: string; cwd: string; prompt: string; tools: string; sources: string; home: string });

// Mid-battle save-point commands. Checkpoints are atomic files, like Wait-mode asks,
// so the CLI and the browser can answer the same pause.

import { existsSync, mkdirSync, readdirSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { readAnswer, recordAnswer } from "./answer.ts";

export type BattleCommand = "continue" | "tag-in" | "guard" | "phoenix" | "libra" | "esuna" | "overdrive";

/** What players type and read. The ids above stay as they are, so saved battles still load; the ids work when typed, too. */
const WORDS: Partial<Record<BattleCommand, string>> = { phoenix: "rewind", libra: "foresight", esuna: "sweep", overdrive: "rally" };

export function commandWord(id: BattleCommand): string { return WORDS[id] ?? id; }

export function commandFrom(typed: string): BattleCommand {
  const hit = (Object.keys(WORDS) as BattleCommand[]).find((id) => WORDS[id] === typed.toLowerCase());
  return hit ?? typed as BattleCommand;
}

/** A line typed at a save point, such as `guard src/a.ts`. Anything that isn't on offer continues the battle. */
export function answerFrom(line: string, offered: BattleCommand[]): { decision: BattleCommand; to?: string; files?: string[] } {
  const [typed = "", arg] = line.trim().split(/\s+/);
  const decision = commandFrom(typed);
  if (!offered.includes(decision)) return { decision: "continue" };
  return { decision, to: decision === "tag-in" ? arg : undefined, files: decision === "guard" && arg ? arg.split(",") : undefined };
}

export interface Checkpoint {
  id: string;
  battle: string;
  quest: string;
  turn: number;
  hero: string;
  sha: string;
  commands: BattleCommand[];
  bench: Array<{ id: string; name: string }>;
  lockable: string[];
  statuses: string[];
  at: string;
  status: "waiting" | "decided" | "expired";
  decision?: BattleCommand;
  to?: string;
  files?: string[];
  decidedAt?: string;
}

export class CheckpointBook {
  readonly dir: string;
  constructor(chronicleDir: string) { this.dir = join(chronicleDir, "checkpoints"); }

  private file(id: string): string { return join(this.dir, `${id}.json`); }

  private write(c: Checkpoint): void {
    mkdirSync(this.dir, { recursive: true });
    const tmp = this.file(c.id) + ".tmp";
    writeFileSync(tmp, JSON.stringify(c, null, 2));
    renameSync(tmp, this.file(c.id));
  }

  create(c: Omit<Checkpoint, "id" | "at" | "status">): Checkpoint {
    const row: Checkpoint = { id: randomUUID().slice(0, 6), at: new Date().toISOString(), status: "waiting", ...c };
    this.write(row);
    return row;
  }

  get(id: string): Checkpoint | undefined {
    const f = this.file(id);
    return existsSync(f) ? readAnswer<Checkpoint>(f) : undefined;
  }

  all(): Checkpoint[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir).filter((f) => f.endsWith(".json")).map((f) => readAnswer<Checkpoint>(join(this.dir, f)))
      .sort((a, b) => a.at.localeCompare(b.at));
  }

  waiting(): Checkpoint[] { return this.all().filter((c) => c.status === "waiting"); }

  decide(id: string, decision: BattleCommand, extra: { to?: string; files?: string[] } = {}): Checkpoint {
    const c = this.get(id);
    if (!c) throw new Error(`No checkpoint ${id}.`);
    if (c.status !== "waiting") throw new Error("That checkpoint was already answered.");
    if (!c.commands.includes(decision)) throw new Error(`Command ${commandWord(decision)} is not available here.`);
    if (decision === "tag-in" && !extra.to) throw new Error("Tag-In needs a hero to bring in.");
    const done: Checkpoint = { ...c, status: "decided", decision, to: extra.to, files: extra.files, decidedAt: new Date().toISOString() };
    if (recordAnswer(this.file(id), done) !== done) throw new Error("That checkpoint was already answered.");
    return done;
  }

  async wait(id: string, timeoutMs: number, pollMs = 300): Promise<Checkpoint> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const c = this.get(id);
      if (c && c.status !== "waiting") return c;
      if (Date.now() >= end) {
        const expired: Checkpoint = { ...(c as Checkpoint), status: "expired", decision: "continue", decidedAt: new Date().toISOString() };
        return recordAnswer(this.file(id), expired);
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
}

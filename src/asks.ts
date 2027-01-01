// Wait mode. When a hero tries something its rank doesn't allow yet, the
// Gatekeeper doesn't just say no: it pauses that hero and asks you. You can
// allow it once (logged, no effect on trust), deny it (the hero proposes the
// change instead), or hand the job to a hero who is allowed. If nobody answers
// in time, the answer is no. Forbidden actions (deleting your home folder,
// force-pushing, touching the harness's records) are never asked about.

import { existsSync, mkdirSync, readdirSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { readAnswer, recordAnswer } from "./answer.ts";
import type { Need } from "./gate.ts";
import type { AskStep } from "./question.ts";

export type AskDecision = "allow" | "deny" | "handoff";

export interface Ask {
  id: string;
  hero: string;
  quest?: string;
  tool: string;
  move: string;
  /** The short label of the battle screen. The player decides on `full`. */
  target: string;
  /** The whole request and, for publishing, its parts. Kept only while the question waits. */
  full?: string;
  steps?: AskStep[];
  more?: number;
  unclear?: boolean;
  need: Need;
  reason: string;
  at: string;
  status: "waiting" | "decided" | "expired";
  decision?: AskDecision;
  /** For a handoff: the hero who takes over. */
  to?: string;
  decidedAt?: string;
}

/** What each permission means, in plain words, for the question you are asked. */
export const NEED_WORDS: Record<Need, string> = {
  read: "read files", write: "change files", exec: "run a command", network: "use the internet",
  openPr: "push code or open a pull request", merge: "merge into the main branch", publish: "publish or deploy something", recruit: "call in helpers",
};

function closedQuestion(a: Ask): Error {
  return new Error(a.status === "expired"
    ? "That question was already closed: nobody answered in time."
    : "That question was already answered.");
}

/**
 * A command may hold a token, so the whole text and its parts go once the question is settled. The label stays, here and
 * in the Chronicle, like that of every other action. How much fits in it depends on the action: of a command, a file,
 * a web address or a search up to 48 characters, and of one of a quest's checks up to 80 with its number in front. Of a
 * connected tool it is the tool's whole name, however long, and nothing of what it was given.
 */
function settled(a: Ask): Ask {
  const { full, steps, more, unclear, ...rest } = a;
  return rest;
}

export class AskBook {
  readonly dir: string;
  constructor(chronicleDir: string) { this.dir = join(chronicleDir, "asks"); }

  private file(id: string): string { return join(this.dir, `${id}.json`); }

  private write(a: Ask): void {
    mkdirSync(this.dir, { recursive: true });
    const tmp = this.file(a.id) + ".tmp";
    writeFileSync(tmp, JSON.stringify(a, null, 2));
    renameSync(tmp, this.file(a.id)); // atomic: a reader never sees half a file
  }

  create(a: Omit<Ask, "id" | "at" | "status">): Ask {
    const ask: Ask = { id: randomUUID().slice(0, 6), at: new Date().toISOString(), status: "waiting", ...a };
    this.write(ask);
    return ask;
  }

  get(id: string): Ask | undefined {
    const f = this.file(id);
    return existsSync(f) ? readAnswer<Ask>(f) : undefined;
  }

  all(): Ask[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir).filter((f) => f.endsWith(".json")).map((f) => readAnswer<Ask>(join(this.dir, f)))
      .sort((a, b) => a.at.localeCompare(b.at));
  }

  waiting(): Ask[] { return this.all().filter((a) => a.status === "waiting"); }

  decide(id: string, decision: AskDecision, to?: string): Ask {
    const a = this.get(id);
    if (!a) throw new Error(`No question ${id}.`);
    if (a.status !== "waiting") throw closedQuestion(a);
    if (decision === "handoff" && !to) throw new Error("Say which hero should take over.");
    const done: Ask = { ...settled(a), status: "decided", decision, to: decision === "handoff" ? to : undefined, decidedAt: new Date().toISOString() };
    const result = recordAnswer(this.file(id), done);
    if (result !== done) throw closedQuestion(result);
    return done;
  }

  /** Wait for your answer. No answer in time means no. */
  async wait(id: string, timeoutMs: number, pollMs = 400): Promise<Ask> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const a = this.get(id);
      if (a && a.status !== "waiting") return a;
      if (Date.now() >= end) {
        const expired: Ask = { ...settled(a as Ask), status: "expired", decision: "deny", decidedAt: new Date().toISOString() };
        return recordAnswer(this.file(id), expired);
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
}

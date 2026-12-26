// Shared helpers for CLI adapters that read JSONL / stream-json output.
// Chunks can split a line, mix in ANSI colour, or include a broken line; the
// parsers skip the noise and keep every event they can read.

import type { TokenUsage } from "./adapter.ts";

const KEYISH = /\b(?:sk-ant-|sk-|AIza|or-)[A-Za-z0-9_\-]{8,}\b/g;
const ANSI = /\u001B(?:\[[0-9;?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001B\\)|[@-Z\\-_])/g;

/** Hide anything that looks like an API key before it reaches a player-facing error. */
export function redactSecrets(text: string): string {
  return text.replace(KEYISH, "[redacted]");
}

/** Drop terminal colour and cursor codes so a JSON line still parses. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, "");
}

/** Collect complete lines from arbitrarily chunked stdout or stderr. */
export class LineBuffer {
  private rest = "";

  push(chunk: string): string[] {
    this.rest += chunk;
    const parts = this.rest.split(/\r?\n/);
    this.rest = parts.pop() ?? "";
    return parts;
  }

  flush(): string {
    const last = this.rest;
    this.rest = "";
    return last;
  }
}

export interface JsonlParse {
  events: Record<string, unknown>[];
  leftover: string;
  malformed: number;
}

/** Parse JSONL, keeping valid objects and counting lines that are not JSON. */
export function parseJsonl(text: string): JsonlParse {
  const buf = new LineBuffer();
  const lines = [...buf.push(stripAnsi(text)), buf.flush()].filter((l) => l.trim());
  const events: Record<string, unknown>[] = [];
  let malformed = 0;
  let leftover = "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
      leftover += (leftover ? "\n" : "") + trimmed;
      malformed++;
      continue;
    }
    try {
      const value = JSON.parse(trimmed) as unknown;
      if (value && typeof value === "object" && !Array.isArray(value)) events.push(value as Record<string, unknown>);
      else malformed++;
    } catch {
      leftover += (leftover ? "\n" : "") + trimmed;
      malformed++;
    }
  }
  return { events, leftover, malformed };
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Token counts only when both sides are present numbers. Missing fields stay unknown. */
export function tokensOf(input: unknown, output: unknown): TokenUsage | undefined {
  const i = asNumber(input), o = asNumber(output);
  return i !== undefined && o !== undefined ? { input: i, output: o } : undefined;
}

export type CliKind = "codex" | "gemini";

const CLI_LABEL: Record<CliKind, string> = { codex: "Codex CLI", gemini: "Gemini CLI" };
const CLI_BIN: Record<CliKind, string> = { codex: "codex", gemini: "gemini" };
const CLI_INSTALL: Record<CliKind, string> = {
  codex: "npm install -g @openai/codex",
  gemini: "npm install -g @google/gemini-cli",
};
const CLI_LOGIN: Record<CliKind, string> = {
  codex: "codex login",
  gemini: "gemini",
};
const CLI_KEY: Record<CliKind, string> = {
  codex: "CODEX_API_KEY (or OPENAI_API_KEY)",
  gemini: "GEMINI_API_KEY (or GOOGLE_API_KEY)",
};

export function missingCliMessage(kind: CliKind): string {
  return `${CLI_LABEL[kind]} is not installed (\`${CLI_BIN[kind]}\` is not on PATH). Install it: ${CLI_INSTALL[kind]}. Then sign in with \`${CLI_LOGIN[kind]}\`, or set ${CLI_KEY[kind]}.`;
}

export function loginCliMessage(kind: CliKind): string {
  return `${CLI_LABEL[kind]} is installed but not signed in. Run \`${CLI_LOGIN[kind]}\`${kind === "gemini" ? " and sign in with Google" : ""}, or set ${CLI_KEY[kind]}.`;
}

export function quotaCliMessage(kind: CliKind): string {
  return `${CLI_LABEL[kind]} hit a rate limit or quota (HTTP 429). Wait for the limit to refill, then try again.`;
}

export function timeoutCliMessage(kind: CliKind, timeoutMs: number): string {
  return `${CLI_LABEL[kind]} timed out after ${timeoutMs} ms and was stopped. Try again, or split the quest into smaller ones.`;
}

/** Classify a CLI failure from exit text, without echoing secrets. */
export function classifyCliFailure(kind: CliKind, text: string, code: number, timedOut = false, timeoutMs = 0): string {
  const said = redactSecrets(stripAnsi(text)).trim();
  const lines = said.split("\n").map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/^Reading additional input from stdin/i.test(l));
  const head = (lines.find((l) => /error|not logged|login|quota|rate limit|429|auth/i.test(l)) ?? lines[0] ?? "").slice(0, 180);
  if (timedOut) return timeoutCliMessage(kind, timeoutMs);
  if (code === 127 || /ENOENT|not found|is not recognized/i.test(said)) return missingCliMessage(kind);
  if (/429|rate limit|quota|usage limit|resource.?exhausted|too many requests/i.test(said)) return quotaCliMessage(kind);
  if (/not logged in|not signed in|unauthenticated|unauthorized|please log ?in|login required|auth(?:entication)? (?:failed|required)|set an auth method|invalid api key|no api key|401|403/i.test(said)) {
    return loginCliMessage(kind);
  }
  const label = CLI_LABEL[kind];
  return `${label} exited ${code}${head ? `: ${head}` : ""}. Run \`fcrpg doctor\` for install and login steps.`;
}

export function looksLikeJsonl(text: string): boolean {
  return stripAnsi(text).split(/\r?\n/).some((l) => l.trim().startsWith("{"));
}

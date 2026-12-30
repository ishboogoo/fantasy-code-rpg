// The Tavern and Council describe the same limits. This is a display and
// planning projection. The adapters and hooks still enforce permissions.
import { permissionsFor } from "./rules.ts";
import type { AdapterKind, Character, Permissions } from "./types.ts";

const modes = {
  "claude-code": "cli", codex: "cli", "gemini-cli": "cli",
  "anthropic-api": "text", "openai-compatible": "text", mock: "practice", shell: "command",
} as const satisfies Record<AdapterKind, string>;

type Hero = Pick<Character, "adapter" | "tier" | "adapterConfig">;

export function capabilities(c: Hero) {
  const kind = Object.hasOwn(modes, c.adapter) ? modes[c.adapter] : "unknown";
  const p = permissionsFor(c.tier);
  const blocked = kind === "unknown" || !Number.isInteger(c.tier) || c.tier < 0 || c.tier > 4 ||
    (kind === "command" && (!p.exec || !c.adapterConfig?.command?.trim()));
  const tools = Object.keys(p).filter((k) => !blocked && kind !== "text" && p[k as keyof Permissions] === true);
  const mode = blocked ? "unavailable" : kind !== "cli" ? kind :
    p.exec ? "run" : p.write ? "edit" : "read";
  return { mode, tools };
}

export function canUse(c: Hero, need: keyof Permissions): boolean {
  return capabilities(c).tools.includes(need);
}

// The guild's saved AI keys (.fcrpg/secrets.env): which ones are in the environment, and who gets them.

/** Names of the keys that came from the guild's saved keys, so they can be left out where they aren't needed. */
const SAVED = "FCRPG_SAVED_KEYS";

/** Remember which keys the game itself put in the environment. */
export function markSaved(names: string[], env: NodeJS.ProcessEnv): void {
  const all = new Set([...(env[SAVED] ?? "").split(","), ...names].filter(Boolean));
  if (all.size) env[SAVED] = [...all].join(",");
}

/** The environment without the guild's saved keys (except the names in `keep`). Keys you exported yourself stay. */
export function withoutSavedKeys(env: NodeJS.ProcessEnv, keep: string[] = []): NodeJS.ProcessEnv {
  const out = { ...env };
  const saved = (env[SAVED] ?? "").split(",").filter(Boolean);
  for (const name of saved) if (!keep.includes(name)) delete out[name];
  const left = saved.filter((n) => keep.includes(n));
  if (left.length) out[SAVED] = left.join(","); else delete out[SAVED];
  return out;
}

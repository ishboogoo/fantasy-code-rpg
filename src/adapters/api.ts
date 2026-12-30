// Pay-per-token API adapters. These are text-only for now: API characters
// plan, review, and write scrolls, but they don't touch files until someone
// builds a tool-use loop for them (see ROADMAP: "API characters with hands").
// That makes them naturally safe at every tier.

import type { Adapter, AdapterRequest, AdapterResult } from "./adapter.ts";

/** USD per million tokens. Override per character with adapterConfig.priceIn / priceOut. */
function prices(req: AdapterRequest, defIn: number, defOut: number): [number, number] {
  const c = req.character.adapterConfig ?? {};
  return [Number(c.priceIn ?? defIn), Number(c.priceOut ?? defOut)];
}

function cost(inTok: number, outTok: number, [pin, pout]: [number, number]): number {
  return +((inTok * pin + outTok * pout) / 1_000_000).toFixed(6);
}

export const anthropicApi: Adapter = {
  kind: "anthropic-api",
  enforcement: "Text only — no file or shell access. Tavern requests cap reply tokens, not provider billing.",
  async run(req): Promise<AdapterResult> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return { output: "", costGold: 0, costMp: 0, turns: 0, error: "ANTHROPIC_API_KEY is not set" };
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      ...(req.tavernTokens ? { signal: AbortSignal.timeout(45000), redirect: "error" } as const : {}),
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: req.character.model ?? "claude-sonnet-5-5",
        max_tokens: req.tavernTokens ?? 4096,
        messages: [{ role: "user", content: req.prompt }],
      }),
    });
    const j = await res.json() as {
      content?: Array<{ type: string; text?: string }>;
      stop_reason?: string;
      usage?: { input_tokens: number; output_tokens: number };
      model?: string;
      error?: { message: string };
    };
    if (!res.ok) return { output: "", costGold: 0, costMp: 0, turns: 1, error: j.error?.message ?? `HTTP ${res.status}` };
    const text = (j.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
    const u = j.usage;
    const input = u?.input_tokens, output = u?.output_tokens;
    return {
      output: text,
      ...(req.tavernTokens && (j.stop_reason !== "end_turn" || j.content?.some(b => b.type !== "text"))
        ? { error: "Incomplete Tavern reply." } : {}),
      costGold: cost(input ?? 0, output ?? 0, prices(req, 3, 15)),
      costMp: 0,
      turns: 1,
      model: j.model ?? req.character.model ?? "claude-sonnet-5-5",
      ...(typeof input === "number" && typeof output === "number" ? { tokens: { input, output } } : {}),
    };
  },
};

/** Anything that speaks /chat/completions: OpenAI, OpenRouter, LiteLLM proxy, Ollama, vLLM… */
export const openaiCompatible: Adapter = {
  kind: "openai-compatible",
  enforcement: "Text only — no file or shell access. Tavern requests cap reply tokens, not provider billing.",
  async run(req): Promise<AdapterResult> {
    const cfg = req.character.adapterConfig ?? {};
    const standard = "https://api.openai.com/v1";
    const base = (cfg.baseUrl ?? standard).replace(/\/$/, "");
    // Local text servers may be keyless. Only the standard route inherits
    // the default key. Other providers must opt in with their own key name.
    const keyName = cfg.keyEnv ?? (base === standard ? "OPENAI_API_KEY" : undefined);
    const key = keyName && process.env[keyName];
    if (cfg.keyEnv && !key) return { output: "", costGold: 0, costMp: 0, turns: 0, error: "The selected API key is not set." };
    const res = await fetch(`${base}/chat/completions`, {
      ...(req.tavernTokens ? { signal: AbortSignal.timeout(45000), redirect: "error" } as const : {}),
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model: req.character.model, messages: [{ role: "user", content: req.prompt }],
        ...(req.tavernTokens ? { [base === standard ? "max_completion_tokens" : "max_tokens"]: req.tavernTokens } : {}),
      }),
    });
    const j = await res.json() as {
      choices?: Array<{ finish_reason?: string; message?: { content?: string; tool_calls?: unknown; function_call?: unknown } }>;
      usage?: { prompt_tokens: number; completion_tokens: number };
      model?: string;
      error?: { message: string };
    };
    if (!res.ok) return { output: "", costGold: 0, costMp: 0, turns: 1, error: j.error?.message ?? `HTTP ${res.status}` };
    const u = j.usage;
    const input = u?.prompt_tokens, output = u?.completion_tokens;
    return {
      output: j.choices?.[0]?.message?.content ?? "",
      ...(req.tavernTokens && (j.choices?.length !== 1 || j.choices[0].finish_reason !== "stop" ||
        j.choices[0].message?.tool_calls || j.choices[0].message?.function_call) ? { error: "Incomplete Tavern reply." } : {}),
      costGold: cost(input ?? 0, output ?? 0, prices(req, 0, 0)),
      costMp: 0,
      turns: 1,
      ...(j.model || req.character.model ? { model: j.model ?? req.character.model } : {}),
      ...(typeof input === "number" && typeof output === "number" ? { tokens: { input, output } } : {}),
    };
  },
};

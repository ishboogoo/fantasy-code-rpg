// Guided onboarding for the terminal: doctor, setup, test, and applying a starter party.
// Non-interactive runs (CI, tests, pipes) never prompt.

import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { Store } from "./store.ts";
import { box } from "./render.ts";
import {
  applyStarterParty, discoverProviders, formatDoctor, loadSecrets, proposeStarterParty,
  saveSecret, statusWords, testProvider, type ProviderCard, type StarterPlan,
} from "./providers.ts";

export async function runDoctor(projectDir: string, json = false): Promise<ProviderCard[]> {
  loadSecrets(projectDir);
  const cards = await discoverProviders({ projectDir, live: false });
  if (json) {
    console.log(JSON.stringify({ providers: cards, starter: proposeStarterParty(cards) }, null, 2));
    return cards;
  }
  const ready = cards.filter((c) => c.status === "ready").length;
  console.log(box("GUILD SETUP · DOCTOR", [
    `${ready} provider(s) ready on this computer.`,
    "Ready = installed and signed in, or a key is on file. Test Connection verifies a key.",
    ...formatDoctor(cards),
    ready ? "Next: fcrpg setup --yes   to recruit a starter party." : "Next: install a CLI or paste a key, or fcrpg setup --practice --yes",
  ]));
  return cards;
}

export async function runTest(projectDir: string, id: string | undefined, json = false): Promise<void> {
  loadSecrets(projectDir);
  if (!id) {
    const cards = await discoverProviders({ projectDir, live: true });
    if (json) { console.log(JSON.stringify({ providers: cards }, null, 2)); return; }
    console.log(box("TEST CONNECTION", formatDoctor(cards)));
    return;
  }
  const card = await testProvider(id, { projectDir, live: true });
  if (json) { console.log(JSON.stringify(card, null, 2)); return; }
  console.log(box(`TEST · ${card.label}`, [
    statusWords(card.status),
    card.reason,
    card.status === "ready" ? "No model tokens were spent." : `Next: ${card.nextStep}`,
    ...(card.status === "missing" || card.status === "needs-login"
      ? [`macOS: ${card.commands.darwin}`, `Linux: ${card.commands.linux}`, `Windows: ${card.commands.win32}`]
      : []),
    ...(card.id === "codex" && card.status !== "ready" ? ["API key fallback: set CODEX_API_KEY or OPENAI_API_KEY. The value is never printed."] : []),
    ...(card.id === "gemini-cli" && card.status !== "ready" ? ["API key fallback: set GEMINI_API_KEY or GOOGLE_API_KEY. The value is never printed."] : []),
    ...(card.status === "quota" ? ["Wait for the quota to refill, then run fcrpg test again."] : []),
  ]));
}

function printPlan(plan: StarterPlan): string[] {
  return [
    plan.practice ? "No real provider is ready. Practice Mode is available." : "Proposed starter party:",
    ...plan.heroes.map((h) => `  ${h.name} · ${h.job} · ${h.adapter}${h.billing === "api" ? " · Gold" : " · MP"}`),
    ...plan.heroes.map((h) => `    ${h.why}`),
    ...plan.notes,
  ];
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try { return (await rl.question(question)).trim(); } finally { rl.close(); }
}

export async function runSetup(store: Store, projectDir: string, opts: { yes?: boolean; practice?: boolean; json?: boolean; key?: string; provider?: string }): Promise<void> {
  const dir = projectDir;
  if (!store.exists()) store.init();
  loadSecrets(dir);
  const world = store.load();

  if (opts.key && opts.provider) {
    const envName = opts.provider;
    saveSecret(store, envName, opts.key);
    if (!opts.json) console.log(`Saved ${envName} locally in .fcrpg/secrets.env. The key is not shown again.`);
  }

  let cards = await discoverProviders({ projectDir: dir, live: false });
  let plan = opts.practice ? proposeStarterParty([]) : proposeStarterParty(cards);

  if (opts.json) {
    console.log(JSON.stringify({ providers: cards, starter: plan }, null, 2));
    if (opts.yes) {
      applyStarterParty(world, plan);
      store.save(world);
    }
    return;
  }

  console.log(box("GUILD SETUP", [
    "Detected CLIs and APIs:",
    ...formatDoctor(cards),
    "",
    ...printPlan(plan),
  ]));

  const interactive = !!stdin.isTTY && !opts.yes;
  if (interactive && !opts.practice) {
    const missingKeys = cards.filter((c) => c.kind === "api" && c.status === "missing");
    if (missingKeys.length) {
      const which = await ask(`Paste a key for ${missingKeys.map((c) => c.keyEnv).join(" / ")} (empty to skip): `);
      if (which) {
        const envName = missingKeys.find((c) => which.startsWith("sk-ant-") && c.keyEnv === "ANTHROPIC_API_KEY")?.keyEnv
          ?? missingKeys.find((c) => which.startsWith("sk-or-") && c.keyEnv === "OPENROUTER_API_KEY")?.keyEnv
          ?? missingKeys[0].keyEnv!;
        saveSecret(store, envName, which);
        console.log(`Saved ${envName} locally. The key is not shown again.`);
        cards = await discoverProviders({ projectDir: dir, live: false });
        plan = proposeStarterParty(cards);
        console.log(box("GUILD SETUP", [
          "Updated after the key was saved:",
          ...formatDoctor(cards),
          "",
          ...printPlan(plan),
        ]));
      }
    }
  }

  let apply = !!opts.yes || !!opts.practice;
  if (interactive && !apply) {
    const yn = (await ask(plan.practice ? "Start Practice Mode with simulated heroes? [Y/n] " : "Recruit this starter party? [Y/n] ")).toLowerCase();
    apply = yn === "" || yn === "y" || yn === "yes";
  }

  if (!apply) {
    console.log(plan.practice
      ? "Nobody recruited. Practice Mode: fcrpg setup --practice --yes    Browser: fcrpg play"
      : "Nobody recruited. Apply later: fcrpg setup --yes    Browser: fcrpg play");
    return;
  }

  const fresh = store.load();
  const joined = applyStarterParty(fresh, plan);
  store.save(fresh);
  if (!joined.length) {
    console.log("The starter heroes are already in the guild.");
    return;
  }
  console.log(box(plan.practice ? "PRACTICE MODE" : "STARTER PARTY", [
    ...joined.map((c) => `${c.name} joins as ${c.job} on ${c.adapter}${c.mp ? " (MP)" : c.adapter === "mock" ? "" : " (Gold)"}`),
    "Open the game: fcrpg play",
    "Or fight from the terminal: fcrpg request \"…\"",
  ]));
}

export function setupHint(cards: ProviderCard[]): string {
  const ready = cards.filter((c) => c.status === "ready");
  if (!ready.length) return "No provider is ready yet. Run fcrpg setup, or fcrpg play --demo for Practice Mode.";
  return `${ready.map((c) => c.label).join(", ")} ready. Run fcrpg setup --yes to recruit a starter party.`;
}


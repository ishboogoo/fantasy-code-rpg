// 16-bit-flavoured terminal UI: windows, HP bars, status screens.

import { ENEMY_ICON, JOB_TITLES, TIER_RULES, canPromote, promotionRecord, recordFor, reliability, title, xpToNext } from "./rules.ts";
import { capabilities } from "./capabilities.ts";
import { connectionId } from "./providers.ts";
import { goldLeft } from "./economy.ts";
import { overdriveBar, overdriveOf } from "./overdrive.ts";
import { gearCatalog } from "./gear.ts";
import { knowledgeBanner, knowledgeOf } from "./knowledge.ts";
import type { BattleReport, Character, Enemy, JobLine, Outcome, Tier, World } from "./types.ts";

const W = 64;

function strip(s: string): number {
  // Approximate display width: count emoji as 2 columns.
  return [...s].reduce((n, ch) => n + ((ch.codePointAt(0) ?? 0) >= 0x1F000 ? 2 : 1), 0);
}

export function box(titleText: string, lines: string[]): string {
  const top = `╔═ ${titleText} ${"═".repeat(Math.max(0, W - strip(titleText) - 5))}╗`;
  const body = lines.flatMap((l) => (strip(l) > W - 3 ? wrap(l, W - 4) : [l])).map((l) => `║ ${l}${" ".repeat(Math.max(0, W - strip(l) - 3))}║`);
  return [top, ...body, `╚${"═".repeat(W - 2)}╝`].join("\n");
}

export function bar(value: number, max: number, width = 16, full = "█", empty = "░"): string {
  const n = max > 0 ? Math.round((value / max) * width) : 0;
  return full.repeat(Math.max(0, Math.min(width, n))) + empty.repeat(Math.max(0, width - n));
}

export function characterLine(c: Character): string {
  const rel = reliability(recordFor(c));
  const status = c.status.length ? ` [${c.status.join(",")}]` : "";
  return `${c.name.padEnd(10)} Lv${String(c.level).padStart(2)} T${c.tier} ${title(c).padEnd(12)} REL ${rel.toFixed(2)} ${c.adapter}${status}`;
}

export function partyScreen(world: World): string {
  if (!world.party.length) return box("PARTY", ["Nobody here yet. Visit the Tavern: fcrpg recruit <name> …"]);
  const lines: string[] = [];
  for (const c of world.party) {
    lines.push(characterLine(c));
    const { mode, tools } = capabilities(c);
    const mp = c.mp ? `  MP ${bar(c.mp.current, c.mp.max, 8)} ${c.mp.current}/${c.mp.max}` : "";
    lines.push(`  EXP ${bar(c.xp, xpToNext(c.level), 12)} ${c.xp}/${xpToNext(c.level)}${mp}`);
    const scope = mode === "text" ? "Text only. Plan and review supplied material." :
      mode === "unavailable" ? "Unavailable. Check rank and setup." :
      mode === "practice" ? "Practice · simulated" :
      mode === "command" ? "Custom command · no tool sandbox" : tools.join(", ");
    lines.push(`  ${connectionId(c)} · ${scope}`);
    const g = c.gear ?? {};
    lines.push(`  gear: ⚔ ${g.weapon ?? "—"} · 🛡 ${g.armor ?? "—"} · ✦ ${g.accessory ?? "—"}`);
  }
  lines.push("", `💰 Treasury: ${goldLeft(world)} G`);
  lines.push(`⚡ Rally ${overdriveBar(overdriveOf(world))} ${overdriveOf(world)}%`);
  lines.push(knowledgeBanner(knowledgeOf(world.settings)));
  if ((world.relics ?? []).length) lines.push(`Relics: ${world.relics!.map((r) => r.item.name).join(", ")}`);
  void gearCatalog;
  return box("PARTY", lines);
}

export function enemyLine(e: Enemy): string {
  const hp = e.criteria.filter((k) => !k.met).length;
  const aff = (e.affinities ?? []).map((a) => a.label).join(", ");
  return `${ENEMY_ICON[e.kind]} ${e.id.padEnd(10)} ${e.name.slice(0, 22).padEnd(22)} Lv${String(e.level).padStart(2)} HP ${bar(hp, e.criteria.length, 8)} ${e.status}${aff ? " · " + aff : ""}`;
}

export function enemiesScreen(world: World): string {
  return box("BESTIARY", world.enemies.length ? world.enemies.map(enemyLine) : ["No enemies. Spawn one: fcrpg spawn …"]);
}

const JOBS: JobLine[] = ["fighter", "mage", "cleric", "thief", "bard"];

function outcomeCounts(world: World, heroId: string): Record<Outcome, number> & { battles: number } {
  const counts = { battles: 0, victory: 0, retreat: 0, defeat: 0, critical: 0 };
  for (const b of world.battles) {
    if (!b.party.some((p) => p.characterId === heroId)) continue;
    counts.battles++;
    // A critical failure is thrown away at once and stays a critical. Any other undone
    // battle counts as a loss toward rank, the same way the hero card and the Ledger do.
    counts[b.verdict.outcome === "critical" ? "critical" : b.review === "undone" ? "defeat" : b.verdict.outcome]++;
  }
  return counts;
}

/** Raw numbers behind a hero's rank: job records, battle outcomes, and what the next promotion needs. */
export function scanScreen(world: World, hero: string): string {
  const c = world.party.find((x) => x.id === hero || x.name.toLowerCase() === hero.toLowerCase());
  if (!c) throw new Error(`No hero named "${hero}". See the party with: fcrpg party`);
  const rec = promotionRecord(c);
  const rel = reliability(rec);
  const outcomes = outcomeCounts(world, c.id);
  const lines = [
    characterLine(c),
    `  EXP ${c.xp}/${xpToNext(c.level)} toward Lv ${c.level + 1} · total EXP ${c.totalXp}`,
    "",
    "Promotion record (the numbers the rank rules use):",
    `  ${rec.battles} battles · ${rec.successes} successes · ${rec.failures} failures · REL ${rel.toFixed(2)}`,
  ];
  if (c.veteran?.prior) {
    const here = recordFor(c);
    lines.push(`  here: ${here.battles} battles · ${here.successes} successes · ${here.failures} failures`);
    lines.push(`  head start from other guilds: ${c.veteran.prior.battles} battles · ${c.veteran.prior.successes} successes · ${c.veteran.prior.failures} failures`);
  }
  lines.push("", "Outcomes in this guild:");
  lines.push(`  ${outcomes.battles} battles · ${outcomes.victory} won · ${outcomes.retreat} retreat`);
  lines.push(`  ${outcomes.defeat} defeats · ${outcomes.critical} critical`);
  lines.push("", "Per job:");
  for (const job of JOBS) {
    const r = c.records[job];
    if (!r && job !== c.job) continue;
    const row = r ?? { successes: 0, failures: 0, battles: 0 };
    const mark = job === c.job ? " (current)" : "";
    lines.push(`  ${job}${mark}: ${row.battles} battles · ${row.successes} successes · ${row.failures} failures · REL ${reliability(row).toFixed(2)}`);
  }
  lines.push("");
  if (c.tier >= 4) {
    lines.push("Highest rank reached. No further promotion.");
  } else {
    const next = (c.tier + 1) as Tier;
    const rule = TIER_RULES[next];
    const nextTitle = title({ job: c.job, tier: next });
    const need = (ok: boolean, label: string) => `${ok ? "✓" : "·"} ${label}`;
    lines.push(`Next promotion: T${next} ${nextTitle}${canPromote(c) ? " — ready" : ""}`);
    lines.push(`  ${need(c.level >= rule.minLevel, `Lv ${rule.minLevel} (now ${c.level})`)}`);
    lines.push(`  ${need(rel >= rule.minRel, `REL ${rule.minRel.toFixed(2)} (now ${rel.toFixed(2)})`)}`);
    lines.push(`  ${need(rec.battles >= rule.minBattles, `${rule.minBattles} battles (now ${rec.battles})`)}`);
  }
  return box(`SCAN · ${c.name}`, lines);
}

export function reportScreen(world: World, r: BattleReport): string {
  const v = r.verdict;
  const banner = { victory: "★ VICTORY ★", retreat: "RETREAT", defeat: "DEFEAT", critical: "!! CRITICAL FAILURE !!" }[v.outcome];
  const lines = [
    `Correctness ${(v.correctness * 100).toFixed(0)}%   Quality ${(v.quality * 100).toFixed(0)}%   Judged by ${v.judgedBy}`,
    `Spent ${r.costGold} G · ${r.costMp} MP · ${r.turns} turns`,
    ...r.party.map((p) => {
      const c = world.party.find((x) => x.id === p.characterId);
      return `  ${c?.name ?? p.characterId} +${r.xpAwarded[p.characterId] ?? 0} EXP`;
    }),
  ];
  if (v.notes) lines.push("", ...wrap(v.notes, W - 4));
  return box(banner, lines);
}

function wrap(s: string, w: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of s.split(/\s+/)) {
    if ((line + " " + word).trim().length > w) { out.push(line); line = word; } else line = (line + " " + word).trim();
  }
  if (line) out.push(line);
  return out;
}

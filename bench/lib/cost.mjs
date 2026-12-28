// Says what a trial used, and what that suggests for the whole test.
const NAMES = { five_hour: "your 5-hour limit", seven_day: "your weekly limit" };
const nice = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : String(n));
const pct = (n) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`;

/** `use` holds the plan's meters before the trial and after each side. */
export function whatItCost(runs, use) {
  const lines = [], of = (side) => runs.find((r) => r.side === side), a = of("alone"), g = of("game");
  if (!a || !g) return ["The trial didn't finish on both sides, so there is no cost to show."];
  lines.push("What this trial used:");
  for (const [name, r] of [["Claude Code alone", a], ["The game", g]]) lines.push(`  ${name}: ${nice(r.tokens.total)} tokens (${nice(r.tokens.cached)} of them re-read, which counts for less), ${r.claudeRuns} Claude run(s), ${r.minutes} minutes`);
  // The whole test: ten tasks on each side, five more in the game for the lessons, and short blind reviews.
  const share = (r) => r.tokens.fresh + r.tokens.output * 5 + r.tokens.cached / 10;
  const times = (share(a) * 10 + share(g) * 15) / (share(a) + share(g) || 1);
  const first = use[0], last = use.at(-1);
  for (const k of Object.keys(NAMES)) {
    if (first?.[k] === undefined || last?.[k] === undefined) continue;
    const d = last[k] - first[k];
    if (d < 0) lines.push(`  Of ${NAMES[k]}: it started over during the trial, so the share can't be told.`);
    else if (d < 0.01) lines.push(`  Of ${NAMES[k]}: under 1% (it stands at ${pct(last[k])}).`);
    else lines.push(`  Of ${NAMES[k]}: ${pct(d)} (from ${pct(first[k])} to ${pct(last[k])}). The whole test would be about ${Math.round(times)} times that: ${pct(d * times)}.`);
  }
  if (!first || !last) lines.push("  Claude Code didn't say how full your plan's limits are. Compare the usage ring in the Claude app before and after instead.");
  lines.push(`  Time for the whole test: about ${(((a.minutes * 10 + g.minutes * 15) / 60) || 0).toFixed(1)} hours at this pace.`);
  lines.push("  These are guesses from one of the smaller tasks. Expect the whole test to use more, and anything else you do with Claude during the trial counts too.");
  return lines;
}

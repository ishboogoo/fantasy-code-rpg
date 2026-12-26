// The verdict, by the rules in SCORING.md. No opinions here.

/** Two-sided sign test: how often a coin would split n tasks at least this unevenly. */
export function signTest(a, b) {
  const n = a + b, k = Math.min(a, b);
  if (!n) return 1;
  let sum = 0, c = 1;
  for (let i = 0; i <= k; i++) { sum += c; c = (c * (n - i)) / (i + 1); }
  return Math.min(1, (2 * sum) / 2 ** n);
}

/** rows: one per task attempt, { alone: {worked}, game: {worked} }. */
export function verdict(rows) {
  const both = rows.filter((r) => r.alone && r.game);
  const g = both.filter((r) => r.game.worked && !r.alone.worked).length, a = both.filter((r) => r.alone.worked && !r.game.worked).length;
  const p = signTest(g, a), n = both.length;
  const score = `The game got ${both.filter((r) => r.game.worked).length} of ${n} right, Claude Code alone ${both.filter((r) => r.alone.worked).length} of ${n}.`;
  const name = p < 0.05 ? (g > a ? "The game is better" : "Claude Code alone is better") : Math.abs(g - a) >= 3 ? `Leaning: ${g > a ? "the game" : "Claude Code alone"}` : "No difference shown";
  return { name, score, onlyGame: g, onlyAlone: a, p: +p.toFixed(3), compared: n, enough: p < 0.05 };
}

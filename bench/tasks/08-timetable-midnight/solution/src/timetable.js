export function toMinutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// A programme day starts at 10:00, so an earlier clock time belongs to the night after it.
const DAY_START = 10 * 60;
const inDay = (time) => { const t = toMinutes(time); return t < DAY_START ? t + 24 * 60 : t; };

export function findClashes(sets) {
  const clashes = [];
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      const a = sets[i], b = sets[j];
      if (a.stage !== b.stage) continue;
      if (inDay(a.start) < inDay(b.end) && inDay(b.start) < inDay(a.end)) clashes.push([a.title, b.title]);
    }
  }
  return clashes;
}

export function runningOrder(sets) {
  return [...sets].sort((a, b) => inDay(a.start) - inDay(b.start)).map((s) => s.title);
}

export function totalMinutes(sets) {
  return sets.reduce((sum, s) => sum + (inDay(s.end) - inDay(s.start)), 0);
}

export function toMinutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function findClashes(sets) {
  const clashes = [];
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      const a = sets[i], b = sets[j];
      if (a.stage !== b.stage) continue;
      if (toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end)) clashes.push([a.title, b.title]);
    }
  }
  return clashes;
}

export function runningOrder(sets) {
  return [...sets].sort((a, b) => toMinutes(a.start) - toMinutes(b.start)).map((s) => s.title);
}

export function totalMinutes(sets) {
  return sets.reduce((sum, s) => sum + (toMinutes(s.end) - toMinutes(s.start)), 0);
}

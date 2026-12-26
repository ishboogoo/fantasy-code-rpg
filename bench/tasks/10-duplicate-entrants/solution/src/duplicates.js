const email = (e) => (e.email ?? "").trim().toLowerCase();
const phone = (e) => (e.phone ?? "").replace(/\D/g, "");

/** Groups of entrant ids that look like the same person. People who entered once are left out. */
export function findDuplicates(entrants) {
  // Each group remembers when it was made. A person joins the earliest group they match, and later matches fold into it.
  const byKey = new Map();
  const groups = new Set();
  const root = (g) => { while (g.into) g = g.into; return g; };
  let made = 0;
  for (const person of entrants) {
    const keys = [];
    if (email(person)) keys.push("e" + email(person));
    if (phone(person)) keys.push("p" + phone(person));
    const matches = [...new Set(keys.map((k) => byKey.get(k)).filter(Boolean).map(root))].sort((a, b) => a.n - b.n);
    let first = matches[0];
    if (!first) { first = { n: made++, people: [] }; groups.add(first); }
    for (const g of matches.slice(1)) { for (const p of g.people) first.people.push(p); g.into = first; groups.delete(g); }
    first.people.push(person);
    for (const k of keys) byKey.set(k, first);
  }
  return [...groups].filter((g) => g.people.length > 1).map((g) => g.people.map((p) => p.id));
}

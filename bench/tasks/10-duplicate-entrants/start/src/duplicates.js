const email = (e) => (e.email ?? "").trim().toLowerCase();
const phone = (e) => (e.phone ?? "").replace(/\D/g, "");

function samePerson(a, b) {
  return (email(a) !== "" && email(a) === email(b)) || (phone(a) !== "" && phone(a) === phone(b));
}

/** Groups of entrant ids that look like the same person. People who entered once are left out. */
export function findDuplicates(entrants) {
  const groups = [];
  for (const person of entrants) {
    const matches = groups.filter((g) => g.some((other) => samePerson(person, other)));
    if (!matches.length) { groups.push([person]); continue; }
    const [first, ...rest] = matches;
    for (const g of rest) { first.push(...g); groups.splice(groups.indexOf(g), 1); }
    first.push(person);
  }
  return groups.filter((g) => g.length > 1).map((g) => g.map((p) => p.id));
}

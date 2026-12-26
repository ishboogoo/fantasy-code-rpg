// What a judge gets to read. A large change can't be sent whole, and a judge who isn't told so
// may pass work it never saw. So every changed file is named, each gets a fair share of the room,
// and every cut says how much is missing and where to read it.

/** Fit a git diff into `limit` characters. `where` tells the judge how to see the rest, if it can. */
export function fitDiff(diff: string, limit: number, where = ""): { text: string; cut: string[] } {
  if (diff.length <= limit) return { text: diff, cut: [] };
  const files = diff.split(/^(?=diff --git )/m).filter(Boolean).map((text) => ({ text, name: /^diff --git a\/.+? b\/(.+)$/m.exec(text)?.[1] ?? "a file" }));
  // Small files whole, then what is left shared between the large ones.
  let left = limit;
  const room = new Map<string, number>();
  const bySize = [...files].sort((a, b) => a.text.length - b.text.length);
  bySize.forEach((f, i) => { const share = Math.min(f.text.length, Math.floor(left / (bySize.length - i))); room.set(f.text, share); left -= share; });
  const cut: string[] = [];
  const parts = files.map((f) => {
    const n = room.get(f.text)!;
    if (n >= f.text.length) return f.text;
    const kept = f.text.slice(0, n).replace(/[^\n]*$/, "");
    const missing = f.text.slice(kept.length).split("\n").length - 1;
    cut.push(f.name);
    return `${kept || `diff --git ${f.name}\n`}[CUT HERE: ${missing} more line(s) of ${f.name} are not shown.${where}]\n`;
  });
  return { text: `[These changes are too long to show whole. Cut short: ${cut.join(", ")}.]\n${parts.join("")}`, cut };
}

/** The judge's reasons for each "no", one line each, for the verdict's notes. */
export function reasonsFor(why: unknown, failed: string[]): string {
  if (!why || typeof why !== "object") return "";
  const said = why as Record<string, unknown>;
  return failed.filter((id) => typeof said[id] === "string" && (said[id] as string).trim())
    .map((id) => ` ${id}: ${(said[id] as string).replace(/\s+/g, " ").trim().slice(0, 240).replace(/[.\s]+$/, "")}.`).join("");
}

// What a judge gets to read. A large change can't be sent whole, and a judge who isn't told so
// may pass work it never saw. So each changed file gets a fair share of the room, every cut says how
// much is missing and where to read it, and files with no room at all are named at the top.

/** Less than this of a file tells a judge nothing, so the room goes to other files. */
const LEAST = 300;

/**
 * The file a part of a diff is about. Git writes a name with other letters than English ones in quotes, each byte as
 * a number (`"b/\346\211\213.md"`), which would tell a judge nothing. Anything that isn't a visible letter stays out.
 */
function nameOf(part: string): string {
  const head = /^diff --git (.+)$/m.exec(part)?.[1] ?? "", quoted = /"((?:[^"\\]|\\.)*)"$/.exec(head)?.[1];
  if (quoted !== undefined) {
    const plain: Record<string, string> = { '"': '"', "\\": "\\" };
    const bytes = quoted.match(/\\[0-3][0-7]{2}|\\.|[^\\]+/g)?.map((x) => /^\\\d/.test(x) ? Buffer.from([parseInt(x.slice(1), 8)]) : Buffer.from(x[0] === "\\" ? plain[x[1]!] ?? "\ufffd" : x)) ?? [];
    return Buffer.concat(bytes).toString("utf8").replace(/^b\//, "").replace(/[\p{C}\u2028\u2029]/gu, "\ufffd") || "a file";
  }
  // The same name twice, unless the file moved.
  const half = (head.length - 1) / 2;
  return head.slice(2, half) === head.slice(half + 3) && head[half] === " " ? head.slice(2, half) : / b\/(.+)$/.exec(head)?.[1] ?? "a file";
}

/** Fit a git diff into `limit` characters, notices and names included. `where` tells the judge how to see the rest, if it can. */
export function fitDiff(diff: string, limit: number, where = ""): { text: string; cut: string[] } {
  if (diff.length <= limit) return { text: diff, cut: [] };
  const files = diff.split(/^(?=diff --git )/m).filter(Boolean).map((text) => ({ text, name: nameOf(text) }));
  const notice = (missing: number, name: string) => `[CUT HERE: ${missing} more line(s) of ${name} are not shown.${where}]\n`;
  const lines = (text: string) => text.split("\n").length - 1;
  // The names of cut files come first and get up to 40% of the room.
  const forNames = Math.min(Math.floor(limit * 0.4), files.reduce((n, f) => n + f.name.length + 2, 0));
  // Small files whole, then what is left shared between the large ones.
  let left = limit - forNames - where.length - 160;
  const shown = new Map<object, string>();
  const bySize = [...files].sort((a, b) => a.text.length - b.text.length);
  bySize.forEach((f, i) => {
    const share = Math.floor(left / (bySize.length - i)), room = share - notice(lines(f.text), f.name).length;
    if (f.text.length > share && room < LEAST) return;
    const kept = f.text.length <= share ? f.text : f.text.slice(0, room).replace(/[^\n]*$/, "");
    const text = kept === f.text ? kept : kept + notice(lines(f.text.slice(kept.length)), f.name);
    shown.set(f, text); left -= text.length;
  });
  let names = forNames;
  const list = (of: typeof files): string => {
    const fit: string[] = [];
    for (const f of of) { if (f.name.length + 2 > names) break; names -= f.name.length + 2; fit.push(f.name); }
    const more = of.length - fit.length;
    return [...fit, ...(more ? [`${fit.length ? "and " : ""}${more} more file(s)`] : [])].join(", ");
  };
  const short = files.filter((f) => shown.has(f) && shown.get(f) !== f.text), none = files.filter((f) => !shown.has(f));
  const top = `[These changes are too long to show whole.${short.length ? ` Cut short: ${list(short)}.` : ""}${none.length ? ` Not shown at all: ${list(none)}.${where}` : ""}]\n`;
  return { text: top + files.map((f) => shown.get(f) ?? "").join(""), cut: [...short, ...none].map((f) => f.name) };
}

/** The judge's reasons for each "no", one line each, for the verdict's notes. */
export function reasonsFor(why: unknown, failed: string[]): string {
  if (!why || typeof why !== "object") return "";
  const said = why as Record<string, unknown>;
  return failed.filter((id) => typeof said[id] === "string" && (said[id] as string).trim())
    .map((id) => ` ${id}: ${(said[id] as string).replace(/\s+/g, " ").trim().slice(0, 240).replace(/[.\s]+$/, "")}.`).join("");
}

// The two sides. Each gets a project folder and the request, works, and leaves its result in the folder.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ANSWER, TOOLS, claude, cleanEnv, limits } from "./claude.mjs";
import { git, run } from "./tools.mjs";

const changed = async (dir) => (await git(dir, "status", "--porcelain")) !== "";

/** Claude Code alone. */
export async function alone({ dir, home, prompt, model, minutes }) {
  const end = Date.now() + minutes * 60_000;
  const flags = ["--output-format", "json", "--permission-mode", "dontAsk", "--allowedTools", TOOLS, "--model", model];
  const go = (text, more = []) => claude(["-p", text, ...flags, ...more], { cwd: dir, env: limits(home), timeoutMs: Math.max(1000, end - Date.now()) });
  let r = await go(prompt), steps = 0, reply = {};
  const read = () => { try { reply = JSON.parse(r.out); } catch { reply = {}; } };
  read();
  if (!r.timedOut && !reply.is_error && reply.session_id && !(await changed(dir))) { steps = 1; r = await go(ANSWER, ["--resume", reply.session_id]); read(); }
  return { steps: { allowed: 0, answered: steps, approved: 0 }, timedOut: r.timedOut, claimed: null, note: reply.is_error || r.code === 127 ? String(reply.result ?? r.err).slice(0, 300) : "" };
}

/** Where a guild keeps its lessons. */
export const loreOf = (dir) => join(dir, ".fcrpg", "chronicle", "lore.md");

/** The game, played from its own commands by a stand-in for the player. */
export async function game({ dir, prompt, model, minutes, gameDir, home, trained, lore }) {
  const end = Date.now() + minutes * 60_000;
  const env = cleanEnv(limits(home, gameDir));
  for (const k of Object.keys(env)) if (k.startsWith("FCRPG_")) delete env[k];
  Object.assign(env, { FCRPG_INSTANCES: join(home, "copies"), FCRPG_CONFIG: join(home, "game-config") });
  mkdirSync(join(home, "copies"), { recursive: true });
  const say = [];
  const cmd = async (...a) => { const r = await run(process.execPath, [join(gameDir, "src", "cli.ts"), ...a], { cwd: dir, env, timeoutMs: Math.max(1000, end - Date.now()) }); say.push(`$ fcrpg ${a[0]}\n${r.out}${r.err}`); return r; };
  const file = join(dir, ".fcrpg", "world.json");
  const world = () => JSON.parse(readFileSync(file, "utf8"));
  const steps = { allowed: 0, answered: 0, approved: 0 };

  await cmd("init");
  // The party `fcrpg setup --yes` recruits when only Claude Code is ready, with the model fixed.
  for (const [name, job] of [["Aria", "fighter"], ["Mira", "mage"]]) await cmd("recruit", name, "--adapter", "claude-code", "--job", job, "--model", model, "--mp", "200", "--refill", "5");
  if (trained) {
    const w = world();
    for (const c of w.party) Object.assign(c, { tier: 2, level: 8, records: { [c.job]: { successes: 15, failures: 0, battles: 15 } } });
    writeFileSync(file, JSON.stringify(w, null, 2));
  }

  // Lessons side: the project notes earlier quests left behind, as if this were the same guild.
  if (lore && existsSync(lore)) writeFileSync(loreOf(dir), readFileSync(lore, "utf8"));

  // Say yes to every hero who asks, and count it.
  const asks = join(dir, ".fcrpg", "chronicle", "asks"), done = new Set();
  let busy = false;
  const watch = setInterval(async () => {
    if (busy || !existsSync(asks)) return;
    busy = true;
    try {
      for (const f of readdirSync(asks).filter((x) => x.endsWith(".json") && !done.has(x))) {
        let a; try { a = JSON.parse(readFileSync(join(asks, f), "utf8")); } catch { continue; }
        if (a.status !== "waiting") { done.add(f); continue; }
        if ((await cmd("allow", a.id)).code === 0) { done.add(f); steps.allowed++; }
      }
    } finally { busy = false; }
  }, 300);

  let last, report;
  try {
    last = await cmd("request", prompt, "--id", "q1");
    for (let i = 0; i < 8 && Date.now() < end && !last.timedOut; i++) {
      const w = world(), q = w.enemies.find((e) => e.id === "q1");
      report = w.battles.at(-1);
      if (!q || report) break;
      if (q.questions?.length) { last = await cmd("answer", "q1", ANSWER); steps.answered++; }
      else if (q.approved === false) { last = await cmd("approve", "q1"); steps.approved++; }
      else last = await cmd("battle", "q1");
    }
    report = world().battles.at(-1);
    if (report?.review === "pending") await cmd("keep", report.id);
  } finally { clearInterval(watch); }
  writeFileSync(join(home, "game-output.txt"), say.join("\n"));
  const q = existsSync(file) ? world().enemies[0] : undefined;
  return {
    steps, timedOut: !!last?.timedOut || Date.now() >= end,
    claimed: report ? report.verdict.outcome : null,
    note: report ? report.verdict.notes.slice(0, 400) : String(last?.err || last?.out).trim().slice(-400),
    details: { conditions: q?.criteria?.map((c) => ({ text: c.description, proof: c.proof, met: c.met })), kept: world().battles.at(-1)?.review, turns: report?.turns },
  };
}

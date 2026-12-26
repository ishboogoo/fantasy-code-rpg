// Shows that the test's limits don't change the work: every task's own tests give the same answer inside them and outside.
// (Tests that open a real browser skip themselves inside, because no browser may start there. That is the same on both sides.)
//   node test/same-tests-inside.mjs <a clone of the game> [01,07]
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanEnv, limits, setUpGuard } from "../lib/claude.mjs";
import { layOut } from "../lib/grade.mjs";
import { loadTasks, run, wipe } from "../lib/tools.mjs";

const top = realpathSync.native(mkdtempSync(join(tmpdir(), "inside-")));
setUpGuard();
let bad = 0;
const one = async (t) => {
  const root = join(top, t.id), dir = join(root, "project"), empty = join(root, "no-claude");
  mkdirSync(empty, { recursive: true });
  await layOut(t, process.argv[2], dir);
  const names = async (env) => { const got = {}, r = await run(process.execPath, ["--test", "--test-reporter=tap"], { cwd: dir, env: { ...env, CLAUDE_CONFIG_DIR: empty }, timeoutMs: 5 * 60_000 }); for (const m of r.out.matchAll(/^(not )?ok \d+ - (.*)$/gm)) got[m[2].replace(/ # SKIP.*/, "")] = !m[1]; return { got, text: r.out + r.err }; };
  const free = await names(cleanEnv()), held = await names(cleanEnv(limits(root)));
  const lost = Object.keys(free.got).filter((n) => free.got[n] && !held.got[n]);
  console.log(`${t.id}: ${Object.values(free.got).filter(Boolean).length} pass outside, ${Object.values(held.got).filter(Boolean).length} inside${lost.length ? `. LOST: ${lost.join(" | ")}` : ""}`);
  if (lost.length || !Object.keys(free.got).length) { bad++; console.log(held.text.split("\n").filter((l) => /ACCESS_DENIED|doesn't let|resource:|not allowed|rror:/.test(l)).slice(0, 25).join("\n")); }
};
const list = loadTasks(process.argv[3]?.split(","));
for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(one));
wipe(top);
process.exit(bad ? 1 : 0);

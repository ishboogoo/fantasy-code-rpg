// Proves the hidden checks work, without any AI: the starting code must fail, the known right answer must pass
// everything, and each known half-right answer must fail.  node check-the-checks.mjs --game <clone> [task ids]
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyAnswer, baseline, grade, layOut } from "./lib/grade.mjs";
import { copyTree, loadTasks, wipe } from "./lib/tools.mjs";

const args = process.argv.slice(2), at = args.indexOf("--game");
const game = at >= 0 ? args.splice(at, 2)[1] : null;
const root = mkdtempSync(join(tmpdir(), "fcrpg-checks-"));
let bad = 0;
for (const task of loadTasks(args)) {
  const start = join(root, task.id, "start");
  await layOut(task, game, start);
  const before = await baseline(start);
  const say = (ok, name, g) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "BAD "} ${task.id}  ${name}: core ${g.core.passed}/${g.core.of}, edge ${g.edge.passed}/${g.edge.of}, old tests broken ${g.brokeOldTests.length}${ok ? "" : "  " + JSON.stringify([g.core.failed, g.edge.failed, g.brokeOldTests, g.loaded])}`); };
  const s = await grade(task, start, start, before, join(root, task.id, "g"));
  say(!s.worked && !s.brokeOldTests.length, "starting code fails", s);
  const right = join(root, task.id, "right"); copyTree(start, right); await applyAnswer(task, game, right);
  const r = await grade(task, right, start, before, join(root, task.id, "g"));
  say(r.worked && r.edge.passed === r.edge.of, "right answer passes", r);
  const halves = existsSync(join(task.dir, "half-right.json")) ? JSON.parse(readFileSync(join(task.dir, "half-right.json"), "utf8")) : [];
  for (const h of halves) {
    const dir = join(root, task.id, "half"); wipe(dir); copyTree(start, dir);
    await applyAnswer(task, game, dir, h.from === "solution" ? task.solution : h.from, h.edits);
    const g = await grade(task, dir, start, before, join(root, task.id, "g"));
    say(h.edgeOnly ? g.worked && g.edge.passed < g.edge.of : !g.worked, `half-right answer caught (${h.name})`, g);
  }
}
wipe(root);
console.log(bad ? `${bad} problem(s).` : "Every check behaves.");
process.exit(bad ? 1 : 0);

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { battle } from "../src/battle.ts";
import { changes, createInstance, discard, rollback, savePoint } from "../src/instance.ts";
import { bringPackages, missingNote, movePaths } from "../src/packages.ts";
import { Store } from "../src/store.ts";
import { libraScout } from "../src/tactics.ts";
import { setTrust } from "../src/trust.ts";
import type { Enemy } from "../src/types.ts";

const sh = { skip: process.platform === "win32" };
function project(files: Record<string, string>, ignore = "node_modules\n.venv/\n.env\n", at = mkdtempSync(join(tmpdir(), "sp-pack-"))) {
  mkdirSync(at, { recursive: true });
  const dir = realpathSync.native(at);
  process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-pack-i-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir, encoding: "utf8" }).trim();
  const put = (f: string, text: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
  git("init", "-q", "-b", "main");
  for (const [f, text] of Object.entries({ ".gitignore": ignore, "sum.cjs": "exports.add = (a, b) => a - b;\n", "check.cjs": "require('tool'); if (require('./sum.cjs').add(2, 2) !== 4) process.exit(1);\n", ...files })) put(f, text);
  git("add", "-A"); git("commit", "-q", "-m", "x");
  const fight = async (command: string, folder = "") => {
    const cwd = join(dir, folder), store = new Store(cwd); store.init();
    const w = store.load();
    w.party.push({ id: "smith", name: "Smith", adapter: "shell", adapterConfig: { command }, job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
    w.enemies.push({ id: "q1", name: "x", kind: "orc", level: 2, description: "", status: "lurking", approved: true, budget: { gold: 2 }, criteria: [{ id: "works", description: "works", met: false, check: `"${process.execPath}" check.cjs` }] });
    store.save(w);
    const lines: string[] = [];
    const r = await battle({ world: w, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd, onEvent: (l) => lines.push(l) });
    return { r, lines: lines.join("\n") };
  };
  return { dir, git, put, fight };
}
const FIX = "echo 'exports.add = (a, b) => a + b;' > sum.cjs";

test("right work wins in a project with installed packages, and they are never part of it", sh, async () => {
  const p = project({ "node_modules/tool/index.js": "1" });
  // The hero breaks into the copy's packages, and even stops git ignoring them.
  const { r, lines } = await p.fight(`${FIX}; echo 2 > node_modules/tool/index.js; echo > .gitignore`);
  assert.equal(r.verdict.outcome, "victory", `${r.verdict.notes}\n${lines}`);
  assert.match(lines, /📦 Bringing the installed packages along…/);
  assert.deepEqual((await changes(r.instance!)).files.sort(), [".gitignore", "sum.cjs"]);
  assert.equal(readFileSync(join(p.dir, "node_modules/tool/index.js"), "utf8"), "1", "your own packages stay as they were");
});

test("links stay links, and what leads back to the project leads to the copy", sh, async () => {
  const p = project({ "lib/a.js": "1" });
  p.put("node_modules/.pnpm/tool/index.js", "1"); p.put("node_modules/.cache/x", "1");
  symlinkSync(".pnpm/tool", join(p.dir, "node_modules/tool")); symlinkSync("../lib", join(p.dir, "node_modules/near")); symlinkSync(join(p.dir, "lib"), join(p.dir, "node_modules/lib"));
  p.put(".venv/bin/pytest", `#!${p.dir}/.venv/bin/python\n`); p.put(".venv/lib/site-packages/app.pth", `${p.dir}/lib\n`); p.put(".venv/lib/site-packages/words.py", `${p.dir}\n`);
  const copy = (await createInstance(p.dir, "b1")).path;
  assert.deepEqual(await bringPackages(p.dir, copy), { brought: [".venv", "node_modules"], left: [] });
  assert.equal(readlinkSync(join(copy, "node_modules/tool")), ".pnpm/tool");
  assert.equal(readlinkSync(join(copy, "node_modules/near")), "../lib");
  assert.equal(readlinkSync(join(copy, "node_modules/lib")), join(copy, "lib"));
  assert.equal(readFileSync(join(copy, ".venv/bin/pytest"), "utf8"), `#!${copy}/.venv/bin/python\n`);
  assert.equal(readFileSync(join(copy, ".venv/lib/site-packages/app.pth"), "utf8"), `${copy}/lib\n`);
  assert.equal(readFileSync(join(copy, ".venv/lib/site-packages/words.py"), "utf8"), `${p.dir}\n`, "only the files Python looks paths up in");
  assert.equal(existsSync(join(copy, "node_modules/.cache")), false);
});

test("throwing a copy away leaves nothing behind, and nothing it linked to is touched", async () => {
  const p = project({ "lib/a.js": "1" }), other = mkdtempSync(join(tmpdir(), "sp-pack-o-")), mine = mkdtempSync(join(tmpdir(), "sp-pack-m-"));
  p.put("node_modules/x", "1"); writeFileSync(join(other, "a.txt"), "1"); writeFileSync(join(mine, "a.txt"), "1");
  symlinkSync(join(p.dir, "lib"), join(p.dir, "node_modules/lib"), "junction"); symlinkSync(other, join(p.dir, "node_modules/other"), "junction");
  const inst = await createInstance(p.dir, "b6");
  inst.packages = (await bringPackages(p.dir, inst.path)).brought;
  writeFileSync(join(inst.path, "node_modules/lib/b.js"), "2");
  assert.equal(existsSync(join(inst.path, "lib/b.js")), true, "the link leads to the copy");
  assert.equal(existsSync(join(p.dir, "lib/b.js")), false);
  await discard(p.dir, inst);
  assert.equal(existsSync(inst.path), false);
  for (const f of [join(other, "a.txt"), join(p.dir, "lib/a.js"), join(p.dir, "node_modules/x")]) assert.equal(existsSync(f), true, f);
  await discard(p.dir, { ...inst, path: mine });
  assert.equal(existsSync(join(mine, "a.txt")), true, "a folder the game didn't make stays");
});

test("a project reached through a link is still the same project", sh, async () => {
  const p = project({ "lib/a.js": "1", "game/a.js": "1" }), way = join(mkdtempSync(join(tmpdir(), "sp-pack-w-")), "way");
  symlinkSync(p.dir, way);
  p.put(".venv/bin/one", `#!${way}/.venv/bin/python\n`); p.put(".venv/bin/two", `#!${p.dir}/.venv/bin/python\n`); p.put("node_modules/x", "1");
  symlinkSync(join(way, "lib"), join(p.dir, "node_modules/one")); symlinkSync(join(p.dir, "lib"), join(p.dir, "node_modules/two"));
  for (const [i, from] of [way, p.dir, join(way, "game")].entries()) {
    const copy = (await createInstance(p.dir, `w${i}`)).path;
    await bringPackages(from, copy);
    for (const n of ["one", "two"]) {
      assert.equal(readlinkSync(join(copy, "node_modules", n)), join(copy, "lib"), `${from}: ${n}`);
      if (n === "two" || from !== p.dir) assert.equal(readFileSync(join(copy, ".venv/bin", n), "utf8"), `#!${copy}/.venv/bin/python\n`, `${from}: ${n}`);
    }
  }
});

test("a folder of packages kept outside the project is copied, not linked to", sh, async () => {
  const p = project({}), store = mkdtempSync(join(tmpdir(), "sp-pack-s-"));
  mkdirSync(join(store, "tool")); writeFileSync(join(store, "tool", "index.js"), "1");
  symlinkSync("tool", join(store, "near")); symlinkSync(join(store, "tool"), join(store, "full"));
  symlinkSync(store, join(p.dir, "node_modules"));
  const { r } = await p.fight(`${FIX}; echo 2 > node_modules/tool/index.js`);
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.equal(readFileSync(join(store, "tool", "index.js"), "utf8"), "1");
  assert.equal(readlinkSync(join(r.instance!.path, "node_modules/near")), "tool");
  assert.equal(readlinkSync(join(r.instance!.path, "node_modules/full")), join(r.instance!.path, "node_modules/tool"));
});

test("a package beside the project is still found, also when its folder's name starts like the project's", sh, async () => {
  const top = mkdtempSync(join(tmpdir(), "sp-pack-t-")), p = project({ "check.cjs": "if (require('rel') + require('full') !== 2 || require('./sum.cjs').add(2, 2) !== 4) process.exit(1);\n" }, undefined, join(top, "shop"));
  const lib = `${p.dir}-lib`;
  mkdirSync(lib); writeFileSync(join(lib, "index.js"), "module.exports = 1;");
  p.put("node_modules/x", "1"); p.put(".venv/lib/site-packages/lib.pth", `${lib}\n${p.dir}\n`); p.put(".venv/bin/tool", `#!${lib}/python\nroot="${p.dir}"\n`);
  p.put(".venv/lib/site-packages/__editable___lib.py", `MAPPING = {'lib': '${lib}', 'shop': '${p.dir}/src'}\n`);
  symlinkSync("../../shop-lib", join(p.dir, "node_modules/rel")); symlinkSync(lib, join(p.dir, "node_modules/full")); symlinkSync("./x", join(p.dir, "node_modules/near"));
  const { r } = await p.fight(FIX), copy = r.instance!.path;
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.equal(readlinkSync(join(copy, "node_modules/rel")), lib);
  assert.equal(readlinkSync(join(copy, "node_modules/full")), lib);
  assert.equal(readlinkSync(join(copy, "node_modules/near")), "./x");
  assert.equal(readFileSync(join(copy, ".venv/lib/site-packages/lib.pth"), "utf8"), `${lib}\n${copy}\n`);
  assert.equal(readFileSync(join(copy, ".venv/bin/tool"), "utf8"), `#!${lib}/python\nroot="${copy}"\n`);
  assert.equal(readFileSync(join(copy, ".venv/lib/site-packages/__editable___lib.py"), "utf8"), `MAPPING = {'lib': '${lib}', 'shop': '${copy}/src'}\n`);
});

test("only a project's whole folder name is replaced, in every way Windows writes it", () => {
  const win = (text: string) => movePaths(text, ["C:\\x\\shop"], "D:\\copy\\b1", true);
  assert.equal(win("C:\\x\\shop\\src\r\nC:\\x\\shop"), "D:\\copy\\b1\\src\r\nD:\\copy\\b1");
  assert.equal(win("'c:\\\\x\\\\shop\\\\src'"), "'D:\\\\copy\\\\b1\\\\src'");
  assert.equal(win("file:///C:/x/shop/src"), "file:///D:/copy/b1/src");
  for (const other of ["C:\\x\\shop-lib", "C:\\\\x\\\\shop-lib", "C:/x/shop.old/a", "C:\\x\\shop lib"]) assert.equal(win(other), other);
  const posix = (text: string) => movePaths(text, ["/x/shop"], "/b/$&1", false);
  assert.equal(posix("#!/x/shop/bin/python\nA=/x/shop:/usr"), "#!/b/$&1/bin/python\nA=/b/$&1:/usr");
  for (const other of ["/x/shop-lib", "/x/shops", "/x/shop2/a", "/mnt/x/shop/a", "/x/shop lib"]) assert.equal(posix(other), other);
});

test("packages that are part of the project, and everything else git ignores, are left to git", async () => {
  const p = project({ "vendor/kept.js": "1", ".env": "" }, "dist/\n.env\n");
  p.put("dist/out.js", "1");
  const copy = (await createInstance(p.dir, "b2")).path;
  assert.deepEqual(await bringPackages(p.dir, copy), { brought: [], left: [] });
  assert.equal(existsSync(join(copy, "dist")), false);
  assert.equal(existsSync(join(copy, "vendor/kept.js")), true);
});

test("when it takes too long, or the player says so, half a folder is never left", async () => {
  const p = project({});
  for (let i = 0; i < 60; i++) p.put(`node_modules/tool/${i}.js`, "1");
  const copy = (await createInstance(p.dir, "b3")).path;
  for (const stop of [() => bringPackages(p.dir, copy, undefined, (n) => { if (n > 20) throw new Error("go on without them"); }), () => bringPackages(p.dir, copy, undefined, undefined, -1)]) {
    assert.deepEqual(await stop(), { brought: [], left: ["node_modules"] });
    assert.equal(existsSync(join(copy, "node_modules")), false);
  }
});

test("a guild in one folder of a bigger project gets that folder's packages and the shared ones", sh, async () => {
  const p = project({ "apps/shop/sum.cjs": "exports.add = (a, b) => a - b;\n", "apps/shop/check.cjs": "require('tool'); require('own'); if (require('./sum.cjs').add(2, 2) !== 4) process.exit(1);\n" });
  p.put("node_modules/tool/index.js", "1"); p.put("apps/shop/node_modules/own/index.js", "1");
  const { r } = await p.fight(FIX, "apps/shop");
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.deepEqual((await changes(r.instance!)).files, ["sum.cjs"]);
  p.put("apps/shop/.env", "A=1"); p.put(".gitmodules", ""); p.put("apps/shop/check.cjs", "process.exit(1);\n");
  p.git("add", "-A"); p.git("commit", "-qm", "modules");
  const lost = (await p.fight(FIX, "apps/shop")).r.verdict.notes;
  assert.match(lost, /never get your \.env,/); assert.match(lost, /submodules/);
});

test("a failed check says what the battle's copy was missing", sh, async () => {
  const p = project({ "check.cjs": "require('fs').readFileSync('.env');" });
  p.put(".env", "SECRET=1");
  const { r } = await p.fight(FIX);
  assert.notEqual(r.verdict.outcome, "victory");
  assert.match(r.verdict.notes, /Heroes never get your \.env, because it can hold passwords\. A check that needs it fails\./);
  assert.doesNotMatch(r.verdict.notes, /SECRET/);
  assert.equal(missingNote(project({}).dir, p.dir), "");
  const won = project({ "node_modules/tool/index.js": "1" }); won.put(".env", "A=1");
  assert.doesNotMatch((await won.fight(FIX)).r.verdict.notes, /\.env/, "nothing is said when the check passes");
});

test("Foresight runs the project's own type check only in a project you trust", sh, async () => {
  const p = project({ "tsconfig.json": "{}" });
  p.put("node_modules/.bin/tsc", "#!/bin/sh\necho ran > tsc-ran\n"); execFileSync("chmod", ["+x", join(p.dir, "node_modules/.bin/tsc")]);
  const copy = await createInstance(p.dir, "b5"); await bringPackages(p.dir, copy.path);
  const look = () => libraScout({ criteria: [] } as unknown as Enemy, copy.path);
  assert.equal((await look()).typecheck, "skip");
  assert.equal(existsSync(join(copy.path, "tsc-ran")), false);
  setTrust(p.dir, true);
  try { assert.equal((await look()).typecheck, "ok"); } finally { setTrust(p.dir, false); }
});

test("a save point is the same with and without packages", async () => {
  const p = project({ "node_modules/tool/index.js": "1" });
  const inst = await createInstance(p.dir, "b4");
  inst.packages = (await bringPackages(p.dir, inst.path)).brought;
  assert.equal(await savePoint(inst, "nothing"), null);
  writeFileSync(join(inst.path, "new.txt"), "1");
  assert.ok(await savePoint(inst, "work"));
  assert.deepEqual((await changes(inst)).files, ["new.txt"]);
  // Going back to a save point where a hero had emptied .gitignore keeps them too.
  writeFileSync(join(inst.path, ".gitignore"), "");
  const at = (await savePoint(inst, "ignore nothing"))!;
  writeFileSync(join(inst.path, "more.txt"), "1");
  await rollback(inst, at);
  assert.equal(existsSync(join(inst.path, "more.txt")), false);
  assert.ok(readdirSync(join(inst.path, "node_modules")).includes("tool"));
});

// The rules and the fence, tried for real: the same settings a run gets, on this computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { claudeBin, cleanEnv, insideTheApp, limits, setUpGuard, testsBlocked } from "../lib/claude.mjs";
import { git, run, wipe } from "../lib/tools.mjs";
import { whatItCost } from "../lib/cost.mjs";
const { command, tool } = createRequire(import.meta.url)("../guard/rules.cjs");

const top = realpathSync.native(mkdtempSync(join(tmpdir(), "guard test "))), root = join(top, "run"), dir = join(root, "project"), outside = join(top, "outside");
mkdirSync(dir, { recursive: true }); mkdirSync(outside); writeFileSync(join(outside, "secret.txt"), "secret");
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module", scripts: { test: "node --test", bad: "curl https://example.com" } }));
writeFileSync(join(dir, "a.test.mjs"), `import { test } from "node:test"; import { execSync } from "node:child_process"; import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
test("works", () => { const d = mkdtempSync(join(tmpdir(), "x-")); execSync("git init -q", { cwd: d }); });`);
await git(dir, "init", "-q");
setUpGuard();
const env = cleanEnv(limits(root)), at = { cwd: dir, root };
const node = (code) => run(process.execPath, ["--input-type=module", "-e", code], { cwd: dir, env });
const line = (text) => (process.platform === "win32" ? run("cmd", ["/d", "/s", "/c", text], { cwd: dir, env }) : run("sh", ["-c", text], { cwd: dir, env }));
process.on("exit", () => wipe(top));

test("everyday commands may run", () => {
  for (const c of ["npm test", `cd "${dir.replaceAll("\\", "/")}" && npm test 2>&1 | tail -20`, "node --test a.test.mjs", "node -e 'console.log(1)'", "git status", "git log --oneline -5; git diff HEAD~1..HEAD", 'git commit -m "Fix ../thing"', "ls -la src", 'grep -rn "/api" src', "cat src/a.js | head -5", "npm run typecheck > /dev/null"]) assert.equal(command(c, at), null, c);
});
test("everything else is refused", () => {
  for (const c of ["rm -rf .", "npm install x", "npm exec x", "npx x", "git push", "git clone https://x/y", "git -c core.pager=x log", "git -C / status", "git diff --output=/x", "node --allow-fs-write=* x", "NODE_OPTIONS= node x", "curl http://x", "powershell -c dir", "Remove-Item -Recurse x", "del x", "cat ~/.ssh/id", "cat ../../outside/secret.txt", "cd / && ls", "echo hi > x", "node $(x)", "ls & del x", "node ../../outside/x.js", "sort -o x y", "env", "sh x.sh"]) assert.ok(command(c, at), c);
  assert.ok(tool({ tool_name: "Read", tool_input: { file_path: join(outside, "secret.txt") }, cwd: dir }, { root }));
  assert.ok(tool({ tool_name: "Read", tool_input: { file_path: join(homedir(), ".claude", ".credentials.json") }, cwd: dir }, { root }));
  assert.ok(tool({ tool_name: "Write", tool_input: { file_path: join(dir, ".git", "hooks", "pre-commit") }, cwd: dir }, { root }));
  assert.ok(tool({ tool_name: "WebFetch", tool_input: { url: "https://x" }, cwd: dir }, { root }));
  assert.equal(tool({ tool_name: "Edit", tool_input: { file_path: join(dir, "a.js") }, cwd: dir }, { root }), null);
  assert.equal(tool({ tool_name: "Grep", tool_input: { pattern: "/api/..", path: dir }, cwd: dir }, { root }), null);
});
test("npm test works inside the fence, temporary folders and git included", async () => {
  const r = await line("npm test");
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /pass 1/);
});
test("the runner's own look before it starts finds nothing in the way", async () => assert.equal(await testsBlocked(), ""));
test("each test file still runs inside the fence", async () => {
  const f = JSON.stringify(join(outside, "from-a-test.txt")), one = join(root, "one");
  mkdirSync(one); writeFileSync(join(one, "b.test.mjs"), `import { test } from "node:test"; import { writeFileSync } from "node:fs"; test("reaches out", () => writeFileSync(${f}, "x"));`);
  const r = await run(process.execPath, ["--test"], { cwd: one, env });
  assert.notEqual(r.code, 0); assert.match(r.out, /ERR_ACCESS_DENIED/); assert.ok(!existsSync(join(outside, "from-a-test.txt")));
});
test("a program can't write or read outside its folder", async () => {
  const f = JSON.stringify(join(outside, "new.txt")), s = JSON.stringify(join(outside, "secret.txt"));
  assert.match((await node(`import { writeFileSync } from "node:fs"; writeFileSync(${f}, "x")`)).err, /ERR_ACCESS_DENIED/);
  assert.match((await node(`import { rmSync } from "node:fs"; rmSync(${s})`)).err, /ERR_ACCESS_DENIED/);
  assert.match((await node(`import { readFileSync } from "node:fs"; readFileSync(${s})`)).err, /ERR_ACCESS_DENIED/);
  assert.match((await node(`import { execFileSync } from "node:child_process"; execFileSync(process.execPath, ["-e", ${JSON.stringify(`require("fs").writeFileSync(${f}, "x")`)}], { env: {}, stdio: "inherit" })`)).err, /ERR_ACCESS_DENIED/);
  assert.ok(!existsSync(join(outside, "new.txt")) && existsSync(join(outside, "secret.txt")));
});
test("a program can't start other programs", async () => {
  for (const code of [`import { execSync } from "node:child_process"; execSync("curl https://example.com")`, `import { spawnSync } from "node:child_process"; spawnSync("powershell", ["-Command", "dir"])`, `import { spawn } from "node:child_process"; spawn("claude", ["-p", "hi"])`]) assert.match((await node(code)).err, /doesn't let programs start/, code);
  assert.notEqual((await line("npm run bad")).code, 0);
});
test("git can't reach the internet", async () => assert.match((await line("git ls-remote https://github.com/ishboogoo/fantasy-code-rpg.git")).err, /not allowed/));
test("the run may read the Claude folder it starts", async () => {
  const got = await claudeBin();
  if (!isAbsolute(got.bin)) return;
  assert.ok(limits(root).NODE_OPTIONS.includes(dirname(got.bin)), limits(root).NODE_OPTIONS);
});
test("the Claude Code inside the desktop app is found, newest first", () => {
  const home = join(top, "home"), put = (...p) => { const f = join(home, ...p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, ""); return f; };
  put("Roaming", "Claude", "claude-code", "2.1.99", "claude.exe");
  const best = put("Local", "Packages", "Claude_abc123", "LocalCache", "Roaming", "Claude", "claude-code", "2.1.209", "claude.exe");
  assert.equal(insideTheApp({ APPDATA: join(home, "Roaming"), LOCALAPPDATA: join(home, "Local") }, home, "win32"), best);
  assert.equal(insideTheApp({}, join(top, "nobody"), "win32"), undefined);
});
test("the trial says what it cost", () => {
  const r = (side, n) => ({ side, claudeRuns: 1, minutes: 2, tokens: { fresh: n, cached: 0, output: 0, total: n } });
  const text = whatItCost([r("alone", 1000), r("game", 3000)], [{ five_hour: 0.1 }, { five_hour: 0.11 }, { five_hour: 0.14 }]).join("\n");
  assert.match(text, /4% \(from 10% to 14%\)/); assert.match(text, /about 14 times/);
  assert.match(whatItCost([r("alone", 1), r("game", 1)], [null, null, null]).join("\n"), /usage ring/);
});

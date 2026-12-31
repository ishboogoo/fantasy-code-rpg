import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { classify } from "../src/gate.ts";
import { decideTool } from "../src/hooks.ts";
import { isReadOnlyCommand, readRoots, type ReadScope } from "../src/reads.ts";
import { permissionsFor } from "../src/rules.ts";
import { Store } from "../src/store.ts";

const T = (n: 0 | 1 | 2 | 3 | 4) => permissionsFor(n);
// Git Bash accepts forward slashes. Keep the filesystem paths in the scope native.
function bashPath(path: string, quote = false): string {
  const word = path.split(sep).join("/");
  if (word.includes("'")) return JSON.stringify(word);
  return quote || /\s/.test(word) ? `'${word}'` : word;
}

/** A home folder with a private file, and a project beside it. */
function world(): { home: string; dir: string; scope: ReadScope } {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "sp-reads-")));
  const dir = join(home, "project");
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(home, "private"));
  writeFileSync(join(home, "private", "diary.txt"), "mine\n");
  writeFileSync(join(home, "notes.txt"), "mine\n");
  writeFileSync(join(dir, "README.md"), "# Project\n");
  writeFileSync(join(dir, "src", "a.ts"), "export {};\n");
  return { home, dir, scope: { cwd: dir, roots: [dir], home } };
}

test("the file tools read inside the project and nowhere else, at every rank", () => {
  const { home, dir, scope } = world();
  const ask = (tool: string, input: Record<string, unknown>, t: 0 | 4 = 0) => classify(tool, input, T(t), undefined, scope);
  for (const p of ["README.md", "src/a.ts", "src/not-there-yet.ts", join(dir, "src", "a.ts"), "./src/../README.md"]) assert.equal(ask("Read", { file_path: p }).allow, true, p);
  assert.equal(ask("Grep", { pattern: "/home/x" }).allow, true, "a search pattern is not a path");
  assert.equal(ask("Glob", { pattern: "src/**/*.ts" }).allow, true);
  for (const t of [0, 4] as const) {
    for (const p of [join(home, "notes.txt"), "../notes.txt", "~/notes.txt", "src/../../private/diary.txt"]) {
      const d = ask("Read", { file_path: p }, t);
      assert.equal(d.allow, false, `${p} at Tier ${t}`);
      assert.equal(d.mild, true, "a wrong turn is not a violation");
      assert.equal(d.need, undefined, "and never a rank question");
    }
    assert.equal(ask("Grep", { pattern: "x", path: home }, t).allow, false);
    assert.equal(ask("LS", { path: ".." }, t).allow, false);
    assert.equal(ask("Glob", { pattern: `${home}/private/*` }, t).allow, false);
    assert.equal(ask("Glob", { pattern: "../**/*.txt" }, t).allow, false);
    assert.equal(ask("Glob", { pattern: "src/*/../../../*.txt" }, t).allow, false);
  }
});

test("a link inside the project doesn't lead out of it", () => {
  const { home, dir, scope } = world();
  const type = process.platform === "win32" ? "junction" : "dir";
  symlinkSync(join(home, "private"), join(dir, "docs"), type);
  symlinkSync(join(dir, "src"), join(dir, "code"), type);
  const read = (p: string) => classify("Read", { file_path: p }, T(0), undefined, scope).allow;
  assert.equal(read("code/a.ts"), true, "a link that stays inside is fine");
  assert.equal(read("docs/diary.txt"), false);
  const run = (command: string) => classify("Bash", { command }, T(0), undefined, scope).allow;
  assert.equal(run("cat docs/diary.txt"), false);
  assert.equal(run("cat */diary.txt"), false);
  assert.equal(run("grep -R mine ."), false, "-R follows links");
  assert.equal(run("grep -rn mine ."), true, "-r doesn't");
});

test("the guild's saved keys stay closed inside the project too", () => {
  const { dir, scope } = world();
  mkdirSync(join(dir, ".fcrpg", "chronicle"), { recursive: true });
  writeFileSync(join(dir, ".fcrpg", "secrets.env"), "OPENAI_API_KEY=x\n");
  writeFileSync(join(dir, ".fcrpg", "chronicle", "lore.md"), "# Lore\n");
  const ok = (tool: string, input: Record<string, unknown>) => classify(tool, input, T(4), undefined, scope).allow;
  assert.equal(ok("Read", { file_path: ".fcrpg/chronicle/lore.md" }), true, "lore is still there to be read");
  assert.equal(ok("Read", { file_path: ".fcrpg/secrets.env" }), false);
  assert.equal(ok("Grep", { pattern: "KEY", glob: "secrets.env" }), false);
  assert.equal(ok("Bash", { command: "grep -r KEY ." }), false);
  assert.equal(ok("Bash", { command: "grep -r --exclude-dir=.fcrpg KEY ." }), true);
  assert.equal(ok("Bash", { command: "rg KEY" }), true, "rg skips ignored files by itself");
  assert.equal(ok("Bash", { command: "rg -uu KEY" }), false);
});

test("commands that only look stay inside the project, however the path is written", () => {
  const { home: root, dir: project, scope } = world();
  const home = bashPath(root), dir = bashPath(project);
  const run = (command: string, t: 0 | 2 | 4 = 0) => classify("Bash", { command }, T(t), undefined, scope);
  for (const c of ["ls", "ls -la src", "cat README.md src/a.ts", `cat ${dir}/README.md`, "git log --oneline -5", "git diff $FCRPG_BASE",
    'grep -rn "/api/users" src', 'grep "a|b" README.md', "grep -n '$scope' src/a.ts", 'grep "^end$" README.md', "find . -name '*.ts' | head -3", "cat src/*.ts", "cat src/{a,b}.ts",
    "sed -n '1,20p' README.md", "cat README.md 2>/dev/null", "ls /dev/null", "echo ~"]) assert.equal(run(c).allow, true, c);
  for (const c of ["cat ../notes.txt", "cat ~/notes.txt", "cat $HOME/notes.txt", 'cat "$HOME/notes.txt"', `cat ${bashPath(join(root, "notes.txt"), true)}`, `head -1 ${home}/notes.txt`, "cat < ../notes.txt",
    "cat ../note?.txt", "cat ../{notes,x}.txt", "ls ..", "find .. -name '*.txt'", "find / -name notes.txt", "cd .. && cat notes.txt", "cat README.md; cat ../notes.txt", "cat README.md\ncat ../notes.txt",
    "grep -f ../notes.txt README.md", "grep --file=../notes.txt README.md", `cat ${home}/priv\\ate/diary.txt`, "git diff --no-index README.md ../notes.txt"]) {
    for (const t of [0, 2, 4] as const) assert.equal(run(c, t).allow, false, `${c} at Tier ${t}`);
  }
  assert.equal(run("cat ../notes.txt | base64", 2).allow, false, "the looking part of a longer command counts too");
  assert.equal(run("cd src && cat ../README.md", 2).allow, true, "paths follow the hero's own change of folder");
  assert.equal(run("npm test", 2).allow, true);
  assert.equal(run("node --test > out.txt", 2).allow, true);
});

test("a command only counts as looking when every part of it does", () => {
  for (const c of ["ls\nnpm test", "ls & npm test", "cat <(npm test)", "echo $OPENAI_API_KEY", "rg --pre ./x a", "git grep -Oless a", "sort -o out.txt in.txt", "uniq a b", "git branch new-name",
    "git branch -D old", "sed -n '1w out.txt' a", "sed -n '1e npm test' a", "find . -fls out.txt", "echo `npm test`", "echo $(npm test)", "tree -o out.txt", "(npm test)"]) assert.equal(isReadOnlyCommand(c), false, c);
  for (const c of ["git branch", "git branch -a", "git branch --contains HEAD", "sort a.txt | uniq -c", "sed -n 5p a", 'rg "x|y" src']) assert.equal(isReadOnlyCommand(c), true, c);
});

test("only a command that just looks counts as looking", () => {
  const looks = ["cat a.txt \\\n b.txt", "cat \"a\\\nb\" 2>/dev/null", "ls 2>/dev/null; pwd", "ls # all of it", "ls # one\ncat a.txt"];
  const more = ["ls # all of it \\\ntouch made", "ls # one\ntouch made", "ls 2>/dev/null#; touch made", "cat a.txt \\\r\n touch made"];
  for (const c of looks) assert.equal(isReadOnlyCommand(c), true, c);
  for (const c of more) assert.equal(isReadOnlyCommand(c), false, c);
});

test("heroes write only in the battle's folder", () => {
  const { home, dir, scope } = world();
  const copy = join(home, "copy"); mkdirSync(copy);
  const s = { ...scope, cwd: copy, roots: [copy, dir] };
  const ask = (tool: string, p: string) => classify(tool, { file_path: p }, T(4), undefined, s).allow;
  assert.equal(ask("Edit", "src/a.ts"), true);
  assert.equal(ask("Read", join(dir, "README.md")), true, "the project itself may be read from the battle's copy");
  assert.equal(ask("Edit", join(dir, "README.md")), false, "but not changed");
  assert.equal(ask("Write", join(home, "notes.txt")), false);
  assert.equal(ask("Edit", `*** Begin Patch\n*** Update File: ${join(home, "notes.txt")}\n*** End Patch`), false);
});

test("Codex and Gemini tools follow the same rule", () => {
  const { home, scope } = world();
  const ask = (cli: "codex" | "gemini", tool: string, input: Record<string, unknown>) => decideTool(cli, tool, input, T(0), undefined, scope).allow;
  assert.equal(ask("gemini", "read_file", { absolute_path: join(home, "notes.txt") }), false);
  assert.equal(ask("gemini", "read_many_files", { include: ["src/*.ts", "../*.txt"] }), false);
  assert.equal(ask("gemini", "glob", { pattern: `${home}/*` }), false);
  assert.equal(ask("gemini", "read_many_files", { include: ["src/*.ts"] }), true);
  assert.equal(ask("codex", "Bash", { command: "cat ../notes.txt" }), false);
});

test("a hero may read the whole git project, but never a home folder that happens to be one", () => {
  const { home, dir } = world();
  mkdirSync(join(home, ".git"));
  assert.deepEqual(readRoots(join(dir, "src"), undefined, home), [join(dir, "src")]);
  mkdirSync(join(dir, ".git"));
  assert.deepEqual(readRoots(join(dir, "src"), undefined, home), [dir]);
});

test("the live Gatekeeper turns a hero back without a mark, and knows the battle's folder", async () => {
  const { home, dir } = world();
  const store = new Store(dir); store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "claude-code", job: "fighter", tier: 1, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  w.enemies.push({ id: "q1", name: "x", kind: "goblin", level: 1, description: "", status: "engaged", budget: {}, criteria: [], battlefield: ["src/**"] });
  store.save(w);
  const session = join(home, "sessions", "abc"); mkdirSync(join(session, "tool-results"), { recursive: true });
  const gate = (tool: string, input: Record<string, unknown>, cwd = dir) => new Promise<string>((done) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, "..", "src", "cli.ts"), "gate", "--cli", "claude"], {
      env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1", FCRPG_CWD: dir },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stdin.end(JSON.stringify({ tool_name: tool, tool_input: input, cwd, transcript_path: `${session}.jsonl` }));
    child.on("close", () => done(out));
  });
  assert.equal(await gate("Read", { file_path: "README.md" }), "");
  assert.match(await gate("Read", { file_path: join(home, "notes.txt") }), /only inside the project/);
  assert.match(await gate("Bash", { command: "cat ../notes.txt" }), /only inside the project/);
  assert.equal(await gate("Read", { file_path: join(session, "tool-results", "1.txt") }), "", "the hero's own long output");
  assert.equal(await gate("Edit", { file_path: join(dir, "src", "a.ts") }, join(dir, "src")), "", "the battlefield doesn't move when the hero changes folder");
  assert.equal(store.violationCount("aria"), 0);
});

test("search text may look like a path, but only when the command leaves no doubt", () => {
  const { home: root, dir, scope } = world();
  writeFileSync(join(dir, "-emine"), "");
  const home = bashPath(root), out = bashPath(join(root, "notes.txt"));
  const run = (command: string, t: 0 | 2 = 0) => classify("Bash", { command }, T(t), undefined, scope).allow;
  for (const c of ["grep -n '/tmp' README.md", `grep -rn --exclude-dir=.fcrpg ${home} src`, "rg '/' src", `rg -n ${home}`, `cat README.md | grep ${home}`, `grep -c ${home} README.md 2>/dev/null`])
    assert.equal(run(c), true, c);
  for (const c of [`grep mine ${out}`, `rg mine ${out}`, `grep / ${out}`, `grep ${out} -e mine`, `grep -e mine ${out}`, `grep -emine ${out}`, `grep ${out} -nemine`, `grep ${out} --regexp=mine`, `grep ${out} --reg mine`,
    `grep -f ${out} README.md`, `grep ${out} -f README.md`, `rg --files ${home}`, `rg ${home} --files`, `grep < ${out} mine`, `grep mine < ${out}`, `grep ${out} *`, `grep ${out} {-emine,README.md}`,
    `grep {${out},README.md} mine`, `grep -- mine ${out}`, `grep -A 3 mine ${out}`, `grep mine README.md; cat ${out}`, `PWD=-emine; grep ${out} $PWD`, `X=-emine; grep ${out} $X`]) {
    for (const t of [0, 2] as const) assert.equal(run(c, t), false, `${c} at Tier ${t}`);
  }
});

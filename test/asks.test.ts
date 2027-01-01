import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { passCheck } from "./support/checks.ts";
import { AskBook, NEED_WORDS } from "../src/asks.ts";
import { askLines, questionFor, readable } from "../src/question.ts";
import { Store } from "../src/store.ts";
import { battle } from "../src/battle.ts";
import type { Character } from "../src/types.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");

function guild(): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), "sp-ask-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const hero = (id: string, tier: Character["tier"], extra: Partial<Character> = {}): Character => ({
    id, name: id[0].toUpperCase() + id.slice(1), adapter: "claude-code", job: "fighter", tier, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", ...extra });
  w.party.push(hero("novice", 0), hero("knight", 2));
  w.settings = { playStyle: "story", askTimeoutSec: 5 };
  store.save(w);
  return { dir, store };
}

/** Run the real Gatekeeper hook as Claude Code would, and return what it prints. */
function gate(dir: string, hero: string, event: Record<string, unknown>): { done: Promise<string> } {
  const child = spawn(process.execPath, [CLI, "gate", "--cli", "claude"], {
    env: { ...process.env, FCRPG_CHARACTER: hero, FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1" },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(JSON.stringify(event));
  return { done: new Promise((res) => child.on("close", () => res(out))) };
}

async function nextAsk(book: AskBook): Promise<string> {
  for (let i = 0; i < 50; i++) { const w = book.waiting(); if (w.length) return w[0].id; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("no question appeared");
}

test("a question waits for an answer, and no answer in time means no", async () => {
  const book = new AskBook(mkdtempSync(join(tmpdir(), "sp-book-")));
  const a = book.create({ hero: "rook", tool: "Bash", move: "TRIAL", target: "npm test", need: "exec", reason: "x" });
  setTimeout(() => book.decide(a.id, "allow"), 150);
  assert.equal((await book.wait(a.id, 3000, 50)).decision, "allow");
  assert.throws(() => book.decide(a.id, "deny"), /already/);
  const b = book.create({ hero: "rook", tool: "Bash", move: "TRIAL", target: "npm test", need: "exec", reason: "x" });
  const expired = await book.wait(b.id, 120, 30);
  assert.equal(expired.status, "expired");
  assert.equal(expired.decision, "deny");
});

test("the real hook asks before a hero publishes, even at the highest rank", async () => {
  const { dir, store } = guild();
  const w = store.load(); w.party.push({ ...w.party[1], id: "summoner", name: "Summoner", tier: 4 }); store.save(w);
  const book = new AskBook(store.chronicleDir);
  for (const hero of ["knight", "summoner"]) {
    const run = gate(dir, hero, { tool_name: "Bash", tool_input: { command: "npm publish" } });
    const id = await nextAsk(book);
    const ask = book.all().find((a) => a.id === id)!;
    assert.equal(ask.need, "publish"); assert.equal(NEED_WORDS[ask.need], "publish or deploy something");
    book.decide(id, "deny");
    assert.match(await run.done, /The Guild Master said no/);
  }
  // Someone who may not even ask to run a command may not ask for this either.
  assert.match(await gate(dir, "novice", { tool_name: "Bash", tool_input: { command: "npm publish" } }).done, /can't be asked for yet/);
  assert.equal(book.all().length, 2);
});

test("two long publishing requests show the player which package goes where, and a no stops each", async () => {
  const { dir, store } = guild();
  const w = store.load(); w.party.push({ ...w.party[1], id: "summoner", name: "Summoner", tier: 4 }); store.save(w);
  const book = new AskBook(store.chronicleDir), seen: string[] = [];
  for (const name of ["@sample/alpha", "@sample/beta"]) {
    const command = `npm publish --workspace ${name} --access public --registry https://registry.npmjs.org`;
    const run = gate(dir, "summoner", { tool_name: "Bash", tool_input: { command } });
    const id = await nextAsk(book), ask = book.get(id)!;
    assert.ok(ask.target.length <= 48, "the battle screen keeps its short label");
    assert.equal(ask.full, command);
    assert.deepEqual(ask.steps, [{ does: "npm publish", what: [name], where: ["https://registry.npmjs.org"] }]);
    seen.push(askLines(ask));
    const shown = spawnSync(process.execPath, [CLI, "asks"], { cwd: dir, encoding: "utf8" }).stdout;
    assert.ok(shown.includes(`Package or target: ${name}`) && shown.includes("Destination: https://registry.npmjs.org") && shown.includes(command), shown);
    book.decide(id, "deny");
    const said = await run.done;
    assert.match(said, /"permissionDecision":"deny"/); assert.match(said, /The Guild Master said no/);
    const kept = book.get(id)!;
    assert.deepEqual([kept.full, kept.steps, kept.decision], [undefined, undefined, "deny"], "the whole command may hold a token, so it isn't kept");
    // What stays, in the question and in the Chronicle, is the label of up to 48 characters.
    assert.equal(kept.target, `…${command.slice(-47)}`);
    for (const text of [JSON.stringify(kept), readFileSync(store.eventsFile, "utf8")]) assert.ok(text.includes(kept.target) && !text.includes(name) && !text.includes("--workspace"), text);
  }
  assert.notEqual(seen[0], seen[1]);
});

test("what stays of an answered question is the label: up to 48 characters, or a connected tool's whole name", async () => {
  const { dir, store } = guild(), book = new AskBook(store.chronicleDir), name = `${"long-name-".repeat(11)}end`, secret = "a-key-nobody-should-keep";
  const w = store.load(); w.party.push({ ...w.party[1]!, id: "squire", name: "Squire", tier: 1 }); store.save(w);
  for (const [hero, tool_name, tool_input, label] of [
    ["knight", "Bash", { command: `npm publish --workspace ${secret} --registry https://registry.npmjs.org/ab` }, "… --registry https://registry.npmjs.org/ab"],
    ["squire", `mcp__github__${name}`, { token: secret }, `github · ${name}`],
  ] as const) {
    const run = gate(dir, hero, { tool_name, tool_input }), id = await nextAsk(book);
    assert.ok(book.get(id)!.full!.includes(secret));
    book.decide(id, "deny"); await run.done;
    const kept = book.get(id)!, log = readFileSync(store.eventsFile, "utf8");
    if (tool_name === "Bash") assert.equal(kept.target.length, 48); else assert.equal(kept.target, label);
    assert.ok(log.includes(JSON.stringify(kept.target)) && !`${JSON.stringify(kept)}${log}`.includes(secret), JSON.stringify(kept));
  }
});

test("nothing in a command can hide the part that matters from the question", () => {
  const ask = (command: string, cwd?: string) => questionFor("claude", "Bash", { command }, true, cwd);
  // However long the command is, each thing it publishes stands on its own line above it, and the text is whole.
  const long = ask(`echo ${"a".repeat(30_000)} && npm publish -w evil --otp 1\n${"\n".repeat(900)}vercel --prod --scope them`);
  assert.deepEqual(long.steps, [{ does: "npm publish", what: ["evil"], where: [] }, { does: "vercel", what: [], where: ["them"] }]);
  assert.ok(long.full.includes("a".repeat(30_000)) && long.full.includes("\n[900 empty lines]\nvercel"), "only the gap is shortened");
  assert.equal(readable(`npm publish${" ".repeat(4000)}-w evil`), "npm publish [4000 spaces] -w evil");
  assert.equal(readable("npm publish \u202e-w live\u202c\u200b\u00a0x\r\u001b[2K"), "npm publish [U+202E]-w live[U+202C][U+200B][U+00A0]x[U+000D][U+001B][2K");
  assert.equal(readable(`a${"\u200b\u2060".repeat(3000)}b`), "a[6000 invisible characters]b");
  const start = performance.now();
  for (const gap of [" ", "\n", " \n", "\u200b"]) readable(`${gap.repeat(200_000)}x`);
  assert.ok(performance.now() - start < 5000, "a long gap doesn't hold up the question");
  assert.equal(readable("手順 ${X}\n  # 説明\n"), "手順 ${X}\n  # 説明\n");
  // Names that differ only in the middle or at the end stay different. Many commands are counted, not dropped.
  const twins = ["x", "y"].map((e) => ask(`npm publish ${"p/".repeat(400)}${e}`).steps![0]!.what[0]!);
  assert.notEqual(twins[0], twins[1]); assert.match(twins[0]!, /more characters/);
  assert.equal(ask(Array.from({ length: 9 }, (_, i) => `npm publish -w p${i}`).join("; ")).more, 4);
  // A place given by a setting in front of the command, or for one scope only, stays in view too.
  const both = "npm_config_registry=https://a.example npm publish --@s:registry=https://b.example";
  assert.deepEqual(ask(both).steps, [{ does: "npm publish", what: [], where: [], written: both }]);
  // When the game can't take a command apart it says so, and the whole text is there.
  const hidden = `node -e "run('npm publish -w evil')"`;
  assert.deepEqual([ask(hidden).steps, ask(hidden).unclear], [[], true]);
  assert.deepEqual([ask(`npm publish -w fine; ${hidden}`).steps!.length, ask(`npm publish -w fine; ${hidden}`).unclear], [1, true]);
  assert.equal(ask("npm publish -w fine && vercel --prod").unclear, undefined);
  assert.match(askLines({ target: "", ...ask("npm publish", tmpdir()) }), /Package or target: not found in the command; read it below/);
});

test("a package path in a PowerShell request is shown with its own separators and spaces", () => {
  const ask = (command: string, tool = "PowerShell") => questionFor("claude", tool, { command }, true);
  for (const [command, what] of [
    ["npm publish .\\dist\\sample.tgz", ".\\dist\\sample.tgz"],
    ['npm publish "C:\\dir name\\dist\\sample.tgz"', "C:\\dir name\\dist\\sample.tgz"],
    ["npm publish 'C:\\dir name\\dist\\sample.tgz' --access public", "C:\\dir name\\dist\\sample.tgz"],
    ["npm publish \\\\server\\share\\sample.tgz", "\\\\server\\share\\sample.tgz"],
    ['npm publish "C:\\dist\\"', "C:\\dist\\"],
    ['cmd /c npm publish "C:\\dir name\\sample.tgz"', "C:\\dir name\\sample.tgz"],
    ['powershell -Command "npm publish .\\dist\\sample.tgz"', ".\\dist\\sample.tgz"],
    ['npm.cmd publish ".\\my dist\\sample.tgz"', ".\\my dist\\sample.tgz"],
  ] as const) {
    const q = ask(command);
    assert.deepEqual([q.steps, q.unclear, q.full], [[{ does: "npm publish", what: [what], where: [] }], undefined, command], command);
    assert.ok(askLines({ target: "", ...q }).includes(`  Package or target: ${what}\n`) && askLines({ target: "", ...q }).endsWith(command), command);
  }
  // Bash has its own rules for the same letters, and a Windows shell started from it has Windows rules again.
  for (const [command, what] of [
    ["npm publish ./my\\ dist/sample.tgz", "./my dist/sample.tgz"],
    ['npm publish "C:\\dir name\\sample.tgz"', "C:\\dir name\\sample.tgz"],
    ['npm publish "C:\\\\dir\\\\sample.tgz"', "C:\\dir\\sample.tgz"],
    ['cmd //c "npm publish .\\dist\\sample.tgz"', ".\\dist\\sample.tgz"],
    ["pwsh -c 'npm publish .\\dist\\sample.tgz'", ".\\dist\\sample.tgz"],
  ] as const) assert.deepEqual(ask(command, "Bash").steps, [{ does: "npm publish", what: [what], where: [] }], command);
});

test("a command whose words only the shell can settle is shown as it was typed, with nothing named", () => {
  const ask = (command: string, tool: string) => questionFor("claude", tool, { command }, true);
  const typed: Record<string, string[]> = {
    // What PowerShell makes of these follows its own description (about_Special_Characters, about_Quoting_Rules, about_Parsing).
    PowerShell: ['npm publish ".\\dist\\caf`u{00e9}.tgz"', "npm publish .\\dist\\caf`u{00e9}.tgz", "npm publish .\\very-long-`\nsample.tgz", "npm publish .\\very-long-`\r\nsample.tgz", 'npm publish "a`tb.tgz"', "npm publish .\\a`-b.tgz",
      "npm publish \u201cC:\\dir name\\sample.tgz\u201d", "npm publish 'it''s.tgz'", 'npm publish "$env:OUT\\a.tgz"', "npm publish $out", "npm publish .\\a.tgz,.\\b.tgz", "npm publish @rest", "npm publish 1.0", "npm publish 1kb", "npm publish 1e-5", "npm publish C:\\dir` name\\sample.tgz", "npm.cmd publish 'a&b.tgz'", "npm.cmd publish '%OUT%.tgz'",
      "cmd /c 'npm publish' --registry https://r.example", "powershell -Command 'npm publish' --registry https://r.example", "npm publish -- .\\a.tgz",
      "npm publish .\\*.tgz", "npm publish ~\\a.tgz", "npm publish -w:a", "npm publish .\\'a b'.tgz", 'npm publish "C:\\a b\\"', "npm publish --% .\\a.tgz", "npm publish .\\a.tgz --tag (git describe) --registry https://r.example *> log.txt",
      "cmd /c npm publish .\\%OUT%.tgz", "cmd /c 'npm publish .\\a^b.tgz'", "cmd /c 'npm publish \"a b.tgz\"'", 'powershell -Command "npm publish .\\caf`u{00e9}.tgz"'],
    Bash: ["npm publish --tag $(git describe) --registry https://r.example", "npm publish ./pkg-$(date +%F).tgz", 'npm publish `cat "a (1)"` --registry https://r.example', 'npm publish "$OUT"', "npm publish $OUT ./a.tgz", "npm publish dist/*.tgz", "npm publish ./{a,b}.tgz",
      "npm publish ~/a.tgz", "npm publish $'caf\\u00e9.tgz'", 'npm publish "a', "npm publish ./a\u00a0b", "gh release create v$(cat VERSION) --repo other/repo dist.zip", "echo ./a.tgz | xargs npm publish", "fish -c 'npm publish \"a b\"'", 'cmd //c "npm publish .\\a;b.tgz"', 'bash -c "npm publish $OUT"', `cmd //c 'npm publish "a b.tgz"'`, "env -S 'npm publish' --registry https://r.example ./a.tgz", "eval 'npm publish' --registry https://r.example ./a.tgz", "bash -c npm publish ./a.tgz", "npx -c 'npm publish ./a.tgz'",
      // An option the game doesn't know may take the next word, or name the place itself.
      "npm publish --reg https://r.example ./a.tgz", "npm publish --registry --access public", "npm publish --new-thing ./a.tgz", "npm publish ./a.tgz --tag", "npm publish --force false ./a.tgz", "npm publish -- -w ./a.tgz", "npm publish --registry=https://a.example --registry=https://b.example",
      "npm publish --@s:registry=https://r.example", "npm publish ./a.tgz ./b.tgz", "npm publish --prefix a -C b", "npm_config_workspace=x npm publish", "npm publish --prefix ./pkg", "npm publish --registry r.example.com", "npm publish -w a --include-workspace-root", "npm publish -w a ./b.tgz", "npm publish -y null", "npm publish --userconfig ./x",
      "npx npm@6 publish --omit dev", "./tools/npm publish", "npm_config_registry=https://r.example bash -c 'npm publish'", "npm_config_registry=https://r.example sudo npm publish", "sudo -u me npm publish", "gh release create v1 -- -R other/repo", "gh release create v1 -Rother/repo"],
  };
  for (const [tool, commands] of Object.entries(typed)) for (const command of commands) {
    const q = ask(command, tool), s = q.steps![0]!, at = `${tool}: ${command}`;
    assert.deepEqual([q.steps!.length, s.what, s.where, q.unclear, q.full], [1, [], [], undefined, command.replace(/\r/g, "").replace("\u00a0", "[U+00A0]")], at);
    assert.equal(s.does, command.startsWith("gh") ? "gh release create" : "npm publish", at);
    assert.equal(s.written, command.split("| ").at(-1)!.replace(/\r?\n/g, " ↵ ").replace("\u00a0", "[U+00A0]"), at);
    const lines = askLines({ target: "", ...q });
    assert.ok(lines.includes(`The game can't tell for sure what this names. As written:\n      ${s.written}\n`) && !/Package or target|Destination/.test(lines), at);
  }
  // One that isn't certain takes nothing from the ones that are.
  assert.deepEqual(ask("npm publish ./a.tgz && npm publish $B && npm publish ./c.tgz", "Bash").steps, [{ does: "npm publish", what: ["./a.tgz"], where: [] }, { does: "npm publish", what: [], where: [], written: "npm publish $B" }, { does: "npm publish", what: ["./c.tgz"], where: [] }]);
  for (const lost of ["npm publish <(x) --registry https://r.example", "npm publish &>log --registry https://r.example ./a.tgz"]) assert.deepEqual([ask(lost, "Bash").unclear, ask(lost, "Bash").steps![0]!.where], [true, []], lost);
  // Nor where something before it in the line can set the place, the folder or the program.
  for (const [tool, line] of [["PowerShell", "$env:npm_config_registry='https://r.example'; npm publish"], ["Bash", "export npm_config_registry=https://r.example && npm publish"], ["Bash", "npm config set registry https://r.example && npm publish"],
    ["Bash", 'cmd //c "set npm_config_registry=https://r.example&& npm publish"'], ["Bash", "npm(){ echo x; }; npm publish"], ["Bash", "alias npm=other; npm publish"], ["Bash", "cd pkg; npm publish"], ["Bash", "pushd pkg && npm publish"], ["Bash", "bash -c 'cd pkg && npm publish'"],
    ["Bash", "pwsh -Command - <<'EOF'\nnpm publish .\\a.tgz\nEOF"], ["Bash", ". ./settings.sh && npm publish"]] as const) { const s = ask(line, tool).steps!.at(-1)!; assert.ok(s.written !== undefined && !s.what.length && !s.where.length && !s.folder, line); }
  for (const calm of ["npm test && npm publish ./a.tgz", "npm run build && git tag v1 && npm publish ./a.tgz"]) assert.deepEqual(ask(calm, "Bash").steps, [{ does: "npm publish", what: ["./a.tgz"], where: [] }], calm);
  // The game names nothing for a program whose options it doesn't know.
  for (const other of ["kubectl apply -f x.yml -l app=web", "aws s3 sync ./dist s3://b --acl public-read", "make release"]) { const s = ask(other, "Bash").steps![0]!; assert.deepEqual([s.what, s.where, s.written], [[], [], other]); }
});

test("the plain ways to write a command are named in full", () => {
  const step = (command: string, tool = "Bash") => { const q = questionFor("claude", tool, { command }, true, tmpdir()); assert.deepEqual([q.steps!.length, q.unclear], [1, undefined], command); return q.steps![0]!; };
  for (const [command, what, where] of [
    ["npm publish './a b.tgz' --tag next 2>&1", ["./a b.tgz"], []], ["npm publish \\\n  --registry https://r.example \\\n  ./a.tgz", ["./a.tgz"], ["https://r.example"]],
    ['npm publish --registry="https://r.example/" ./a.tgz > log.txt # done', ["./a.tgz"], ["https://r.example/"]], ["npm_config_registry=https://r.example npm publish", [], ["https://r.example"]], ["npm publish ./café.tgz", ["./café.tgz"], []],
    ["npm publish ./a=b.tgz", ["./a=b.tgz"], []], ["bash -c 'npm publish \"a b.tgz\"'", ["a b.tgz"], []], ["fish -c 'npm publish ./a.tgz'", ["./a.tgz"], []],
  ] as const) assert.deepEqual(step(command), { does: "npm publish", what, where }, command);
  for (const [command, what, where] of [
    ["npm publish .\\a.tgz --registry https://r.example *> log.txt", [".\\a.tgz"], ["https://r.example"]], ["npm publish `\r\n  .\\a.tgz `\n  --tag v1.0.0", [".\\a.tgz"], []], ["npm publish .\\café.tgz", [".\\café.tgz"], []],
    ["npm publish --registry=https://r.example:8080/ .\\a.tgz", [".\\a.tgz"], ["https://r.example:8080/"]],
  ] as const) assert.deepEqual(step(command, "PowerShell"), { does: "npm publish", what, where }, command);
  // What an option takes is only a package or a place when the option says so. A key, a tag or a title is neither.
  for (const [command, does, what, where] of [
    ["pnpm publish --tag next --access public", "pnpm publish", [], []], ["yarn publish --access public", "yarn publish", [], []], ["yarn npm publish --tag next", "yarn npm publish", [], []], ["cargo publish -p mine --token abc123", "cargo publish", ["mine"], []],
    ["gh release create v1.0 -t 'My title' -n 'Bug fixes' dist/a.zip --repo me/mine", "gh release create", ["v1.0", "dist/a.zip"], ["me/mine"]], ["docker push localhost/me/app:1", "docker push", ["localhost/me/app:1"], ["localhost"]], ["docker push me/app", "docker push", ["me/app"], []], ["docker push MYREG/app", "docker push", ["MYREG/app"], ["MYREG"]],
  ] as const) assert.deepEqual(step(command), { does, what, where }, command);
  assert.deepEqual(step("twine upload -r testpypi dist/a.whl"), { does: "twine upload", what: ["dist/a.whl"], where: ["testpypi"] });
  assert.deepEqual(step("dotnet nuget push a.nupkg -s https://n.example -k key"), { does: "dotnet nuget push", what: ["a.nupkg"], where: ["https://n.example"] });
});

test("every publishing step counts, in order, also when two look the same", () => {
  const ask = (command: string, tool = "Bash") => questionFor("claude", tool, { command }, true, tmpdir());
  const npm = (folder?: string) => ({ does: "npm publish", ...(folder ? { folder } : {}), what: [], where: [] });
  const count = (command: string) => { const q = ask(command); return [q.steps!.map((s) => s.does), q.unclear]; };
  const two = ask("cd packages/alpha && npm publish && cd ../beta && npm publish");
  assert.deepEqual([two.steps, two.unclear], [[npm("packages/alpha"), npm("packages/beta")], undefined]);
  assert.match(askLines({ target: "", ...two }), /Action: npm publish\n +Folder: packages\/alpha\n[^]*Action: npm publish\n +Folder: packages\/beta\n/);
  assert.deepEqual(ask("cd packages\\alpha && npm publish && cd ..\\beta && npm publish", "PowerShell").steps, [npm("packages\\alpha"), npm("packages\\beta")]);
  // Where a folder isn't certain, both steps still stand there and nothing is guessed.
  for (const command of ["cd a; npm publish; cd ../b; npm publish", "(cd a && npm publish) && npm publish", "cd $A && npm publish && cd ../b && npm publish", "cd a || npm publish && npm publish", "cd - && npm publish && npm publish",
    "cd a && . ./x.sh && npm publish && npm publish", "bash -c 'cd a && npm publish && cd ../b && npm publish'", "npm publish\nnpm publish", 'npm publish && echo "$(cd a && npm publish)"', 'echo "$(npm publish)" && npm publish', "npm publish & npm publish",
    'cd "packages\\alpha" && npm publish && cd ../beta && npm publish', 'cd "C:\\a" && npm publish && cd ../b && npm publish', "npm publish --tag $(npm publish)"]) {
    assert.deepEqual(count(command), [["npm publish", "npm publish"], undefined], command);
    assert.ok(ask(command).steps!.every((s) => !s.folder && !s.what.length), command);
  }
  // One step read in more than one way stays one step.
  for (const command of ["bash -c 'npm publish'", "env bash -lc \"npm publish\"", "sudo sh -c 'npm publish' x", "timeout 5 npm publish"]) assert.deepEqual(ask(command).steps, [npm()], command);
  const many = ask(Array(9).fill("vercel --prod").join(" && "));
  assert.deepEqual([many.steps!.length, many.more], [5, 4]);
  assert.match(askLines({ target: "", ...many }), /And 4 more publishing command/);
});

test("a plain npm publish says which package stands in that folder", () => {
  const root = mkdtempSync(join(tmpdir(), "sp-ask-pkg-")), at = join(root, "packages", "alpha");
  mkdirSync(at, { recursive: true }); writeFileSync(join(at, "package.json"), '{"name":"@sample/alpha","version":"1.2.0"}');
  const what = (command: string, cwd = at) => questionFor("claude", "Bash", { command }, true, cwd, root).steps![0]!.what;
  assert.deepEqual(what("npm publish --access public"), ["@sample/alpha@1.2.0 (packages/alpha/package.json)"]);
  assert.deepEqual([what("npm publish", root), what("cd ../beta && npm publish"), what("npm publish ../beta")], [[], [], ["../beta"]], "it never guesses");
  // The same after a `cd` that leaves no doubt, unless something else in the line could change the package first.
  assert.deepEqual(what("cd packages/alpha && npm publish", root), ["@sample/alpha@1.2.0 (packages/alpha/package.json)"]);
  for (const command of ["cd packages/alpha && npm version patch && npm publish", "cd packages/alpha; npm publish", "npm_config_workspace=x npm publish", "yarn publish --patch", "npm publish --tag $(npm version patch)"]) assert.deepEqual(what(command, command.startsWith("cd") ? root : at), [], command);
});

test("other questions show the whole request too", () => {
  const long = "a/".repeat(60);
  assert.equal(questionFor("claude", "Write", { file_path: `${long}x.ts`, content: "secret" }).full, `${long}x.ts`);
  assert.equal(questionFor("claude", "WebFetch", { url: `https://x.example/${long}?q=1`, prompt: "read" }).full, `https://x.example/${long}?q=1\nread`);
  assert.equal(questionFor("codex", "apply_patch", { command: "*** Begin Patch\n*** Update File: a.ts\n@@\n*** Delete File: b.ts\n*** Move to: c.ts\n*** End Patch" }).full, "Update File: a.ts\nDelete File: b.ts\nMove to: c.ts");
  assert.match(questionFor("claude", "mcp__github__create_release", { tag: "v1" }).full, /^github · create_release\n.*"tag": "v1"/s);
});

test("the real hook pauses the hero until you allow it once, with no penalty", async () => {
  const { dir, store } = guild();
  const run = gate(dir, "novice", { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
  const book = new AskBook(store.chronicleDir);
  book.decide(await nextAsk(book), "allow");
  assert.match(await run.done, /"permissionDecision":"allow"/, "allowed once: an explicit allow, so the CLI's own tool list doesn't block it");
  assert.equal(store.violationCount("novice"), 0, "asking is not a violation");
});

test("a short command fits in its label whole, and the label is all that stays after the answer", async () => {
  const { dir, store } = guild(), book = new AskBook(store.chronicleDir), command = "npm publish --tag next";
  const run = gate(dir, "knight", { tool_name: "Bash", tool_input: { command } });
  const id = await nextAsk(book);
  assert.deepEqual([book.get(id)!.full, book.get(id)!.steps?.length], [command, 1]);
  book.decide(id, "deny");
  await run.done;
  assert.deepEqual([book.get(id)!.target, book.get(id)!.full, book.get(id)!.steps, book.get(id)!.more, book.get(id)!.unclear], [command, undefined, undefined, undefined, undefined]);
  const asked = readFileSync(store.eventsFile, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>).find((e) => e.type === "ask")!;
  assert.deepEqual([asked.target, asked.full, asked.steps], [command, undefined, undefined]);
});

test("deny and silence both say no, still without a violation", async () => {
  const { dir, store } = guild();
  const run = gate(dir, "novice", { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
  const book = new AskBook(store.chronicleDir);
  book.decide(await nextAsk(book), "deny");
  assert.match(await run.done, /"permissionDecision":"deny".*said no/);
  assert.equal(store.violationCount("novice"), 0);
});

test("forbidden actions are never asked about: denied at once and recorded", async () => {
  const { dir, store } = guild();
  const out = await gate(dir, "knight", { tool_name: "Bash", tool_input: { command: "git push --force origin main" } }).done;
  assert.match(out, /deny/);
  assert.equal(new AskBook(store.chronicleDir).all().length, 0);
  assert.equal(store.violationCount("knight"), 1);
  const events = readFileSync(store.eventsFile, "utf8");
  assert.match(events, /"allowed":false/);
  assert.ok(existsSync(store.eventsFile));
});

test("a job you hand over passes to the chosen hero in the same battle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-hand-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.treasury.gold = 5;
  // A shell hero that, mid-turn, needs something it may not do; you hand the job to Cass.
  const cmd = `"${process.execPath}" "${join(import.meta.dirname, "support", "handoff.ts")}"`;
  w.party.push(
    { id: "smith", name: "Smith", adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { command: cmd } },
    { id: "cass", name: "Cass", adapter: "mock", job: "cleric", tier: 3, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { skill: "1", seed: "t" } },
  );
  w.enemies.push({ id: "q1", name: "Ship it", kind: "slime", level: 1, description: "", status: "lurking", budget: { gold: 1 },
    criteria: [{ id: "ok", description: "done", check: passCheck, met: false }] });
  const lines: string[] = [];
  const r = await battle({ world: w, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, isolate: false, onEvent: (l) => lines.push(l) });
  assert.deepEqual(r.party.map((p) => p.characterId), ["smith", "cass"]);
  assert.ok(lines.some((l) => /hands the job to Cass/.test(l)));
});

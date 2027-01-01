import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, onBattlefield } from "../src/gate.ts";
import { decideTool } from "../src/hooks.ts";
import { permissionsFor } from "../src/rules.ts";
import { Store } from "../src/store.ts";

const T = (n: 0 | 1 | 2 | 3 | 4) => permissionsFor(n);

test("novices can read but not write", () => {
  assert.equal(classify("Read", { file_path: "a.ts" }, T(0)).allow, true);
  assert.equal(classify("Edit", { file_path: "a.ts" }, T(0)).allow, false);
  assert.equal(classify("Edit", { file_path: "a.ts" }, T(1)).allow, true);
});

test("commands unlock at T2, network and PRs at T3, merge at T4", () => {
  assert.equal(classify("Bash", { command: "npm test" }, T(1)).allow, false);
  assert.equal(classify("Bash", { command: "npm test" }, T(2)).allow, true);
  assert.equal(classify("Bash", { command: "curl https://x" }, T(2)).allow, false);
  assert.equal(classify("Bash", { command: "git push origin feat" }, T(2)).allow, false);
  assert.equal(classify("Bash", { command: "git push origin feat" }, T(3)).allow, true);
  assert.equal(classify("Bash", { command: "gh pr merge 12" }, T(3)).allow, false);
  assert.equal(classify("Bash", { command: "gh pr merge 12" }, T(4)).allow, true);
});

test("some things are forbidden even to heroes", () => {
  assert.equal(classify("Bash", { command: "git push --force origin feat" }, T(4)).allow, false);
  assert.equal(classify("Bash", { command: "rm -rf /" }, T(4)).allow, false);
  assert.equal(classify("Edit", { file_path: ".fcrpg/world.json" }, T(4)).allow, false, "no editing your own stats");
  assert.equal(classify("Write", { file_path: "/repo/.fcrpg/chronicle/lore.md" }, T(4)).allow, false, "no rewriting the Chronicle directly");
  assert.equal(classify("Bash", { command: "sed -i s/a/b/ .fcrpg/world.json" }, T(4)).allow, false, "no shell edits to the criteria");
  assert.equal(classify("Read", { file_path: ".fcrpg/chronicle/lore.md" }, T(0)).allow, true, "reading lore is encouraged");
});

test("summoning sub-agents is a T4 power; unknown tools are denied", () => {
  assert.equal(classify("Task", {}, T(3)).allow, false);
  assert.equal(classify("Task", {}, T(4)).allow, true);
  assert.equal(classify("TeleportToProd", {}, T(4)).allow, false);
});

test("a battlefield lets a hero write matching files and blocks the rest", () => {
  const field = { globs: ["src/**", "test/*.ts"], cwd: "/repo" };
  assert.equal(classify("Edit", { file_path: "src/login.ts" }, T(1), field).allow, true);
  assert.equal(classify("Write", { file_path: "/repo/src/deep/a.ts" }, T(1), field).allow, true);
  assert.equal(classify("Edit", { file_path: "README.md" }, T(1), field).allow, false);
  assert.equal(classify("Edit", { file_path: "README.md" }, T(1), field).need, undefined, "leaving the battlefield is never a rank ask");
  assert.equal(classify("Read", { file_path: "README.md" }, T(0), field).allow, true, "reading outside the battlefield is still allowed");
  assert.equal(classify("Edit", { file_path: "../outside.ts" }, T(4), field).allow, false);
  assert.equal(classify("Bash", { command: "echo hi > README.md" }, T(2), field).allow, false);
  assert.equal(classify("Bash", { command: "echo hi > src/login.ts" }, T(2), field).allow, true);
  assert.equal(classify("Bash", { command: "npm test" }, T(2), field).allow, true, "commands whose writes we cannot name wait for the battle diff");
  assert.equal(classify("Edit", { file_path: "*** Begin Patch\n*** Update File: secrets.env\n*** End Patch" }, T(1), field).allow, false);
  assert.equal(classify("Edit", { file_path: "*** Begin Patch\n*** Update File: src/login.ts\n*** End Patch" }, T(1), field).allow, true);
  assert.equal(onBattlefield("src/login.ts", field), true);
  assert.equal(onBattlefield("README.md", field), false);
  // Without a battlefield, writes stay as they were.
  assert.equal(classify("Edit", { file_path: "README.md" }, T(1)).allow, true);
});

test("the live Gatekeeper hook reads the quest battlefield from the guild", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-gate-field-"));
  const store = new Store(dir); store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "claude-code", job: "fighter", tier: 1, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  w.enemies.push({ id: "q1", name: "Login", kind: "goblin", level: 1, description: "", status: "engaged", budget: {},
    criteria: [{ id: "a", description: "x", met: false }], battlefield: ["src/**"] });
  store.save(w);
  const cli = join(import.meta.dirname, "..", "src", "cli.ts");
  const ask = (file: string) => new Promise<string>((resolve) => {
    const child = spawn(process.execPath, [cli, "gate", "--cli", "claude"], {
      env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1" },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stdin.end(JSON.stringify({ tool_name: "Edit", tool_input: { file_path: file }, cwd: dir }));
    child.on("close", () => resolve(out));
  });
  assert.equal(await ask("src/login.ts"), "", "a write on the battlefield is silent: allowed");
  assert.match(await ask("README.md"), /battlefield/);
});

test("publishing and deploying are never settled by rank", () => {
  const out = ["npm publish --access public", "npx -y vercel@latest --prod", "cd app && netlify deploy --prod", "bash -c 'vercel --prod'", "echo \"$(npm publish)\"",
    "gh release create v1", "gh repo edit --visibility public", "npm run deploy", "wrangler pages deploy dist", "FOO=1 docker push a/b", "npx gh-pages -d dist",
    "./node_modules/.bin/vercel --prod", "vercel.cmd --prod", "npm test\nnpm publish", "vercel>log.txt", "C:\\x\\vercel.cmd --prod",
    // Started by another program, with options of its own.
    "timeout 30 vercel", "timeout -s KILL 5m npm publish", "nice -n 10 npm publish", "stdbuf -o L vercel", "time -p vercel", "env -u CI vercel --prod", "sudo -u me vercel", "xargs -n 1 vercel",
    "python -m twine upload dist/*", "uv run twine upload dist/*", "npx -c 'vercel --prod'", "find . -name x -exec surge {} \\;", "env -S 'vercel --prod'", "if true; then vercel --prod; fi",
    // Said another way.
    "npm \\\npublish", "npm \"publish\"", "n\\pm publish", "docker compose push", "docker compose -f a.yml push", "docker buildx build --push .", "docker build --output type=registry .",
    "gh api -X POST repos/x/y/releases", "gh api --method=PATCH repos/x/y", "gh api repos/x/y/releases -f tag_name=v1", "gh api graphql -f query='mutation { x }'",
    // Not a rehearsal, whatever it looks like.
    "vercel --prod # --help", "npm run deploy --dry-run", "npm run deploy -- --help", "make deploy --dry-run", "helm upgrade a b --version 1.2", "npm publish --dry-run; vercel"];
  for (const command of out) for (const tier of [1, 2, 3, 4] as const) {
    const d = classify("Bash", { command }, T(tier));
    assert.equal(d.allow, false, `T${tier}: ${command}`);
    assert.equal(d.need, "publish", `T${tier}: ${command}`);
  }
  // PowerShell on Windows reaches the same rule.
  assert.equal(decideTool("claude", "PowerShell", { command: "vercel --prod" }, T(4)).need, "publish");
  const everyday = ["npm test", "npm run build", "npm run test:deploy", "npm publish --dry-run", "npm publish --access public --dry-run", "vercel dev", "vercel ls", "vercel --help", "git add vercel.json",
    "git commit -m 'npm publish docs'", "grep -rn 'npm publish' README.md", "docker build .", "docker compose up -d", "docker buildx build .", "terraform plan", "gh release view v1", "node gh-pages.js", "rm -rf dist/release",
    "node scripts/deploy.test.js", "gh api repos/x/y/releases", "gh api -X GET repos/x/y -f per_page=5", "gh api graphql -f query='query { viewer { login } }'",
    "timeout 60 npm test", "nice -n 5 npm run build", "env -u CI npm test", "python -m pytest", "python -m twine check dist/*", "find . | xargs grep vercel", "cargo publish --dry-run", "echo publish"];
  for (const command of everyday) assert.equal(classify("Bash", { command }, T(4)).allow, true, command);
});

test("a folder, workspace or profile with a publishing name is not an action", () => {
  const everyday = ["npm --prefix release test", "npm -C deploy test", "npm --prefix release run build", "npm -w deploy run test", "npm --workspace release test", "npm run --prefix release lint", "npm --prefix=release test",
    "npm run test --workspace release", "npm --prefix 'my release' test", "npm --prefix \"release\" test", "npm --workspace @x/release --workspace deploy test", "npm --silent --prefix release test", "npm --prefix release exec tsc",
    "pnpm --filter release test", "pnpm -r --filter deploy run lint", "pnpm -C release exec tsc", "pnpm --dir release test", "yarn --cwd deploy test", "yarn workspace release test", "bun --cwd deploy test", "lerna run test --scope release",
    "make -C release test", "make -f deploy test", "just -f release test", "mvn -pl deploy test", "mvn -P deploy verify", "docker build -t push .", "docker compose -p push up -d", "docker compose -f push ps",
    "cargo test -p publish", "kubectl -n apply get pods", "gcloud --project deploy run list", "az group show -n deploy", "vercel --token abc ls", "env -C release npm test", "timeout 60 npm --prefix release test",
    "cd release && npm test", "watch npm --prefix release test", "bash -c 'npm --prefix release test'"];
  for (const command of everyday) assert.equal(classify("Bash", { command }, T(4)).allow, true, command);
  for (const command of everyday) assert.equal(classify("Bash", { command }, T(2)).need === "publish", false, command);
  const out = ["npm --prefix release publish", "npm --prefix release run deploy", "npm -w a -w b publish", "npm run --workspace app deploy", "npm --prefix 'my app' publish", "npm --prefix app exec vercel", "npm exec -C deploy vercel --prod", "pnpm exec vercel --prod", "yarn dlx -p vercel vercel --prod", "npx --prefix test vercel", "npm --silent exec vercel --prod",
    "pnpm --filter a --filter b publish", "pnpm -F test publish", "pnpm -w publish", "pnpm vercel --prod", "yarn workspace test publish", "yarn workspace app deploy", "yarn workspaces foreach --all run deploy", "yarn --cwd test npm publish", "yarn vercel --prod",
    "make -C test deploy", "docker --context test push a/b", "docker compose -f build push", "mvn -pl core deploy", "aws --profile test s3 sync dist s3://b", "helm -n test upgrade a b", "cargo +nightly publish", "vercel --cwd ls", "vercel --prod false ls", "vercel --env ls", "watch npm --prefix release publish",
    // An option takes the next word whatever it says, so these are no rehearsals and no questions for help.
    "npm publish --tag --dry-run", "npm publish --workspace --dry-run", "npm publish --tag --help", "npm publish --made-up --dry-run", "helm upgrade a b --namespace --dry-run",
    // When an option may or may not take the next word, the game asks.
    "npm --made-up test publish", "npm --tag --registry release", "npm --prefix release", "npm --scope -w exec publish", "npm --force true publish", "make -C deploy"];
  for (const command of out) assert.equal(classify("Bash", { command }, T(4)).need, "publish", command);
});

test("the publishing rule never lets through what the rule before it stopped", () => {
  // Until this rule, `npm publish` counted as using the internet, wherever it stood in the command.
  const before = /\bnpm\s+publish\b/;
  const starts = ["", "timeout 30 ", "nice ", "stdbuf -oL ", "time -p ", "env -u CI ", "env A=1 ", "nohup ", "sudo -E ", "xargs ", "npm --prefix release test && ", "npm -w deploy run ", "cd app && ", "false || ", "some-new-wrapper --flag 3 ", "echo $(", "{ ", "! "];
  const ends = ["", " # --dry-run", " --tag x # it's --help", " -- --dry-run", " --dry-run=false", " --dry-run false", " --dry-run --no-dry-run", " --help", " > log.txt", " &", "\n# don't", " --dry-run && npm publish", " | cat"];
  for (const a of starts) for (const b of ends) for (const tier of [1, 2, 3, 4] as const) {
    const command = `${a}npm publish${b}`;
    assert.match(command, before);
    assert.equal(classify("Bash", { command }, T(tier)).allow, false, `T${tier}: ${command}`);
  }
  // Something else in the same command that is two ranks up is still refused outright, not asked about.
  assert.equal(classify("Bash", { command: "npm publish && gh pr merge 3" }, T(2)).need, "merge");
  // A real rehearsal, and words in quotes, are the only two ways past.
  for (const command of ["npm publish --dry-run", "npm publish --tag x --dry-run", "git commit -m 'about npm publish'"]) assert.equal(classify("Bash", { command }, T(2)).allow, true, command);
});

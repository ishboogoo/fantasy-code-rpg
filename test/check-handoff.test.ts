import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkHandoff } from "../scripts/check-handoff.ts";

const repo = { full_name: "ishboogoo/fantasy-code-rpg" };
const other = "a".repeat(40);

test("the handoff matches live main or a pinned PR and leaves local edits alone", async t => {
  const dir = mkdtempSync(join(tmpdir(), "guild-handoff-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  git("-c", "user.name=Tester", "-c", "user.email=test@example.invalid", "-c", "commit.gpgSign=false",
    "commit", "-qm", "test", "--allow-empty");
  const sha = git("rev-parse", "HEAD");
  const tree = git("rev-parse", "HEAD^{tree}");
  const main = async () => ({ object: { type: "commit", sha } });
  const pr = async () => ({ state: "open", head: { repo, sha }, base: { ref: "main", sha: other, repo } });
  assert.match(await checkHandoff(["main"], dir, path => {
    assert.equal(path, "git/ref/heads/main");
    return main();
  }), /Matched main/);
  const result = await checkHandoff(["164", sha, other], dir, path => {
    assert.equal(path, "pulls/164");
    return pr();
  });
  assert.ok(result.includes(sha) && result.includes(tree));
  await assert.rejects(checkHandoff(["164", other, other], dir, pr), /GitHub reported/);
  await assert.rejects(checkHandoff(["main"], dir, async () => ({ object: { type: "commit", sha: other } })), /Local HEAD/);
  await assert.rejects(checkHandoff(["164", sha, sha], dir, pr), /base changed/);
  const file = join(dir, "draft.txt");
  writeFileSync(file, "preserve");
  await assert.rejects(checkHandoff(["164", sha, other], dir, pr), /Local changes/);
  git("add", "draft.txt");
  await assert.rejects(checkHandoff(["main", sha], dir, main), /Local changes/);
  assert.equal(git("show", ":draft.txt"), "preserve");
  assert.equal(readFileSync(file, "utf8"), "preserve");
});

test("unconfirmed or external handoffs stop before inspecting a checkout", async () => {
  const pr = { state: "open", head: { repo, sha: other }, base: { ref: "main", sha: other, repo } };
  for (const args of [[], ["164"], ["164", other], ["164", "abcdef", other], ["../pulls", other], ["main", other, "extra"]]) {
    await assert.rejects(checkHandoff(args, ".", async () => assert.fail()), /Use node/);
  }
  for (const override of [{ state: "closed" }, { head: { repo: null, sha: other } },
    { head: { repo: { full_name: "other/fork" }, sha: other } }, { base: { ref: "old", sha: other, repo } }]) {
    await assert.rejects(checkHandoff(["164", other, other], ".", async () => ({ ...pr, ...override })), /open PR/);
  }
  await assert.rejects(checkHandoff(["main"], ".", async () => ({})), /did not return/);
  await assert.rejects(checkHandoff(["main"], ".", async () => { throw Error("offline"); }), /offline/);
});

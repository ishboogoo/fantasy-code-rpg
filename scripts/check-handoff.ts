// Contributor tool for trusted checkouts. No login, local paths or file contents in requests.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const repo = "ishboogoo/fantasy-code-rpg";
const sha = /^[0-9a-f]{40}$/;
type Revision = {
  object?: { type: string; sha: string };
  state?: string;
  head?: { sha: string; repo: { full_name: string } | null };
  base?: { ref: string; sha: string; repo: { full_name: string } };
};

async function readGitHub(path: string): Promise<Revision> {
  const res = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}. Check the revision manually.`);
  return await res.json() as Revision;
}

export async function checkHandoff(args: string[], cwd: string, read = readGitHub): Promise<string> {
  const [target, pin, base] = args;
  const main = target === "main";
  if (main ? args.length > 2 || (pin !== undefined && !sha.test(pin))
    : args.length !== 3 || !/^[1-9][0-9]*$/.test(target) || !sha.test(pin) || !sha.test(base)) {
    throw new Error("Use node scripts/check-handoff.ts main [FULL_SHA] or node scripts/check-handoff.ts PR_NUMBER HEAD_SHA BASE_SHA");
  }
  const info = await read(main ? "git/ref/heads/main" : `pulls/${target}`);
  if (!main && (info.state !== "open" || info.head?.repo?.full_name !== repo ||
      info.base?.repo?.full_name !== repo || info.base.ref !== "main")) {
    throw new Error("Use an open PR from this repository to main. Review other contributions separately.");
  }
  const tip = main ? (info.object?.type === "commit" && info.object.sha) : info.head?.sha;
  if (!tip || !sha.test(tip)) throw new Error("GitHub did not return a commit.");
  if (pin && tip !== pin) throw new Error(`GitHub reported ${tip}. Recheck the PR or main before renewing the handoff.`);

  if (!main && info.base?.sha !== base) throw new Error("The PR base changed. Recheck the combined work and renew the handoff.");
  const git = (...a: string[]) => execFileSync("git", ["--no-optional-locks", ...a],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000 }).trim();
  const local = git("rev-parse", "--verify", "HEAD");
  if (local !== tip) throw new Error(`Local HEAD is ${local}. Use a separate worktree at ${tip}.`);
  if (git("status", "--porcelain=v1", "--untracked-files=normal", "--ignore-submodules=none")) {
    throw new Error("Local changes are present. Preserve them and start in a clean worktree.");
  }
  const tree = git("rev-parse", "--verify", "HEAD^{tree}");
  if (!sha.test(tree) || git("rev-parse", "--verify", "HEAD") !== tip) throw new Error("Checkout changed. Check again.");
  return [`Matched ${main ? "main" : "PR #" + target} on GitHub`, `Commit ${tip}`, `Tree   ${tree}`].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await checkHandoff(process.argv.slice(2), process.cwd()));
  } catch (err) {
    console.error("Handoff unconfirmed.", err instanceof Error ? err.message : "Check Git and GitHub.");
    process.exitCode = 1;
  }
}

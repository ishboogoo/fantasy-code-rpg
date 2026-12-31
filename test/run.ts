import { spawnSync } from "node:child_process";
import { availableParallelism } from "node:os";

// Each screen test starts its own Chrome process tree. On large Windows
// machines, running one file per available core can starve browser shutdown.
const args = ["--import", "./test/setup.ts", "--test"];
if (process.platform === "win32") {
  const workers = Math.min(2, Math.max(1, availableParallelism() - 1));
  args.push(`--test-concurrency=${workers}`);
}
args.push("test/*.test.ts", ...process.argv.slice(2));

const result = spawnSync(process.execPath, args, { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

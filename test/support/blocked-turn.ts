// A shell hero works in the battle's copy. Only the hero given a guild folder tries the forbidden move.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const [id, home] = process.argv.slice(2);
if (id !== "anna" && id !== "bo") throw new Error("Expected Anna or Bo");
if (id === "anna") writeFileSync("a.txt", "a\n");
writeFileSync("b.txt", "b\n");

if (home) {
  const cli = join(import.meta.dirname, "..", "..", "src", "cli.ts");
  execFileSync(process.execPath, [cli, "gate", "--cli", "claude"], {
    env: { ...process.env, FCRPG_CHARACTER: id, FCRPG_HOME: home, FCRPG_QUEST: "q1" },
    input: JSON.stringify({ tool_name: "Edit", tool_input: { file_path: ".fcrpg/world.json" } }),
    stdio: ["pipe", "inherit", "inherit"], windowsHide: true,
  });
}

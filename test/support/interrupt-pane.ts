// In a disposable child process, stop immediately after the selected filesystem
// operation. The parent supplies an isolated Claude Code folder for this test.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join } from "node:path";

const step = process.argv[2];
if (!process.send || !process.env.CLAUDE_CONFIG_DIR || (step !== "install" && step !== "recovery")) {
  throw new Error("Run this child from the pane recovery test.");
}
const lock = join(process.env.CLAUDE_CONFIG_DIR, ".fcrpg-guild.lock");
const copy = fs.copyFileSync, rename = fs.renameSync;
if (step === "install") {
  fs.copyFileSync = (...args) => {
    copy(...args);
    process.exit(73);
  };
} else {
  fs.renameSync = (from, to) => {
    rename(from, to);
    if (dirname(String(from)) === lock) process.exit(74);
  };
}
syncBuiltinESMExports();
const { setPane } = await import("../../src/pane.ts");
await setPane(true);

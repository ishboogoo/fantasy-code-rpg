// Runs the game with the Node that ships in the app (not with Electron), so the game and its
// Gatekeeper hooks work exactly as they do when installed from npm.
// If the app disappears (a crash, or End task), the pipe on standard input closes; the game
// then stops its heroes and itself, so no agent is left working with nobody watching.
import module from "node:module";
import { pathToFileURL } from "node:url";
import tree from "./tree.js";

module.enableCompileCache?.(); // the second start skips compiling the game's code

const [entry, ...args] = process.argv.slice(2);

if (process.env.FCRPG_DESKTOP === "1") {
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(0), 20_000).unref();
    try { await tree.stopTree(process.pid, { includeRoot: false }); } finally { process.exit(0); }
  };
  process.stdin.on("end", stop).on("close", stop).on("error", stop).resume();
}

process.argv = [process.argv[0], entry, ...args];
await import(pathToFileURL(entry).href);

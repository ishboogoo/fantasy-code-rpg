import { parentPort, workerData } from "node:worker_threads";
import { activeBattle } from "../../src/project.ts";

// Hold reads open across a writer's release, as a second window can on Windows.
parentPort!.postMessage("ready");
const end = Date.now() + 10_000;
while (Date.now() < end) {
  const current = activeBattle(workerData);
  if (current !== null && current !== "one") throw new Error("Incomplete quest id");
}

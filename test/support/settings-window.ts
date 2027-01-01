// One game window of several, all changing the player's settings at the same moment. The parent test starts
// them, waits until each is ready and lets them go together. Nothing here talks to the internet.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Job =
  | { do: "askAgain"; root: string }
  | { do: "slots"; times: number; cap: number; now: number }
  | { do: "trust"; dir: string; on: boolean }
  | { do: "opened"; home: string; title: string }
  /** Stops in the middle of a change, with a code of its own: any other error here ends with 1, and the test has to hear of it. */
  | { do: "crash"; file: string }
  /** For testing this helper: stop before being ready, or never get ready. */
  | { do: "stop" } | { do: "hang" };

const CRASHED = 86;

/**
 * Run these jobs side by side in processes of their own, and return what each one said. When one fails or the time
 * is up, the others are stopped and the error says which window it was.
 */
export async function windows<T = unknown>(jobs: Job[], limitMs = 60_000): Promise<T[]> {
  const gate = join(mkdtempSync(join(tmpdir(), "sp-windows-")), "go");
  const children = jobs.map((job, i) => spawn(process.execPath, [fileURLToPath(import.meta.url), gate, String(i), JSON.stringify(job), String(limitMs)], { env: process.env }));
  const isReady = (i: number): boolean => existsSync(`${gate}.${i}`);
  const all = children.map((child, i) => new Promise<T>((res, rej) => {
    const job = jobs[i]!, expected = job.do === "crash" ? CRASHED : 0;
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (err += d));
    child.on("error", rej);
    child.on("close", (code, signal) => {
      const ready = isReady(i);
      if (code !== expected || !ready) return rej(new Error(`Window ${i} (${job.do}) ended with ${code ?? signal} ${ready ? "during its job" : "before it was ready"}. ${err.trim() || "It said nothing."}`));
      try { res(JSON.parse(out || "null") as T); } catch { rej(new Error(`Window ${i} (${job.do}) said something else: ${out}`)); }
    });
  }));
  let over = false, timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error(`The windows took longer than ${limitMs} ms. Not ready: ${jobs.flatMap((j, i) => isReady(i) ? [] : [`${i} (${j.do})`]).join(", ") || "none"}.`)), limitMs);
  });
  const start = async (): Promise<void> => { while (!over && !jobs.every((_, i) => isReady(i))) await new Promise((r) => setTimeout(r, 5)); if (!over) writeFileSync(gate, ""); };
  try { void start(); return await Promise.race([Promise.all(all), late]); }
  finally {
    over = true; clearTimeout(timer);
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await Promise.allSettled(all);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [gate, me, text, limitMs] = process.argv.slice(2), job = JSON.parse(text!) as Job, until = Date.now() + Number(limitMs);
  if (job.do === "stop") { console.error("nothing to do"); process.exit(3); }
  if (job.do === "hang") await new Promise((r) => setTimeout(r, Number(limitMs) * 2));
  const store = await import("../../src/forge/online-store.ts"), { setTrust } = await import("../../src/trust.ts");
  const { makeSpell } = await import("../../src/spells.ts"), { tryDirectoryLock } = await import("../../src/directory-lock.ts");
  writeFileSync(`${gate}.${me}`, "");
  while (!existsSync(gate!)) if (Date.now() > until) process.exit(4); // every window starts at once
  const stop = (why: string): never => { throw new Error(why); };
  let said: unknown = null;
  if (job.do === "askAgain") { store.forgetAlways(job.root, "cloudflare"); store.savePrefs(job.root, {}); }
  if (job.do === "slots") { const got: number[] = []; for (let i = 0; i < job.times; i++) { const n = store.takeCloudflareSlot(job.cap, job.now); if (n !== undefined) got.push(n); } said = got; }
  if (job.do === "trust") setTrust(job.dir, job.on);
  if (job.do === "opened") said = makeSpell(job.home, { title: job.title, plain: "", body: "Read the error twice." }).id;
  if (job.do === "crash") { mkdirSync(dirname(job.file), { recursive: true }); tryDirectoryLock(dirname(job.file), `.${job.file.split(/[\\/]/).pop()}.lock`, ".change-") || stop("the lock is taken"); process.exit(CRASHED); }
  process.stdout.write(JSON.stringify(said));
}

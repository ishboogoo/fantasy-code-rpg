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
  | { do: "crash"; file: string };

/** Run these jobs side by side in processes of their own, and return what each one said. */
export async function windows<T = unknown>(jobs: Job[]): Promise<T[]> {
  const gate = join(mkdtempSync(join(tmpdir(), "sp-windows-")), "go");
  const all = jobs.map((job, i) => new Promise<T>((res, rej) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), gate, String(i), JSON.stringify(job)], { env: process.env });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (err += d));
    child.on("close", () => { try { res(JSON.parse(out || "null") as T); } catch { rej(new Error(err || out)); } });
  }));
  const ready = async (): Promise<void> => { while (!jobs.every((_, i) => existsSync(`${gate}.${i}`))) await new Promise((r) => setTimeout(r, 5)); writeFileSync(gate, ""); };
  const [said] = await Promise.all([Promise.all(all), Promise.race([ready(), Promise.all(all)])]);
  return said;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [gate, me, text] = process.argv.slice(2), job = JSON.parse(text!) as Job;
  const store = await import("../../src/forge/online-store.ts"), { setTrust } = await import("../../src/trust.ts");
  const { makeSpell } = await import("../../src/spells.ts"), { tryDirectoryLock } = await import("../../src/directory-lock.ts");
  writeFileSync(`${gate}.${me}`, "");
  while (!existsSync(gate!)) { /* every window starts at once */ }
  let said: unknown = null;
  if (job.do === "askAgain") { store.forgetAlways(job.root, "cloudflare"); store.savePrefs(job.root, {}); }
  if (job.do === "slots") { const got: number[] = []; for (let i = 0; i < job.times; i++) { const n = store.takeCloudflareSlot(job.cap, job.now); if (n !== undefined) got.push(n); } said = got; }
  if (job.do === "trust") setTrust(job.dir, job.on);
  if (job.do === "opened") said = makeSpell(job.home, { title: job.title, plain: "", body: "Read the error twice." }).id;
  if (job.do === "crash") { mkdirSync(dirname(job.file), { recursive: true }); tryDirectoryLock(dirname(job.file), `.${job.file.split(/[\\/]/).pop()}.lock`, ".change-"); process.exit(1); }
  process.stdout.write(JSON.stringify(said));
}

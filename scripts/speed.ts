// How fast and how big is the game? One command prints it; CI compares a pull request with its base.
//
//   node scripts/speed.ts                     measure this folder
//   node scripts/speed.ts --json              the same, as one line of JSON
//   node scripts/speed.ts --compare ../base   measure both and fail on a clear step backwards
//   node scripts/speed.ts --history log.csv   also add the numbers to a file: date, commit, machine, name, value, unit
//
// No packages needed. Without Chrome the browser numbers are skipped; without a built dist/ the
// package size is counted from the sources that ship.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromeBin, waitFor, withGame } from "../test/support/browser.ts";

/** Each name ends in its unit. Lower is better for every number here. */
type Numbers = Record<string, number>;

// A step back must be both a clear share and big enough to feel, or a busy machine would fail good work.
const LIMITS: Array<{ match: RegExp; share: number; floor: number }> = [
  { match: /_kb$/, share: 1.1, floor: 50 },
  { match: /_mb$/, share: 1.3, floor: 25 },
  { match: /_ms$/, share: 1.6, floor: 60 },
];

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const round = (n: number): number => Math.round(n * 10) / 10;

/** A guild after a few months: 8 heroes, 40 quests, 30 battles, and a project folder with some code in it. */
async function busyGuild(root: string): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-speed-"));
  for (let i = 0; i < 300; i++) {
    const d = join(dir, "src", `part${i % 20}`);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, `file${i}.ts`), `import { x } from "../part${(i + 1) % 20}/file${(i + 1) % 300}.ts";\nexport const y${i} = x;\n`.repeat(20));
  }
  const { Store } = await import(pathToFileURL(join(root, "src", "store.ts")).href) as typeof import("../src/store.ts");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const jobs = ["fighter", "mage", "cleric", "thief", "bard"] as const;
  for (let i = 0; i < 8; i++) {
    w.party.push({ id: `hero${i}`, name: `Hero ${i}`, adapter: "mock", job: jobs[i % 5]!, tier: 2, level: 5, xp: 10, totalXp: 200, records: {}, status: [], recruitedAt: "2026-01-01T00:00:00Z" });
  }
  const kinds = ["goblin", "slime", "golem", "orc", "wyvern"] as const;
  for (let i = 0; i < 40; i++) {
    w.enemies.push({ id: `q${i}`, name: `Quest number ${i}`, kind: kinds[i % 5]!, level: 1 + (i % 9), description: `Quest number ${i}`, status: i < 30 ? "defeated" : "lurking", approved: true,
      budget: { gold: 1, maxTurns: 6 }, criteria: [{ id: "works", description: "it works", met: i < 30 }] });
  }
  for (let i = 0; i < 30; i++) {
    w.battles.push({ id: `b${i}`, enemyId: `q${i}`, party: [{ characterId: "hero0", role: "lead" }], review: "kept", awaitingYou: [], xpAwarded: { hero0: 20 }, promotions: [], curses: [], at: "2026-01-02T00:00:00Z",
      verdict: { outcome: "victory", judgedBy: "checks", notes: "" } } as never);
  }
  store.save(w);
  return dir;
}

function packageSize(root: string): Numbers {
  const raw = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: process.platform === "win32" });
  const p = (JSON.parse(raw) as Array<{ size: number; unpackedSize: number }>)[0]!;
  return { download_kb: round(p.size / 1024), installed_kb: round(p.unpackedSize / 1024) };
}

/** From typing the command to the link being printed, and what the game holds in memory then. */
async function startUp(root: string): Promise<Numbers> {
  const cli = existsSync(join(root, "dist", "cli.js")) ? join(root, "dist", "cli.js") : join(root, "src", "cli.ts");
  const times: number[] = [], memory: number[] = [];
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now();
    const child = spawn(process.execPath, [cli, "play", "--demo"], { stdio: ["ignore", "pipe", "ignore"] });
    await new Promise<void>((done, fail) => {
      child.stdout.on("data", (d) => { if (String(d).includes("http://127.0.0.1")) done(); });
      child.once("exit", () => fail(new Error("the game closed before printing its link")));
    });
    times.push(performance.now() - t0);
    if (existsSync(`/proc/${child.pid}/status`)) memory.push(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${child.pid}/status`, "utf8"))?.[1] ?? 0) / 1024);
    child.removeAllListeners("exit");
    child.kill();
  }
  return { start_ms: round(median(times)), ...(memory.length ? { server_memory_mb: round(median(memory)) } : {}) };
}

/** Everything a screen asks the server for, on a busy guild. */
async function server(root: string, dir: string): Promise<Numbers> {
  const { startPlay } = await import(pathToFileURL(join(root, "src", "play.ts")).href) as typeof import("../src/play.ts");
  const s = await startPlay(dir, 0);
  try {
    const url = new URL(s.url), headers = { "x-fcrpg-token": url.searchParams.get("t") ?? "" };
    const times: number[] = [];
    let size = 0;
    for (let i = 0; i < 25; i++) {
      const t0 = performance.now();
      size = (await (await fetch(new URL("/api/state", url), { headers })).text()).length;
      times.push(performance.now() - t0);
    }
    return { state_ms: round(median(times.slice(5))), state_kb: round(size / 1024) };
  } finally { s.close(); }
}

/** Time through the first painted frame, including the map's separate data request. */
export async function timeScreen(evalPage: (expression: string) => Promise<unknown>, name: string): Promise<number> {
  return Number(await evalPage(`new Promise((done, reject) => {
    const name = ${JSON.stringify(name)}, t0 = performance.now();
    function frame() {
      if (name === 'worldmap') {
        if (G.current() !== name) return reject(Error('World map failed to open'));
        if (!G.sceneEl.querySelector('canvas.px')) return requestAnimationFrame(frame);
      }
      setTimeout(() => done(performance.now() - t0), 0);
    }
    G.go(name, { id: name === 'card' ? 'hero0' : '' }).then(() => requestAnimationFrame(frame), reject);
  })`));
}

/** The page in a real browser: opening it, opening it again, each screen, and memory. */
async function screens(root: string, dir: string): Promise<Numbers> {
  const { startPlay } = await import(pathToFileURL(join(root, "src", "play.ts")).href) as typeof import("../src/play.ts");
  const s = await startPlay(dir, 0);
  const out: Numbers = {};
  try {
    await withGame(s.url, async (evalPage) => {
      const opened = async (): Promise<{ ms: number; kb: number }> => {
        await waitFor(async () => Boolean(await evalPage("document.querySelector('.title-menu') && performance.getEntriesByType('largest-contentful-paint').length >= 0")), 15000, "the title");
        await new Promise((r) => setTimeout(r, 700));
        return JSON.parse(String(await evalPage(`new Promise((done) => {
          let last = 0;
          new PerformanceObserver((list) => { for (const e of list.getEntries()) last = Math.max(last, e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true });
          setTimeout(() => done(JSON.stringify({ ms: last, kb: performance.getEntriesByType('resource').reduce((n, r) => n + (r.name.includes('/api/events') ? 0 : r.transferSize), 0) / 1024 })), 60);
        })`))) as { ms: number; kb: number };
      };
      const first = await opened();
      out.first_open_ms = round(first.ms); out.first_open_kb = round(first.kb);
      const again: Array<{ ms: number; kb: number }> = [];
      for (let i = 0; i < 3; i++) {
        await evalPage("document.querySelector('.title-menu').remove(); location.reload(); 1");
        again.push(await opened());
      }
      out.open_again_ms = round(median(again.map((a) => a.ms))); out.open_again_kb = round(median(again.map((a) => a.kb)));

      const names = JSON.parse(String(await evalPage("JSON.stringify(Object.keys(G.scenes))"))) as string[];
      for (const name of names.filter((n) => !["setup", "inn"].includes(n))) {
        const took: number[] = [];
        for (let i = 0; i < 5; i++) {
          took.push(await timeScreen(evalPage, name));
          await new Promise((r) => setTimeout(r, 60));
        }
        out[`screen_${name}_ms`] = round(median(took));
      }
      out.page_memory_mb = round(Number(await evalPage("performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0")));
    });
  } finally { s.close(); }
  return out;
}

async function measure(root: string): Promise<Numbers> {
  const dir = await busyGuild(root);
  try {
    return { ...packageSize(root), ...await startUp(root), ...await server(root, dir), ...(chromeBin ? await screens(root, dir) : {}) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const WORDS: Record<string, string> = {
  download_kb: "Download from npm", installed_kb: "Installed size", start_ms: "Start-up, command to link", server_memory_mb: "Memory, the game's server",
  state_ms: "State of a busy guild, time", state_kb: "State of a busy guild, size", first_open_ms: "First open, to the title", first_open_kb: "First open, loaded",
  open_again_ms: "Open again, to the title", open_again_kb: "Open again, loaded", page_memory_mb: "Memory, the page",
};
const label = (k: string): string => WORDS[k] ?? `Screen: ${k.replace(/^screen_|_ms$/g, "")}`;
const show = (k: string, v: number | undefined): string => v === undefined ? "-" : `${v} ${k.split("_").pop()}`;

/** A clear step backwards: past the share and the floor for its kind of number. */
export function worse(key: string, before: number, after: number): boolean {
  const l = LIMITS.find((x) => x.match.test(key));
  return !!l && after > before * l.share && after - before > l.floor;
}

async function main(argv: string[]): Promise<void> {
  process.env.FCRPG_CONFIG ??= mkdtempSync(join(tmpdir(), "fcrpg-speed-config-"));
  const here = resolve(import.meta.dirname, "..");
  const at = argv.indexOf("--compare");
  if (at < 0) {
    const now = await measure(here);
    const log = argv[argv.indexOf("--history") + 1];
    if (argv.includes("--history") && log) {
      const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: here, encoding: "utf8" }).trim();
      const machine = `${process.platform} ${cpus().length}-core node ${process.versions.node}`;
      if (!existsSync(log)) writeFileSync(log, "date,commit,machine,name,value,unit\n");
      appendFileSync(log, Object.entries(now).map(([k, v]) => `${new Date().toISOString()},${commit},${machine},${k.replace(/_[a-z]+$/, "")},${v},${k.split("_").pop()}\n`).join(""));
    }
    if (argv.includes("--json")) console.log(JSON.stringify(now));
    else for (const [k, v] of Object.entries(now)) console.log(`${label(k).padEnd(32)} ${show(k, v)}`);
    return;
  }
  const base = resolve(argv[at + 1] ?? "");
  if (!existsSync(join(base, "package.json"))) throw new Error("Usage: node scripts/speed.ts --compare <folder with the version to compare with>");
  const before = await measure(base);
  let after = await measure(here);
  const slow = (): string[] => Object.keys(after).filter((k) => before[k] !== undefined && worse(k, before[k]!, after[k]!));
  // A busy machine can make one run slow. Measure again before saying so, and keep the better number.
  if (slow().length) {
    const second = await measure(here);
    after = Object.fromEntries(Object.entries(after).map(([k, v]) => [k, Math.min(v, second[k] ?? v)]));
  }
  const bad = slow();
  console.log("| | Before | After | |\n|---|---|---|---|");
  for (const k of Object.keys(after)) console.log(`| ${label(k)} | ${show(k, before[k])} | ${show(k, after[k])} | ${bad.includes(k) ? "a clear step back" : ""} |`);
  if (bad.length) { console.error(`\nClear steps back: ${bad.map(label).join(", ")}.`); process.exitCode = 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));

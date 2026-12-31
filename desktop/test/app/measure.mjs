// How big, how quick, how hungry: the numbers to keep an eye on as the app and the game grow.
//   node test/app/measure.mjs [--runs 5] [--json file] [--check] [--app <program> [its arguments…]]
// Without --app it measures this checkout through Electron. --check compares with ../../budgets.json.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { App, descendants, listProcesses, until, wait, waitForChecks } from "./drive.mjs";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const MB = (bytes) => +(bytes / 1048576).toFixed(1);
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
export const folderSize = (dir) => readdirSync(dir, { recursive: true }).reduce((n, f) => { const s = statSync(join(dir, f)); return n + (s.isFile() ? s.size : 0); }, 0);

/** Memory only this app uses, over all its processes: what Task Manager shows. */
async function memory(pid) {
  const pids = [pid, ...descendants(await listProcesses(), pid)];
  if (process.platform === "win32") {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { \"$($_.IDProcess) $($_.WorkingSetPrivate)\" }"], { encoding: "utf8" });
    const by = new Map(out.split(/\r?\n/).map((l) => l.trim().split(" ").map(Number)));
    return MB(pids.reduce((n, p) => n + (by.get(p) ?? 0), 0));
  }
  if (process.platform === "linux") {
    return MB(pids.reduce((n, p) => { try { return n + 1024 * Number(readFileSync(`/proc/${p}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+)/m)[1]); } catch { return n; } }, 0));
  }
  return MB(1024 * execFileSync("ps", ["-o", "rss=", "-p", pids.join(",")], { encoding: "utf8" }).split("\n").reduce((n, l) => n + Number(l), 0));
}

// Driver observations include polling delay. Only log the timings, never the target URL or debugger details.
export function observed(start, page, attached, ready) {
  return {
    targetPolls: page.polls, targetWaitMs: page.discoveredAt - start,
    debuggerMs: attached - page.discoveredAt, readyWaitMs: ready - attached,
  };
}

// Runs inside Chromium in the existing page-size probe, after the guild timer has stopped.
// These milestones overlap the driver observations. Only the first is relative to the click.
export function pageSample(perf, clickAt) {
  const resources = perf.getEntriesByType("resource");
  const navigation = perf.getEntriesByType("navigation");
  const pageKB = Math.round([...resources, ...navigation].reduce((n, e) => n + (e.decodedBodySize || 0), 0) / 1024);
  const timing = {};
  try {
    const origin = perf.timeOrigin;
    if (Number.isFinite(origin) && origin >= clickAt) timing.clickToNavigationMs = Math.round(origin - clickAt);
    for (const key of ["responseStart", "domInteractive", "loadEventEnd"]) {
      const ms = navigation[0]?.[key];
      if (Number.isFinite(ms) && ms > 0) timing[key + "Ms"] = Math.round(ms);
    }
  } catch { /* Optional timings must not affect the size check. */ }
  return { pageKB, timing };
}

export async function measure(command, args = [], { runs = 5, env = {}, port = 9444 } = {}) {
  const all = [];
  for (let i = 0; i < runs; i++) {
    const t0 = Date.now();
    const app = new App(command, args, { env, port });
    const home = await app.home();
    const homeAttached = Date.now();
    await until("the first screen", () => home.eval("document.fonts.status === 'loaded' && document.getElementById('vista').complete && document.getElementById('play-title').textContent !== '' && document.getElementById('vista').naturalWidth > 0"), 60_000);
    const firstScreen = Date.now();
    await waitForChecks(home);
    await wait(4000);
    const run = { startMs: firstScreen - t0, idleMB: await memory(app.child.pid) };
    const t1 = Date.now();
    await home.click("#practice");
    const clickReturned = Date.now(); // The DOM click returns while the launcher is still opening the guild.
    const game = await app.game();
    const gameAttached = Date.now();
    await until("the title screen", () => game.eval("typeof G !== 'undefined' && G.current && G.current() === 'title'"));
    const titleState = Date.now();
    run.guildMs = titleState - t1;
    const sample = await game.eval(`(${pageSample})(performance, ${t1})`);
    run.pageKB = sample.pageKB;
    await wait(4000);
    run.titleMB = await memory(app.child.pid);
    await game.eval("G.cmd('battle', { id: 'q1', expectedPlan: G.quest('q1').planKey, interactive: false })");
    await game.eval("void G.go('battle')");
    await wait(4000);
    run.battleMB = await memory(app.child.pid);
    game.close();
    // Leave the way a player would: back to the start page (which stops the battle), then close.
    await home.click("#leave");
    await until("the question or the start page", async () => {
      if (await home.eval("!document.getElementById('veil').hidden")) await home.click("#ask-buttons button");
      return home.eval("!document.getElementById('home').hidden");
    }, 20_000);
    void home.eval("window.close()").catch(() => {});
    await app.closed(30_000);
    all.push(run);
    console.error(`run ${i + 1}: ${JSON.stringify(run)}`);
    const startup = {
      launcher: observed(t0, home, homeAttached, firstScreen),
      guild: { clickReturnMs: clickReturned - t1, ...observed(clickReturned, game, gameAttached, titleState) },
      navigation: sample.timing,
    };
    console.error(`startup ${i + 1}: ${JSON.stringify(startup)}`);
  }
  return Object.fromEntries(Object.keys(all[0]).map((k) => [k, median(all.map((r) => r[k]))]));
}

const LABELS = {
  installerMB: "Installer download", installedMB: "Size once installed", gameMB: "of which the game itself", updateMB: "Update download (small release)",
  startMs: "Double-click to first screen", guildMs: "Opening a guild", idleMB: "Memory at the start screen", titleMB: "Memory on the title screen", battleMB: "Memory in a practice battle", pageKB: "Files the game's page loads",
};
const unit = (k) => (k.endsWith("MB") ? "MB" : k.endsWith("KB") ? "KB" : "ms");

/** Compare with the recorded numbers. Returns the ones that got clearly worse. */
export function compare(numbers, budgets) {
  return Object.entries(numbers).flatMap(([k, v]) => {
    const b = budgets.numbers[k];
    if (b === undefined) return [];
    const room = budgets.room[unit(k) === "ms" ? "time" : ["idleMB", "titleMB", "battleMB"].includes(k) ? "memory" : "size"];
    // A few percent of a small file is nothing, so sizes always get at least 1 MB (or 500 KB).
    const least = k.endsWith("KB") ? 500 : room === budgets.room.size ? 1 : 0;
    const limit = +(b + Math.max((b * room) / 100, least)).toFixed(1);
    return v > limit ? [`${LABELS[k] ?? k}: ${v} ${unit(k)}, recorded ${b} ${unit(k)}, limit ${limit}`] : [];
  });
}

export function report(numbers, budgets) {
  const rows = Object.entries(numbers).map(([k, v]) => {
    const b = budgets?.numbers[k];
    return `| ${LABELS[k] ?? k} | ${v} ${unit(k)} | ${b === undefined ? "" : `${b} ${unit(k)}`} | ${b ? `${v >= b ? "+" : ""}${(((v - b) / b) * 100).toFixed(0)}%` : ""} |`;
  });
  return ["| What | Now | Recorded | Change |", "|---|---:|---:|---:|", ...rows].join("\n");
}

/** Print the table (also to the GitHub run page) and fail when something is clearly worse. */
export function finish(numbers, { json, check } = {}) {
  const file = join(desktop, "budgets.json");
  const budgets = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const table = report(numbers, budgets);
  console.log(`\n${table}\n`);
  if (json) writeFileSync(json, `${JSON.stringify(numbers, null, 2)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Size, speed and memory\n\n${table}\n`);
  const worse = check && budgets ? compare(numbers, budgets) : [];
  for (const w of worse) console.log(`${process.env.GITHUB_ACTIONS ? "::error::" : ""}Clearly worse than recorded. ${w}. If it's worth it, say why in the pull request and update desktop/budgets.json.`);
  return worse.length === 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const at = a.indexOf("--app");
  const [command, ...rest] = at >= 0 ? a.splice(at).slice(1) : [];
  const value = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : undefined);
  const { createRequire } = await import("node:module");
  const root = process.getuid?.() === 0 ? ["--no-sandbox"] : [];
  const numbers = command ? await measure(command, rest, { runs: Number(value("--runs") ?? 5) })
    : await measure(createRequire(import.meta.url)("electron"), [...root, desktop], { runs: Number(value("--runs") ?? 3) });
  process.exit(finish(numbers, { json: value("--json"), check: a.includes("--check") }) ? 0 : 1);
}

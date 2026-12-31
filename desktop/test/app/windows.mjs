// The whole thing on a real Windows machine: install, play, fight, close, crash, notice a new release.
//   node test/app/windows.mjs <installer.exe> <pictures folder>
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { cpus, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { App, listProcesses, until, wait, waitForChecks } from "./drive.mjs";
import { closeAndMeasure } from "./close.mjs";
import { MB, finish, folderSize, measure } from "./measure.mjs";

const [setup, pictures] = process.argv.slice(2).map((p) => resolve(p));
const here = dirname(fileURLToPath(import.meta.url));
const step = (s) => console.log(`\n== ${s}`);
const shot = (page, name) => page.picture(join(pictures, `${name}.png`));
const alive = async (pid) => (await listProcesses()).some((p) => p.pid === pid);
const powershell = (c) => execFileSync("powershell.exe", ["-NoProfile", "-Command", c], { encoding: "utf8" }).trim();
/** Programs running from the installed app's folder. */
const ours = (dir) => powershell(`Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.ExecutablePath -like '${dir}\\*' } | ForEach-Object { "$($_.Name) $($_.ProcessId)" }`).split(/\r?\n/).filter(Boolean);
// The start page runs the game's own tool check for a moment, so this waits for that to end too.
const noNode = () => until("the game's server to be gone", () => !ours(dir).some((p) => p.startsWith("node.exe")), 30_000);
const versionOf = (exe) => powershell(`(Get-Item '${exe}' -ErrorAction SilentlyContinue).VersionInfo.ProductVersion`).split(".").slice(0, 3).join("."); // Windows adds a fourth number
const asks = (home) => until("a question", () => home.eval("!document.getElementById('veil').hidden"));
const atHome = (home) => until("the start page", () => home.eval("!document.getElementById('home').hidden"));

step("Install, without any questions or an administrator");
execFileSync(setup, ["/S"], { stdio: "inherit" });
const found = powershell(`Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Where-Object { $_.DisplayName -like 'Fantasy Code RPG*' } | ForEach-Object { $_.UninstallString }`);
console.log(found);
const dir = dirname(found.match(/"([^"]+)"/)[1]);
const exe = join(dir, "Fantasy Code RPG.exe");
assert.ok(existsSync(exe), exe);
assert.ok(existsSync(join(dir, "resources", "node", "ProcessList.exe")), "installed process snapshot helper");
const first = versionOf(exe);
console.log(dir, first);
const numbers = { installerMB: MB(statSync(setup).size), installedMB: MB(folderSize(dir)), gameMB: MB(folderSize(join(dir, "resources", "game"))) };
console.log(numbers);

step("Update notices come from this machine for the test, not from GitHub");
const feed = join(dir, "resources", "app-update.yml");
console.log(readFileSync(feed, "utf8"));
assert.match(readFileSync(feed, "utf8"), /provider: github/);
let asked = 0;
const server = createServer((req, res) => {
  asked++;
  if (req.url !== "/releases/latest") { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ tag_name: "v99.0.0", html_url: "https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v99.0.0" }));
});
await new Promise((r) => server.listen(8199, "127.0.0.1", r));

step("A project with a hero on a stand-in for Claude Code, made with the game inside the app");
const work = join(tmpdir(), "fcrpg app test"); // a space on purpose
rmSync(work, { recursive: true, force: true });
const project = join(work, "my project"), tools = join(work, "tools"), log = join(work, "stand-in.json");
mkdirSync(project, { recursive: true });
mkdirSync(join(tools, "node_modules", "stand-in"), { recursive: true });
writeFileSync(join(tools, "node_modules", "stand-in", "cli.js"), readFileSync(join(here, "claude-stand-in.cjs")));
// The same shape as the wrapper npm writes.
writeFileSync(join(tools, "claude.cmd"), '@ECHO off\r\nnode "%dp0%\\node_modules\\stand-in\\cli.js" %*\r\n');
writeFileSync(join(project, "readme.txt"), "hello\n");
const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: project });
git("init", "-q"); git("add", "-A"); git("commit", "-q", "-m", "start");
// Programs come from the PATH, not from the project: a stand-in there writes a line if it is ever used.
const marker = join(work, "stand-in.txt"), source = join(work, "stand-in.cs");
writeFileSync(source, `class P { static int Main(string[] a) { System.IO.File.AppendAllText(@"${marker}", string.Join(" ", a) + "\\n"); return 0; } }`);
execFileSync("C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe", ["/nologo", `/out:${join(project, "git.exe")}`, source], { stdio: "inherit" });
const realGit = "C:\\Program Files\\Git\\cmd\\git.exe";
execFileSync(realGit, ["add", "-A"], { cwd: project });
execFileSync(realGit, ["-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "-m", "add a tool"], { cwd: project });
const standInRan = () => { const r = existsSync(marker) ? readFileSync(marker, "utf8").trim() : ""; rmSync(marker, { force: true }); return r; };
const { NoDefaultCurrentDirectoryInExePath: _, ...bare } = process.env;
spawnSync("cmd.exe", ["/d", "/c", "git check"], { cwd: project, env: bare });
assert.equal(standInRan(), "check", "the stand-in works, so its silence below means something");
spawnSync(process.execPath, ["-e", "require('child_process').spawnSync('git', ['check-node'], { cwd: process.argv[1] })", project], { env: bare });
console.log("stand-in, started by Node:", standInRan() || "(silent)");
for (const [name, env] of [["plain", bare], ["app settings", { ...bare, NoDefaultCurrentDirectoryInExePath: "1" }]]) {
  console.log(`where git, ${name}:`, spawnSync("where", ["git"], { cwd: project, env, encoding: "utf8" }).stdout.trim().split(/\r?\n/).join(" | "));
}
const node = join(dir, "resources", "node", "node.exe"), cli = join(dir, "resources", "game", "dist", "cli.js");
const fcrpg = (...a) => execFileSync(node, [cli, ...a], { cwd: project, encoding: "utf8", env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" } });
fcrpg("init");
fcrpg("recruit", "Aria", "--adapter", "claude-code", "--job", "fighter", "--mp", "100");
fcrpg("spawn", "q1", "--name", "Fix the greeting", "--criteria", "It greets");
const data = join(process.env.APPDATA, "Fantasy Code RPG");
mkdirSync(data, { recursive: true });
writeFileSync(join(data, "settings.json"), JSON.stringify({ recent: [project], lang: "en" }));
const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path");
const env = { [pathKey]: `${tools};${process.env[pathKey]}`, STAND_IN_LOG: log, FCRPG_RELEASES_URL: "http://127.0.0.1:8199/releases/latest" };

const SIZES = [[768, 432], [1152, 648], [1280, 800], [1920, 1080]];
async function layoutShots(app, home, kind) {
  await home.eval("document.fonts.ready.then(() => true)");
  for (const [w, h] of SIZES) {
    await app.resize(w, h);
    await wait(400);
    const lang = await home.eval("document.documentElement.lang");
    await shot(home, `${kind}-${lang}-${w}x${h}`);
    assert.ok(await home.eval(`(() => {
      const page = document.querySelector('#home'), logo = document.querySelector('#logo');
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      return page.scrollHeight === page.clientHeight && page.scrollWidth === page.clientWidth &&
        logo.naturalWidth > 0 && box('#logo').height > 0 && box('#logo').top >= 0 &&
        box('#logo').bottom <= box('.panels').top && box('.panels').bottom <= box('footer').top &&
        box('#lang').bottom <= innerHeight;
    })()`), `the whole start page fits in ${lang} at ${w}x${h}`);
    await home.click("#library");
    await until("the project shelf", () => home.eval("!!document.querySelector('#project-list button')?.offsetWidth"));
    assert.ok(await home.eval("document.querySelector('#project-visit').getBoundingClientRect().bottom <= innerHeight"));
    await shot(home, `archive-${lang}-${w}x${h}`);
    await home.click("#project-new");
    await until("a new project", () => home.eval("!!document.querySelector('#project-name').offsetWidth"));
    assert.ok(await home.eval("document.querySelector('#project-create').getBoundingClientRect().bottom <= innerHeight"));
    await shot(home, `new-project-${lang}-${w}x${h}`);
    await home.click("#project-back");
    await until("the title", () => home.eval("!!document.getElementById('practice').offsetWidth"));
  }
}
async function checkLanguage(home, game, lang) {
  await until(`the app and the game in ${lang}`, async () =>
    await home.eval("document.documentElement.lang") === lang &&
    await game.eval("window.G && G.lang() === document.documentElement.lang && G.lang()") === lang);
  assert.match(await home.text("#leave"), lang === "ja" ? /プロジェクトを変える/ : /Change project/);
  assert.match(await home.text("#bar-update"), lang === "ja" ? /バージョン 99\.0\.0/ : /Version 99\.0\.0/);
}
async function battleShots(app, home, game, lang) {
  await game.eval("dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }))");
  await until("the battle screen", () => game.eval("!!document.querySelector('.battle-field')"));
  await checkLanguage(home, game, lang);
  assert.match(await game.text("#kbar"), lang === "ja" ? /戦闘/ : /Battle/i);
  for (const [w, h] of SIZES) {
    await app.resize(w, h);
    await wait(400);
    await shot(game, `battle-${lang}-${w}x${h}`);
    await shot(home, `battle-notice-${lang}-${w}x${h}`);
    battleNotice(lang, w, h);
  }
  await app.resize(1240, 740);
}
function battleNotice(lang, w, h) {
  const shell = join(pictures, `battle-notice-${lang}-${w}x${h}.png`);
  const gameShot = join(pictures, `battle-${lang}-${w}x${h}.png`);
  execFileSync("powershell.exe", ["-NoProfile", "-Command", `
    Add-Type -AssemblyName System.Drawing
    $base = [System.Drawing.Image]::FromFile('${shell.replaceAll("'", "''")}')
    $over = [System.Drawing.Image]::FromFile('${gameShot.replaceAll("'", "''")}')
    $g = [System.Drawing.Graphics]::FromImage($base)
    $g.DrawImage($over, 0, $base.Height - $over.Height, $over.Width, $over.Height)
    $g.Dispose(); $over.Dispose()
    $copy = New-Object System.Drawing.Bitmap $base
    $base.Dispose()
    $copy.Save('${shell.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
    $copy.Dispose()
  `]);
}

async function checkForNotice(home) {
  // Check and click in a single turn. Once ready, this button opens a browser.
  await home.eval("(() => { const b = document.getElementById('update'); if (!b.classList.contains('ready')) b.click(); })()", true);
  await until("the update notice", () => home.eval("document.getElementById('update').classList.contains('ready')"), 30_000);
}

step("First screen");
let app = new App(exe, [], { env });
let home = await app.home();
await waitForChecks(home);
await wait(1500);
await shot(home, "1-start");
await checkForNotice(home);
await layoutShots(app, home, "start");
await home.click("#lang");
await until("Japanese", () => home.eval("document.documentElement.lang === 'ja'"));
await layoutShots(app, home, "start");
await app.resize(1240, 740);
console.log(await home.text("#needs"));
assert.equal(await home.eval("document.getElementById('need-git').dataset.is"), "ready");
assert.equal(await home.eval("document.getElementById('need-claude').dataset.is"), "ready");
assert.match(await home.text("#version"), new RegExp(first.replaceAll(".", "\\.")));

step("The Sign in button's window opens and runs its command where the player can see it");
execFileSync(process.execPath, ["-e", `require(${JSON.stringify(join(here, "..", "..", "src", "tools.js"))}).openWindow("login", { env: process.env, cwd: process.cwd() }); setTimeout(() => {}, 4000)`], { env: { ...process.env, ...env } });
console.log(powershell("Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | ForEach-Object { $_.CommandLine }"));
const windowPid = await until("the window", () => Number(powershell("Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object { $_.CommandLine -like '*/k claude auth login*' -and $_.CommandLine -notlike '*start*' } | Select-Object -First 1 -ExpandProperty ProcessId")), 20_000);
execFileSync("taskkill", ["/F", "/T", "/PID", String(windowPid)]);

step("Practice guild");
// Moving a shortcut between shelves must leave the project and its guild intact.
await home.click("#library");
await until("the sample project", () => home.eval("!!document.querySelector('#project-list button')"));
await home.click("#project-pin");
await until("a pinned project", () => home.eval("document.querySelector('#project-list').textContent.includes('★')"));
await home.click("#project-archive");
await until("the empty active shelf", () => home.eval("!document.querySelector('#project-list button')"));
await home.click("#project-archived");
await until("the archived shortcut", () => home.eval("!!document.querySelector('#project-list button')"));
await home.click("#project-archive");
await until("the restored shortcut", () => home.eval("!!document.querySelector('#recent li button')"));
await home.click("#project-back");
await until("return to the title", () => home.eval("!!document.getElementById('practice').offsetWidth"));
assert.ok(existsSync(join(project, ".fcrpg", "world.json")));
await home.click("#practice");
let game = await app.game();
await wait(3000);
await checkLanguage(home, game, "ja");
assert.match(await game.text(".title-menu button"), /はじめから/);
await shot(game, "2-practice");
await game.click(".title-lang");
await checkLanguage(home, game, "en");
assert.match(await game.text(".title-menu button"), /NEW GAME/i);
assert.equal(await game.eval("typeof window.desk + typeof require + typeof process"), "undefinedundefinedundefined");
assert.match(await game.eval("navigator.clipboard.readText().then(() => 'read', () => 'refused')", true), /refused/);
const call = async (g, body) => {
  if (body.cmd === "battle") {
    const expectedPlan = await g.eval(`G.refresh().then(() => G.quest(${JSON.stringify(body.id)}).planKey)`);
    body = { ...body, expectedPlan };
  }
  return g.eval(`fetch('/api/cmd', { method: 'POST', headers: { 'content-type': 'application/json', 'x-fcrpg-token': new URL(location.href).searchParams.get('t') }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
};
const fighting = (g) => g.eval("fetch('/api/state', { headers: { 'x-fcrpg-token': new URL(location.href).searchParams.get('t') } }).then((r) => r.json()).then((s) => s.fighting)");
await call(game, { cmd: "settings", playStyle: "story", checkpoints: false }); // no waiting for the player at save points
console.log(await call(game, { cmd: "battle", id: "q1", interactive: false }));
await until("the practice battle to end", async () => !(await fighting(game)), 90_000);
console.log("practice battle finished");
game.close();
await home.click("#leave");
await atHome(home);
assert.equal(await home.eval("document.documentElement.lang"), "ja", "practice left the start page preference alone");
await home.click("#lang");
await until("English", () => home.eval("document.documentElement.lang === 'en'"));
await noNode();

step("A real project: the Gatekeeper answers through Git Bash, from the Node inside the app");
await home.click("#recent li button");
game = await app.game();
await wait(2500);
await shot(game, "3-project");
// The app's own calls carry its settings, so they can be told from the game's.
const count = () => { const lines = standInRan().split(/\r?\n/).filter(Boolean), app = lines.filter((l) => l.includes("core.hooksPath=")).length; return { app, game: lines.length - app }; };
const opened = count();
console.log("stand-in, after opening:", opened);
assert.equal(opened.app, 0);
console.log(await call(game, { cmd: "battle", id: "q1", party: ["aria"], interactive: false }));
await until("the hero to start", () => existsSync(log) && readFileSync(log, "utf8"), 60_000).catch((e) => { console.log("stand-in, in the battle:", count(), existsSync(log) ? "log written" : "no hero log"); throw e; });
await wait(500);
let hero = JSON.parse(readFileSync(log, "utf8"));
console.log(hero);
assert.match(hero.gate, /"permissionDecision":"deny"/);
assert.equal(hero.node.toLowerCase(), node.toLowerCase());
assert.deepEqual([opened, count()], [{ app: 0, game: 0 }, { app: 0, game: 0 }], "the stand-in stayed silent, in the app and in the game");

step("A new release is only a notice: version and a link, nothing downloaded");
console.log(await home.text("#update"));
assert.match(await home.text("#update"), /99\.0\.0/);
assert.match(await home.text("#bar-update"), /99\.0\.0/);
await shot(home, "4-update-ready");
assert.equal(versionOf(exe), first, "the installed app stays on this version");
assert.ok(asked > 0, "the app asked for the latest release");
assert.ok(await fighting(game));
await battleShots(app, home, game, "en");

step("Closing during a battle asks first; 'Keep playing' keeps playing");
function press() {
  const result = powershell(`(Get-Process -Id ${app.child.pid} -ErrorAction Stop).CloseMainWindow()`);
  assert.equal(result, "True", "Windows must accept the close request");
}
// Compare cumulative CPU times across all logical processors. These measurements
// describe the runner, including the app and the close request. They never waive a failure.
function cpuSample() {
  const cores = cpus();
  let idle = 0, total = 0;
  for (const { times } of cores) {
    idle += times.idle;
    total += times.idle + times.user + times.nice + times.sys + times.irq;
  }
  return { idle, total, cores: cores.length, time: performance.now() };
}
function loadDuring(a, b) {
  const elapsed = b.total - a.total, idle = b.idle - a.idle;
  if (a.cores !== b.cores || elapsed <= 0 || idle < 0 || idle > elapsed) return "unavailable";
  return `${Math.round(100 * (1 - idle / elapsed))}% over ${Math.round(b.time - a.time)} ms`;
}
async function closeAndCheck(label, before) {
  const atRequest = cpuSample();
  const start = performance.now();
  try {
    await closeAndMeasure(app, label);
  } finally {
    console.log(`${label} CPU (${atRequest.cores} logical processors) before close ${loadDuring(before, atRequest)}, during close ${loadDuring(atRequest, cpuSample())}`);
  }
  assert.equal(app.child.exitCode, 0, `${label} must exit normally after one close request`);
  console.log(`${label} exited in ${Math.round(performance.now() - start)} ms including the native request`);
  await until("everything to stop", () => ours(dir).length === 0, 20_000);
  console.log(`${label} process cleanup confirmed after ${Math.round(performance.now() - start)} ms`);
}
press();
await asks(home);
await shot(home, "5-battle-question");
await home.click("#ask-buttons button:last-child");
await wait(1000);
assert.ok(await alive(hero.pid));
assert.ok(await fighting(game));

step("'Stop the battle' stops the hero and everything it started");
await home.click("#leave");
await asks(home);
await home.click("#ask-buttons button");
await atHome(home);
for (const pid of [hero.pid, hero.helper]) assert.equal(await alive(pid), false, `process ${pid} is gone`);
await noNode();

step("End task on the app during a battle: the heroes stop too");
rmSync(log);
await home.click("#lang");
await until("Japanese", () => home.eval("document.documentElement.lang === 'ja'"));
await home.click("#recent li button");
game = await app.game();
await wait(1500);
// Stopping a fight leaves an interrupted draft. A fresh departure must
// wait for the player's decision, including after closing the game view.
const interrupted = await game.eval("G.refresh().then(() => G.state.recoveries.find(r => r.quest === 'q1'))");
assert.ok(interrupted?.id, "the interrupted fight is still waiting in the Vault");
const restart = { cmd: "battle", id: "q1", party: ["aria"], interactive: false };
const blocked = await call(game, restart);
assert.equal(blocked.ok, false);
assert.match(blocked.message, /interrupted battle/i);
const aside = await call(game, { cmd: "dismissRecovery", id: "q1", action: "aside", battle: interrupted.id, confirm: true });
assert.equal(aside.ok, true, aside.message);
const restarted = await call(game, restart);
assert.equal(restarted.ok, true, restarted.message);
await until("the hero to start", () => existsSync(log) && readFileSync(log, "utf8"), 60_000).catch((e) => { console.log("stand-in, in the battle:", count(), existsSync(log) ? "log written" : "no hero log"); throw e; });
await wait(500);
hero = JSON.parse(readFileSync(log, "utf8"));
await battleShots(app, home, game, "ja");
execFileSync("taskkill", ["/F", "/PID", String(app.child.pid)]);
for (const pid of [hero.pid, hero.helper]) await until(`process ${pid} to stop`, async () => !(await alive(pid)), 40_000);
await until("everything to stop", () => ours(dir).length === 0, 40_000);

step("Open again: the notice is still only a notice, and the project is still there");
app = new App(exe, [], { env });
home = await app.home();
await waitForChecks(home);
// A background refresh must leave keyboard focus on the same recent project.
assert.match(await home.text("#recent"), /my project/);
assert.equal(await home.eval(`(() => {
  const recent = document.querySelector('#recent li button');
  recent?.focus();
  return !!recent && document.activeElement === recent;
})()`), true, "recent project took focus before the recheck");
assert.equal(await home.eval("window.desk.act('check').then(state => state.checks.busy)"), true);
await until("the tool recheck", () => home.eval("!document.getElementById('again').disabled"));
assert.equal(await home.eval("document.activeElement === document.querySelector('#recent li button')"), true, "recent project retained focus");

await checkForNotice(home);
await shot(home, "6-update-button");
assert.equal(versionOf(exe), first);
assert.match(await home.text("#version"), new RegExp(first.replaceAll(".", "\\.")));
assert.match(await home.text("#recent"), /my project/);
await home.click("#practice");
game = await app.game();
const practiceSample = cpuSample();
await wait(2000);
await shot(game, "7-after-update");
await closeAndCheck("Practice guild", practiceSample);

step("Close the idle launcher once after returning from a new practice guild");
app = new App(exe, [], { env });
home = await app.home();
await until("the launcher", () => home.eval("!!document.getElementById('play-title').textContent"));
await home.click("#practice");
game = await app.game();
await until("the practice title", () => game.eval("window.G && G.current() === 'title'"));
game.close();
await home.click("#leave");
await atHome(home);
const launcherSample = cpuSample();
await until("the launcher checks to finish", () => home.eval("!document.getElementById('again').disabled"));
await noNode();
home.close();
await closeAndCheck("Idle launcher", launcherSample);

step("Size, speed and memory");
Object.assign(numbers, await measure(exe, [], { env }));
await until("everything to stop", () => ours(dir).length === 0, 20_000);
const fine = finish(numbers, { json: join(pictures, "numbers.json"), check: true });

step("Uninstall");
execFileSync(join(dir, readdirSync(dir).find((f) => /^Uninstall/.test(f))), ["/S"]);
await until("the app to be removed", () => !existsSync(exe), 60_000);
assert.ok(existsSync(join(project, ".fcrpg", "world.json")), "the guild stays with the project");
assert.ok(fine, "size, speed or memory got clearly worse (see above)");
console.log("\nAll good.");
process.exit(0);

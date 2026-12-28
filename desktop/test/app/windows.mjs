// The whole thing on a real Windows machine: install, play, fight, close, crash, update.
//   node test/app/windows.mjs <installer.exe> <folder with a newer build and its latest.yml> <pictures folder>
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { App, listProcesses, until, wait } from "./drive.mjs";
import { MB, finish, folderSize, measure } from "./measure.mjs";

const [setup, next, pictures] = process.argv.slice(2).map((p) => resolve(p));
const here = dirname(fileURLToPath(import.meta.url));
const step = (s) => console.log(`\n== ${s}`);
const shot = (page, name) => page.picture(join(pictures, `${name}.png`));
const alive = async (pid) => (await listProcesses()).some((p) => p.pid === pid);
const powershell = (c) => execFileSync("powershell.exe", ["-NoProfile", "-Command", c], { encoding: "utf8" }).trim();
/** Programs running from the installed app's folder. */
const ours = (dir) => powershell(`Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${dir}\\*' } | ForEach-Object { "$($_.Name) $($_.ProcessId)" }`).split(/\r?\n/).filter(Boolean);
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
const first = versionOf(exe);
console.log(dir, first);
const numbers = { installerMB: MB(statSync(setup).size), installedMB: MB(folderSize(dir)), gameMB: MB(folderSize(join(dir, "resources", "game"))) };
console.log(numbers);

step("Updates come from this machine for the test, not from GitHub");
const feed = join(dir, "resources", "app-update.yml");
console.log(readFileSync(feed, "utf8"));
assert.match(readFileSync(feed, "utf8"), /provider: github/);
// Laid out like GitHub's release downloads (a folder per version), so an update can fetch only what changed.
let sent = 0;
const server = createServer((req, res) => {
  const [, version, name] = new URL(req.url, "http://x").pathname.split("/");
  const file = version === `v${first}` ? join(dirname(setup), basename(name)) : join(next, basename(name ?? ""));
  if (!name || !existsSync(file)) { res.writeHead(404).end(); return; }
  const size = statSync(file).size;
  const m = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = m ? Number(m[1]) : 0, end = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  res.writeHead(m ? 206 : 200, { "content-length": end - start + 1, "accept-ranges": "bytes", ...(m ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) });
  sent += end - start + 1;
  createReadStream(file, { start, end }).pipe(res);
});
await new Promise((r) => server.listen(8199, "127.0.0.1", r));
writeFileSync(feed, "provider: generic\nurl: http://127.0.0.1:8199/v99.0.0/\nuseMultipleRangeRequest: false\nupdaterCacheDirName: fantasy-code-rpg-desktop-updater\n");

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
const env = { [pathKey]: `${tools};${process.env[pathKey]}`, STAND_IN_LOG: log };

step("First screen");
let app = new App(exe, [], { env });
let home = await app.home();
await until("the checks", () => home.eval("['need-git','need-claude'].every((n) => document.getElementById(n).dataset.is !== 'wait')"));
await wait(1500);
await shot(home, "1-start");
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
await home.click("#practice");
let game = await app.game();
await wait(3000);
await shot(game, "2-practice");
assert.equal(await game.eval("typeof window.desk + typeof require + typeof process"), "undefinedundefinedundefined");
assert.match(await game.eval("navigator.clipboard.readText().then(() => 'read', () => 'refused')", true), /refused/);
const call = (g, body) => g.eval(`fetch('/api/cmd', { method: 'POST', headers: { 'content-type': 'application/json', 'x-fcrpg-token': new URL(location.href).searchParams.get('t') }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
const fighting = (g) => g.eval("fetch('/api/state', { headers: { 'x-fcrpg-token': new URL(location.href).searchParams.get('t') } }).then((r) => r.json()).then((s) => s.fighting)");
await call(game, { cmd: "settings", playStyle: "story", checkpoints: false }); // no waiting for the player at save points
console.log(await call(game, { cmd: "battle", id: "q1", interactive: false }));
await until("the practice battle to end", async () => !(await fighting(game)), 90_000);
console.log("practice battle finished");
game.close();
await home.click("#leave");
await atHome(home);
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

step("The update has arrived, and it won't install during a battle");
await home.click("#update");
await until("the update", () => home.eval("!document.getElementById('bar-update').hidden"), 180_000);
numbers.updateMB = MB(sent);
console.log(`the update took ${numbers.updateMB} MB`);
await shot(home, "4-update-ready");
await home.click("#bar-update");
await asks(home);
console.log(await home.text("#ask"));
assert.match(await home.text("#ask"), /can wait/);
await home.click("#ask-buttons button");
assert.ok(await fighting(game));

step("Closing during a battle asks first; 'Keep playing' keeps playing");
const press = () => spawnSync("powershell.exe", ["-NoProfile", "-Command", `(Get-Process -Id ${app.child.pid}).CloseMainWindow()`]);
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
await home.click("#recent li button");
game = await app.game();
await wait(1500);
await call(game, { cmd: "battle", id: "q1", party: ["aria"], interactive: false });
await until("the hero to start", () => existsSync(log) && readFileSync(log, "utf8"), 60_000).catch((e) => { console.log("stand-in, in the battle:", count(), existsSync(log) ? "log written" : "no hero log"); throw e; });
await wait(500);
hero = JSON.parse(readFileSync(log, "utf8"));
execFileSync("taskkill", ["/F", "/PID", String(app.child.pid)]);
for (const pid of [hero.pid, hero.helper]) await until(`process ${pid} to stop`, async () => !(await alive(pid)), 40_000);
await until("everything to stop", () => ours(dir).length === 0, 40_000);

step("Open again, press the update button: it closes, updates and comes back");
app = new App(exe, [], { env });
home = await app.home();
await until("the checks", () => home.eval("document.getElementById('need-git').dataset.is !== 'wait'"));
await home.click("#update");
await until("the update", () => home.eval("document.getElementById('update').classList.contains('ready')"), 180_000);
await shot(home, "6-update-button");
await home.click("#update");
await app.closed(60_000);
// While the installer swaps the files the program is briefly missing, so only a real version number counts.
const second = await until("the new version", () => { const v = existsSync(exe) ? versionOf(exe) : ""; return /^\d+\.\d+\.\d+$/.test(v) && v !== first && v; }, 180_000);
assert.equal(second, "99.0.0");
console.log(`${first} → ${second}`);
await until("the app to come back by itself", () => ours(dir).some((p) => p.startsWith("Fantasy Code RPG.exe")), 120_000);
await wait(3000);
execFileSync("taskkill", ["/F", "/IM", "Fantasy Code RPG.exe"]);
await until("it to stop", () => ours(dir).length === 0, 40_000);

step("The new version still has the project, and closing it leaves nothing running");
app = new App(exe, [], { env });
home = await app.home();
await until("the start page to fill in", () => home.text("#version"));
assert.match(await home.text("#version"), new RegExp(second.replaceAll(".", "\\.")));
assert.match(await home.text("#recent"), /my project/);
await home.click("#practice");
game = await app.game();
await wait(2000);
await shot(game, "7-after-update");
press();
await app.closed(30_000);
await until("everything to stop", () => ours(dir).length === 0, 20_000);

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

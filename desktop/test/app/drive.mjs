// Drives a running copy of the app the way a player would: finds its pages through Chromium's
// debugging port (a switch any Chromium app accepts), presses its buttons and takes pictures.
import { execFile, execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, win32 } from "node:path";
import { createRequire } from "node:module";
import { promisify } from "node:util";
const { listProcesses, descendants } = createRequire(import.meta.url)("../../src/tree.js");

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, timeoutMs = 60_000, everyMs = 100) {
  const end = performance.now() + timeoutMs;
  let last, timer;
  const expired = Symbol();
  const deadline = new Promise((resolve) => { timer = setTimeout(() => resolve(expired), timeoutMs); });
  try {
    for (;;) {
      const left = Math.floor(end - performance.now());
      if (left <= 0) break;
      try {
        const value = await Promise.race([fn(left), deadline]);
        // A synchronous probe can block the timer and return a late success.
        if (value === expired || performance.now() > end) break;
        if (value) return value;
      } catch (e) { last = e; }
      const pause = Math.min(everyMs, end - performance.now());
      if (pause <= 0) break;
      await wait(pause);
    }
  } finally { clearTimeout(timer); }
  throw new Error(`Timed out waiting for ${what}${last ? ` (${last.message})` : ""}`);
}

// Check the entire installation even after the original parent has exited.
// The reader must see itself. Empty output is never proof that cleanup worked.
const inspect = promisify(execFile);
export async function installedStopped(dir, timeout, nodeOnly = false, run = inspect) {
  if (!win32.isAbsolute(dir)) throw new Error("Expected an absolute installation directory");
  const script = `
    $ErrorActionPreference = 'Stop'
    $seen = $false
    $status = 'clear'
    foreach ($p in (Get-CimInstance Win32_Process -Property ProcessId,Name,ExecutablePath)) {
      if ($p.ProcessId -eq $PID -and $p.ExecutablePath) { $seen = $true }
      if ($p.ExecutablePath -and $p.ExecutablePath.StartsWith($env:FCRPG_CHECK_DIR, [StringComparison]::OrdinalIgnoreCase)) {
        if ($p.Name -eq 'node.exe') { $status = 'node' }
        elseif ($status -eq 'clear') { $status = 'other' }
      }
    }
    if (!$seen) { throw 'Incomplete process snapshot' }
    $status
  `;
  const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, FCRPG_CHECK_DIR: win32.join(dir, "\\") }, windowsHide: true, timeout,
  });
  const status = stdout.trim();
  if (!["clear", "node", "other"].includes(status)) throw new Error("Unconfirmed process snapshot");
  return status === "clear" || (nodeOnly && status === "other");
}

// The static launcher already has both rows before its first render. An unset
// data-is means the renderer hasn't shown a result yet, just like "wait".
export function waitForChecks(home) {
  return until("the launcher checks", () => home.eval(`
    ['need-git', 'need-claude'].every(id =>
      ['ready', 'todo'].includes(document.getElementById(id)?.dataset.is)
    ) && document.getElementById('again')?.disabled === false
  `));
}

class Page {
  static async open(target, polls) {
    const p = new Page();
    p.discoveredAt = Date.now();
    p.polls = polls;
    p.url = target.url;
    p.ws = new WebSocket(target.webSocketDebuggerUrl);
    p.n = 0;
    p.waiting = new Map();
    p.ws.onmessage = (m) => { const d = JSON.parse(m.data); if (p.waiting.has(d.id)) { p.waiting.get(d.id)(d); p.waiting.delete(d.id); } };
    await new Promise((ok, no) => { p.ws.onopen = ok; p.ws.onerror = () => no(new Error("no debugger")); });
    return p;
  }
  send(method, params = {}) {
    return new Promise((ok, no) => {
      const id = ++this.n;
      const timer = setTimeout(() => { this.waiting.delete(id); no(new Error(`${method} got no answer`)); }, 15_000);
      this.waiting.set(id, (d) => { clearTimeout(timer); d.error ? no(new Error(d.error.message)) : ok(d.result); });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression, userGesture = false) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  text(selector) { return this.eval(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ""`); }
  click(selector) { return this.eval(`document.querySelector(${JSON.stringify(selector)}).click()`, true); }
  async picture(file) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(data, "base64"));
  }
  close() { this.ws.close(); }
}

export class App {
  constructor(command, args = [], { port = 9333, env = {} } = {}) {
    this.port = port;
    this.child = spawn(command, [...args, `--remote-debugging-port=${port}`], { stdio: "ignore", env: { ...process.env, ...env } });
    this.child.on("error", (e) => { this.error = e; });
  }
  targets() { return fetch(`http://127.0.0.1:${this.port}/json/list`).then((r) => r.json()); }
  page(what, match, timeoutMs) {
    let polls = 0;
    return until(what, async () => {
      polls++;
      const t = (await this.targets()).find((x) => x.type === "page" && match(x.url));
      return t && Page.open(t, polls);
    }, timeoutMs);
  }
  home(timeoutMs) { return this.page("the app's page", (u) => u.startsWith("file:"), timeoutMs); }
  game(timeoutMs) { return this.page("the game's page", (u) => u.startsWith("http://127.0.0.1"), timeoutMs); }
  async started() { return descendants(await listProcesses(), this.child.pid); }
  closed(timeoutMs) { return until("the app to close", () => this.child.exitCode !== null || this.child.signalCode !== null, timeoutMs); }
  windowScript(action) {
    return `
      Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class FcrpgWin {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  public struct RECT { public int L, T, R, B; }
  public static IntPtr Find() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var t = new StringBuilder(256);
      GetWindowText(h, t, 256);
      if (t.ToString() == "Fantasy Code RPG") { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string Size() {
    var h = Find();
    if (h == IntPtr.Zero) return "";
    RECT r;
    GetWindowRect(h, out r);
    return (r.R - r.L) + "x" + (r.B - r.T);
  }
}
"@
      ${action}
      [FcrpgWin]::Size()
    `;
  }
  windowSize() {
    return execFileSync("powershell.exe", ["-NoProfile", "-Command", this.windowScript("")], { encoding: "utf8" }).trim();
  }
  async resize(width, height) {
    // Electron's debugger does not expose Browser.setWindowBounds, so the test moves the real window.
    // During a battle the shell page's outerWidth lags one resize behind, so wait on the window rect.
    execFileSync("powershell.exe", ["-NoProfile", "-Command", this.windowScript(`
      $h = [FcrpgWin]::Find()
      if ($h -eq [IntPtr]::Zero) { throw "no Fantasy Code RPG window" }
      [void][FcrpgWin]::ShowWindow($h, 9)
      if (-not [FcrpgWin]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, ${width}, ${height}, 0x0040)) { throw "resize failed" }
    `)], { encoding: "utf8" });
    await until(`the window to be ${width}x${height}`, () => this.windowSize() === `${width}x${height}`, 10_000);
  }
}
export { listProcesses, descendants };

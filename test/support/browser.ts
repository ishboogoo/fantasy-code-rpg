// A real browser for the screen tests: no packages, just Chrome's own remote-control protocol.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { accessSync, constants, mkdtempSync, readFileSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix, win32 } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

function executable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch { return false; }
}

export function findChrome(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, available = executable): string | undefined {
  const override = env.CHROME_BIN?.trim();
  if (override) return available(override) ? (platform === "win32" ? win32 : posix).resolve(override) : undefined;
  if (platform === "win32") {
    return [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]
      .flatMap((root) => root ? [win32.join(root, "Google", "Chrome", "Application", "chrome.exe")] : [])
      .find(available);
  }
  if (platform === "darwin") {
    return ["/Applications", ...(env.HOME ? [`${env.HOME}/Applications`] : [])]
      .map((dir) => `${dir}/Google Chrome.app/Contents/MacOS/Google Chrome`).find(available);
  }
  return ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(available);
}

export const chromeBin = findChrome(process.env, process.platform);
export const skipBrowser = chromeBin ? false : "Chrome not found. Set CHROME_BIN to the browser executable.";

/** A stalled page promise or socket must not leave a test waiting indefinitely. */
async function bounded<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out waiting for ${label}`)), ms);
  });
  try { return await Promise.race([work, expiry]); }
  finally { clearTimeout(timer); }
}

export async function waitFor(fn: () => Promise<boolean>, ms: number, label: string): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (await bounded(fn(), end - performance.now(), label)) return;
    await delay(Math.min(100, Math.max(0, end - performance.now())));
  }
  throw new Error(`timed out waiting for ${label}`);
}

// A Windows helper can briefly hold a profile file even after Chrome exits.
// Bound retries across the whole profile so they don't restart per file.
export async function retryProfileRemoval(remove: () => Promise<void>, pause = (ms: number) => delay(ms)): Promise<void> {
  const until = performance.now() + 15_000;
  for (let attempt = 1; ; attempt++) {
    try { return await remove(); }
    catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      const left = until - performance.now();
      if (!code || !["EBUSY", "EPERM", "ENOTEMPTY"].includes(code) || left <= 0 || attempt > 32) throw error;
      await pause(Math.min(100 * attempt, 500, left));
    }
  }
}

/** A tiny Chrome DevTools client: open the game, run page script, read the screen. */
export async function withGame(url: string, run: (evalPage: (expression: string) => Promise<unknown>) => Promise<void>, browserPath = process.env.PATH): Promise<void> {
  if (!chromeBin) throw new Error("Chrome not found. Set CHROME_BIN to the browser executable.");
  const profile = mkdtempSync(join(tmpdir(), "fcrpg-chrome-"));
  const chrome = spawn(chromeBin, [
    "--headless=new", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check",
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-extensions", "--mute-audio",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore", windowsHide: true, env: { ...process.env, PATH: browserPath } });
  const closed = new Promise<void>((done) => chrome.once("close", () => done()));
  const failures: unknown[] = [];
  try {
    await once(chrome, "spawn");
    // Parallel tests each get their own port, chosen by Chrome and recorded in this profile.
    let endpoint = "";
    await waitFor(async () => {
      if (chrome.exitCode !== null || chrome.signalCode !== null) throw new Error("Chrome exited during startup");
      try {
        const [port, path] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(/\r?\n/);
        if (!/^\d+$/.test(port) || !path?.startsWith("/devtools/browser/")) return false;
        endpoint = `ws://127.0.0.1:${port}${path}`;
        return true;
      } catch { return false; }
    }, 30000, "Chrome");
    const ws = new WebSocket(endpoint);
    let nextId = 0;
    type Reply = { error?: unknown; result?: Record<string, unknown> };
    const pending = new Map<number, (msg: Reply) => void>();
    let stopped = false;
    function disconnected() {
      stopped = true;
      for (const respond of pending.values()) respond({ error: "Chrome socket closed" });
      pending.clear();
    }
    chrome.once("exit", disconnected);
    ws.addEventListener("error", disconnected);
    ws.addEventListener("close", disconnected);
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data)) as Reply & { id?: number };
      if (msg.id) pending.get(msg.id)?.(msg);
    });
    const send = async (method: string, params: Record<string, unknown> = {}, sessionId?: string) => {
      const id = ++nextId;
      const reply = new Promise<Record<string, unknown>>((resolve, reject) => {
        if (stopped || ws.readyState !== WebSocket.OPEN) return reject(new Error("Chrome socket closed"));
        pending.set(id, (msg) => {
          if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
          else resolve(msg.result ?? {});
        });
        ws.send(JSON.stringify({ id, method, params, sessionId }));
      });
      try { return await bounded(reply, 30000, method); }
      finally { pending.delete(id); }
    };
    try {
      await bounded(new Promise<void>((resolve, reject) => {
        ws.addEventListener("open", () => resolve(), { once: true });
        ws.addEventListener("error", () => reject(new Error("Chrome socket")), { once: true });
        ws.addEventListener("close", () => reject(new Error("Chrome socket closed")), { once: true });
      }), 10000, "Chrome socket");
      // Chrome already launched a blank page in this test's private profile.
      // Reusing it avoids creating and then shutting down another renderer.
      const { targetInfos } = await send("Target.getTargets") as { targetInfos: Array<{ type: string; url: string; targetId: string }> };
      const tab = targetInfos.find((t) => t.type === "page" && t.url === "about:blank");
      const { targetId } = tab ?? await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
      const evalPage = async (expression: string) => {
        const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId) as {
          exceptionDetails?: { text?: string; exception?: { description?: string } };
          result?: { value?: unknown };
        };
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "page script failed");
        return r.result?.value;
      };
      await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
      const navigation = await send("Page.navigate", { url }, sessionId);
      if (navigation.errorText) throw new Error("Chrome could not open the game page");
      // A reused or newly opened tab can be in the background. In that state
      // activeElement can change without the focus events used by the menus.
      await send("Page.bringToFront", {}, sessionId);
      // G.current() is set before the scene finishes drawing, so wait for the title menu itself.
      await waitFor(async () => Boolean(await evalPage("document.hasFocus() && /CONTINUE|NEW GAME|つづきから|はじめから/.test(document.body?.innerText || '')")), 10000, "the focused title screen");
      await run(evalPage);
    } catch (error) {
      failures.push(error);
    } finally {
      // A shorter screen wait may still have a longer CDP command in flight.
      disconnected();
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ id: ++nextId, method: "Browser.close" }));
          await Promise.race([closed, delay(process.platform === "win32" ? 5000 : 2000, undefined, { ref: false })]);
        }
      } finally { ws.close(); }
    }
  } catch (error) { failures.push(error); }
  try {
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill("SIGKILL");
      await bounded(closed, 5000, "the test browser to exit");
    }
  } catch (error) { failures.push(error); }
  try {
    if (process.platform === "win32") await retryProfileRemoval(() => rm(profile, { recursive: true, force: true }));
    else await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch (error) { failures.push(error); }
  if (failures.length === 1) throw failures[0];
  if (failures.length) throw new AggregateError(failures, failures.map(String).join("\n"));
}

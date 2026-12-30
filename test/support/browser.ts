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

export async function waitFor(fn: () => Promise<boolean>, ms: number, label: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out waiting for ${label}`);
}

/** A tiny Chrome DevTools client: open the game, run page script, read the screen. */
export async function withGame(url: string, run: (evalPage: (expression: string) => Promise<unknown>) => Promise<void>, browserPath = process.env.PATH): Promise<void> {
  if (!chromeBin) throw new Error("Chrome not found. Set CHROME_BIN to the browser executable.");
  const profile = mkdtempSync(join(tmpdir(), "fcrpg-chrome-"));
  const chrome = spawn(chromeBin, [
    "--headless=new", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check",
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--mute-audio",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore", windowsHide: true, env: { ...process.env, PATH: browserPath } });
  const closed = new Promise<void>((done) => chrome.once("close", () => done()));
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
    await new Promise<void>((resolve, reject) => { ws.addEventListener("open", () => resolve()); ws.addEventListener("error", () => reject(new Error("Chrome socket"))); });
    let nextId = 0;
    const pending = new Map<number, (msg: { error?: unknown; result?: Record<string, unknown> }) => void>();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data)) as { id?: number; error?: unknown; result?: Record<string, unknown> };
      if (msg.id && pending.has(msg.id)) pending.get(msg.id)!(msg);
    });
    const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string) => new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (msg) => {
        pending.delete(id);
        if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
        else resolve(msg.result ?? {});
      });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    try {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" }) as { targetId: string };
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
      await send("Page.enable", {}, sessionId);
      await send("Runtime.enable", {}, sessionId);
      const evalPage = async (expression: string) => {
        const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId) as {
          exceptionDetails?: { text?: string; exception?: { description?: string } };
          result?: { value?: unknown };
        };
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "page script failed");
        return r.result?.value;
      };
      await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
      await send("Page.navigate", { url }, sessionId);
      // G.current() is set before the scene finishes drawing, so wait for the title menu itself.
      await waitFor(async () => /CONTINUE|NEW GAME|つづきから|はじめから/.test(String(await evalPage("(document.body && document.body.innerText) || ''"))), 10000, "the title screen");
      await run(evalPage);
    } finally {
      // Let Chrome release its profile locks before removing the directory on Windows.
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: ++nextId, method: "Browser.close" }));
      ws.close();
      await Promise.race([closed, delay(2000, undefined, { ref: false })]);
    }
  } finally {
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill("SIGKILL");
      await Promise.race([closed, delay(2000, undefined, { ref: false })]);
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

// A real browser for the screen tests: no packages, just Chrome's own remote-control protocol.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const chromeBin = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
  .find((p) => existsSync(p));

export async function waitFor(fn: () => Promise<boolean>, ms: number, label: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out waiting for ${label}`);
}

/** A tiny Chrome DevTools client: open the game, run page script, read the screen.
    A question Chrome doesn't answer within answerMs fails the test, so one lost answer can't hold up the whole run. */
export async function withGame(url: string, run: (evalPage: (expression: string) => Promise<unknown>) => Promise<void>, answerMs = 30000): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), "fcrpg-chrome-"));
  const chrome: ChildProcess = spawn(chromeBin!, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  try {
    // Chrome picks a free port itself and writes it here: test files run side by side, and each must reach its own Chrome.
    let port = 0;
    await waitFor(async () => {
      try { port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { return false; }
      try { return port > 0 && (await fetch(`http://127.0.0.1:${port}/json/version`)).ok; } catch { return false; }
    }, 30000, "Chrome");
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() as { webSocketDebuggerUrl: string };
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => { ws.addEventListener("open", () => resolve()); ws.addEventListener("error", () => reject(new Error("Chrome socket"))); });
    let nextId = 0;
    const pending = new Map<number, (msg: { error?: unknown; result?: Record<string, unknown> }) => void>();
    ws.addEventListener("close", () => { for (const answer of [...pending.values()]) answer({ error: "Chrome closed the connection" }); });
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data)) as { id?: number; error?: unknown; result?: Record<string, unknown> };
      if (msg.id && pending.has(msg.id)) pending.get(msg.id)!(msg);
    });
    const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string) => new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = ++nextId;
      const late = setTimeout(() => pending.get(id)?.({ error: `no answer from Chrome in ${answerMs / 1000} s` }), answerMs);
      pending.set(id, (msg) => {
        clearTimeout(late);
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
      ws.close();
    }
  } finally {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill("SIGTERM");
      await Promise.race([
        new Promise<void>((resolve) => chrome.once("exit", () => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 2000)),
      ]);
      if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill("SIGKILL");
    }
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* profile cleanup is best-effort */ }
  }
}

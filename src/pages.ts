// Page checks: when a battle makes or changes a web page, the game opens it in the browser the player
// already has (Chrome, Edge, Chromium or Brave), looks for trouble, and takes a picture for the Treasure Vault.
//
// A page is code a hero wrote, so it is opened with care: hidden, in a throwaway browser profile with none of
// the player's sign-ins, from a small server that hands out only this battle's own files, for a few seconds.
// It reaches the internet only when the hero's rank allows that.
//
// Optional by design: with no browser, the battle goes on and the player is told why there is no picture.
// Nothing is installed, and nothing is downloaded.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { createServer } from "node:http";
import { BlockList, connect, isIP, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, sep } from "node:path";
import type { Readable, Writable } from "node:stream";
import { withoutSavedKeys } from "./keys.ts";
import type { PageLook, PageNote, PageProblem } from "./types.ts";

/** Two pages tell the story; more would only make the player wait. */
export const MAX_PAGES = 2;
const LOAD_MS = 12_000, SETTLE_MS = 700, WHOLE_MS = 30_000;
const DESKTOP = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };

// ---------- Which browser ----------

/** The player's own browser, or null. FCRPG_BROWSER names another one, or "off" for none. */
export function findBrowser(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, exists: (p: string) => boolean = existsSync): string | null {
  const own = env.FCRPG_BROWSER?.trim();
  if (own) return /^off$/i.test(own) || !exists(own) ? null : own;
  if (platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter((r): r is string => Boolean(r));
    const tails = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "BraveSoftware\\Brave-Browser\\Application\\brave.exe"];
    return tails.flatMap((t) => roots.map((r) => `${r}\\${t}`)).find(exists) ?? null;
  }
  if (platform === "darwin") {
    return ["Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser"]
      .flatMap((n) => ["/Applications", ...(env.HOME ? [`${env.HOME}/Applications`] : [])].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`)).find(exists) ?? null;
  }
  return ["google-chrome", "google-chrome-stable", "microsoft-edge", "microsoft-edge-stable", "chromium", "chromium-browser", "brave-browser"]
    .flatMap((n) => ["/usr/bin", "/usr/local/bin", "/snap/bin"].map((d) => `${d}/${n}`)).find(exists) ?? null;
}

// ---------- Which pages ----------

const posix = (p: string): string => p.split(sep).join("/");

/** The pages behind these changed files: the pages themselves, or the nearest index.html to a changed style, script or picture. */
export function pagesFor(dir: string, files: string[]): string[] {
  const here = (f: string): boolean => { try { return statSync(join(dir, f)).isFile(); } catch { return false; } };
  const ours = files.map(posix).filter((f) => !f.split("/").some((s) => s === "node_modules" || s.startsWith(".")));
  const pages = ours.filter((f) => /\.html?$/i.test(f) && here(f));
  if (!pages.length) {
    for (const f of ours.filter((x) => /\.(css|m?js|svg|png|jpe?g|gif|webp)$/i.test(x))) {
      for (let d = posix(dirname(f)); ; d = posix(dirname(d))) {
        const page = d === "." ? "index.html" : `${d}/index.html`;
        if (here(page)) { pages.push(page); break; }
        if (d === ".") break;
      }
    }
  }
  // The front page first, then the shallowest.
  const depth = (p: string): number => p.split("/").length * 2 - (/(^|\/)index\.html?$/i.test(p) ? 1 : 0);
  return [...new Set(pages)].sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1)).slice(0, MAX_PAGES);
}

/** A page that only works after a build step or behind its own server (Vite and friends load .tsx straight from src/). */
export function needsBuild(html: string): boolean {
  return /<script\b[^>]*\bsrc\s*=\s*["']?[^"'\s>]+\.(tsx?|jsx|vue|svelte)\b/i.test(html);
}

// ---------- The small server ----------

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".mp4": "video/mp4", ".webm": "video/webm",
  ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json",
};

/** The file a request may have: inside the folder with links followed, no hidden files or folders, and only kinds of file a page uses. */
export function servable(dir: string, urlPath: string): string | null {
  let path: string;
  try { path = decodeURIComponent(urlPath); } catch { return null; }
  if (path.includes("\0") || path.includes("\\") || path.split("/").some((s) => s.startsWith("."))) return null;
  if (path.endsWith("/")) path += "index.html";
  if (!TYPES[extname(path).toLowerCase()]) return null;
  try {
    const root = realpathSync.native(dir), at = realpathSync.native(join(root, path)), rel = relative(root, at);
    if (isAbsolute(rel) || rel.split(sep).some((s) => s.startsWith("."))) return null;
    return statSync(at).isFile() ? at : null;
  } catch { return null; }
}

/** Where a page may load things from. Offline, the browser refuses everything but this server. */
export function pagePolicy(online: boolean): string {
  const from = `'self' data: blob:${online ? " https:" : ""}`;
  return `default-src ${from} 'unsafe-inline' 'unsafe-eval'; connect-src ${from}; form-action 'none'; object-src 'none'`;
}

/** `misses` fills with the paths a page asked for in vain. The server keeps that list because a browser doesn't report every one. */
export async function servePages(dir: string, online: boolean): Promise<{ port: number; misses: string[]; close: () => void }> {
  let port = 0;
  const misses: string[] = [];
  const server = createServer((req, res) => {
    const end = (code: number, type = "text/plain", body: string | Buffer = "") => {
      res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": pagePolicy(online) });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (req.headers.host !== `127.0.0.1:${port}` || (req.method !== "GET" && req.method !== "HEAD")) return end(403);
    const path = (req.url ?? "/").split(/[?#]/)[0], file = servable(dir, path);
    if (!file) { if (path !== "/favicon.ico" && misses.length < 50) misses.push(path); return end(404); }
    try { end(200, TYPES[extname(file).toLowerCase()], readFileSync(file)); } catch { end(404); }
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  port = (server.address() as { port: number }).port;
  return { port, misses, close: () => { server.closeAllConnections(); server.close(); } };
}

// ---------- The way out ----------

const HOME = new BlockList(); // this computer and the networks around it
for (const [at, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) HOME.addSubnet(at, bits, "ipv4");
for (const [at, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) HOME.addSubnet(at, bits, "ipv6");

/** True for an address on the open internet: not this computer, the home network or anything like them. */
export function openInternet(ip: string): boolean {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1] ?? ip, kind = isIP(v4);
  return kind === 4 ? !HOME.check(v4, "ipv4") : kind === 6 ? !/^::ffff:/i.test(v4) && !HOME.check(v4, "ipv6") : false;
}

/**
 * The only way out for a page that may use the internet: secure connections to the open internet. A page is a
 * stranger's code, so it may not reach the player's router, printer or other programs on this computer.
 */
export async function serveWayOut(): Promise<{ port: number; close: () => void }> {
  const server = createServer((_, res) => { res.writeHead(403); res.end(); }), open = new Set<Socket>();
  const keep = (s: Socket): void => { open.add(s); s.on("error", () => s.destroy()); s.once("close", () => open.delete(s)); };
  server.on("connect", (req, client: Socket) => {
    keep(client);
    void (async () => {
      const m = (req.url ?? "").match(/^\[?([^\]]+?)\]?:443$/);
      const at = m && await lookup(m[1]).catch(() => null);
      if (!at || !openInternet(at.address)) { client.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
      const out = connect({ host: at.address, port: 443 }, () => { client.write("HTTP/1.1 200 OK\r\n\r\n"); out.pipe(client); client.pipe(out); });
      keep(out);
      out.once("close", () => client.destroy()); client.once("close", () => out.destroy());
    })();
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return { port: (server.address() as { port: number }).port, close: () => { for (const s of open) s.destroy(); server.closeAllConnections(); server.close(); } };
}

// ---------- The browser ----------

type Params = Record<string, unknown>;

/** Chrome's remote control over a private pipe, so no other program on the computer can join in. */
class Remote {
  private next = 0;
  private waiting = new Map<number, { ok: (r: Params) => void; no: (e: Error) => void }>();
  private listeners: Array<(method: string, params: Params) => void> = [];
  private out: Writable;

  constructor(child: ChildProcess) {
    this.out = child.stdio[3] as Writable;
    const input = child.stdio[4] as Readable;
    this.out.on("error", () => { /* the browser has gone; the exit below says so */ });
    input.on("error", () => { /* same */ });
    let parts: Buffer[] = [];
    input.on("data", (chunk: Buffer) => {
      for (let from = 0; ;) {
        const at = chunk.indexOf(0, from);
        if (at < 0) { parts.push(chunk.subarray(from)); return; }
        parts.push(chunk.subarray(from, at));
        const text = Buffer.concat(parts).toString("utf8");
        parts = []; from = at + 1;
        this.receive(text);
      }
    });
    const gone = () => { for (const w of this.waiting.values()) w.no(new Error("the browser closed")); this.waiting.clear(); };
    child.once("exit", gone);
    child.once("error", gone);
  }

  private receive(text: string): void {
    let m: { id?: number; method?: string; params?: Params; result?: Params; error?: { message?: string } };
    try { m = JSON.parse(text); } catch { return; }
    if (m.id !== undefined) {
      const w = this.waiting.get(m.id);
      this.waiting.delete(m.id);
      if (m.error) w?.no(new Error(m.error.message ?? "the browser refused")); else w?.ok(m.result ?? {});
    } else if (m.method) for (const l of this.listeners) l(m.method, m.params ?? {});
  }

  on(fn: (method: string, params: Params) => void): void { this.listeners.push(fn); }

  send(method: string, params: Params = {}, sessionId?: string): Promise<Params> {
    const id = ++this.next;
    return new Promise((ok, no) => {
      this.waiting.set(id, { ok, no });
      this.out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
    });
  }
}

export function browserArgs(profile: string, port: number, wayOut?: number): string[] {
  return [
    "--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-sync", "--disable-background-networking", "--disable-component-update", "--mute-audio", "--hide-scrollbars",
    // Every address but the small server's goes through the way out. Offline, that is a door that isn't there.
    `--proxy-server=http://127.0.0.1:${wayOut ?? 9}`, `--proxy-bypass-list=<-loopback>;127.0.0.1:${port}`, "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "about:blank",
  ];
}

const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms).unref(); });
/** One short line of what a page said, with nothing in it that could pass for formatting. */
const said = (v: unknown): string => String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/[“”„‟«»"]/g, "'").replace(/\s+/g, " ").trim().slice(0, 200);
/** A page's own words, for a hero or a judge: one line, at most 200 characters, and no way to close the quotes itself. */
const quoted = (v: unknown): string => `“${said(v)}”`;

/** What the page looks like, asked from inside it. */
const FACTS = `(() => {
  const b = document.body, seen = (n) => { const r = n.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(n).visibility !== 'hidden'; };
  return { text: ((b && b.innerText) || '').trim().length, things: b ? [...b.querySelectorAll('img,svg,canvas,video,input,button')].filter(seen).length : 0 };
})()`;
const WIDEST = `(() => {
  const w = document.documentElement.clientWidth, over = document.documentElement.scrollWidth - w;
  if (over <= 4) return null;
  let far = null, right = w + 4;
  for (const n of document.querySelectorAll('body *')) { const r = n.getBoundingClientRect(); if (r.width && r.right > right) { right = r.right; far = n; } }
  return { over, what: far ? far.tagName.toLowerCase() + (far.id ? '#' + far.id : far.classList[0] ? '.' + far.classList[0] : '') : 'the page' };
})()`;

/** How tall a picture gets. Longer pages are cut there. */
const TALLEST = 3200;
/** What stands where, so a note on the picture can name the thing under it. */
const THINGS = `(() => {
  const out = [];
  for (const n of document.querySelectorAll('body *')) {
    const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()), tag = n.tagName.toLowerCase();
    if (!own && !/^(img|svg|canvas|video|input|select|textarea|button|a|table|form|nav|header|footer|section)$/.test(tag)) continue;
    const r = n.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
    const words = (n.innerText || n.alt || n.placeholder || n.value || '').toString().replace(/\\s+/g, ' ').trim().slice(0, 60);
    out.push([Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height), tag + (n.id ? '#' + n.id : n.classList[0] ? '.' + n.classList[0] : ''), words]);
    if (out.length >= 600) break;
  }
  return { height: Math.ceil(document.documentElement.scrollHeight), things: out };
})()`;
type Thing = [x: number, y: number, w: number, h: number, what: string, words: string];

/** Open one page and look. Only throws when the browser itself fails. */
async function look(remote: Remote, file: string, origin: string, misses: string[]): Promise<{ problems: PageProblem[]; outside: string[]; picture: Buffer; size: { width: number; height: number }; things: Thing[] }> {
  const { targetId } = await remote.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await remote.send("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
  const send = (method: string, params: Params = {}): Promise<Params> => remote.send(method, params, sessionId);
  const problems: PageProblem[] = [], outside = new Set<string>(), asked = new Map<string, string>();
  const add = (kind: PageProblem["kind"], detail = ""): void => { if (problems.length < 8 && !problems.some((p) => p.kind === kind && p.detail === detail)) problems.push({ kind, detail }); };
  misses.length = 0;
  let loaded = (): void => {};
  const load = new Promise<boolean>((r) => { loaded = () => r(true); });
  remote.on((method, p) => {
    if (method === "Page.loadEventFired") loaded();
    else if (method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
    else if (method === "Runtime.exceptionThrown") {
      const d = p.exceptionDetails as { text?: string; exception?: { description?: string } } | undefined;
      add("error", said(d?.exception?.description?.split("\n")[0] ?? d?.text));
    } else if (method === "Runtime.consoleAPICalled" && p.type === "error") {
      add("error", said((p.args as Array<{ value?: unknown; description?: string }> | undefined)?.map((a) => a.value ?? a.description).join(" ")));
    } else if (method === "Network.requestWillBeSent") {
      const url = String((p.request as { url?: string } | undefined)?.url ?? "");
      asked.set(String(p.requestId), url);
    } else if (method === "Network.loadingFailed") {
      const url = asked.get(String(p.requestId)) ?? "";
      if (/^(https?|wss?):/.test(url) && !url.startsWith(origin)) try { outside.add(new URL(url).host); } catch { /* not an address */ }
    }
  });
  await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Network.enable")]);
  await send("Emulation.setDeviceMetricsOverride", { ...DESKTOP, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${origin}/${file.split("/").map(encodeURIComponent).join("/")}` });
  if (!await Promise.race([load, wait(LOAD_MS).then(() => false)])) add("slow");
  await wait(SETTLE_MS);
  const value = async <T>(expression: string): Promise<T | null> => {
    const r = await Promise.race([send("Runtime.evaluate", { expression, returnByValue: true }), wait(4000).then(() => ({} as Params))]);
    return ((r.result as { value?: T } | undefined)?.value) ?? null;
  };
  const facts = await value<{ text: number; things: number }>(FACTS);
  if (facts && !facts.text && !facts.things) add("blank");
  for (const m of misses) { let path = m; try { path = decodeURIComponent(m); } catch { /* as it came */ } add("missing", said(path)); }
  const map = await value<{ height: number; things: Thing[] }>(THINGS);
  const size = { width: DESKTOP.width, height: Math.min(Math.max(Number(map?.height) || 0, DESKTOP.height), TALLEST) };
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, ...size, scale: 1 } });
  await send("Emulation.setDeviceMetricsOverride", { ...PHONE, deviceScaleFactor: 1, mobile: true });
  await wait(250);
  const wide = await value<{ over: number; what: string }>(WIDEST);
  if (wide) add("wide", said(wide.what));
  await remote.send("Target.closeTarget", { targetId });
  // A page that was refused its fonts, styles or libraries looks broken because of us, not because of the hero.
  if (outside.size) for (let i = problems.length - 1; i >= 0; i--) if (problems[i].kind !== "missing") problems.splice(i, 1);
  return { problems, outside: [...outside].map(said).sort().slice(0, 5), picture: Buffer.from(String(shot.data), "base64"), size, things: Array.isArray(map?.things) ? map.things : [] };
}

/**
 * Open the pages this battle made and take their pictures into `into`, as `<name>-1.jpg` and so on.
 * Never throws: a page that couldn't be opened comes back with the reason.
 */
export async function lookAtPages(opts: { dir: string; files: string[]; into: string; name: string; online: boolean; browser?: string | null }): Promise<PageLook[]> {
  const pages = pagesFor(opts.dir, opts.files);
  if (!pages.length) return [];
  const browser = opts.browser === undefined ? findBrowser() : opts.browser;
  if (!browser) return pages.map((page) => ({ page, problems: [], skipped: "no-browser" as const }));
  const plain = pages.filter((p) => { try { return !needsBuild(readFileSync(join(opts.dir, p), "utf8")); } catch { return false; } });
  const looks = new Map<string, PageLook>(pages.map((page) => [page, { page, problems: [], skipped: plain.includes(page) ? "failed" : "needs-build" }]));
  if (plain.length) {
    const profile = mkdtempSync(join(tmpdir(), "fcrpg-page-"));
    let child: ChildProcess | undefined, server: Awaited<ReturnType<typeof servePages>> | undefined, wayOut: Awaited<ReturnType<typeof serveWayOut>> | undefined;
    try {
      server = await servePages(opts.dir, opts.online);
      if (opts.online) wayOut = await serveWayOut();
      child = spawn(browser, browserArgs(profile, server.port, wayOut?.port), { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true, env: withoutSavedKeys(process.env) });
      const died = new Promise<never>((_, no) => { child!.once("error", no); child!.once("exit", () => no(new Error("the browser closed"))); });
      died.catch(() => { /* seen by the race below */ });
      const remote = new Remote(child), origin = `http://127.0.0.1:${server.port}`;
      const work = (async () => {
        for (const [i, page] of plain.entries()) {
          const seen = await look(remote, page, origin, server!.misses);
          const picture = `${opts.name}-${i + 1}.jpg`;
          mkdirSync(opts.into, { recursive: true });
          writeFileSync(join(opts.into, picture), seen.picture);
          writeFileSync(join(opts.into, `${picture}.json`), JSON.stringify(seen.things));
          looks.set(page, { page, picture, size: seen.size, problems: seen.problems, ...(seen.outside.length ? { outside: seen.outside } : {}) });
        }
        void remote.send("Browser.close").catch(() => { /* it is closing */ });
        await wait(300);
      })();
      work.catch(() => { /* seen by the race below */ });
      await Promise.race([work, died, wait(WHOLE_MS).then(() => { throw new Error("the page took too long"); })]);
    } catch { /* the pages not reached stay marked "failed" */ } finally {
      server?.close();
      wayOut?.close();
      await stop(child);
      // On Windows a helper can briefly lock a file after Chrome exits. Async rm retries those locks.
      try { await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch { /* the system clears its own temp folder */ }
    }
  }
  return [...looks.values()];
}

async function stop(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  const gone = new Promise<void>((r) => child.once("exit", () => r()));
  child.kill();
  await Promise.race([gone, wait(2000)]);
  if (child.exitCode === null && child.signalCode === null) { child.kill("SIGKILL"); await Promise.race([gone, wait(1000)]); }
}

/** What a hero or a judge is told. The words in “” come from the page, so they are quoted. */
export function describeLook(l: PageLook): string {
  const said = l.problems.map((p) => ({
    error: `it reports an error: ${quoted(p.detail)}`, missing: `it asks for a file that isn't there: ${quoted(p.detail)}`, blank: "it shows nothing at all",
    wide: `on a phone it runs off the side of the screen (the widest part is ${quoted(p.detail)})`, slow: `it didn't finish loading within ${LOAD_MS / 1000} seconds`,
  })[p.kind]);
  return `${l.page}: ${l.skipped ? "not opened" : said.length ? said.join("; ") : "it opened without errors"}`
    + (l.outside?.length ? `. It also wants things from the internet that couldn't be loaded here (${l.outside.join(", ")}), so its looks can't be judged from this` : "") + ".";
}

/** Pictures are kept only while a result waits at the Treasure Vault. */
export function dropPictures(dir: string, looks: PageLook[] | undefined): void {
  for (const l of looks ?? []) if (l.picture && l.picture === basename(l.picture)) for (const f of [l.picture, `${l.picture}.json`]) rmSync(join(dir, f), { force: true });
}

// ---------- Notes on a picture ----------

export const MAX_NOTES = 10;

/** The smallest thing on the page under a spot, in the words a hero can look for. */
export function thingAt(dir: string, picture: string, x: number, y: number): string | undefined {
  if (picture !== basename(picture)) return undefined;
  try {
    const things = JSON.parse(readFileSync(join(dir, `${picture}.json`), "utf8")) as Thing[];
    const under = things.filter(([a, b, w, h]) => x >= a && x <= a + w && y >= b && y <= b + h).sort((p, q) => p[2] * p[3] - q[2] * q[3])[0];
    return under ? said(under[4]) + (under[5] ? ` “${said(under[5])}”` : "") : undefined;
  } catch { return undefined; }
}

/** Check what the screen sent: real pages of this result, real spots, and words. */
export function readNotes(dir: string, looks: PageLook[] | undefined, raw: unknown): PageNote[] {
  const out: PageNote[] = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, MAX_NOTES) as Array<Record<string, unknown>>) {
    const look = looks?.find((l) => l.page === r?.page && l.picture && l.size);
    const text = String(r?.text ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, 500);
    if (!look || !text) continue;
    const x = Math.round(Number(r.x)), y = Math.round(Number(r.y)), at = r.x !== undefined && r.y !== undefined && x >= 0 && y >= 0 && x <= look.size!.width && y <= look.size!.height;
    const near = at ? thingAt(dir, look.picture!, x, y) : undefined;
    out.push({ page: look.page, picture: look.picture, text, ...(at ? { x, y } : {}), ...(near ? { near } : {}) });
  }
  if (!out.length) throw new Error("Write at least one note first.");
  return out;
}

/** The notes as a hero reads them: the player's own words, and where they point. */
export function notesPrompt(notes: PageNote[] | undefined, dir: string): string[] {
  if (!notes?.length) return [];
  const pictures = [...new Set(notes.map((n) => n.picture).filter((p): p is string => !!p))];
  return ["## Changes the Guild Master asks for",
    "They looked at a picture of the page this quest made and wrote these notes. The words after “They wrote” are the Guild Master's own. Carry on from the work that is already here, change what the notes ask for, and leave the rest as it is.",
    ...notes.map((n, i) => `${i + 1}. ${n.page}${n.x !== undefined ? `, at ${n.x} across and ${n.y} down in the picture${n.near ? `, on ${n.near} (words in “” there come from the page)` : ""}` : ", the whole page"}. They wrote: ${n.text}`),
    ...(pictures.length ? [`The picture${pictures.length > 1 ? "s" : ""}, if you can open pictures: ${pictures.map((p) => join(dir, p)).join(", ")}`] : []), ""];
}

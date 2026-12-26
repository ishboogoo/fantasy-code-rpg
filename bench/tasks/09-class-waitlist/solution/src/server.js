import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { load, save } from "./store.js";

const CLASSES = JSON.parse(readFileSync(new URL("../classes.json", import.meta.url), "utf8"));

async function body(req) {
  let text = "";
  for await (const chunk of req) text += chunk;
  return JSON.parse(text || "{}");
}

const key = (email) => String(email).trim().toLowerCase();

export function createApp({ dataDir = process.env.DATA_DIR ?? "." } = {}) {
  // One change at a time, so two people can't both take the last place.
  let queue = Promise.resolve();
  const oneAtATime = (work) => { const run = queue.then(work); queue = run.catch(() => {}); return run; };
  const standing = (list, cls, email) => {
    const i = list.filter((s) => s.class === cls).findIndex((s) => key(s.email) === key(email));
    return i < 0 ? null : i < CLASSES[cls] ? { status: "confirmed" } : { status: "waiting", position: i - CLASSES[cls] + 1 };
  };
  return createServer(async (req, res) => {
    const reply = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    try {
      const url = new URL(req.url, "http://localhost");
      if (req.method === "POST" && url.pathname === "/signup") {
        const { name, email, class: cls } = await body(req);
        if (!name || !email || !cls) return reply(400, { error: "name, email and class are needed" });
        if (!Object.hasOwn(CLASSES, cls)) return reply(404, { error: "no such class" });
        return reply(200, await oneAtATime(async () => {
          const list = await load(dataDir), already = standing(list, cls, email);
          if (already) return already;
          list.push({ name, email, class: cls, at: new Date().toISOString() });
          await save(dataDir, list);
          return standing(list, cls, email);
        }));
      }
      if (req.method === "POST" && url.pathname === "/cancel") {
        const { email, class: cls } = await body(req);
        const gone = await oneAtATime(async () => {
          const list = await load(dataDir), left = list.filter((s) => !(s.class === cls && key(s.email) === key(email)));
          if (left.length === list.length) return false;
          await save(dataDir, left); return true;
        });
        return gone ? reply(200, { status: "cancelled" }) : reply(404, { error: "not signed up" });
      }
      if (req.method === "GET" && url.pathname === "/list") {
        const cls = url.searchParams.get("class");
        if (!Object.hasOwn(CLASSES, cls ?? "")) return reply(404, { error: "no such class" });
        const names = (await load(dataDir)).filter((s) => s.class === cls).map((s) => s.name);
        return reply(200, { confirmed: names.slice(0, CLASSES[cls]), waiting: names.slice(CLASSES[cls]) });
      }
      reply(404, { error: "not found" });
    } catch (e) { reply(e instanceof SyntaxError ? 400 : 500, { error: "that didn't work" }); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(Number(process.env.PORT ?? 3000), () => console.log("Sign-ups are open."));
}

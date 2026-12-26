import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { load, save } from "./store.js";

async function body(req) {
  let text = "";
  for await (const chunk of req) text += chunk;
  return JSON.parse(text || "{}");
}

export function createApp({ dataDir = process.env.DATA_DIR ?? "." } = {}) {
  return createServer(async (req, res) => {
    const reply = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    const url = new URL(req.url, "http://localhost");
    if (req.method === "POST" && url.pathname === "/signup") {
      const { name, email, class: cls } = await body(req);
      if (!name || !email || !cls) return reply(400, { error: "name, email and class are needed" });
      const signups = await load(dataDir);
      signups.push({ name, email, class: cls, at: new Date().toISOString() });
      await save(dataDir, signups);
      return reply(200, { status: "ok" });
    }
    if (req.method === "GET" && url.pathname === "/list") {
      const signups = await load(dataDir);
      return reply(200, signups.filter((s) => s.class === url.searchParams.get("class")).map((s) => s.name));
    }
    reply(404, { error: "not found" });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(Number(process.env.PORT ?? 3000), () => console.log("Sign-ups are open."));
}

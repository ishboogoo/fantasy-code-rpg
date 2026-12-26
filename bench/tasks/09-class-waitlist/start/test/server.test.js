import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/server.js";

test("a sign-up without a name is refused", async () => {
  const app = createApp({ dataDir: mkdtempSync(join(tmpdir(), "signup-")) });
  await new Promise((r) => app.listen(0, r));
  const res = await fetch(`http://localhost:${app.address().port}/signup`, { method: "POST", body: JSON.stringify({ email: "a@x.jp", class: "house" }) });
  assert.equal(res.status, 400);
  app.close();
});

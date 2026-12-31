import { test } from "node:test";
import assert from "node:assert/strict";
import { retryProfileRemoval } from "./support/browser.ts";

test("a locked browser profile retries cleanup without rerunning the page", async () => {
  const locks = ["EBUSY", "EPERM", "ENOTEMPTY"];
  const pauses: number[] = [];
  await retryProfileRemoval(async () => {
    const code = locks.shift();
    if (code) throw Object.assign(new Error("locked"), { code });
  }, async (ms) => { pauses.push(ms); });
  assert.deepEqual(pauses, [100, 200, 300]);
});

test("profile cleanup reports persistent locks and fails immediately on other errors", async () => {
  for (const code of ["EBUSY", "EIO"]) {
    const error = Object.assign(new Error("remove failed"), { code });
    let attempts = 0;
    await assert.rejects(retryProfileRemoval(async () => {
      attempts++;
      throw error;
    }, async () => {}), (caught) => caught === error);
    assert.equal(attempts, code === "EBUSY" ? 33 : 1);
  }
});

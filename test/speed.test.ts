import { test } from "node:test";
import assert from "node:assert/strict";
import { worse } from "../scripts/speed.ts";

test("the speed check flags clear steps back and lets everyday wobble pass", () => {
  assert.equal(worse("start_ms", 330, 380), false, "a busy machine");
  assert.equal(worse("start_ms", 330, 600), true);
  assert.equal(worse("state_ms", 5, 20), false, "four times as slow, and still too quick to notice");
  assert.equal(worse("state_ms", 5, 170), true);
  assert.equal(worse("download_kb", 4000, 4100), false);
  assert.equal(worse("download_kb", 4000, 4600), true);
  assert.equal(worse("download_kb", 4000, 2000), false, "smaller is never a step back");
  assert.equal(worse("page_memory_mb", 10, 60), true);
});

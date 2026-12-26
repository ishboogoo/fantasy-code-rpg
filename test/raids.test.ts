import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import {
  decodeInvite, emptyBook, exportBountyMarkdown, findRaid, importInvite, inviteCode, joinRaid,
  leaderboard, loadRaids, parseBountyMarkdown, parsePitchMarkdown, pitchIn, postBounty,
  raidsFile, saveRaids, shortCode,
} from "../src/raids.ts";

function dir(): string {
  const d = mkdtempSync(join(tmpdir(), "sp-raid-"));
  new Store(d).init();
  return d;
}

test("posting a Boss Bounty defaults to an epic dragon at stage 2 and writes raids.json", () => {
  const d = dir();
  const book = emptyBook();
  const raid = postBounty(book, { title: "Checkout fails", hp: 6, bounty: "30 G + changelog credit", repo: "acme/shop", creator: "Aria", description: "Cart, tax, spinner." });
  assert.equal(raid.kind, "dragon");
  assert.equal(raid.stage, 2);
  assert.equal(raid.hp, 6);
  assert.equal(raid.maxHp, 6);
  assert.equal(raid.status, "open");
  assert.match(inviteCode(raid), /^FCRPG-RAID-/);
  assert.equal(shortCode(raid), "FCRPG-RAID-" + raid.id.toUpperCase());
  saveRaids(d, book);
  const loaded = loadRaids(d);
  assert.equal(loaded.raids.length, 1);
  assert.equal(loaded.raids[0].title, "Checkout fails");
  assert.match(readFileSync(raidsFile(d), "utf8"), /Checkout fails/);
});

test("Raid Invite Codes round-trip the boss, HP and every pitch-in", () => {
  const book = emptyBook();
  const raid = postBounty(book, { title: "Login crash", hp: 4, bounty: "10 G", creator: "Aria" });
  pitchIn(book, raid.id, { by: "Rook", job: "thief", note: "Added a failing test", damage: 1, pr: "https://github.com/acme/shop/pull/3" });
  const code = inviteCode(raid);
  const decoded = decodeInvite(code);
  assert.equal(decoded.id, raid.id);
  assert.equal(decoded.title, "Login crash");
  assert.equal(decoded.hp, 3);
  assert.equal(decoded.pitches.length, 1);
  assert.equal(decoded.pitches[0].by, "Rook");
  assert.equal(decoded.pitches[0].pr, "https://github.com/acme/shop/pull/3");
});

test("joining by invite imports onto another board; a short code finds a local raid", () => {
  const posted = emptyBook();
  const raid = postBounty(posted, { title: "Docs gap", hp: 3, bounty: "glory", creator: "Mira" });
  const other = emptyBook();
  const joined = joinRaid(other, inviteCode(raid));
  assert.equal(joined.title, "Docs gap");
  assert.equal(other.raids.length, 1);
  const local = joinRaid(posted, shortCode(raid));
  assert.equal(local.id, raid.id);
  assert.equal(findRaid(posted, raid.id)?.title, "Docs gap");
});

test("a Pitch-In Strike lowers Boss HP, logs the contributor, and ranks the leaderboard", () => {
  const book = emptyBook();
  const raid = postBounty(book, { title: "Tax rounding", hp: 5, bounty: "20 G", creator: "Aria" });
  pitchIn(book, raid.id, { by: "Rook", job: "thief", note: "Repro", damage: 2 });
  pitchIn(book, raid.id, { by: "Cass", job: "cleric", note: "Review", damage: 1, pr: "https://github.com/acme/shop/pull/9" });
  pitchIn(book, raid.id, { by: "Rook", job: "thief", note: "Fix", damage: 1 });
  assert.equal(raid.hp, 1);
  assert.equal(raid.pitches.length, 3);
  const board = leaderboard(raid);
  assert.equal(board[0].by, "Rook");
  assert.equal(board[0].damage, 3);
  assert.equal(board[1].by, "Cass");
  assert.equal(board[1].prs[0], "https://github.com/acme/shop/pull/9");
  assert.ok(board[0].share > board[1].share);
});

test("Boss HP reaching 0 marks the raid defeated and refuses further strikes", () => {
  const book = emptyBook();
  const raid = postBounty(book, { title: "Final boss", hp: 2, bounty: "50 G", creator: "Aria" });
  pitchIn(book, raid.id, { by: "Rook", note: "half", damage: 1 });
  const last = pitchIn(book, raid.id, { by: "Mira", job: "mage", note: "finisher", damage: 5 });
  assert.equal(last.pitch.damage, 1, "damage cannot exceed remaining HP");
  assert.equal(raid.hp, 0);
  assert.equal(raid.status, "defeated");
  assert.ok(raid.defeatedAt);
  assert.throws(() => pitchIn(book, raid.id, { by: "Cass", note: "late" }), /already defeated/);
});

test("GitHub markdown exports a fcrpg-bounty block and parses pitches from comments", () => {
  const book = emptyBook();
  const raid = postBounty(book, { title: "Spinner hang", hp: 4, bounty: "15 G", repo: "acme/shop", creator: "Aria", description: "Checkout spinner never stops." });
  const md = exportBountyMarkdown(raid);
  assert.match(md, /```fcrpg-bounty/);
  assert.match(md, /```fcrpg-pitch/);
  const parsed = parseBountyMarkdown(md);
  assert.ok(parsed);
  assert.equal(parsed!.title, "Spinner hang");
  assert.equal(parsed!.maxHp, 4);
  const pitch = parsePitchMarkdown("I can take this.\n\n```fcrpg-pitch\n{\"by\":\"Rook\",\"job\":\"thief\",\"note\":\"timeout patch\",\"damage\":2,\"pr\":\"https://github.com/acme/shop/pull/4\"}\n```\n");
  assert.equal(pitch?.by, "Rook");
  assert.equal(pitch?.damage, 2);
});

test("merged overkill still splits the leaderboard by credited damage", () => {
  const a = emptyBook();
  const raid = postBounty(a, { title: "Twin finish", hp: 3, bounty: "10 G", creator: "Aria" });
  pitchIn(a, raid.id, { by: "Rook", note: "solo clear", damage: 3 });
  const b = emptyBook();
  const copy = postBounty(b, { title: "Twin finish", hp: 3, bounty: "10 G", creator: "Aria" });
  copy.id = raid.id;
  pitchIn(b, copy.id, { by: "Cass", note: "also cleared", damage: 3 });
  const merged = importInvite(a, inviteCode(copy));
  assert.equal(merged.hp, 0);
  const board = leaderboard(merged);
  assert.equal(board.length, 2);
  assert.equal(board[0].share, 0.5);
  assert.equal(board[1].share, 0.5);
});

test("importing the same invite twice merges new pitches instead of cloning the boss", () => {
  const a = emptyBook();
  const raid = postBounty(a, { title: "Shared hydra", hp: 4, bounty: "25 G", creator: "Aria" });
  pitchIn(a, raid.id, { by: "Rook", note: "first hit", damage: 1 });
  const b = emptyBook();
  importInvite(b, inviteCode(raid));
  pitchIn(a, raid.id, { by: "Cass", note: "second hit", damage: 1 });
  const merged = importInvite(b, inviteCode(raid));
  assert.equal(b.raids.length, 1);
  assert.equal(merged.pitches.length, 2);
  assert.equal(merged.hp, 2);
});

test("the play server lists, posts, imports and accepts pitch-in strikes", async () => {
  const d = dir();
  const server = await startPlay(d, 0);
  try {
    const token = new URL(server.url).searchParams.get("t")!;
    const base = server.url.split("?")[0];
    const headers = { "x-fcrpg-token": token, "content-type": "application/json" };
    assert.equal((await fetch(`${base}api/raids`)).status, 403);
    const empty = await (await fetch(`${base}api/raids`, { headers })).json() as { raids: unknown[] };
    assert.equal(empty.raids.length, 0);
    const posted = await (await fetch(`${base}api/raids`, { method: "POST", headers, body: JSON.stringify({ title: "API boss", hp: 3, bounty: "9 G", creator: "Aria" }) })).json() as { raid: { id: string; invite: string; hp: number } };
    assert.equal(posted.raid.hp, 3);
    const other = dir();
    const server2 = await startPlay(other, 0);
    try {
      const token2 = new URL(server2.url).searchParams.get("t")!;
      const base2 = server2.url.split("?")[0];
      const headers2 = { "x-fcrpg-token": token2, "content-type": "application/json" };
      const imported = await (await fetch(`${base2}api/raids/import`, { method: "POST", headers: headers2, body: JSON.stringify({ code: posted.raid.invite }) })).json() as { raid: { id: string; title: string } };
      assert.equal(imported.raid.title, "API boss");
      const struck = await (await fetch(`${base2}api/raids/${imported.raid.id}/pitch`, { method: "POST", headers: headers2, body: JSON.stringify({ by: "Rook", note: "patched it", damage: 3, job: "thief" }) })).json() as { raid: { hp: number; status: string; board: Array<{ by: string }> } };
      assert.equal(struck.raid.hp, 0);
      assert.equal(struck.raid.status, "defeated");
      assert.equal(struck.raid.board[0].by, "Rook");
    } finally { server2.close(); }
  } finally { server.close(); }
});

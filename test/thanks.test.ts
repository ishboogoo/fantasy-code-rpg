import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPlay } from "../src/play.ts";
import { helpersHall, parseShelf, refreshShelf, shelfOnline, type SharedSpell } from "../src/shelf.ts";
import { findSpell, openSpell, parseSpell, spellHash, writeSpell } from "../src/spells.ts";
import { Store } from "../src/store.ts";
import { draftLetter, letterId, letterProblems, MAX_WORDS, NOBODY, parseThanks, takeOutLink, type Thanks } from "../src/thanks.ts";
import type { BattleReport } from "../src/types.ts";

const fresh = (): string => mkdtempSync(join(tmpdir(), "fcrpg-thanks-"));
const REF = "feather-step-kenji@1";
const letter = (more: Partial<Thanks> = {}, from = 8): Thanks => { const ref = more.for?.ref ?? REF; return { id: letterId(from, ref), kind: "spell", from: { name: "Mika", by: from }, to: { name: "Kenji", by: 7 }, for: { title: "Feather Step Alpha", ref }, words: "It kept my page simple.", at: "2027-02-03", ...more }; };
const kenji = () => { const b = findSpell(fresh(), "feather-step"); return parseSpell(writeSpell({ id: "k", key: "feather-step-kenji", title: b.title, plain: "p", changes: "For pages", author: "Kenji", licence: b.licence, parent: { key: b.key, version: b.version }, root: b.key, version: "1", body: "Change one line, then look." })); };
async function online(spell: Partial<SharedSpell>, thanks: unknown[] = []): Promise<void> {
  const s = kenji(), file = { fcrpg: "shelf/1", spells: [{ key: s.key, family: "feather-step", letter: 1, text: writeSpell(s), by: 7, hall: true, at: "2027-01-01", ...spell }], thanks };
  shelfOnline(false); shelfOnline(true);
  await refreshShelf((async () => new Response(JSON.stringify(file))) as unknown as typeof fetch);
}

test("a letter is read only when it is whole, about something real, and not to yourself", () => {
  assert.deepEqual(parseThanks(letter()), letter());
  const city = letter({ kind: "city", for: { title: "Fixed the bridge", ref: "mika/tiny-town#12" } });
  assert.deepEqual(parseThanks(city), city, "a city visit uses the same letter");
  for (const bad of [null, 7, {}, letter({ kind: "medal" as never }), letter({ to: { name: "Mika", by: 8 } }), letter({ to: { name: "", by: 7 } }), letter({ from: { name: "Mika", by: 0 } }), letter({ id: "0000000000000000" }), letter({ for: { title: "x", ref: "../../etc" } }), letter({ for: { title: "", ref: REF } })]) assert.equal(parseThanks(bad), undefined, JSON.stringify(bad));
  const odd = parseThanks(letter({ words: `Nice\n\u202Eand\u200B ${"x".repeat(400)}`, from: { name: "", by: 8 }, at: "soon" }))!;
  assert.deepEqual([odd.words.length, odd.from.name, odd.at], [MAX_WORDS, NOBODY, ""]);
  assert.ok(odd.words.startsWith("Nice and x"), "one line, with nothing hidden in it");
  const shelf = parseShelf(JSON.stringify({ fcrpg: "shelf/1", spells: [], thanks: [letter(), letter({ words: "again" }), "junk", letter({}, 9)] }));
  assert.equal(shelf.thanks!.length, 2, "one person thanks once for one thing");
  assert.equal("thanks" in parseShelf('{"fcrpg":"shelf/1","spells":[]}'), false);
});

test("the letter shown is the letter on the form, and private things are caught first", () => {
  const d = draftLetter({ kind: "spell", ref: REF, title: "Feather Step Alpha", to: "Kenji", name: "  ", words: " It kept\nmy page simple. " }), q = new URL(d.url).searchParams;
  assert.deepEqual([d.name, d.words, q.get("words"), q.get("ref"), q.has("name"), q.get("template")], [NOBODY, "It kept my page simple.", "It kept my page simple.", REF, false, "thanks.yml"]);
  assert.equal(new URL(d.url).origin + new URL(d.url).pathname, "https://github.com/ishboogoo/fantasy-code-rpg/issues/new");
  assert.deepEqual(letterProblems("Thank you, it saved my evening.", "Mika", ["secret-shop"]), []);
  assert.deepEqual(letterProblems("See https://example.com", "Mika"), ["web"]);
  for (const w of ["It fixed Secret-Shop.", "It fixed /Users/mika/x.", "Write to mika@example.com"]) assert.deepEqual(letterProblems(w, "", ["secret-shop"]), ["private"], w);
  assert.equal(new URL(takeOutLink(letter())).searchParams.get("letter"), letter().id);
});

test("a letter is offered once, only after a kept victory, and only to somebody who agreed to be named", async () => {
  process.env.FCRPG_CONFIG = fresh();
  process.env.FCRPG_SHARING = "open";
  const dir = fresh(), store = new Store(dir); store.init();
  await online({});
  const s = findSpell(store.root, "shared-feather-step-kenji"); openSpell(store.root, s.id, spellHash(s));
  const srv = await startPlay(dir, 0), url = new URL(srv.url), headers = { "x-fcrpg-token": url.searchParams.get("t")!, "content-type": "application/json" };
  const cmd = async (body: object) => await (await fetch(`${url.origin}/api/cmd`, { method: "POST", headers, body: JSON.stringify(body) })).json() as Record<string, any>;
  const offer = async () => (await (await fetch(`${url.origin}/api/state`, { headers })).json() as { spells: Array<{ id: string; thanks: { to: string; mark?: string } | null }> }).spells.find((x) => x.id === s.id)?.thanks;
  const fight = (review: string, outcome = "victory"): void => { const w = store.load(); w.battles = [{ id: "b", enemyId: "q", at: "2027-01-02", review, party: [], xpAwarded: {}, promotions: [], curses: [], verdict: { outcome, notes: "", judgedBy: [] }, spells: { aria: [{ key: s.key, version: s.version, text: "x" }] } } as unknown as BattleReport]; store.save(w); };
  try {
    assert.equal(await offer(), null, "nothing was won with it yet");
    for (const [review, outcome] of [["pending", "victory"], ["undone", "victory"], ["kept", "retreat"]]) { fight(review, outcome); assert.equal(await offer(), null, `${review} ${outcome}`); }
    assert.equal((await cmd({ cmd: "thankYou", spell: s.id })).ok, false);
    fight("kept");
    await online({ hall: undefined }); assert.equal(await offer(), null, "its author didn't ask to be thanked by name");
    await online({ hidden: true }); await online({});
    assert.equal((await offer())!.to, "Kenji");
    const r = await cmd({ cmd: "thankYou", spell: s.id, name: "Mika", words: "It kept my page simple." });
    assert.deepEqual([r.letter.to, r.letter.name, r.letter.title, r.problems], ["Kenji", "Mika", "Feather Step Alpha", []]);
    assert.equal((await offer())!.mark, undefined, "looking at it isn't writing it");
    await cmd({ cmd: "thanksOffered", spell: s.id }); assert.equal((await offer())!.mark, "offered");
    await cmd({ cmd: "thanksWritten", spell: s.id }); assert.equal((await offer())!.mark, "written");
    await cmd({ cmd: "thanksOffered", spell: s.id }); assert.equal((await offer())!.mark, "written");
    await online({}, [letter({ at: "2027-02-01" }), letter({}, 9)]);
    assert.deepEqual((await cmd({ cmd: "helpers" })).letters.map((x: { at: string }) => x.at), ["2027-02-03", "2027-02-01"], "newest first");
    assert.equal(JSON.stringify((await cmd({ cmd: "helpers" })).letters).includes('"by"'), false, "account numbers stay out of sight");
    shelfOnline(false); assert.deepEqual(helpersHall(), []);
    delete process.env.FCRPG_SHARING;
    await assert.doesNotReject(offer);
    assert.equal((await cmd({ cmd: "thankYou", spell: s.id })).ok, false);
    assert.deepEqual((await cmd({ cmd: "helpers" })).letters, []);
  } finally { delete process.env.FCRPG_SHARING; srv.close(); }
});

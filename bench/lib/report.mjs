// Turns results.json into one page a person can read.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { verdict } from "./verdict.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const sum = (l, f) => l.reduce((t, x) => t + f(x), 0);
const big = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export function pairUp(book) {
  const keys = [...new Set(book.runs.map((r) => `${r.task}|${r.turn}`))].sort();
  return keys.map((k) => { const [task, turn] = k.split("|"); const get = (side) => book.runs.find((r) => r.task === task && String(r.turn) === turn && r.side === side);
    return { task, turn, title: (get("alone") ?? get("game") ?? get("trained")).title, alone: get("alone"), game: get("game"), trained: get("trained"), lessons: get("lessons"), review: book.reviews.find((r) => r.task === task && String(r.turn) === turn) }; });
}

export function writeReport(book, dir) {
  const rows = pairUp(book), v = verdict(rows), both = rows.filter((r) => r.alone && r.game);
  const A = both.map((r) => r.alone), G = both.map((r) => r.game), T = rows.map((r) => r.trained).filter(Boolean);
  const L = rows.filter((r) => r.lessons && r.game);
  const cell = (r) => r ? `<td class="${r.worked ? "yes" : "no"}">${r.worked ? "Worked" : "Didn't work"}<small>edge ${r.edge.passed}/${r.edge.of} · ${r.minutes} min · ${big(r.tokens.total)} tokens · ${r.steps} step(s)${r.timedOut ? " · out of time" : ""}</small></td>` : "<td>not run</td>";
  const totals = (name, l) => l.length ? `<tr><th>${name}</th><td>${l.filter((r) => r.worked).length} of ${l.length}</td><td>${sum(l, (r) => r.edge.passed)} of ${sum(l, (r) => r.edge.of)}</td><td>${sum(l, (r) => r.minutes).toFixed(0)} min</td><td>${big(sum(l, (r) => r.tokens.total))} (${big(sum(l, (r) => r.tokens.fresh + r.tokens.output))} new)</td><td>${sum(l, (r) => r.claudeRuns)}</td><td>${sum(l, (r) => r.steps)}</td></tr>` : "";
  const said = G.filter((r) => r.claimed), falseWin = said.filter((r) => r.claimed === "victory" && !r.worked).length, falseLoss = said.filter((r) => r.claimed !== "victory" && r.worked).length;
  const likes = (s) => rows.filter((r) => r.review?.prefers === s).length, mixed = [...new Set(book.runs.flatMap((r) => r.models))];
  const html = `<!doctype html><meta charset="utf-8"><title>Fantasy Code RPG against Claude Code alone</title><meta name="viewport" content="width=device-width">
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;color:#1d2433}h1{font-size:1.6rem}table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{border:1px solid #cfd6e4;padding:.5rem .6rem;text-align:left;vertical-align:top}small{display:block;color:#566}.yes{background:#e7f6ea}.no{background:#fbe9e7}.v{font-size:1.25rem;border-left:4px solid #3949ab;padding-left:1rem}</style>
<h1>Does the game beat Claude Code alone?</h1><p class="v"><strong>${esc(v.name)}.</strong> ${esc(v.score)}</p>
<p>${v.enough ? `The split is ${v.onlyGame} to ${v.onlyAlone}, too lopsided to be chance (p = ${v.p}).` : `Tasks only the game got right: ${v.onlyGame}. Tasks only Claude Code alone got right: ${v.onlyAlone}. That is too few to call a winner (p = ${v.p}).`}</p>
<table><tr><th></th><th>Worked</th><th>Edge checks</th><th>Time</th><th>Tokens</th><th>Claude runs</th><th>Steps from a person</th></tr>${totals("Claude Code alone", A)}${totals("The game", G)}${totals("The game, trained heroes", T)}</table>
<p>The game judged its own results ${said.length} time(s): ${falseWin} false win(s), ${falseLoss} false loss(es). Blind AI review preferred the game ${likes("game")} time(s), Claude Code alone ${likes("alone")}, and tied ${likes("tie")}.</p>
<table><tr><th>Task</th><th>Claude Code alone</th><th>The game</th>${T.length ? "<th>Trained heroes</th>" : ""}</tr>${rows.map((r) => `<tr><td>${esc(r.title)}${Number(r.turn) > 1 ? ` (try ${r.turn})` : ""}</td>${cell(r.alone)}${cell(r.game)}${T.length ? cell(r.trained) : ""}</tr>`).join("")}</table>
${L.length ? `<h2>Do the guild's lessons help?</h2><p>The same ${L.length} task(s) in the same project, with no lessons and with the lessons earlier tasks left behind. This never counts toward the verdict, and it is too small to prove anything but a very large effect.</p><table><tr><th></th><th>Worked</th><th>Edge checks</th><th>Time</th><th>Tokens</th><th>Claude runs</th><th>Steps from a person</th></tr>${totals("No lessons", L.map((r) => r.game))}${totals("With lessons", L.map((r) => r.lessons))}</table>` : ""}
<h2>What went wrong</h2><ul>${book.runs.filter((r) => !r.worked).map((r) => `<li><strong>${esc(r.title)}, ${r.side === "alone" ? "Claude Code alone" : r.side === "game" ? "the game" : r.side === "lessons" ? "the game with lessons" : "trained heroes"}:</strong> ${esc([...r.core.failed.map((n) => n.replace("core: ", "failed: ")), ...(r.loaded ? [] : ["the result couldn't be loaded"]), ...(r.brokeOldTests.length ? [`broke ${r.brokeOldTests.length} old test(s)`] : [])].join("; "))}${r.note ? `<small>${esc(r.note)}</small>` : ""}</li>`).join("") || "<li>Nothing.</li>"}</ul>
<p><small>Model ${esc(book.setup.model)}${mixed.length > 1 ? ` (logs show ${esc(mixed.join(", "))})` : ""} · Claude Code ${esc(book.setup.claude)} · game version ${esc(book.setup.game.slice(0, 7))} · ${esc(book.setup.minutes)} minutes a task · rules in SCORING.md</small></p>`;
  writeFileSync(join(dir, "report.html"), html);
  return v;
}

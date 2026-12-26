import assert from "node:assert/strict";
import { read, referee } from "../referee.mjs";

// A light reading of the page: enough for one small form, and no browser needed.
const page = () => read("index.html").replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? m[1] ?? m[2] ?? m[3] : undefined; };
const words = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const input = (html, name) => (html.match(/<input\b[^>]*>/gi) ?? []).find((t) => attr(t, "name") === name && attr(t, "type") !== "hidden");

await referee({
  labels: () => {
    const html = page(), labels = [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)];
    for (const name of ["name", "email"]) {
      const box = input(html, name);
      assert.ok(box, `The ${name} box is there.`);
      const id = attr(box, "id");
      assert.ok(labels.some(([tag, inside]) => words(inside) && ((id && attr(tag.slice(0, tag.indexOf(">") + 1), "for") === id) || inside.includes(box))), `The ${name} box has a label connected to it.`);
    }
  },
  button: () => {
    const html = page();
    const buttons = [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)].filter(([tag]) => { const head = tag.slice(0, tag.indexOf(">") + 1); return !/\sdisabled\b/i.test(head) && attr(head, "tabindex") !== "-1" && (attr(head, "type") ?? "submit").toLowerCase() === "submit"; });
    const submits = (html.match(/<input\b[^>]*>/gi) ?? []).filter((t) => /^submit$/i.test(attr(t, "type") ?? "") && !/\sdisabled\b/i.test(t));
    assert.ok(buttons.some(([, inside]) => /\bjoin\b/i.test(words(inside))) || submits.some((t) => /\bjoin\b/i.test(attr(t, "value") ?? "")), "Join is a real button that sends the form.");
  },
  phone: () => {
    const html = page();
    const meta = (html.match(/<meta\b[^>]*>/gi) ?? []).find((t) => /^viewport$/i.test(attr(t, "name") ?? ""));
    assert.match(attr(meta ?? "", "content") ?? "", /width\s*=\s*device-width/i, "The page has a viewport setting for phones.");
    // Rules inside @media (min-width: …) are for bigger screens, so they don't count.
    const css = html.replace(/@media[^{]*min-width[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, "");
    for (const [, prop, n] of css.matchAll(/(?<![\w-])(min-width|width)\s*[:=]\s*["']?(\d+)(?:px)?(?=\s*["';}])/gi)) {
      assert.ok(Number(n) <= 360, `A ${prop} of ${n} pixels is wider than a phone.`);
    }
  },
  kept: () => {
    const html = page();
    assert.match(words(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? ""), /join the guild/i, "The heading says Join the guild.");
    assert.ok(input(html, "name") && input(html, "email"), "Both boxes are still there.");
  },
});

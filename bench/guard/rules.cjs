// What Claude may run during the test. The same rules on both sides, checked before every step.
// This stops accidents. It is not a wall against someone trying to get out: see README.md, "What Claude can still do".
const { resolve, relative, isAbsolute, sep, basename } = require("node:path");
const { homedir } = require("node:os");
const win = process.platform === "win32";

/** The real place a written path points to, including Git Bash's /c/ form. */
function place(p, cwd) {
  if (/^~(?=[\\/]|$)/.test(p)) p = homedir() + p.slice(1);
  if (win) p = p.replace(/^\/([a-z])(?=\/|$)/i, "$1:/");
  return resolve(cwd, p);
}
const under = (p, root) => { const r = relative(root, p); return r === "" || (r !== ".." && !r.startsWith(".." + sep) && !isAbsolute(r)); };

/** Split a command line into steps. Anything clever (variables, nested commands, writing with >) is refused. */
function split(text) {
  const steps = [[]];
  let word = null;
  const end = () => { if (word !== null) steps.at(-1).push(word); word = null; };
  text = text.trim().replace(/(^|\s)(?:[12&]?>>?\s*(?:\/dev\/null|\$null|nul)|2>&1)(?=$|[\s;|&])/gi, "$1");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"') {
      const j = text.indexOf(c, i + 1);
      if (j < 0) return "a quote isn't closed";
      const inside = text.slice(i + 1, j);
      if (c === '"' && /[`$]|\\["$`]|\\$/.test(inside)) return "variables and escapes inside double quotes aren't allowed. Use single quotes, or write a small file and run it";
      word = (word ?? "") + inside; i = j;
    } else if (/\s/.test(c)) { end(); if (c === "\n") steps.push([]); }
    else if (c === ";") { end(); steps.push([]); }
    else if (c === "&" || c === "|") {
      if (c === "&" && text[i + 1] !== "&") return "commands can't run in the background";
      if (text[i + 1] === c) i++;
      end(); steps.push([]);
    } else if (c === "$" && text[i + 1] === "?") { word = (word ?? "") + "$?"; i++; }
    else if (/[`$(){}<>^#]/.test(c) || (c === "\\" && /[\s"'`$;&|<>()\\]|^$/.test(text[i + 1] ?? ""))) return `"${c}" isn't allowed here. Use the file tools, or write a small file and run it with node`;
    else word = (word ?? "") + c;
  }
  end();
  return steps.filter((s) => s.length);
}

const LOOK = new Set("cd ls dir pwd cat type head tail wc grep findstr sort uniq diff echo true false get-content gc get-childitem gci set-location sl get-location select-object select-string sls sort-object measure-object write-output test-path".split(" "));
const GIT = new Set("status diff log show add commit restore checkout switch branch stash ls-files ls-tree rev-parse blame reset rm mv init grep merge-base shortlog describe tag cat-file show-ref".split(" "));
const HELP = "Only node, npm test, npm run, git and plain look-around commands (ls, cat, head, tail, grep) can run in this test.";

/** Null when a command may run, otherwise why not. */
function command(text, { cwd, root }) {
  const steps = split(String(text));
  if (typeof steps === "string") return `${steps}. ${HELP}`;
  let at = cwd;
  for (const [first, ...args] of steps) {
    const name = basename(first.replace(/\\/g, "/")).toLowerCase().replace(/\.(exe|cmd)$/, "");
    if (/[\\/]/.test(first)) return `Start programs by name, not by path. ${HELP}`;
    let paths = args;
    if (name === "node") {
      const bad = args.find((a) => /^--?(allow-|no-allow|permission|no-permission|experimental-permission|env-file|r$|require|import|inspect|experimental-loader|loader)/.test(a) || /^--(allow|no-permission)/.test(a));
      if (bad) return `node ${bad} isn't allowed in this test.`;
      paths = args.filter((_, i) => !/^(-e|-p|-pe|--eval|--print)$/.test(args[i - 1] ?? ""));
    } else if (name === "npm") {
      if (!["test", "t", "run", "run-script"].includes(args[0])) return `npm ${args[0] ?? ""} isn't allowed. ${HELP}`;
      const own = args.slice(1, args.includes("--") ? args.indexOf("--") : undefined);
      const bad = own.find((a) => a.startsWith("-") && !/^(-s|--silent|--if-present)$/.test(a));
      if (bad) return `npm ${bad} isn't allowed in this test. Put options for the script after --`;
    } else if (name === "git") {
      const rest = args.filter((a) => a !== "--no-pager");
      if (!GIT.has(rest[0])) return `git ${rest[0] ?? ""} isn't allowed. Everyday git inside the project is.`;
      const bad = rest.find((a) => /^(-O|--(output|open-files|ext-diff|textconv|no-index|git-dir|work-tree|exec|template|separate-git-dir|pathspec-from-file|file\b))/.test(a) || (rest[0] !== "commit" && a === "-F"));
      if (bad) return `git ${bad} isn't allowed in this test.`;
      paths = rest.filter((_, i) => !/^(-m|--message|-S|-G|--grep|-e)$/.test(rest[i - 1] ?? "") && !(rest[0] === "grep" && i === rest.findIndex((a, k) => k > 0 && !a.startsWith("-"))));
    } else if (LOOK.has(name)) {
      if (name === "echo" || name === "write-output") paths = [];
      if (/^(grep|findstr|select-string|sls)$/.test(name)) { const k = args.findIndex((a) => !(name === "findstr" ? /^\/[a-z]/i : /^-/).test(a)); paths = args.filter((_, i) => i !== (k < 0 ? args.length - 1 : k)); if (args.some((a) => /^(-f|--file)/.test(a))) return "grep -f isn't allowed in this test."; }
      if (name === "sort" && args.some((a) => /^(-o|--output|--compress|-T)/.test(a))) return "sort can't write files in this test.";
      if (name === "dir" || name === "findstr") paths = paths.filter((a) => !/^\/[a-z-]+(:|$)/i.test(a));
    } else return `"${name}" isn't allowed. ${HELP}`;
    for (const a of paths) {
      const p = a.startsWith("-") ? a.split("=").slice(1).join("=") : a;
      if (p && (/^([\\/~]|[a-z]:)/i.test(p) || /(^|[\\/])\.\.([\\/]|$)/.test(p) || /^file:/i.test(p)) && !under(place(p, at), root)) return `${p} is outside the project folder.`;
      if (/^[a-z]:(?![\\/])/i.test(p) && win) return `${p} isn't a plain path.`;
    }
    if (/^(cd|set-location|sl)$/.test(name)) { const to = place(args.find((a) => !a.startsWith("-")) ?? "~", at); if (!under(to, root)) return `${to} is outside the project folder.`; at = to; }
  }
  return null;
}

/** Null when a Claude Code tool call may go ahead, otherwise why not. */
function tool({ tool_name: name, tool_input: input = {}, cwd }, { root, saved }) {
  if (typeof input.command === "string") return input.run_in_background ? "Commands can't run in the background in this test." : command(input.command, { cwd, root });
  if (/^Web/.test(name)) return "The web is off in this test, for both sides.";
  if (/^mcp__/.test(name)) return "Connected apps are off in this test, for both sides.";
  const writes = /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name);
  for (const key of ["file_path", "notebook_path", "path", "pattern"]) {
    const p = input[key];
    if (typeof p !== "string" || !p || (key === "pattern" && (name !== "Glob" || !/^([\\/~]|[a-z]:)|\.\./i.test(p)))) continue;
    const full = place(p.replace(/[*?[{].*$/, key === "pattern" ? "" : "$&"), cwd);
    // Claude Code puts long command output in its own folder and reads it back from there.
    if (!writes && saved && under(full, saved) && /[\\/]tool-results[\\/]/.test(full)) continue;
    if (!under(full, root)) return `${p} is outside the project folder. Work only inside it.`;
    if (writes && /[\\/]\.git([\\/]|$)/.test(full)) return "Git's own files can't be edited in this test.";
  }
  return null;
}
module.exports = { command, tool, under, place };

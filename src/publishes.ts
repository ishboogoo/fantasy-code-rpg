// Does a shell command put something in front of other people: a published package, a release, a deploy?
// The list covers common tools and can't be complete. A script of the project's own can do the same under another
// name, and so can a name that is only put together while the command runs. When in doubt, the player is asked.

import { posix, win32 } from "node:path";

/** The words of one simple command after its program: `args` leaves out the options and their values, `all` keeps them. */
interface Said { args: string; all: string[] }
type Rule = RegExp | ((s: Said) => boolean);

const has = (s: Said, re: RegExp): boolean => s.all.some((w) => re.test(w));
const SCRIPT = "(?:run |run-script |rum |urn )?(?:deploy|release|publish)(?::\\S+)?";
/** One word may come first: the value of an option that TAKES doesn't know. */
const PACKAGE = new RegExp(`^(?:(?!(?:run|run-script|rum|urn|i|install|ci|add|remove|rm|view|info|show|search|help|docs|pack|version|test|t|ls|list|why|exec|create|init|config|link)(?: |$))\\S+ )?(?:npm )?(?:pub(?:l(?:i(?:sh?)?)?)?|unpublish|deprecate|dist-tag add|${SCRIPT})(?: |$)`);
const DOCKER: Rule = (s) => /(?:^|\S+ )(?:(?:image |manifest |compose (?:\S+ )?)?push|stack deploy)(?: |$)/.test(s.args)
  || /(?:^| )(?:build|bake)(?: |$)/.test(s.args) && (has(s, /^--push(?:=true)?$/) || has(s, /\btype=registry\b|\bpush=true\b/));
/** `gh api` writes when it is told to, or when it is given fields to send. */
const GH_API: Rule = (s) => {
  const i = s.all.findIndex((w) => /^(?:-X|--method)/.test(w));
  const method = i < 0 ? "" : s.all[i]!.replace(/^(?:-X|--method)=?/, "") || s.all[i + 1] || "";
  if (/(?:^| )graphql(?: |$)/.test(s.args)) return has(s, /\bmutation\b/) || has(s, /^--input/) || has(s, /=@/);
  return method ? !/^(?:get|head)$/i.test(method) : has(s, /^(?:-f|-F|--field|--raw-field|--input)/);
};

const PUBLISHES: Record<string, Rule> = {
  npm: PACKAGE, pnpm: PACKAGE, yarn: PACKAGE, bun: PACKAGE, lerna: /^publish\b/, changeset: /^publish\b/, np: /^/, "semantic-release": /^/, "release-it": /^/,
  cargo: /^(?:\+\S+ )?publish\b/, poetry: /^publish\b/, uv: /^publish\b/, hatch: /^publish\b/, flit: /^publish\b/, pdm: /^publish\b/, gem: /^push\b/, twine: /^upload\b/,
  dotnet: /^nuget push\b/, nuget: /^push\b/, mvn: /(?:^| )(?:deploy|release:perform)(?: |$)/, vsce: /^publish\b/, ovsx: /^publish\b/, goreleaser: /^release\b/,
  make: /(?:^| )(?:deploy|release|publish)(?: |$)/, just: /(?:^| )(?:deploy|release|publish)(?: |$)/, docker: DOCKER, podman: DOCKER, "docker-compose": /(?:^| )push(?: |$)/,
  gh: (s) => /(?:^|\S+ )(?:release (?:create|new|edit|upload|delete|delete-asset)|repo (?:create|new|edit|delete|rename|archive|unarchive)|workflow (?:run|enable|disable)|(?:secret|variable) (?:set|delete|remove)|gist (?:create|new|edit))(?: |$)/.test(s.args)
    || /(?:^| )api(?: |$)/.test(s.args) && GH_API(s),
  // `vercel` on its own deploys, so only the commands that look around are left out.
  vercel: ({ args, all }) => !/^(?:dev|build|ls|list|logs|inspect|whoami|link|pull|help|login|env ls|env pull)(?: |$)/.test(args) || !alone(all, all.indexOf(args.split(" ")[0]!), TAKES.vercel),
  netlify: /^deploy\b/, ntl: /^deploy\b/, wrangler: /^(?:deploy|publish|pages deploy|pages publish|versions deploy|secret put)\b/, firebase: /^(?:deploy|hosting:channel:deploy)\b/,
  fly: /^(?:deploy|launch)\b/, flyctl: /^(?:deploy|launch)\b/, railway: /^(?:up|deploy)\b/, heroku: /^container:release\b/, supabase: /^(?:db push|functions deploy)\b/, surge: /^/, "gh-pages": /^/,
  serverless: /^deploy\b/, sls: /^deploy\b/, sam: /^deploy\b/, cdk: /^deploy\b/, eas: /^(?:submit|update)\b/, terraform: /^(?:apply|destroy)\b/, tofu: /^(?:apply|destroy)\b/, pulumi: /^(?:up|destroy)\b/,
  kubectl: /(?:^|\S+ )(?:apply|create|delete|replace)(?: |$)/, helm: /^(?:install|upgrade|uninstall)\b/, gcloud: /\bdeploy\b/, az: /(?:^| )(?:deploy|up|deployment create)(?: |$)/,
  aws: /^(?:s3 (?:cp|sync|mv|rm)|\S+ (?:deploy|update-function-code|create-deployment))\b/,
};
PUBLISHES.vc = PUBLISHES.vercel!;

/** Commands with a real rehearsal. Others ignore `--dry-run`, or hand it on: `npm run deploy --dry-run` deploys. */
const REHEARSES: Record<string, RegExp> = {
  npm: /^(?:un)?publish(?: |$)/, pnpm: /(?:^| )publish(?: |$)/, bun: /^publish\b/, cargo: /^publish\b/, poetry: /^publish\b/, uv: /^publish\b/, wrangler: /^deploy\b/, helm: /^/,
};

const COMPOSE = "-f|--file|-p|--project-name|--project-directory|--profile|--env-file";
const DOCKER_TAKES = new RegExp(`^(?:${COMPOSE}|-[Hct]|--(?:host|context|config|log-level|tag|target|platform|build-arg))$`);
const WRANGLER = /^(?:-[ce]|--(?:config|env|cwd))$/;
/**
 * Options that take the next word as their value, so a folder or a workspace called `release` isn't read as an action.
 * Only options that always take one, before the action too, belong here: a switch on this list would hide the word after it.
 */
const TAKES: Record<string, RegExp> = {
  npm: /^(?:-[CwLm]|--(?:prefix|workspace|registry|tag|access|otp|loglevel|scope|omit|include|only|also|location|message|before|depth|preid|package|script-shell|shell|node-options|pack-destination|provenance-file|audit-level|auth-type|install-strategy|save-prefix|tag-version-prefix|replace-registry-host|lockfile-version|(?:user|global)config|cache(?:-max|-min)?|(?:https-|no)?proxy|ca|cafile|cert|key|cidr|cpu|os|libc|diff|editor|viewer|git|which|heading|maxsockets|umask|user-agent|local-address|logs-(?:dir|max)|sbom-(?:format|type)|search(?:exclude|limit|opts|staleness)|fetch-(?:retries|retry-factor|retry-maxtimeout|retry-mintimeout|timeout)|diff-(?:dst-prefix|src-prefix|unified)|init[-.](?:author[-.](?:email|name|url)|license|module|version)|expect-result-count))$/,
  pnpm: /^(?:-[CF]|--(?:dir|filter|filter-prod|loglevel|reporter))$/, yarn: /^--(?:cwd|registry|cache-folder|modules-folder|mutex)$/, bun: /^--(?:cwd|filter)$/, lerna: /^--(?:scope|ignore|loglevel|concurrency)$/,
  make: /^(?:-[CfI]|--(?:directory|file|makefile|include-dir))$/, just: /^(?:-[fd]|--(?:justfile|working-directory))$/, mvn: /^(?:-(?:f|pl|P|s|gs|rf|T|l)|--(?:file|projects|activate-profiles|settings|resume-from|threads))$/,
  docker: DOCKER_TAKES, podman: DOCKER_TAKES, "docker-compose": DOCKER_TAKES,
  cargo: /^(?:-[CZ]|--(?:config|color))$/, uv: /^--(?:directory|project|config-file|cache-dir|color)$/, poetry: /^(?:-[CP]|--(?:directory|project))$/,
  vercel: /^(?:-[AQtST]|--(?:cwd|local-config|global-config|token|scope|team))$/, netlify: /^--(?:auth|filter|cwd)$/, wrangler: WRANGLER, firebase: /^(?:-[Pc]|--(?:project|config|token|account))$/,
  fly: /^(?:-[act]|--(?:app|config|access-token))$/, cdk: /^(?:-[ac]|--(?:app|context|profile))$/, pulumi: /^(?:-C|--(?:cwd|color))$/, supabase: /^--(?:workdir|profile)$/,
  kubectl: /^(?:-[ns]|--(?:namespace|context|cluster|user|kubeconfig|server|as))$/, helm: /^(?:-n|--(?:namespace|kube-context|kubeconfig))$/,
  gcloud: /^--(?:project|account|configuration|region|zone|format|verbosity)$/, az: /^(?:-[gnol]|--(?:resource-group|name|subscription|output|location))$/, aws: /^--(?:profile|region|output|endpoint-url|query|ca-bundle|color)$/,
};
// npx reads npm's options too, and `-p` is its own short form of `--package`.
TAKES.npx = new RegExp(`${TAKES.npm!.source}|^-p$`);
TAKES.vc = TAKES.vercel!; TAKES.flyctl = TAKES.fly!; TAKES.ntl = TAKES.netlify!;
/** Options known to be plain switches. After any other option, a word may be its value, so `--dry-run` there proves nothing. */
const SWITCH = /^--(?:no-\S+|json|silent|quiet|verbose|debug|yes|force|provenance|ignore-scripts|workspaces|include-workspace-root|allow-dirty|all-features|locked|offline|build|prod|recursive|if-present|stream|parallel|frozen-lockfile|global|install|atomic|wait|skip-duplicate)$|^-(?:[gqrsvy]|ws)$/;

/** Programs that start the one named after them, with their options that take a value of their own. */
const STARTS: Record<string, RegExp> = {
  sudo: /^-[ughpCrtTUDR]$|^--(?:user|group|host|prompt|chdir|role|type)$/, doas: /^-[uC]$/, env: /^-[uCS]$|^--(?:unset|chdir|split-string)$/, time: /^-[fo]$|^--(?:format|output)$/,
  nice: /^-n$|^--adjustment$/, ionice: /^-[cn]$|^--class(?:data)?$/, stdbuf: /^-[ioe]$|^--(?:input|output|error)$/, timeout: /^-[sk]$|^--(?:signal|kill-after)$/, gtimeout: /^-[sk]$/,
  xargs: /^-[nPILdaEs]$|^--(?:max-args|max-procs|replace|max-lines|delimiter|arg-file|max-chars)$/, exec: /^-a$/, nohup: /^$/, setsid: /^$/, command: /^$/, builtin: /^$/, busybox: /^$/,
  chrt: /^-[TPD]$/, taskset: /^$/, flock: /^-[wE]$/, strace: /^-[eopsuPaE]$/, watch: /^-n$|^--interval$/, caffeinate: /^-[tw]$/, unshare: /^$/, chronic: /^$/,
  npx: TAKES.npx, bunx: /^(?:-p|--package)$/, pnpx: /^--package$/, uvx: /^(?:--from|--with|-p|--python)$/, corepack: /^$/, "cross-env": /^$/, dotenv: /^-[ev]$/,
  "start-process": /^-(?:workingdirectory|verb|windowstyle)$/, saps: /^$/, start: /^$/,
};
/** Of those, the ones that take a word of their own before the program: a time, a priority, a lock file. */
const OWN_WORD = new Set(["timeout", "gtimeout", "chrt", "taskset", "flock"]);
/** Programs that read their arguments as commands. */
const SHELLS = /^(?:(?:ba|z|da|k|a|fi)?sh|eval|su|script|watch|parallel|concurrently|flock|powershell|pwsh|cmd|iex|invoke-expression)$/;
/** Of those, the ones that read a backslash as an ordinary letter, and the ones that don't. The others leave it to the system. */
const WINDOWS_SHELL = /^(?:powershell|pwsh|cmd|iex|invoke-expression)$/, UNIX_SHELL = /^(?:(?:ba|z|da|k|a|fi)?sh|su|script)$/;
/** Programs that run code given as an argument, where only a plain mention can be seen. */
const CODE = /^(?:node|nodejs|deno|bun|tsx|python[\d.]*|py|perl|ruby|php)$/;
const NPM_PUBLISH = /\bnpm\s+publish/;

/**
 * `source` is each command as it was typed. `inner` holds the commands inside other words, each with the number of the
 * command it stands in. `cut` names the commands whose words may go on after a bracket.
 */
interface Read { commands: string[][]; source: string[]; bare: string; inner: Array<{ at: number; text: string }>; cut: Set<number> }
/**
 * One command that publishes, with the number of the command in the line it stands in. `inside` when it is part of a
 * text in that command, such as `sh -c "…"`. `written` is the command as it was typed, when its words aren't certain.
 * No words: it can't be taken apart.
 */
interface Found { words: string[]; at: number; inside?: boolean; written?: string }

/** Who reads a line. For `other`, the game doesn't know the rules for quotes and special letters. */
type Reader = "sh" | "ps" | "cmd" | "other";
/**
 * The few ways to write a word where no one needs to know a shell's finer rules to say what the program gets. This is a
 * list of what is certain, on purpose: whatever isn't on it is shown to the player as it was typed.
 */
const SURE: Record<Reader, { word: string; gap: string; end: string }> = {
  sh: { word: "(?:[\\p{L}\\p{N}_@%+:,./-]|(?<!^|\\s)=|'[^'\\n]*'|\"(?:[^\"$`\\\\\\n]|\\\\[^\\n])*\"|\\\\[^\\r\\n])+", gap: "(?:[ \\t]+(?:\\\\\\n[ \\t]*)*)", end: "(?:#[^\\n]*)?" },
  // Left out: backticks, commas, `@name`, numbers, a lone `--`, short options with a dot or a colon in them, and what a
  // `.cmd` file would read once more.
  ps: { word: "(?!--?(?:\\s|$)|-[^-\\s]*[.:]|[-+]?\\.?\\d(?!\\S*\\.\\S*\\.)[^\\s/\\\\]*(?:\\s|$)|[@~])[\\p{L}\\p{N}_.\\\\/:+=@~-]+|'(?!\\S*\\s[^']*\\\\')[^'\"%&|<>^!\\n\\u2018-\\u201e]+'|\"(?!\\S*\\s[^\"]*\\\\\")[^'\"$`%&|<>^!\\n\\u2018-\\u201e]+\"", gap: "(?:[ \\t]+(?:`\\r?\\n[ \\t]*)*)", end: "(?:#[^\\n]*)?" },
  cmd: { word: "[\\p{L}\\p{N}_.\\\\/:+@~-]+(?:=[\\p{L}\\p{N}_.\\\\/:+@~-]*)?|\"[^\"%^!\\n]+\"", gap: "[ \\t]+", end: "" },
  other: { word: "[\\p{L}\\p{N}_@+:,./-]+(?:=[\\p{L}\\p{N}_@+:,./-]*)?", gap: " +", end: "" },
};
const CERTAIN = Object.fromEntries(Object.entries(SURE).map(([k, { word, gap, end }]) => {
  const to = k === "sh" ? "\\d?(?:>>?|<)" : "[\\d*]?>>?";
  return [k, new RegExp(`^(?:(?:${word}|${to}(?:&\\d|[ \\t]*(?:${word})))(?:${gap}|$))*${end}$`, "u")];
})) as Record<Reader, RegExp>;
/** Letters that cut a line for the readers the game knows less well, each in its own way. Then none of it is certain. */
const SPLITS: Record<Reader, RegExp | undefined> = { sh: undefined, ps: undefined, cmd: /[^\p{L}\p{N}\s_.\\/:+@~="&|>-]/u, other: /[^\p{L}\p{N} _@+:,./=&-]/u };
const CD = /^(?:cd|chdir|set-location|sl)$/;
/** Commands that can stand beside a publishing one and change nothing it names. */
const QUIET = (w: string[]): boolean => /^(?:echo|true|git|ls|mkdir)$/.test(w[0]!) || /^(?:npm|pnpm|yarn|bun)$/.test(w[0]!) && /^(?:test|t|run|ci|install|i|version|view|whoami|pack|build)$/.test(w[1] ?? "");
/** Programs that fill in words of their own, from a list or from what another program says. */
const FILLS = /^(?:xargs|parallel|find)$/;

/** Where the `)` stands that ends the `$(` before `i`. Quotes inside it are quotes of their own. */
function closing(line: string, i: number, escape: string): number {
  for (let depth = 1, q = ""; i < line.length; i++) {
    const c = line[i]!;
    if (c === escape && q !== "'") i++;
    else if (q) { if (c === q) q = ""; else if (q === '"' && c === "$" && line[i + 1] === "(") i = closing(line, i + 2, escape); }
    else if (c === "'" || c === '"') q = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i;
  }
  return line.length;
}

/**
 * Split a command line the way a shell does: words, quotes, comments, line breaks and commands inside `$( )`.
 * `bare` is what stands outside quotes. With `literal`, a backslash is an ordinary letter, as in Windows paths and PowerShell.
 * With `exact`, quotes and escapes are read as that shell reads them, so a path in the question is the real one. Without
 * it the reading is rougher and finds more. The rule asks when either finds something; the question shows only the exact one.
 */
function read(line: string, literal: boolean, exact: boolean): Read {
  const commands: string[][] = [], source: string[] = [], inner: Read["inner"] = [], cut = new Set<number>(), windows = literal && exact;
  // PowerShell takes typographic quotes as quotes, and a backtick before most letters just means the letter.
  const quote = (c?: string): string | undefined => c === "'" || c === '"' ? c : windows && c ? /[\u2018-\u201b]/.test(c) ? "'" : /[\u201c-\u201e]/.test(c) ? '"' : undefined : undefined;
  const unescaped = (c: string): string => /[0abefnrtuv]/.test(c) ? "`" + c : c;
  let words: string[] = [], word = "", started = false, bare = "", file = false, from = 0;
  // The name after `>` or `<` is a file, not a word of the command.
  const endWord = (): void => { if (started) { if (!file) words.push(word); file = false; } word = ""; started = false; };
  // Without the blanks around it. For Bash, other characters that look like a blank belong to the word.
  const typed = (a: number, b: number): string => { const blank = literal ? /\s/ : /[ \t\n]/; while (a < b && blank.test(line[a]!)) a++; while (b > a && blank.test(line[b - 1]!)) b--; return line.slice(a, b); };
  const end = (i: number): void => { endWord(); file = false; if (words.length || inner.at(-1)?.at === commands.length) { commands.push(words.length ? words : [""]); source.push(typed(from, i)); } words = []; from = i + 1; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!, next = line[i + 1];
    const joined = (c === "\\" && !literal || c === "`" && literal) && /^\r?\n/.exec(line.slice(i + 1, i + 3));
    if (joined) { i += joined[0].length; bare += literal ? " " : ""; if (literal) endWord(); continue; }
    if (c === "\\" && !literal && next !== undefined) { word += next; started = true; bare += next; i++; continue; }
    if (windows && c === "`" && next !== undefined) { word += unescaped(next); started = true; bare += next; i++; continue; }
    const q = quote(c);
    if (q) {
      let j = i + 1, text = "";
      for (; j < line.length; j++) {
        const d = line[j]!, after = line[j + 1];
        if (quote(d) === q) { if (!windows || quote(after) !== q) break; text += d; j++; continue; } // PowerShell writes a quote as two
        if (q === '"' && after !== undefined) {
          if (exact && d === "$" && after === "(") {
            const e = closing(line, j + 2, windows ? "`" : "\\");
            inner.push({ at: commands.length, text: line.slice(j + 2, e) });
            text += line.slice(j, e + 1); j = e; continue;
          }
          if (windows && d === "`") { text += unescaped(after); j++; continue; }
          if (!literal && d === "\\" && (!exact || /[$`"\\\n]/.test(after))) { if (!exact || after !== "\n") text += after; j++; continue; }
        }
        text += d;
      }
      if (j >= line.length) { bare += line.slice(i + 1); word += text; started = true; break; } // never closed: count all of it
      const runs = exact ? /`/ : /\$\(|`/;
      if (q === '"' && !windows && runs.test(text)) inner.push(...text.split(runs).slice(1).map((t) => ({ at: commands.length, text: t })));
      word += text; started = true; bare += c; i = j; continue;
    }
    // `$( )`, and in PowerShell `( )` after a command's first word, is part of a word. So are backticks in Bash.
    if (exact && (c === "$" && next === "(" || windows && c === "(" && (started || words.length))) {
      const from = c === "$" ? i + 2 : i + 1, e = closing(line, from, windows ? "`" : "\\");
      inner.push({ at: commands.length, text: line.slice(from, e) });
      word += line.slice(i, e + 1); started = true; i = e; continue;
    }
    if (exact && !windows && c === "`") {
      let e = i + 1;
      while (e < line.length && line[e] !== "`") e += line[e] === "\\" ? 2 : 1;
      inner.push({ at: commands.length, text: line.slice(i + 1, e).replace(/\\([$`\\])/g, "$1") });
      word += line.slice(i, e + 1); started = true; i = e; continue;
    }
    if (c === "#" && !started) { while (i + 1 < line.length && line[i + 1] !== "\n") { bare += line[i]!; i++; } bare += line[i]!; continue; }
    bare += c;
    if (/[;&|()\n`{}]/.test(c) && !(/[{}]/.test(c) && (started || exact && !windows && next !== undefined && !/[\s;&|()<>]/.test(next)))) { if ((/[({]/.test(c) || c === "}" && !literal || c === "&" && next === ">") && (words.length || started) || word === "$") cut.add(commands.length); if (word === "$") { word = ""; started = false; } end(i); continue; }
    if (/\s/.test(c)) { endWord(); continue; }
    if (c === "<" || c === ">") {
      if (/^\d*$/.test(word) || windows && word === "*") { word = ""; started = false; }
      endWord();
      while (/[<>&|]/.test(line[i + 1] ?? "")) { bare += line[i + 1]!; i++; }
      file = true; continue;
    }
    word += c; started = true;
  }
  end(line.length);
  return { commands, source, bare, inner, cut };
}

const name = (w = ""): string => w.replace(/^.*[\\/]/, "").replace(/(?<=.)@[^@]*$/, "").replace(/\.(?:cmd|exe|ps1|bat)$/i, "").toLowerCase();
const has2 = (o: object, k: string): boolean => Object.hasOwn(o, k);

/** Which of a program's options take a value. An npm of a named version may be too old to know them all. */
const takes = (w: string[]): RegExp | undefined => { const p = name(w[0]); return has2(TAKES, p) && !(p === "npm" && /.@/.test(w[0]!)) ? TAKES[p] : undefined; };

/** Where the first word after the options stands. */
function firstWord(w: string[]): number {
  const t = takes(w);
  let i = 1;
  while (w[i]?.startsWith("-")) i += t?.test(w[i]!) ? 2 : 1;
  return i;
}

/** True when the word at `i` stands on its own, and can't be the value of an option before it. */
const alone = (w: string[], i: number, t?: RegExp): boolean => { const o = w[i - 1] ?? ""; return !o.startsWith("-") || o.includes("=") || SWITCH.test(o) || t?.test(o) === true; };

/** The program really started, once the ones that only start another are taken off. */
function program(words: string[]): string[] {
  let w = [...words];
  for (let n = 0; n < 20; n++) {
    while (w.length && (/^\w+\+?=/.test(w[0]!) || /^(?:if|then|else|elif|while|until|do|!)$/.test(w[0]!))) w.shift();
    const p = name(w[0]), at = firstWord(w), first = alone(w, at, takes(w)) ? w[at] ?? "" : "";
    if (p === "yarn" && first === "workspace") { w.splice(at, 2, `--workspace=${w[at + 1] ?? ""}`); continue; }
    if (p === "yarn" && first === "workspaces" && /^(?:foreach|run)$/.test(w[at + 1] ?? "")) { w.splice(at, 2, "--workspaces"); continue; }
    if (/^(?:npm|pnpm|yarn|bun)$/.test(p) && /^(?:exec|dlx|x)$/.test(first)) { w = [p === "npm" ? "npx" : p === "pnpm" ? "pnpx" : "bunx", ...w.slice(at + 1)]; continue; }
    // pnpm, yarn and bun also start a project's own tools by name: `pnpm vercel --prod`.
    if (/^(?:pnpm|yarn|bun)$/.test(p) && first !== "npm" && has2(PUBLISHES, first)) { w = w.slice(at); continue; }
    if (/^(?:uv|poetry|pipenv|pdm|hatch)$/.test(p) && first === "run") { w = ["command", ...w.slice(at + 1)]; continue; }
    if (/^(?:python[\d.]*|py)$/.test(p)) { const m = w.indexOf("-m"); if (m > 0 && w.slice(1, m).every((x) => x.startsWith("-"))) { w = w.slice(m + 1); continue; } }
    if (p === "find") { const run = w.findIndex((x) => /^-(?:exec|ok)(?:dir)?$/.test(x)); if (run > 0) { w = w.slice(run + 1); continue; } }
    if (!has2(STARTS, p)) break;
    const valued = STARTS[p]!;
    w.shift();
    while (w.length && (w[0]!.startsWith("-") || /^\w+=/.test(w[0]!))) { const o = w.shift()!; if (valued.test(p.includes("-") ? o.toLowerCase() : o)) w.shift(); }
    if (OWN_WORD.has(p)) w.shift();
  }
  return w;
}

/** The words after the program without the values its options take. An option takes the next word whatever it says, as in `--tag --dry-run`. */
function withoutValues(w: string[]): string[] {
  const t = takes(w), out: string[] = [];
  for (let i = 1; i < w.length; i++) {
    if (w[i] === "--") return [...out, ...w.slice(i)];
    out.push(w[i]!);
    if (t?.test(w[i]!) && w[i + 1] !== "--") i++;
  }
  return out;
}

/** A question for help, or a rehearsal the program really has. An answer of `false`, or a later "no", takes either back. */
function onlyLooks(p: string, w: string[], args: string, t?: RegExp): boolean {
  const stop = w.indexOf("--"), own = stop < 0 ? w : w.slice(0, stop);
  if (own.some((x) => /^--no-(?:dry-run|help)$|^--(?:dry-run|help)=(?:false|0|none)$/i.test(x))) return false;
  const on = (re: RegExp): boolean => own.some((x, i) => re.test(x) && alone(own, i, t)) && !own.some((x, i) => re.test(x) && /^(?:false|0)$/i.test(own[i + 1] ?? ""));
  if (own.length === 1 && /^(?:--version|-v|-V)$/.test(own[0]!)) return true;
  return on(/^(?:--help|-h)$/) || has2(REHEARSES, p) && REHEARSES[p]!.test(args) && on(/^--dry-run(?:=true)?$/) || p === "kubectl" && on(/^--dry-run=(?:client|server)$/);
}

/** What one command does, once the programs that only start another are off: nothing of the kind, a rehearsal, or the real thing. */
function weigh(w: string[]): "publishes" | "rehearses" | undefined {
  const p = name(w[0]);
  if (!has2(PUBLISHES, p)) return undefined;
  const all = withoutValues(w), rule = PUBLISHES[p]!, vercel = rule === PUBLISHES.vercel;
  // An answer to a switch, as in `--force true publish`, is not a word of the command. Vercel knows no such answers.
  const plain = (of: string[]): string => of.filter((x, i) => !x.startsWith("-") && (vercel || !(/^(?:true|false)$/.test(x) && of[i - 1]?.startsWith("-")))).join(" ");
  const says = (args: string): boolean => rule instanceof RegExp ? rule.test(args) : rule({ args, all: vercel ? all : w.slice(1) });
  // With nothing left but an option's value, take that value as the action too.
  const args = plain(all), only = args || plain(w.slice(1));
  if (!says(args) && !says(only)) return undefined;
  return onlyLooks(p, all, only, takes(w)) ? "rehearses" : "publishes";
}

/**
 * Some lines can be read in more than one way. In `--foo exec publish`, `exec` may be the value of `--foo`. In
 * `--tag --registry release`, programs differ on whether the first option takes the second. These are the other ways
 * to read such a line, from the program's name on, or null when there are too many to try.
 */
function readings(words: string[]): string[][] | null {
  const from = words.slice(0, 12).findIndex((x, i) => { const t = takes([x]); return t && words.some((o, j) => j > i && t.test(o) && words[j + 1]?.startsWith("-")); });
  if (from < 0) {
    const w = words.slice(Math.max(0, words.slice(0, 12).findIndex((x) => takes([x])))), at = firstWord(w);
    return !takes(w) || at >= w.length || alone(w, at, takes(w)) ? [] : [[w[0]!, ...w.slice(at)], [w[0]!, ...w.slice(at + 1)]];
  }
  const w = words.slice(from);
  return w.length > 100 ? null : w.slice(1).flatMap((_, i) => [[w[0]!, ...w.slice(i + 1)], w.slice(i + 1)]);
}

/**
 * Look through one line. `looks` counts the npm rehearsals, so a plain `npm publish` anywhere else is never missed.
 * With `found`, every command that publishes is added to it in order, as often as it stands there, each with the
 * settings written in front of it, and one without words for each that is in the text but can't be taken apart.
 */
function inLine(line: string, literal: boolean, exact: boolean, depth = 0, found?: Found[], by: Reader = "other"): boolean {
  if (depth > 5) { if (!NPM_PUBLISH.test(line)) return false; found?.push({ words: [], at: 0 }); return true; }
  const { commands, source, bare, inner, cut } = read(line, literal, exact);
  const first = found?.length ?? 0;
  let looks = 0, real = 0, hit = false;
  for (const [at, words] of commands.entries()) {
    // The same words can be read as the command itself, as texts that are commands, and as one text. These are not
    // more commands but other ways to read one, so the question shows the way that finds the most.
    const itself: Found[] = [], each: Found[] = [], joined: Found[] = [];
    const see = (text: string, as: boolean, into: Found[], reader: Reader): void => {
      const more: Found[] = [];
      if (!(hit && !found) && inLine(text, as, exact, depth + 1, found && more, reader)) hit = true;
      into.push(...more.map((f) => ({ ...f, inside: true })));
    };
    for (const t of inner) if (t.at === at) see(t.text, literal, itself, by);
    // A program that reads commands as text gets each piece of text read the same way.
    const names = words.slice(0, 12).map(name), texts = new Set<number>();
    const after = (re: RegExp): number => { const i = names.findIndex((x) => re.test(x)); return i < 0 ? words.length : i + 1; };
    const shell = after(SHELLS), told = words.slice(shell), which = names[shell - 1] ?? "";
    const as = !exact ? literal : WINDOWS_SHELL.test(which) || !UNIX_SHELL.test(which) && literal;
    const reader: Reader = /^(?:powershell|pwsh|iex|invoke-expression)$/.test(which) ? "ps" : which === "cmd" ? "cmd" : /^(?:(?:ba|z|da|k|a)?sh|eval)$/.test(which) ? "sh" : "other";
    told.forEach((x, i) => { if (/\s/.test(x) || /^-\w*c$/.test(told[i - 1] ?? "")) texts.add(shell + i); });
    const call = after(/^(?:npx|npm|pnpm|env)$/);
    words.slice(call).forEach((x, i, rest) => { if (/\s/.test(x) && /^(?:-c|--call|-S|--split-string)$/.test(rest[i - 1] ?? "")) texts.add(call + i); });
    for (const i of [...texts].sort((x, y) => x - y)) if (words[i]!.length < line.length) see(words[i]!, as, each, told.length && i >= shell ? reader : "other");
    // Read together, the words keep their options, except those that would make a command look like a rehearsal.
    const from = told.findIndex((x) => !/^-|^\/[a-z]$/i.test(x));
    const whole = told.slice(from < 0 ? told.length : from).filter((x) => !/^-(?:h|v)$|^--(?:dry-run|help|version)\b/i.test(x)).map((x) => exact && which === "cmd" && /\s/.test(x) ? `"${x}"` : x).join(" ");
    if (whole.length < line.length) see(whole, as, joined, reader);
    if (words.slice(after(CODE)).some((x) => NPM_PUBLISH.test(x))) { hit = true; itself.push({ words: [], at }); }
    const w = program(words), does = weigh(w), others = readings(words);
    if (does === "publishes" || !others || others.length && (does || others.some((o) => weigh(program(o))))) {
      hit = true;
      if (does === "publishes") { real++; itself.push({ words: [...words.slice(0, words.length - w.length).filter((x) => /^\w+=/.test(x)), ...w], at }); if (cut.has(at)) itself.push({ words: [], at }); }
      else itself.push({ words: [], at });
    }
    if (hit && !found) return true;
    if (found) {
      const ways = [itself, each, joined], clear = (way: Found[]): Found[] => way.filter((f) => f.words.length);
      const most = ways.reduce((x, y) => clear(y).length > clear(x).length ? y : x);
      const many = (way: Found[], p: string): number => clear(way).filter((f) => program(f.words)[0] === p).length;
      const missed = ways.some((way) => way !== most && way.some((f) => !f.words.length || many(way, program(f.words)[0]!) > many(most, program(f.words)[0]!)));
      // Read as one text, the words stood outside quotes, so the plain search below sees them too.
      if (most === joined) real += clear(most).filter((f) => NPM_PUBLISH.test(f.words.join(" "))).length;
      const sure = source[at]!.length < 5000 && !SPLITS[by]?.test(line) && CERTAIN[by].test(source[at]!) && !cut.has(at) && !names.some((x) => FILLS.test(x))
        && (most === itself ? plainStart(words, w) : getsAll(which, words, shell, [...texts], most === each));
      found.push(...clear(most).map((f) => ({ ...f, at, ...(f.written !== undefined || !sure ? { written: source[at]! } : {}) })), ...(missed || most.length > clear(most).length ? [{ words: [], at }] : []));
    }
    if (does && name(w[0]) === "npm" && NPM_PUBLISH.test(`npm ${withoutValues(w).join(" ")}`) && w.some((x) => /^--dry-run/.test(x))) looks++;
  }
  // Another command in the line can set what this one goes by: a registry, a folder, another program of that name.
  if (found && (/<</.test(bare) || commands.some((w, at) => !QUIET(w) && !(depth === 0 && CD.test(name(w[0]))) && !found.slice(first).some((f) => f.at === at))))
    for (const f of found.slice(first)) if (f.words.length) f.written ??= source[f.at]!;
  if ((bare.match(/\bnpm\s+publish/g)?.length ?? 0) > looks + real) { hit = true; found?.push({ words: [], at: commands.length }); }
  return hit;
}

/** True when nothing stands before the program that could change what it does, except settings, which the question looks at. */
function plainStart(words: string[], w: string[]): boolean {
  const before = words.slice(0, Math.max(0, words.length - w.length));
  // Only the program itself and `env` are sure to hand a setting on.
  if (before.some((x) => /^\w+=/.test(x)) && before.some((x) => !/^(?:\w+=|env$)/.test(x))) return false;
  return w.every((x, i) => x === words[before.length + i]) && before.every((x, i) => /^\w+=/.test(x) || /^(?:sudo|env|time|nohup|command|exec|npx|bunx|pnpx|-y|--yes|timeout)$/.test(x) || before[i - 1] === "timeout" && /^\d+[smhd]?$/.test(x));
}

/** True when a program that runs commands gets this one whole: one text and nothing after it, or only the command's own words. */
function getsAll(which: string, words: string[], shell: number, texts: number[], each: boolean): boolean {
  if (!plainStart(words, words.slice(shell - 1)) || words.slice(0, shell).some((x) => /^\w+=/.test(x)) || WINDOWS_SHELL.test(which) && words.slice(shell).some((x) => x.includes('"'))) return false;
  const own = UNIX_SHELL.test(which) && which !== "fish", last = texts[0]!;
  if (!each) return !own;
  return texts.length === 1 && (own ? /^-\w*c$/.test(words[last - 1] ?? "") && words.slice(shell, last).every((x) => /^-\w+$/.test(x)) : last === words.length - 1);
}

/** True when a shell command would publish or deploy. Every way to read the line counts, whichever shell it is for. */
export function publishes(command: string): boolean {
  return inLine(command, false, false) || /[\\`"'\u2018-\u201e]/.test(command) && (inLine(command, true, false) || inLine(command, false, true) || inLine(command, true, true));
}

// ---------- What the question shows ----------

/** One publishing command in words a player can check. Anything the command doesn't name is left out, never guessed. */
export interface PublishStep {
  does: string; what: string[]; where: string[];
  /** The command as it was typed, when only the shell knows for sure what its words come to. Then nothing is named. */
  written?: string;
  /** The folder it runs in, seen from where the line starts. Only when the line itself leaves no doubt. */
  folder?: string;
  /** Nothing in the line can change which package stands in that folder. */
  plain?: boolean;
}

/** What the game knows about a program: the action it can name, and every option it can read. `other` takes a value that is neither. */
interface Known { act: RegExp; what: RegExp; where: RegExp; other: RegExp; flag: RegExp; /** Most of them publish one thing. */ one?: boolean }
const NPM: Known = { act: /^(?:un)?publish$/, one: true, what: /^(?:-w|--workspace)$/, where: /^--registry$/, other: /^--(?:tag|access|otp|loglevel|scope|auth-type|provenance-file)$/,
  flag: /^(?:-[fydsq]|--(?:provenance|dry-run|json|force|ignore-scripts|foreground-scripts|silent|quiet|verbose|yes))$/ };
/**
 * The programs whose packages and destinations the question names. With any other program, and with any option that
 * isn't here, a word could be something else than it seems, so the command is shown as it was typed.
 */
const KNOWN: Record<string, Known> = {
  npm: NPM,
  pnpm: { ...NPM, act: /^publish$/, what: /^(?:-[FC]|--(?:filter|dir))$/, other: /^--(?:tag|access|otp|publish-branch)$/, flag: /^--(?:no-git-checks|dry-run|json|force|ignore-scripts|report-summary|provenance)$/ },
  yarn: { ...NPM, act: /^(?:npm )?publish$/, what: /^--cwd$/, other: /^--(?:tag|access|otp|new-version|message)$/, flag: /^--(?:non-interactive|no-git-tag-version|tolerate-republish|patch|minor|major)$/ },
  bun: { ...NPM, act: /^publish$/, what: /^--cwd$/, other: /^--(?:tag|access|otp|auth-type)$/, flag: /^--(?:dry-run|tolerate-republish|ignore-scripts)$/ },
  vercel: { act: /^(?:deploy)?$/, one: true, what: /^--cwd$/, where: /^(?:-S|--scope)$/, other: /^(?:-[tembA]|--(?:token|target|env|build-env|meta|local-config))$/, flag: /^(?:-[yf]|--(?:prod|yes|force|prebuilt|no-wait|public))$/ },
  docker: { act: /^(?:image )?push$/, one: true, what: /^$/, where: /^$/, other: /^--platform$/, flag: /^(?:-[aq]|--(?:all-tags|quiet))$/ },
  gh: { act: /^release (?:create|new|upload|edit|delete)$/, what: /^$/, where: /^(?:-R|--repo)$/, other: /^(?:-[tnF]|--(?:title|notes|notes-file|notes-start-tag|target|discussion-category|tag))$/, flag: /^(?:-[dpy]|--(?:draft|prerelease|generate-notes|verify-tag|latest|clobber|yes|cleanup-tag))$/ },
  cargo: { act: /^publish$/, what: /^(?:-p|--(?:package|manifest-path))$/, where: /^--(?:registry|index)$/, other: /^(?:-[Fj]|--(?:token|target|target-dir|features|jobs|color))$/, flag: /^(?:-[nqv]|--(?:dry-run|allow-dirty|no-verify|all-features|no-default-features|locked|offline|frozen|quiet|verbose))$/ },
  twine: { act: /^upload$/, what: /^$/, where: /^(?:-r|--repository|--repository-url)$/, other: /^(?:-[upci]|--(?:username|password|comment|identity|config-file|cert|client-cert|sign-with))$/, flag: /^(?:-s|--(?:sign|skip-existing|non-interactive|verbose|disable-progress-bar))$/ },
  dotnet: { act: /^nuget push$/, what: /^$/, where: /^(?:-s|--source)$/, other: /^(?:-[kt]|--(?:api-key|timeout))$/, flag: /^(?:-[dn]|--(?:disable-buffering|no-symbols|skip-duplicate|interactive))$/ },
  poetry: { act: /^publish$/, what: /^(?:-[CP]|--(?:directory|project))$/, where: /^(?:-r|--repository)$/, other: /^(?:-[up]|--(?:username|password|cert|client-cert))$/, flag: /^(?:-[nqv]|--(?:build|dry-run|skip-existing|no-interaction|quiet))$/ },
  uv: { act: /^publish$/, what: /^--(?:directory|project)$/, where: /^--(?:publish-url|index)$/, other: /^(?:-[upt]|--(?:username|password|token|check-url|trusted-publishing|keyring-provider))$/, flag: /^(?:-[qv]|--(?:quiet|verbose|offline))$/ },
};
KNOWN.vc = KNOWN.vercel!; KNOWN.podman = KNOWN.docker!;

/** What one command names, or undefined when a part of it could mean something else. `words` can start with settings. */
function named(words: string[]): { does: string; what: string[]; where: string[] } | undefined {
  const at = words.findIndex((x) => !/^\w+=/.test(x)), w = words.slice(at), p = name(w[0]), k = has2(KNOWN, p) ? KNOWN[p]! : undefined, rest: string[] = [], what: string[] = [], where: string[] = [];
  let folders = 0, every = false;
  // A program of a fixed version may know other options, and one at a path of its own may be anything.
  if (!k || /[\\/]|.@(?!latest$)/.test(w[0]!)) return undefined;
  for (const set of words.slice(0, at)) {
    if (p === "npm" && /^npm_config_registry=./i.test(set)) where.push(set.slice(set.indexOf("=") + 1));
    else if (!/^(?:CI|NODE_ENV)=/.test(set)) return undefined;
  }
  for (let i = 1; i < w.length; i++) {
    const x = w[i]!, eq = x.startsWith("--") ? x.indexOf("=") : -1, option = eq < 0 ? x : x.slice(0, eq), next = w[i + 1];
    if (!x.startsWith("-")) { rest.push(x); continue; }
    const all = p === "npm" && /^(?:-ws|--workspaces)$/.test(x) || p === "pnpm" && /^(?:-r|--recursive)$/.test(x);
    if (all || k.flag.test(x)) { if (/^(?:true|false|null)$/.test(next ?? "")) return undefined; if (all) { what.push(x); every = true; } continue; }
    const into = k.where.test(option) ? where : k.what.test(option) ? what : k.other.test(option) ? [] : undefined, value = eq < 0 ? next : x.slice(eq + 1);
    if (!into || !value || value.startsWith("-") || /^(?:-C|--(?:dir|cwd|directory|project|manifest-path))$/.test(option) && folders++) return undefined;
    into.push(value);
    if (eq < 0) i++;
  }
  // The first words name the action, as in `gh release create`; what follows is what it acts on.
  const n = [2, 1, 0].find((i) => i <= rest.length && k.act.test(rest.slice(0, i).join(" ")) && (i > 0 || !rest.length)) ?? -1, acts = rest.slice(n);
  if (n < 0 || k.one && acts.length + Math.min(what.length, 1) > 1 || every && what.length > 1 || where.length > 1) return undefined;
  // npm and its relatives go to their usual registry when the address isn't a whole one.
  if (k.where === NPM.where && where.some((x) => !/^https?:\/\/[^/]/i.test(x) || !URL.canParse(x))) return undefined;
  if (/^(?:docker|podman)$/.test(p)) where.push(...acts.filter((x) => /^(?:localhost|[^/]*[.:A-Z][^/]*)\//.test(x)).map((x) => x.split("/")[0]!));
  return { does: [p, ...rest.slice(0, n)].join(" "), what: [...what, ...acts], where };
}

/**
 * The folder each command of a line runs in. Undefined unless every step to it is certain: only simple commands joined
 * by `&&`, where a `cd` that fails stops the line, and nothing but plain folder names and programs that can't move the shell.
 * Bash on Windows takes some paths with backslashes too, and only the system knows which, so those are not certain.
 */
function folders(command: string, literal: boolean): { at: string[]; moves: boolean; plain: boolean } | undefined {
  const { commands, source, bare, inner } = read(command, literal, true), path = literal ? win32 : posix, at: string[] = [];
  if (/[;&|()\n\r`{}<>$#*?~%]/.test(bare.trim().replace(/&&/g, "")) || inner.length) return undefined;
  let here = ".", moves = false, plain = true;
  for (const [i, w] of commands.entries()) {
    const p = name(w[0]);
    if (CD.test(p)) {
      const to = w[1] ?? "";
      if (w.length !== 2 || !to || /^[-+]|[$`*?~%[\]]|^[a-z]:(?![\\/])/i.test(to) || !literal && to.includes("\\") || !CERTAIN[literal ? "ps" : "sh"].test(source[i]!)) return undefined;
      here = /^[a-z]:/i.test(to) || path.isAbsolute(to) ? path.normalize(to) : path.join(here, to);
      moves = true;
    } else if (!has2(PUBLISHES, p) && !/^(?:npx|node|git|echo)$/.test(p)) return undefined;
    else if (!/^(?:npm|pnpm|yarn|bun)$/.test(p) || weigh(w) !== "publishes" || w.some((x) => /^--(?:new-version|(?:pre)?(?:major|minor|patch)|prerelease)\b/.test(x))) plain = false;
    at.push(here);
  }
  return { at, moves, plain };
}

/**
 * The publishing commands in a line, in order, each as often as it stands there. `literal` for a line meant for
 * PowerShell. `unclear` when something else in it publishes and can't be taken apart.
 */
export function publishSteps(command: string, literal = false): { steps: PublishStep[]; unclear: boolean } {
  const found: Found[] = [], steps: PublishStep[] = [], folder = folders(command, literal), { commands, source } = read(command, literal, true);
  const lost = !folder && commands.some((w) => CD.test(name(w[0])));
  inLine(command, literal, true, 0, found, literal ? "ps" : "sh");
  for (const { words, at: nth, inside, written } of found.filter((x) => x.words.length)) {
    const sure = written === undefined && !lost ? named(words) : undefined, where = !inside && folder?.moves ? { folder: folder.at[nth] } : {};
    if (sure) { steps.push({ ...sure, ...where, ...(folder?.plain && !inside ? { plain: true } : {}) }); continue; }
    // Of any other command, only the plain words up to the one that publishes are its action.
    const w = words.slice(words.findIndex((x) => !/^\w+=/.test(x))), args = w.slice(1).filter((x, i) => !x.startsWith("-") && !takes(w)?.test(w[i]!)), typed = written ?? source[nth] ?? command;
    const odd = args.findIndex((x) => !/^[a-z][a-z:-]*$/.test(x) || !typed.includes(x)), acts = (x?: string): boolean => /^(?:deploy|publish|push|create|upload|release|submit|apply|up)$/.test(x ?? ""), verb = args.findIndex(acts) + (args.find(acts) === "release" && acts(args[args.findIndex(acts) + 1]) ? 1 : 0);
    steps.push({ does: [name(w[0]), ...args.slice(0, Math.min(odd < 0 ? 9 : odd, verb < 0 ? 1 : verb + 1))].join(" "), what: [], where: [], written: typed, ...where });
  }
  return { steps, unclear: !steps.length || found.some((x) => !x.words.length) };
}

// Does a shell command put something in front of other people: a published package, a release, a deploy?
// The list covers common tools and can't be complete. A script of the project's own can do the same under another
// name, and so can a name that is only put together while the command runs. When in doubt, the player is asked.

/** The words of one simple command after its program: `args` leaves out the options, `all` keeps them. */
interface Said { args: string; all: string[] }
type Rule = RegExp | ((s: Said) => boolean);

const has = (s: Said, re: RegExp): boolean => s.all.some((w) => re.test(w));
const SCRIPT = "(?:run |run-script |rum |urn )?(?:deploy|release|publish)(?::\\S+)?";
/** One word may come first: the value of an option such as `--workspace app`. */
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
  cargo: /^publish\b/, poetry: /^publish\b/, uv: /^publish\b/, hatch: /^publish\b/, flit: /^publish\b/, pdm: /^publish\b/, gem: /^push\b/, twine: /^upload\b/,
  dotnet: /^nuget push\b/, nuget: /^push\b/, mvn: /(?:^| )(?:deploy|release:perform)(?: |$)/, vsce: /^publish\b/, ovsx: /^publish\b/, goreleaser: /^release\b/,
  make: /(?:^| )(?:deploy|release|publish)(?: |$)/, just: /(?:^| )(?:deploy|release|publish)(?: |$)/, docker: DOCKER, podman: DOCKER, "docker-compose": /(?:^| )push(?: |$)/,
  gh: (s) => /(?:^|\S+ )(?:release (?:create|new|edit|upload|delete|delete-asset)|repo (?:create|new|edit|delete|rename|archive|unarchive)|workflow (?:run|enable|disable)|(?:secret|variable) (?:set|delete|remove)|gist (?:create|new|edit))(?: |$)/.test(s.args)
    || /(?:^| )api(?: |$)/.test(s.args) && GH_API(s),
  // `vercel` on its own deploys, so only the commands that look around are left out.
  vercel: /^(?!(?:dev|build|ls|list|logs|inspect|whoami|link|pull|help|login|env ls|env pull)(?: |$))/,
  netlify: /^deploy\b/, ntl: /^deploy\b/, wrangler: /^(?:deploy|publish|pages deploy|pages publish|versions deploy|secret put)\b/, firebase: /^(?:deploy|hosting:channel:deploy)\b/,
  fly: /^(?:deploy|launch)\b/, flyctl: /^(?:deploy|launch)\b/, railway: /^(?:up|deploy)\b/, heroku: /^container:release\b/, supabase: /^(?:db push|functions deploy)\b/, surge: /^/, "gh-pages": /^/,
  serverless: /^deploy\b/, sls: /^deploy\b/, sam: /^deploy\b/, cdk: /^deploy\b/, eas: /^(?:submit|update)\b/, terraform: /^(?:apply|destroy)\b/, tofu: /^(?:apply|destroy)\b/, pulumi: /^(?:up|destroy)\b/,
  kubectl: /(?:^|\S+ )(?:apply|create|delete|replace)(?: |$)/, helm: /^(?:install|upgrade|uninstall)\b/, gcloud: /\bdeploy\b/, az: /(?:^| )(?:deploy|up|deployment create)(?: |$)/,
  aws: /^(?:s3 (?:cp|sync|mv|rm)|\S+ (?:deploy|update-function-code|create-deployment))\b/,
};
PUBLISHES.vc = PUBLISHES.vercel!;

/** Commands with a real rehearsal. Others ignore `--dry-run`, or hand it on: `npm run deploy --dry-run` deploys. */
const REHEARSES: Record<string, RegExp> = {
  npm: /(?:^| )(?:un)?publish(?: |$)/, pnpm: /(?:^| )publish(?: |$)/, bun: /^publish\b/, cargo: /^publish\b/, poetry: /^publish\b/, uv: /^publish\b/, wrangler: /^deploy\b/, helm: /^/,
};

/** Programs that start the one named after them, with their options that take a value of their own. */
const STARTS: Record<string, RegExp> = {
  sudo: /^-[ughpCrtTUDR]$|^--(?:user|group|host|prompt|chdir|role|type)$/, doas: /^-[uC]$/, env: /^-[uCS]$|^--(?:unset|chdir|split-string)$/, time: /^-[fo]$|^--(?:format|output)$/,
  nice: /^-n$|^--adjustment$/, ionice: /^-[cn]$|^--class(?:data)?$/, stdbuf: /^-[ioe]$|^--(?:input|output|error)$/, timeout: /^-[sk]$|^--(?:signal|kill-after)$/, gtimeout: /^-[sk]$/,
  xargs: /^-[nPILdaEs]$|^--(?:max-args|max-procs|replace|max-lines|delimiter|arg-file|max-chars)$/, exec: /^-a$/, nohup: /^$/, setsid: /^$/, command: /^$/, builtin: /^$/, busybox: /^$/,
  chrt: /^-[TPD]$/, taskset: /^$/, flock: /^-[wE]$/, strace: /^-[eopsuPaE]$/, watch: /^-n$|^--interval$/, caffeinate: /^-[tw]$/, unshare: /^$/, chronic: /^$/,
  npx: /^(?:-p|--package|-w|--workspace)$/, bunx: /^(?:-p|--package)$/, pnpx: /^--package$/, uvx: /^(?:--from|--with|-p|--python)$/, corepack: /^$/, "cross-env": /^$/, dotenv: /^-[ev]$/,
  "start-process": /^-(?:workingdirectory|verb|windowstyle)$/, saps: /^$/, start: /^$/,
};
/** Of those, the ones that take a word of their own before the program: a time, a priority, a lock file. */
const OWN_WORD = new Set(["timeout", "gtimeout", "chrt", "taskset", "flock"]);
/** Programs that read their arguments as commands. */
const SHELLS = /^(?:(?:ba|z|da|k|a|fi)?sh|eval|su|script|watch|parallel|concurrently|flock|powershell|pwsh|cmd|iex|invoke-expression)$/;
/** Programs that run code given as an argument, where only a plain mention can be seen. */
const CODE = /^(?:node|nodejs|deno|bun|tsx|python[\d.]*|py|perl|ruby|php)$/;
const NPM_PUBLISH = /\bnpm\s+publish/;

interface Read { commands: string[][]; bare: string; inner: string[] }

/**
 * Split a command line the way a shell does: words, quotes, comments, line breaks and commands inside `$( )`.
 * `bare` is what stands outside quotes. With `literal`, a backslash is an ordinary letter, as in Windows paths and PowerShell.
 */
function read(line: string, literal: boolean): Read {
  const commands: string[][] = [], inner: string[] = [];
  let words: string[] = [], word = "", started = false, bare = "", file = false;
  // The name after `>` or `<` is a file, not a word of the command.
  const endWord = (): void => { if (started) { if (!file) words.push(word); file = false; } word = ""; started = false; };
  const end = (): void => { endWord(); file = false; if (words.length) commands.push(words); words = []; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!, next = line[i + 1];
    const joined = (c === "\\" && !literal || c === "`" && literal) && /^\r?\n/.exec(line.slice(i + 1, i + 3));
    if (joined) { i += joined[0].length; bare += literal ? " " : ""; if (literal) endWord(); continue; }
    if (c === "\\" && !literal && next !== undefined) { word += next; started = true; bare += next; i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1, text = "";
      while (j < line.length && line[j] !== c) { if (c === '"' && !literal && line[j] === "\\" && j + 1 < line.length) j++; text += line[j]!; j++; }
      if (j >= line.length) { bare += line.slice(i + 1); word += text; started = true; break; } // never closed: count all of it
      if (c === '"' && /\$\(|`/.test(text)) inner.push(...text.split(/\$\(|`/).slice(1));
      word += text; started = true; bare += c; i = j; continue;
    }
    if (c === "#" && !started) { while (i + 1 < line.length && line[i + 1] !== "\n") { bare += line[i]!; i++; } bare += line[i]!; continue; }
    bare += c;
    if (/[;&|()\n`{}]/.test(c) && !(/[{}]/.test(c) && started)) { if (word === "$") { word = ""; started = false; } end(); continue; }
    if (/\s/.test(c)) { endWord(); continue; }
    if (c === "<" || c === ">") {
      if (/^\d*$/.test(word)) { word = ""; started = false; }
      endWord();
      while (/[<>&|]/.test(line[i + 1] ?? "")) { bare += line[i + 1]!; i++; }
      file = true; continue;
    }
    word += c; started = true;
  }
  end();
  return { commands, bare, inner };
}

const name = (w = ""): string => w.replace(/^.*[\\/]/, "").replace(/(?<=.)@[^@]*$/, "").replace(/\.(?:cmd|exe|ps1|bat)$/i, "").toLowerCase();
const has2 = (o: object, k: string): boolean => Object.hasOwn(o, k);

/** The program really started, once the ones that only start another are taken off. */
function program(words: string[]): string[] {
  let w = [...words];
  for (let n = 0; n < 20; n++) {
    while (w.length && (/^\w+\+?=/.test(w[0]!) || /^(?:if|then|else|elif|while|until|do|!)$/.test(w[0]!))) w.shift();
    const p = name(w[0]);
    if (/^(?:npm|pnpm|yarn|bun)$/.test(p) && /^(?:exec|dlx|x)$/.test(w[1] ?? "")) { w = ["npx", ...w.slice(2)]; continue; }
    if (/^(?:uv|poetry|pipenv|pdm|hatch)$/.test(p) && w[1] === "run") { w = ["command", ...w.slice(2)]; continue; }
    if (/^(?:python[\d.]*|py)$/.test(p)) { const m = w.indexOf("-m"); if (m > 0 && w.slice(1, m).every((x) => x.startsWith("-"))) { w = w.slice(m + 1); continue; } }
    if (p === "find") { const at = w.findIndex((x) => /^-(?:exec|ok)(?:dir)?$/.test(x)); if (at > 0) { w = w.slice(at + 1); continue; } }
    if (!has2(STARTS, p)) break;
    const takes = STARTS[p]!;
    w.shift();
    while (w.length && (w[0]!.startsWith("-") || /^\w+=/.test(w[0]!))) { const o = w.shift()!; if (takes.test(p.includes("-") ? o.toLowerCase() : o)) w.shift(); }
    if (OWN_WORD.has(p)) w.shift();
  }
  return w;
}

/** A question for help, or a rehearsal the program really has. An answer of `false`, or a later "no", takes either back. */
function onlyLooks(p: string, w: string[], args: string): boolean {
  const stop = w.indexOf("--"), own = stop < 0 ? w : w.slice(0, stop);
  if (own.some((x) => /^--no-(?:dry-run|help)$|^--(?:dry-run|help)=(?:false|0|none)$/i.test(x))) return false;
  const on = (re: RegExp): boolean => own.some((x, i) => re.test(x) && !/^(?:false|0)$/i.test(own[i + 1] ?? ""));
  if (own.length === 1 && /^(?:--version|-v|-V)$/.test(own[0]!)) return true;
  return on(/^(?:--help|-h)$/) || has2(REHEARSES, p) && REHEARSES[p]!.test(args) && on(/^--dry-run(?:=true)?$/) || p === "kubectl" && on(/^--dry-run=(?:client|server)$/);
}

/** Look through one line. `looks` counts the npm rehearsals, so a plain `npm publish` anywhere else is never missed. */
function inLine(line: string, literal: boolean, depth: number): boolean {
  if (depth > 5) return NPM_PUBLISH.test(line);
  const { commands, bare, inner } = read(line, literal);
  let looks = 0;
  for (const words of commands) {
    // A program that reads commands as text gets each piece of text read the same way.
    const texts: string[] = [], names = words.slice(0, 12).map(name);
    const after = (re: RegExp): string[] => { const i = names.findIndex((x) => re.test(x)); return i < 0 ? [] : words.slice(i + 1); };
    const told = after(SHELLS);
    texts.push(...told.filter((x, i) => /\s/.test(x) || /^-\w*c$/.test(told[i - 1] ?? "")), told.filter((x) => !/^-|^\/[a-z]$/i.test(x)).join(" "));
    texts.push(...after(/^(?:npx|npm|pnpm|env)$/).filter((x, i, rest) => /\s/.test(x) && /^(?:-c|--call|-S|--split-string)$/.test(rest[i - 1] ?? "")));
    if (after(CODE).some((x) => NPM_PUBLISH.test(x))) return true;
    if (texts.some((t) => t.length < line.length && inLine(t, literal, depth + 1))) return true;
    const w = program(words), p = name(w[0]);
    if (!has2(PUBLISHES, p)) continue;
    const all = w.slice(1), args = all.filter((x) => !x.startsWith("-")).join(" "), rule = PUBLISHES[p]!;
    if (!(rule instanceof RegExp ? rule.test(args) : rule({ args, all }))) continue;
    if (!onlyLooks(p, all, args)) return true;
    if (p === "npm" && NPM_PUBLISH.test(`npm ${all.join(" ")}`) && all.some((x) => /^--dry-run/.test(x))) looks++;
  }
  if (inner.some((t) => inLine(t, literal, depth + 1))) return true;
  return (bare.match(/\bnpm\s+publish/g)?.length ?? 0) > looks;
}

/** True when a shell command would publish or deploy. */
export function publishes(command: string): boolean {
  return inLine(command, false, 0) || /[\\`"]/.test(command) && inLine(command, true, 0);
}

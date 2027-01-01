// Does a shell command put something in front of other people: a published package, a release, a deploy?
// The list covers common tools and can't be complete. A script of the project's own can do the same under another
// name, and so can a name that is only put together while the command runs. When in doubt, the player is asked.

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
 * With `found`, every command that publishes is added to it, each with the settings written in front of it, and an
 * empty one for each that is somewhere in the text but can't be taken apart.
 */
function inLine(line: string, literal: boolean, depth: number, found?: string[][]): boolean {
  if (depth > 5) { if (!NPM_PUBLISH.test(line)) return false; found?.push([]); return true; }
  const { commands, bare, inner } = read(line, literal);
  let looks = 0, real = 0, hit = false;
  for (const words of commands) {
    // A program that reads commands as text gets each piece of text read the same way.
    const texts: string[] = [], names = words.slice(0, 12).map(name);
    const after = (re: RegExp): string[] => { const i = names.findIndex((x) => re.test(x)); return i < 0 ? [] : words.slice(i + 1); };
    const told = after(SHELLS);
    // Read together, the words keep their options, except those that would make a command look like a rehearsal.
    const from = told.findIndex((x) => !/^-|^\/[a-z]$/i.test(x));
    texts.push(...told.filter((x, i) => /\s/.test(x) || /^-\w*c$/.test(told[i - 1] ?? "")), told.slice(from < 0 ? told.length : from).filter((x) => !/^-(?:h|v)$|^--(?:dry-run|help|version)\b/i.test(x)).join(" "));
    texts.push(...after(/^(?:npx|npm|pnpm|env)$/).filter((x, i, rest) => /\s/.test(x) && /^(?:-c|--call|-S|--split-string)$/.test(rest[i - 1] ?? "")));
    if (after(CODE).some((x) => NPM_PUBLISH.test(x))) { hit = true; found?.push([]); }
    for (const t of texts) if (!(hit && !found) && t.length < line.length && inLine(t, literal, depth + 1, found)) hit = true;
    const w = program(words), does = weigh(w), others = readings(words);
    if (does === "publishes" || !others || others.length && (does || others.some((o) => weigh(program(o))))) {
      hit = true;
      if (does === "publishes") { real++; found?.push([...words.slice(0, words.length - w.length).filter((x) => /^\w+=/.test(x)), ...w]); }
      else found?.push([]);
    }
    if (hit && !found) return true;
    if (does && name(w[0]) === "npm" && NPM_PUBLISH.test(`npm ${withoutValues(w).join(" ")}`) && w.some((x) => /^--dry-run/.test(x))) looks++;
  }
  for (const t of inner) if (inLine(t, literal, depth + 1, found)) hit = true;
  if ((bare.match(/\bnpm\s+publish/g)?.length ?? 0) > looks + real) { hit = true; found?.push([]); }
  return hit;
}

/** True when a shell command would publish or deploy. */
export function publishes(command: string): boolean {
  return inLine(command, false, 0) || /[\\`"]/.test(command) && inLine(command, true, 0);
}

// ---------- What the question shows ----------

/** One publishing command in words a player can check. Anything the command doesn't name is left out, never guessed. */
export interface PublishStep { does: string; what: string[]; where: string[] }

const WHAT = /^(?:-[wFCft]|--(?:workspace|filter|filter-prod|package|prefix|dir|cwd|directory|manifest-path|app|filename|file|tag))$/;
const WHERE = /(?:^|[-_:.])registry$|^--(?:repository|repository-url|publish-url|index|index-url|source|host|context|kube-context|namespace|project|profile|region|endpoint-url|scope|team|account|repo|env|environment)$|^-[RHn]$/i;
/** Switches that mean every package. */
const ALL = /^(?:-ws|-r|--workspaces|--recursive)$/;
/** For npm and its relatives `--tag` and `--scope` name neither the package nor the place. */
const NODE = /^(?:npm|pnpm|yarn|bun|lerna)$/;

/** The publishing commands in a line, one by one. `unclear` when something else in it publishes and can't be taken apart. */
export function publishSteps(command: string): { steps: PublishStep[]; unclear: boolean } {
  const found: string[][] = [];
  if (!inLine(command, false, 0, found) && /[\\`"]/.test(command)) inLine(command, true, 0, found);
  const steps = new Map<string, PublishStep>();
  for (const words of found.filter((x) => x.length)) {
    const at = words.findIndex((x) => !/^\w+=/.test(x)), w = words.slice(at), p = name(w[0]), t = takes(w), rest: string[] = [], what: string[] = [], where: string[] = [];
    for (const set of words.slice(0, at)) { const i = set.indexOf("="); if (WHERE.test(set.slice(0, i))) where.push(set.slice(i + 1)); }
    for (let i = 1; i < w.length; i++) {
      const x = w[i]!, eq = x.startsWith("-") ? x.indexOf("=") : -1, option = eq < 0 ? x : x.slice(0, eq);
      if (!x.startsWith("-")) { rest.push(x); continue; }
      if (ALL.test(x)) { what.push(x); continue; }
      const into = NODE.test(p) && /^--(?:tag|scope|project|env)$|^-[ft]$/.test(option) ? undefined : WHERE.test(option) ? where : WHAT.test(option) ? what : undefined;
      if (eq >= 0) into?.push(x.slice(eq + 1)); else if (into || t?.test(x)) { i++; if (w[i] !== undefined) into?.push(w[i]!); }
    }
    // The first words name the action, as in `gh release create`; what follows is what it acts on.
    const action = /^(?:gcloud|az)$/.test(p) ? rest.length : /^(?:gh|dotnet|aws|supabase)$/.test(p) || /^(?:run|run-script|npm|compose|image|buildx|manifest|stack|pages|versions|container:release)$/.test(rest[0] ?? "") ? 2 : 1;
    if (/^(?:docker|podman)$/.test(p) && /push$/.test(rest.slice(0, action).join(" "))) where.push(...rest.slice(action).filter((x) => /^[^/]*[.:][^/]*\//.test(x)).map((x) => x.split("/")[0]!));
    const step = { does: [p, ...rest.slice(0, action)].join(" "), what: [...what, ...rest.slice(action)], where };
    steps.set(JSON.stringify([words]), step);
  }
  return { steps: [...steps.values()], unclear: !steps.size || found.some((x) => !x.length) };
}

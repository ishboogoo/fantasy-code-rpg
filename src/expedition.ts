// A local, reviewable route from pinned material to the quest queue. No
// provider, scouting, command checks or battle launches during planning.
import { automaticRoster } from "./roster.ts";
import { createHash, randomUUID } from "node:crypto";
import { canUse } from "./capabilities.ts";
import { pinnedDraft, proposal, readPlan, withPlan, type Plan } from "./notebook.ts";
import { QUEST_TYPES, classifyByRules } from "./quests.ts";
import { validateQueue } from "./queue.ts";
import { nextId, playLanguage, riskWords } from "./stages.ts";
import type { Store } from "./store.ts";
import { scaleEnemy } from "./threat.ts";
import type { Enemy, JobLine, QuestType, World } from "./types.ts";

type Input = Record<string, unknown>;
interface Step {
  title: string;
  goal: string;
  review: string;
  type: QuestType;
  lead: string;
  after: number[];
  pins: number[];
}

const invalid = "Give each quest a title, a goal and a review checkpoint. Use only current pins and earlier quests.";
const stale = "This quest proposal changed or expired. Review the plan again.";
const unavailable = "Choose an available specialist for this work or assign one later.";
const duplicate = "These pins already have a quest chain. Open the queue or change the pins.";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function material(w: World, plan: Plan) {
  const lang = playLanguage(w);
  pinnedDraft(plan, lang);
  const lines = plan.lines.filter(l => l.pinned && !proposal(l));
  const pins = lines.map(l => pinnedDraft({ ...plan, lines: [l] }, lang));
  // A bookmark change or a private note cannot create a second copy of the
  // same route. Keys are local to this guild and reveal no notebook IDs.
  const key = hash([w.id, plan.id, lines.map(l => l.id)]);
  return { pins, lines, key, lang };
}

function choices(w: World, type: QuestType) {
  const need = QUEST_TYPES[type].needs;
  return w.party.filter(h => (!w.practice || h.adapter === "mock") && !h.status.length &&
    (!h.mp || h.mp.current > 0) && canUse(h, need));
}

function propose(w: World, plan: Plan) {
  const { pins, lines, key, lang } = material(w, plan);
  const ja = lang === "ja";
  const existing = w.enemies.filter(q => q.expedition?.key === key).map(q => q.id);
  const types = (Object.keys(QUEST_TYPES) as QuestType[]).map(type => ({
    type, label: QUEST_TYPES[type].label, gold: QUEST_TYPES[type].gold,
    leads: choices(w, type).map(h => h.id),
  }));
  const steps: Step[] = [];
  const select = (match: (l: Plan["lines"][number]) => boolean) =>
    lines.flatMap((l, i) => match(l) ? [i + 1] : []);
  const brief = select(l => !l.guide && !l.sketch && l.kind !== "check");
  const map = select(l => l.sketch?.kind === "diagram");
  const screens = select(l => l.sketch?.kind === "mockup");
  const guides = select(l => !!l.guide);
  const checks = select(l => l.kind === "check");
  const topic = lines.find(l => l.kind === "decision") ?? lines[0];
  const add = (type: QuestType, job: JobLine, name: string, goal: string, review: string, after: number[], refs: number[]) => {
    const automatic = new Set(automaticRoster(w));
    const pool = choices(w, type).filter(h => automatic.has(h));
    const hero = pool.find(h => h.job === job) ?? pool.find(h => QUEST_TYPES[type].leads.includes(h.job)) ?? pool[0];
    const ids = [...new Set(refs)].sort((a, b) => a - b);
    // Titles are independent of the pins. Removing a pin from a quest must
    // also remove its text from the shared proposal.
    return steps.push({ title: name, goal, review, type, lead: hero?.id ?? "",
      after, pins: ids.length ? ids : [1] });
  };
  const first = add("explore", "mage", ja ? "設計" : "Map the work",
    ja ? "既存の仕組みを調べ、変更箇所と入出力を示す。" : "Trace the current flow. Identify the affected parts, inputs and outputs.",
    ja ? "変更範囲と未解決の点を確認する。" : "Confirm the scope and resolve open questions before building.", [], [...brief, ...map]);
  const work: number[] = [];
  const type = classifyByRules(topic.text)?.type === "fix" ? "fix" : "build";
  if (map.length || (!screens.length && !guides.length) || brief.length) work.push(add(type, type === "fix" ? "thief" : "fighter",
    ja ? (type === "fix" ? "不具合の修正" : "実装") : type === "fix" ? "Fix the issue" : "Build the core",
    ja ? "合意した動作を小さな変更で実装し、回帰テストを追加する。" : "Implement the agreed behavior in a small change and add a regression test.",
    ja ? "変更前と変更後の結果を比較する。" : "Compare the before and after results against the agreed behavior.", [first], [...brief, ...map]));
  if (screens.length) work.push(add("build", "bard", ja ? "画面" : "Build the screen",
    ja ? "画面案を実装し、入力と結果をつなぐ。" : "Implement the pinned layout and connect its inputs and results.",
    ja ? "狭い画面と広い画面で操作を確認する。" : "Try the main action at narrow and wide sizes.", work.length ? [...work] : [first], [...brief, ...screens]));
  if (guides.length) work.push(add("write", "bard", ja ? "手順" : "Prepare the guide",
    ja ? "手順書を実際の動作に合わせ、失敗時の対処を記す。" : "Document the steps, expected results and recovery instructions.",
    ja ? "初めての人が各手順を再現できるか確かめる。" : "Follow each step from a clean start and check the fallback.", work.length ? [work[0]] : [first], [...brief, ...guides]));
  add("explore", "cleric", ja ? "検証" : "Verify the result",
    ja ? "採用済みの成果を条件と照合し、証拠と残る問題を報告する。" : "Inspect the kept work against the acceptance notes. Report evidence and remaining gaps.",
    ja ? "証拠を確認してから最終結果を採用する。" : "Inspect the evidence and confirm the end-to-end result in the Vault.",
    work, [...brief, ...checks, ...guides, ...screens, ...map]);
  return { steps, pins, types, existing };
}

function words(value: unknown, size: number) {
  if (typeof value !== "string" || !value.trim() || value.length > size || value.includes("\0")) throw new Error(invalid);
  return value.trim();
}
function indices(value: unknown, max: number): number[] {
  if (!Array.isArray(value) || value.length > max || new Set(value).size !== value.length ||
      value.some(i => !Number.isInteger(i) || i < 1 || i > max)) throw new Error(invalid);
  return value.slice().sort((a, b) => a - b);
}

// Rebuild from the server's notebook and roster. No criterion, proof flag,
// executable command, new hero, raw request or quest ID comes from the client.
function assemble(w: World, plan: Plan, input: unknown) {
  const { pins, key, lang } = material(w, plan);
  if (w.enemies.some(q => q.expedition?.key === key)) throw new Error(duplicate);
  if (!Array.isArray(input) || input.length < 2 || input.length > 8) throw new Error(invalid);
  const quests: Enemy[] = [];
  const board = { ...w, enemies: w.enemies.slice() };
  const rows = input.map((item, i) => {
    if (!item || typeof item !== "object" || typeof item.type !== "string" ||
        !Object.hasOwn(QUEST_TYPES, item.type) || typeof item.lead !== "string") throw new Error(invalid);
    const type = item.type as QuestType, rule = QUEST_TYPES[type];
    const title = words(item.title, 60), goal = words(item.goal, 600), review = words(item.review, 300);
    const after = indices(item.after, i), selected = indices(item.pins, pins.length);
    const lead = choices(w, type).find(h => h.id === item.lead);
    if (item.lead && !lead) throw new Error(unavailable);
    const request = [goal, ...selected.map(n => pins[n - 1])].join("\n\n");
    if (request.length > 4000) throw new Error("A quest is too long. Use fewer pins for that quest.");
    const requires = after.map(n => quests[n - 1].id);
    const q: Enemy = {
      id: nextId(board), name: title, kind: rule.kinds[0], level: 1, questType: type,
      request, description: request, requires, status: "lurking", approved: false,
      budget: { gold: rule.gold, maxTurns: 20 },
      expedition: { key, step: i + 1, count: input.length },
      criteria: [
        { id: "deliver", description: goal, proof: "judge", met: false, owner: lead?.id },
        { id: "review", description: review, proof: "human", met: false },
      ],
    };
    const risks = riskWords([title, request, review].join("\n"));
    if (risks.length) q.risk = { risky: true, reasons: risks, seat: "law" };
    scaleEnemy(q);
    board.enemies.push(q); quests.push(q);
    return { id: q.id, title, request, review, requires, lead: lead?.id ?? "", leadName: lead?.name,
      job: lead?.job, adapter: lead?.adapter, gold: rule.gold, type, risks };
  });
  if (!quests.some(q => q.requires?.length) || !input.some(item => item.pins.length)) throw new Error(invalid);
  validateQueue(board.enemies);
  const stamp = hash([key, lang, w.practice, w.enemies.map(e => e.id), w.party, rows]);
  return { quests, rows, stamp };
}

export function expeditions(dir: string, store: Store) {
  const tickets = new Map<string, { ref: Input; steps: unknown; stamp: string; expires: number }>();
  return {
    propose(w: World, b: Input) { return propose(w, readPlan(dir, w, b)); },
    review(w: World, b: Input) {
      const { rows, stamp } = assemble(w, readPlan(dir, w, b), b.steps);
      const ticket = randomUUID();
      for (const [id, value] of tickets) if (tickets.size >= 16 || value.expires <= Date.now()) tickets.delete(id);
      const ref = { scope: b.scope, id: b.id, revision: b.revision };
      tickets.set(ticket, { ref, stamp, steps: structuredClone(b.steps), expires: Date.now() + 300_000 });
      return { rows, ticket };
    },
    // Called with the project writer held. One atomic replacement publishes
    // the entire chain while the notebook revision is still locked.
    async approve(w: World, b: Input) {
      if (typeof b.ticket !== "string" || b.confirm !== true) throw new Error(stale);
      const item = tickets.get(b.ticket);
      tickets.delete(b.ticket);
      if (!item || store.isPaused()) throw new Error(stale);
      return withPlan(dir, w, item.ref, async plan => {
        const { quests, stamp } = assemble(w, plan, item.steps);
        if (stamp !== item.stamp || item.expires <= Date.now()) throw new Error(stale);
        w.enemies.push(...quests);
        store.save(w);
        return { ids: quests.map(q => q.id) };
      });
    },
  };
}

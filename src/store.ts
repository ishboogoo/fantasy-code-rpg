// Persistence: world state + the Chronicle (shared context).
// Everything is plain files under .fcrpg/ so any CLI agent can read it
// with its own file tools, and humans can read it with `cat`.

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { renameWithRetry } from "./directory-lock.ts";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { syncEnemyStates } from "./enemies.ts";
import { ensureInventory } from "./gear.ts";
import { applyCustomArt } from "./forge/index.ts";
import { rememberGuild } from "./trust.ts";
import type { World } from "./types.ts";

export class Store {
  readonly root: string;

  constructor(projectDir: string) {
    this.root = join(projectDir, ".fcrpg");
  }

  get chronicleDir(): string { return join(this.root, "chronicle"); }
  get scrollsDir(): string { return join(this.chronicleDir, "scrolls"); }
  /** The pause: a flag file in the guild folder. Present means every hero is treated as Tier 0. */
  get pauseFile(): string { return join(this.root, "paused"); }

  exists(): boolean { return existsSync(join(this.root, "world.json")); }

  isPaused(): boolean { return existsSync(this.pauseFile); }

  pause(): void {
    mkdirSync(this.root, { recursive: true });
    writeFileSync(this.pauseFile, `${new Date().toISOString()}\n`);
  }

  resume(): void {
    if (existsSync(this.pauseFile)) unlinkSync(this.pauseFile);
  }

  init(): void {
    mkdirSync(this.scrollsDir, { recursive: true });
    const ignore = join(this.root, ".gitignore");
    if (!existsSync(ignore)) writeFileSync(ignore, "secrets.env\n");
    if (!existsSync(join(this.chronicleDir, "lore.md"))) {
      writeFileSync(join(this.chronicleDir, "lore.md"),
        "# Lore\n\nDurable facts every character should know about this project.\n\n");
    }
    if (!this.exists()) {
      // Forged monsters that were here before the guild came with the project, so the guild isn't all the player's.
      const id = randomUUID();
      if (!existsSync(join(this.root, "custom-art"))) rememberGuild(dirname(this.root), id);
      this.save({ version: 1, id, party: [], enemies: [], treasury: { gold: 5, spent: 0 }, battles: [] });
    }
  }

  load(): World {
    if (!this.exists()) throw new Error("No world here. Run `fcrpg init` first.");
    const world = JSON.parse(readFileSync(join(this.root, "world.json"), "utf8")) as World;
    // Status is a reading of the ledger, not a second source of truth. A crash mid-battle
    // cannot leave an enemy stuck as engaged.
    syncEnemyStates(world);
    ensureInventory(world);
    applyCustomArt(world, this.root);
    world.settings ??= { playStyle: "story" };
    world.settings.knowledge ??= "adventurer";
    return world;
  }

  save(world: World): void {
    mkdirSync(this.root, { recursive: true });
    // Written beside it, then swapped in, so the Gatekeeper never reads half a file.
    const file = join(this.root, "world.json"), text = JSON.stringify(world, null, 2) + "\n", next = `${file}.${process.pid}.tmp`;
    writeFileSync(next, text);
    // If a Windows reader holds the file, preserve the previous checkpoint
    // until we can publish the whole replacement in a single rename.
    try { renameWithRetry(next, file); }
    catch (e) { rmSync(next, { force: true }); throw e; }
  }

  // ---- Chronicle ----

  lore(): string {
    const p = join(this.chronicleDir, "lore.md");
    return existsSync(p) ? readFileSync(p, "utf8") : "";
  }

  addLore(fact: string): void {
    appendFileSync(join(this.chronicleDir, "lore.md"), `- ${fact}\n`);
  }

  scroll(enemyId: string): string {
    const p = join(this.scrollsDir, `${enemyId}.md`);
    return existsSync(p) ? readFileSync(p, "utf8") : "";
  }

  writeScroll(enemyId: string, author: string, text: string): void {
    mkdirSync(this.scrollsDir, { recursive: true }); // git doesn't carry empty folders, so a cloned guild may lack it
    const p = join(this.scrollsDir, `${enemyId}.md`);
    appendFileSync(p, `\n## ${author} — ${new Date().toISOString()}\n\n${text.trim()}\n`);
  }

  log(event: Record<string, unknown>): void {
    mkdirSync(this.chronicleDir, { recursive: true });
    appendFileSync(join(this.chronicleDir, "log.jsonl"),
      JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
  }

  /** Game events for the browser (and anyone else watching): one JSON object per line. */
  get eventsFile(): string { return join(this.chronicleDir, "events.jsonl"); }

  event(e: Record<string, unknown>): void {
    mkdirSync(this.chronicleDir, { recursive: true });
    appendFileSync(this.eventsFile, JSON.stringify({ at: new Date().toISOString(), ...e }) + "\n");
  }

  recordViolation(characterId: string, tool: string, reason: string): void {
    mkdirSync(this.chronicleDir, { recursive: true });
    appendFileSync(join(this.chronicleDir, "violations.jsonl"),
      JSON.stringify({ at: new Date().toISOString(), characterId, tool, reason }) + "\n");
  }

  private get guardFile(): string { return join(this.chronicleDir, "guard-failures.jsonl"); }

  /** The Gatekeeper broke down and refused an action because of it. Kept apart from violations: it says nothing about the hero. */
  recordGuardFailure(characterId: string, tool: string, reason: string): void {
    mkdirSync(this.chronicleDir, { recursive: true });
    appendFileSync(this.guardFile, JSON.stringify({ at: new Date().toISOString(), characterId, tool, reason }) + "\n");
  }

  /** Why the Gatekeeper broke down, oldest first. */
  guardFailures(): string[] {
    if (!existsSync(this.guardFile)) return [];
    return readFileSync(this.guardFile, "utf8").split("\n").filter(Boolean).map((l) => { try { return String((JSON.parse(l) as { reason?: unknown }).reason); } catch { return "unknown"; } });
  }

  violationCount(characterId: string): number {
    const p = join(this.chronicleDir, "violations.jsonl");
    if (!existsSync(p)) return 0;
    return readFileSync(p, "utf8").split("\n").filter((l) => l.includes(`"characterId":${JSON.stringify(characterId)}`)).length;
  }

  scrollIds(): string[] {
    return existsSync(this.scrollsDir)
      ? readdirSync(this.scrollsDir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3))
      : [];
  }
}

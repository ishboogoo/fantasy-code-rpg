// Loaded before every test file (see "test" in package.json): the game's records go to a scratch folder, not the developer's own.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FCRPG_CONFIG ??= mkdtempSync(join(tmpdir(), "sp-config-"));
// The guild pane goes into Claude Code's own folder; tests never touch the developer's.
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), "sp-claude-"));

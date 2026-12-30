// Claude Code runs this before every step, on both sides. It can only say no.
let text = "";
process.stdin.on("data", (d) => (text += d)).on("end", () => {
  let why;
  try {
    const root = process.env.COMPARE_ROOT;
    why = root ? require("./rules.cjs").tool(JSON.parse(text), { root, saved: process.env.CLAUDE_CONFIG_DIR && require("node:path").join(process.env.CLAUDE_CONFIG_DIR, "projects") }) : "The test's folder isn't set, so nothing may run.";
  } catch (e) { why = `The test couldn't check this step: ${e.message}`; }
  if (!why) return;
  require("node:fs").writeSync(1, JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `[test rules] ${why}` } }));
});

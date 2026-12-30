# Task card

Copy this into a separate, reviewed handoff or a draft issue. Use a short role label when a real name is unnecessary. A task can be a question, playtest, design or code change. Mark unknowns. Keep private details out.

## Assignment

- Task ID, current card revision and goal in one sentence
- Current state, who confirmed the assignment and when (UTC)
- Previous card revision this replaces or related issue
- Writer, independent reviewer and person coordinating related work
- Agreed base SHA, branch or local reference, exact tip SHA and tree
- Verified guidance commit if the base lacks AGENTS.md or docs/COOPERATION.md
- Paths owned and shared interfaces to coordinate
- Dependencies, overlapping work and approval still needed
- Allowed actions and spending limit, defaulting to local practice and no spend

## Progress

- What a player or contributor should be able to do
- What changed and why, including any alternative rejected
- What remains unverified and one reason this might fail
- Test command or playtest steps, platform, runtime, expected and actual result
- Negative test, failures, skips, screenshots or other evidence for this exact tip
- For art or audio, creator, origin, licence, redistribution permission and credits

## Return

- Work still outside the commit, if any
- Smallest useful next action and who should take it
- Questions for the maintainer
- Checks to repeat on the combined revision
- Reviewer decision and evidence, completed separately by the reviewer

### Example

> H01 · Revision 2 replaces revision 1 · A writer proposes a mock permission prompt with No selected by default. A reviewer on another device should first verify the expected commit, then check that proposal in both languages with a harmless mock. Record the current behavior separately. A new edit after review needs another check. The current draft has no approval to run real commands, post or merge.

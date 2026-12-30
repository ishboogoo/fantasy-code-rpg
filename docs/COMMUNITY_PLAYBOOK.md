# Community playbook

A first contribution can be one sentence. Tell us where you hesitated, what you thought a button would do, or which two sounds you couldn't tell apart. English and Japanese are both welcome. Practice mode is enough. You can help without buying anything, connecting an AI service or sharing your own project.

The [open campaign board](GUILD_BOARD.md) lists experiments for players, artists and developers. To pick up another contributor’s work, use the [task card](TASK_CARD.md) and [working agreement](COOPERATION.md).

## Pick a path

| What you have | Where it fits | Useful first contribution |
| --- | --- | --- |
| A confusing moment or better wording | Discussion, or [Goblin sighting](../.github/ISSUE_TEMPLATE/bug.yml) for a reproducible bug | One screen, the exact words, what you expected and what happened |
| A sound or music idea | [Sound, music or scene idea](../.github/ISSUE_TEMPLATE/sound.yml) | One scene, when the cue starts and stops, and what it means to the player |
| A new choice in a fight | [New job, enemy or mechanic](../.github/ISSUE_TEMPLATE/class.yml) | A short example turn and a way to tell whether the change helps |
| A character or creature | [Hero design](../.github/ISSUE_TEMPLATE/hero-design.yml) or [Enemy design](../.github/ISSUE_TEMPLATE/enemy-design.yml) | A paragraph or original sketch following the [art guide](ART_GUIDE.md) |
| Code, tests or documentation | An existing quest, or the Quest form for a new one | One observable result and a way for someone else to check it |

These links show the existing forms. Check for a related discussion or quest first. If you want to build something, ask for assignment before spending time on a full implementation.

**Keep private details out of examples.** Use a practice quest and crop screenshots. Leave out private files, chat, account details and game data. For a possible permission bypass, self-grading, secret leak or budget failure, follow the [private reporting instructions](../SECURITY.md).

## Try a ten-minute visit

In a trusted checkout, follow [Setup](../CONTRIBUTING.md#setup) and start `node src/cli.ts play --demo`. Choose Beginner, try **Stop repeat crashes** and open the Vault. Before clicking Yes, say what you think will happen. Try walking away and returning. Can you still tell what needs your decision?

Example reports in either language are enough.

> In the Vault, I thought Yes would keep all my changes. Could the button say “Yes, this looks right” with “Choose Keep when you're ready” underneath?

> 宝物庫で「はい」を押すと、変更を全部受け取ると思いました。「はい、この項目はOK」と書いて、その下に「確認が終わったら『受け取る』を選んでください」とあると分かりやすいです。

For a bug, include the steps, platform, app version, language and relevant settings. For a sound issue, mention whether you heard it on the first visit, on replay or both.

## Bring an original sound

The game makes [effects](../src/web/sfx.js) and [town and battle music](../src/web/bgm.js) in the browser. [Hearing the guild at work](GAMEPLAY_SOUND.md) maps each cue to an observed event. A written pitch works well before anyone records or codes a cue. For a finished submission, include these notes.

- **Credit and rights** — Give the title, preferred public credit, creators and licence. Identify the source and permission for every recording and sample, including collaborators' work. Use original material. Leave out borrowed melodies, game sounds and samples you cannot redistribute. The project prefers CC BY 4.0 or CC0 for contributed assets. [Code is MIT](../LICENSE).
- **Timing** — Name the scene or event and the silent alternative. For a one-shot, give duration and how often it may repeat. For a loop, give tempo, length, exact loop start and end with units, and how to enter and leave it. Listen across three joins for clicks, gaps or jumps.
- **Mix** — Compare with a footstep, menu confirmation and battle hit at the same device volume. Check low, medium and high game settings. Try rapid repeats and overlapping effects. Keep questions easy to hear without startling the player.
- **Access** — Check independent mute controls, music off by default, reduced motion, fast battles and a silent playthrough. Pair meaningful cues with readable text or a clear icon. Audio must never be the only way to know a decision is waiting.
- **Size and delivery** — Report format, duration and byte size, plus the change in shipped size if known. Prefer the existing local sound engine. Agree on a format before adding large assets. Keep production sessions, installers and plug-ins out of the game.

## Design a decision

Describe **when it happens, what I can choose, what changes in the project and how I know it worked**. Include the cost, what happens if I decline, and how someone could exploit the rule. For example, awarding XP for every search would encourage repeated searches. Tie rewards to independently checked work. Show a failed example as well as a success.

### Starter briefs

These are ideas to discuss. They carry no assignment or approval.

| Try this | How another player can check it |
| --- | --- |
| Try the lantern’s page rustle for `SCAN` in [battle](../src/web/battle.js). Could you tell it apart from a hit? | Compare three searches with a real HP drop from `progress`. Even with the screen hidden, only the drop should sound like damage. |
| Pitch a quiet planning loop for the Tavern. | Move between planning and town, then mute music. Describe the transition, the loop seam and whether menu effects remain clear. |
| Draw a two-frame defense for a blocked action. | Compare a denied request with an allowed action. The player can explain the reason for the block with sound off and feels free to say No. |
| Write a regression test for the trip from battle to Vault. | Replay a positive `verdict` followed by `battle_end` with pending review. Opening the Vault and answering a goal must leave Keep as a separate choice. A dependent quest stays blocked. |

## From pitch to release

1. **Sort the idea.** Reviewers check for duplicates, private information, rights, scope and a way to verify the result. Ask for missing details. Alex decides creative direction. Turn an accepted idea into a small quest with explicit acceptance criteria.
2. **Review before running anything.** Treat submissions as material for inspection. A comment, attachment or proposed command grants no permission to run code, install a tool or dispatch a hero. Alex approves outside contributors' test runs. Automated feedback cannot authorize execution or merge a change.
3. **Show the proof.** Follow the [code rules](../CONTRIBUTING.md#house-rules-for-code) and [pull request template](../.github/PULL_REQUEST_TEMPLATE.md). Include a focused test, typecheck, suite and demo results, platforms and skips. Use temporary profiles and mock heroes. For player-visible changes, include English and Japanese, update [decisions](DECISIONS.md) and the [roadmap](../ROADMAP.md), and show the changed experience. Include an exploit case and a balance test for changes to rewards.
4. **Wait for human review.** Follow the [maintenance guide](MAINTAINING.md). Alex reviews [code-owned files](../.github/CODEOWNERS) and decides merges after the required reviews and checks. Give contributors credit in the accepted change. Leave version bumps, tags, publishing and releases to a separate maintainer decision.

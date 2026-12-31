# Community playbook

A first contribution can be one sentence. Tell us where you hesitated, what you thought a button would do, or which two sounds you couldn't tell apart. English and Japanese are both welcome. Practice mode is enough. You can help without buying anything, connecting an AI service or sharing your own project.

The [open campaign board](GUILD_BOARD.md) lists experiments for players, artists and developers. To pick up another contributor’s work, use the [task card](TASK_CARD.md) and [working agreement](COOPERATION.md).

## Pick a path

| What you have | Where it fits | Useful first contribution |
| --- | --- | --- |
| A first impression or a better word | [Beginner playtest #162](https://github.com/ishboogoo/fantasy-code-rpg/issues/162) or [one short report](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=playtest.yml) | Name a button and what you expected it to do |
| A question or a rough idea | [Q&A](https://github.com/ishboogoo/fantasy-code-rpg/discussions/categories/q-a) or [Ideas](https://github.com/ishboogoo/fantasy-code-rpg/discussions/categories/ideas) | Say where you got stuck or describe one choice you wish you had |
| An ordinary bug or slow exit | [Bug report](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=bug.yml) or [Windows timing #161](https://github.com/ishboogoo/fantasy-code-rpg/issues/161) | Give steps, the version and what happened. Distinguish a window closing from the program stopping |
| A cue or a tune | [Sound form](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=sound.yml) or [original boss music #85](https://github.com/ishboogoo/fantasy-code-rpg/issues/85) | Describe when a cue starts and stops, and how someone playing in silence gets the message |
| A new choice in a fight | [Mechanic form](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=class.yml) | Give one example turn and how to check whether it helps |
| A character or creature | [Hero](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=hero-design.yml) or [enemy](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=enemy-design.yml) | Follow the [art guide](ART_GUIDE.md). Start with words or an original sketch |
| Code, tests or documentation | [Open tasks](https://github.com/ishboogoo/fantasy-code-rpg/issues) or [propose a quest](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=quest.yml) | Give one observable result and how to check it |

Look for a related report first. Reply on the matching task or file one new report. A comment on a playtest needs no assignment. Before implementing a change, ask a maintainer to confirm scope and ownership.

**Keep private details out of examples.** Use a practice quest. Never paste a local game link or terminal screenshot. The link contains an access key. Leave out logs, private files, chat, accounts and game data. For a possible permission bypass, self-grading, secret leak or budget failure, follow the [private reporting instructions](../SECURITY.md).

## Try a ten-minute visit

**0.5.1** — In **Practice guild**, choose **NEW GAME**. Meet Mira, choose the help you want and follow the first quest. Before you answer a goal in the Vault, what do you expect **Yes** to do? You can choose **Decide later**. [Send a short report](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=playtest.yml) with your version, language and where you stopped. Leave out the game link, screenshots and logs.

**0.5.1 で試す**　**練習ギルド → はじめから** を選び、ミラと説明の詳しさを決めて、最初のクエストへ進みます。宝物庫の目標で **はい** を選ぶと、何が起こると思いましたか？ **あとで決める** を選んでも大丈夫です。[短い感想](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=playtest.yml) にバージョン、言語、どこまで進めたかを書いてください。ゲームの URL、画面の画像、ログは送らないでください。

### Original 0.5.0 playtest / 0.5.0 の体験テスト

Use the [0.5.0 Windows app](https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0) (unsigned) and select **Practice guild**, or run `npx fantasy-code-rpg@0.5.0 play --demo` with Node.js 22.18+ and open the local link. Stay with the simulated team. The general cost warning also appears in practice. Real providers can cost money.

1. On the game title choose **SETTINGS → Beginner → Back → CONTINUE**.
2. In town press **Q** to open the first quest about a login crash. Choose **Start**. What do you expect to happen?
3. To continue, choose **Yes, start work** and **Keep going** at any save points. If you stop, tell us where.
4. In the Vault, predict what **Yes** does before answering a goal. You can choose **Decide later**. [Reply on #162](https://github.com/ishboogoo/fantasy-code-rpg/issues/162) with your prediction. No need to accept anything.

**日本語で試す**　Windows 版（署名なし）の **練習ギルド** か、上のコマンドで起動した体験版を使います。料金の注意書きが表示されますが、最初の練習用チームは外部 AI を使いません。

**せってい → ビギナー → もどる → つづきから → 町で Q → 開始**。進む場合は **はい、始める** を選び、途中で **続ける** を選びます。宝物庫で目標の **はい** を押すと、何が起こると思いましたか？ **あとで決める** を選んでも大丈夫です。[#162](https://github.com/ishboogoo/fantasy-code-rpg/issues/162) に一言でどうぞ。ゲームのURLにはアクセスキーが含まれます。URL や画面の画像、ログは投稿しないでください。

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

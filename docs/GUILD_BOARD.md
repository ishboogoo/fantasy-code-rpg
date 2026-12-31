# The guild’s next campaigns

**An open design board.** Everything below is a proposal or an experiment. The [roadmap](../ROADMAP.md) tracks what has shipped. These IDs help organize discussion. They convey no assignment or issue status. Check the current code, existing proposals and active branches before starting.

## The experience we want

A shopkeeper wants a booking page. At the Tavern they draw two boxes and say, “Two customers must never reserve the last seat.” A specialist turns that sentence into a small example. The player can change it, skip the conversation or bring an existing app. The guild shows two designs, what each costs and one thing each could get wrong.

During the fight, one hero reproduces the double booking while another makes a fix. A third person or agent tries the same example on a different device. A lantern means investigation. A shield means a boundary held. The monster loses armor when a previously failing check passes. A working preview lets the player try booking the last seat twice. Saying **Yes** answers one question. **Keep** applies the reviewed version. **Release** is a separate decision with a cost, a plan to return to the previous version and a final human check.

A week later someone reports a similar bug. With permission, the guild turns a minimal example into a new practice encounter. The player sees the rule that protected the last seat and can reuse it. Success means the next fix took less effort and came with better evidence.

## Pick a first contribution

- **Five minutes.** Pick a screen and say what you expect one button to do. One sentence in English or Japanese is enough.
- **An evening.** Write a tiny example that should fail, sketch an accessible cue or propose a less confusing choice. Include one case where the game should stay quiet.
- **A longer project.** Pick a row below. Ask for a scoped assignment and nominate a different reviewer. [Pass a task between agents](COOPERATION.md) with a [task card](TASK_CARD.md).
- **Something missing?** Start from one real frustration. Use the proposal at the end. A counterexample or a simpler alternative is as useful as a new mechanic.

## Open work

The **Needs** column lists design prerequisites for an integrated build. A dash means a mockup, test or investigation can start independently. Rows are deliberately small starting points for larger goals. Owners and status belong on the agreed task card or issue, so this document stays useful across devices.

| ID | Area | Campaign | Player promise | First contribution | Proof before expanding | Needs |
| --- | --- | --- | --- | --- | --- | --- |
| P01 | Delivery | A lighter backpack | Start quickly on a modest device without losing the offline game. | Measure a clean install, first title visit and repeat visit. List the five largest files and when each is needed. | Run the unchanged speed comparison on the same machine. A missing optional asset must have a legible local fallback. | — |
| P02 | Delivery | The traveling gallery | Choose richer artwork without slowing the first quest. | Prototype one scene with a base image and an optional local high-detail pack. Show disk cost before import. | Compare both sizes, verify provenance and test offline, missing and corrupt packs. No silent download or budget exception. | P01 |
| H01 | Teamwork | The courier’s satchel | Hand a half-finished quest to a different person, agent or laptop. | Pass a task card and a small reviewed change between two clean checkouts without chat history. | The receiver reproduces the result and stops on a stale tip. No private transcript, account or game profile travels. | — |
| H02 | Teamwork | The War Room map | See who is doing what and where work overlaps. | Sketch two open jobs that touch the same file and one independent job. | The overlap asks for an owner and an order. The independent job stays available. An expired claim never transfers permission. | H01 |
| H03 | Teamwork | The party relay | Choose a specialist by evidence, cost and availability. | Compare two mock agents on one task with a fixed budget and a failed handoff. | The player sees missing context and a price before sending. Changing providers cannot inherit credentials or expand tool access. | H02 |
| T01 | Planning | The last seat | Turn a vague idea into a playable example. | Draw two customers racing for one seat. Offer one simple question and a technical view of the same rule. | Both views produce the same editable acceptance example. Nothing runs or leaves the project while exploring. | — |
| T02 | Planning | The fork in the road | Try two rough designs before committing to either. | Storyboard a quick local prototype and a hosted alternative with cost, privacy and maintenance tradeoffs. | A player can reject both, change one assumption and see which conclusions changed. No purchase, signup or deployment. | T01 |
| Q01 | Quality | The mirror monster | Watch a bug fail before cheering for the fix. | Create a tiny local booking fixture and a test for two attempts at the same seat. | The same test fails on the broken version and passes on the fix. Removing the fix makes it fail again. A skip earns no hit. | T01 |
| Q02 | Quality | The trial chamber | Ask a fresh reviewer to challenge the party’s solution. | Add a second fixture with a cancellation and a retry. Keep the expected result separate from the worker’s answer. | An independent reviewer catches a plausible wrong fix. A changed test, missing evidence or changed project invalidates the earlier judgment. | Q01 |
| Q03 | Quality | The two-headed boss | Catch two good changes that conflict when combined. | Make a pair of changes that pass alone and fail together. Show exactly which goal regressed. | Recheck the combined revision. Keep dependent tasks locked until fresh evidence and the player's explicit decision. | H02, Q02 |
| G01 | Gameplay | The silent orchestra | Read the battle with sound off or recognize an important decision by ear. | Ask three players to distinguish an attempted check, a confirmed hit and a request for help. Include a silent run. | Record confusions in both directions. Preserve independent volume, mute, replay silence and reduced motion. | — |
| G02 | Gameplay | A boss that learns | Make a real regression feel like a returning enemy. | Draw three forms of one enemy linked to the same reproducible bug, a passing check and a later regression. | Replaying old events and repeating a passing check grant no extra hits or XP. Declining permission never wounds a hero. | G01, Q01 |
| G03 | Gameplay | Campfire lessons | Learn a useful coding idea from the adventure. | Show one plain-language prediction before a change, then the actual result and an optional deeper explanation. | A new player can explain the result on a second example. Skipping the lesson costs nothing. | T01 |
| R01 | Delivery | The harbor master | Know whether to share a folder, host a site or release an app. | Compare an offline tool, static page and private service. Ask about audience, data and monthly budget. | Advice changes with the answers. Include upkeep, data location, uncertainty and a stay-local choice. No provider receives data. | T02 |
| R02 | Delivery | The launch rehearsal | Practice shipping and recovering before real users depend on it. | Rehearse an upgrade and a rollback in a disposable local environment. Give manual steps one at a time with a way to stop. | Demonstrate a failed health check, rollback and restored data. Keep, release approval and external deployment remain distinct. | Q03, R01 |
| R03 | Delivery | The watchtower | Bring a real failure back as a permanent regression test. | Convert a made-up incident into a minimal, anonymous practice encounter. | A player can inspect and decline every exported field. Reproduce the symptom without production logs or credentials. | R02 |
| C01 | Community | The guild workshop | Let a player, artist or composer contribute without writing code. | Submit a one-sentence effect idea, a still drawing or a translation alongside a silent alternative. | Credit and redistribution rights are clear before use. A reviewer can decline the asset without disabling a mechanic. | — |
| C02 | Community | Challenge of the week | Share a tiny coding puzzle that rewards careful fixes. | Propose a fixture with one broken behavior, fixed expected checks and a short teaching note. | Two independent players reproduce the failure offline. No executable community content runs before review. Scores ignore token volume and spending. | C01, Q01 |
| C03 | Community | The guild games | Compare different solutions fairly on the same quest. | Write a comparison sheet with evidence, regressions, cost, time and player confidence. Include an incomplete run. | Equal tasks and budgets, independent judgments and visible failed attempts. Returning a partial result cannot outrank a verified fix. | C02, H03 |

## First playtest and quality bar

Start P01, H01, T01, G01 and C01 in parallel if there are volunteers. These are starting experiments. Release decisions stay with the maintainer. For a first vertical slice, take the last-seat example through Q01, Q02 and Q03. Test a real handoff and an intentionally wrong fix before investing in a bigger campaign.

Use the same tiny project and compare a normal development session with a guild session. Give both the same budget, starting code and target. Ask a different reviewer to judge the resulting patch without seeing the method. Keep failed and abandoned attempts in the results. Record these observations with permission, without automatic telemetry.

| Question | Measure | Stop or revise when |
| --- | --- | --- |
| Did the work improve? | Goals independently reproduced, regressions, reviewer corrections, time to a verified result | A wrong fix earns a win or changing a test evades a goal |
| Did context survive? | Minutes to resume on a fresh device, repeated discovery work, missing decisions | Stale work is accepted or a secret crosses the handoff |
| Was the game helpful? | What players predict before Yes, Keep and Release, where they hesitate, whether they choose another quest | Players confuse permission with progress or need sound to continue |
| Was the cost worth it? | Total cost including retries and reviews, manual steps and package size | An action spends without approval, skips a required review or fails a release budget |

## Add a proposal

Use the existing [Quest form](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=quest.yml) for a concrete task or [mechanic form](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=class.yml) for a design. A [written sound idea](https://github.com/ishboogoo/fantasy-code-rpg/issues/new?template=sound.yml) is welcome. Link a related ID or suggest a new direction. Avoid private information. Follow [SECURITY.md](../SECURITY.md) privately for safety concerns.

> I was trying to ___. I expected ___ but ___. My proposed move is ___. If I say no, ___. A tiny example is ___. We would know it worked because ___. It should fail or stay quiet when ___. I can help with ___.

> やりたかったことは___。予想は___、実際は___。こんな行動を提案します___。断った場合は___。小さな例は___。成功を確かめる方法は___。失敗や無反応が正しい場合は___。私が手伝えることは___。

A maintainer can ask for more evidence, choose a smaller experiment, accept a task or decline it with a reason. No vote or reward replaces review. After an experiment, record what changed, what failed and the next decision. Update the [decision log](DECISIONS.md) and roadmap when behavior is accepted.

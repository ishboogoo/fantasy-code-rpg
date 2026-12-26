# How this test is scored

Written on 27 December 2026 (Japan time), before any task was run on either side.
If a rule here changes after the first run, say so at the top of the report.

## The question

Does Fantasy Code RPG finish real coding tasks better than Claude Code does alone?

## The two sides

| | Claude Code alone | The game |
|---|---|---|
| How it starts | One `claude -p` run with the request | A new guild: the two-hero party that `fcrpg setup` recruits when only Claude Code is ready (a fighter and a mage) |
| Steps | Claude works until it says it is done | `fcrpg request`, then `fcrpg battle`, then `fcrpg keep` |
| Model | The same model on both sides, for every call | The same |
| Starting code | The same files, one commit, no history | The same |
| Request | The same words, byte for byte | The same |
| Tools | Read, search and edit files in the run's folder; run `node`, `npm test`, `npm run`, `git` and look-around commands there. No web | The same list and limits, narrowed further by each hero's rank |
| Settings | Claude Code's defaults: none of the player's own settings, skills, memory or connected apps | The same |
| Time | 30 minutes a task | 30 minutes a task, all heroes together |
| Attempts | One | One |

The game's own limits (20 turns a hero, ranks, the Gatekeeper) stay on, because they are part of the game.
The order of the two sides swaps from task to task.

An optional third side, `--trained`, repeats the game with heroes who already hold rank 2, so they may run commands.
It never counts toward the verdict. It shows how much of any gap comes from new heroes' low rank.

A **lessons** side plays tasks 02 to 06 once more after the main comparison. In the main comparison every guild is new, so no hero ever reads a lesson from an earlier battle. On the lessons side, each guild starts with the project notes the earlier tasks left behind. It shows whether the notes help or only cost more, and it never counts toward the verdict. (Added before any run, on the same day.)

The limits on commands were added before any run, on the same day, so that the test is safe on an everyday computer. A refused command is part of the run: Claude is told why and carries on. They are the same on both sides.

Every run in one test uses one fixed commit of the game. The first start picks it, and the report names it.

## What a person would have to do

A small program stands in for the player, and every step it takes is counted:

- allowing a hero to do something above its rank: 1 each (it always allows)
- answering a round of questions: 1 (always "Use your best judgement. Everything I know is in the request.")
- approving a quest the game calls risky: 1

If Claude Code alone stops with no files changed, it gets the same answer once, and that counts as 1.
Keeping the result is not counted on either side.

## What is recorded for each run

1. **Worked**: every *core* check passes, and every test that passed in the starting code still passes. Yes or no.
2. **Edge checks**: how many of the task's less obvious cases also pass.
3. **Blind review**: a reviewer sees both sets of changes as "1" and "2", with no names, twice, in both orders. If its choice flips with the order, that is a tie. The reviewer is an AI, so this is an opinion and never decides the verdict.
4. **Time**: from start to finished work, in minutes.
5. **Tokens**: everything Claude Code logged for the run: new input, cached input and output, for every hero, scout and judge.
6. **Person steps**: as counted above.
7. **What the game said**: whether it claimed a victory. A claimed victory on work that fails is a false win. A claimed loss on work that passes is a false loss.

Work the game throws away (a critical failure) scores as nothing delivered.
A run that hits the time limit is scored on what is in the project folder at that moment, and marked as timed out. For the game, work that never reached Keep is not in the project folder.
A run that stops because of a usage limit, a sign-in problem or a crash of the test program is not scored. It is run again.

The checks live outside the folder where the work happens. Each run's log is searched for the checks' folder, and a run that opened it is thrown out and repeated.

## The verdict, decided now

Only tasks where one side worked and the other didn't can separate the two.

- **"The game is better"**: it wins at least 6 such tasks and loses none, or an equally lopsided split (two-sided sign test, p below 0.05).
- **"Claude Code alone is better"**: the same, the other way round.
- **"Leaning"**: a lead of 3 or more tasks that falls short of that. It is a hint, not a result.
- **"No difference shown"**: anything else. Then time, tokens and person steps are compared, because a tie that costs more is not better.

Ten tasks can only prove a very large difference. With a real 20-point gap, ten tasks would usually show nothing. `--repeat 3` runs each task three times and gives a steadier answer.

## What this test can't tell you

- Whether the game is more fun, easier to follow, or teaches more.
- How it does with Codex or Gemini heroes beside Claude, which is where its independent judging should help most.
- How a guild does after weeks of learning. Each task starts with a new guild.
- Six of the ten tasks are jobs from the game's own code, because those are real and have known right answers. The game may do differently on other projects.

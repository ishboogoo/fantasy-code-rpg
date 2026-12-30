# Hearing the guild at work

The battlefield tells you what the tools have reported. A hero can look for clues, try a change, test it or pass a note. Watch the caption if you play without audio. Displayed enemy health changes when the guild receives evidence.

## Try it without an account

1. Start `node src/cli.ts play --demo`. Choose **Stop repeat crashes** on the practice board. Try Relay with two heroes. For a specialist handoff, recruit Nix and Sol and select their pairing in the War Room.
2. Watch the bow or lantern next to the active hero. The action log keeps the exact target. A quiet turn shows a map after six seconds and remembers the last step. You can return to town.
3. Look for **Your turn to review**. Read the check results in the Vault. Check the remaining goal yourself. Your answer and your choice to keep the work are separate decisions.
4. After a confirmed win, choose **See next quest** if an existing dependent quest is ready. The queue still waits for you to start work. A fresh practice world may have no dependent quests.

Mock heroes do not exercise every permission, checkpoint or timing case. For deterministic coverage run `node --import ./test/setup.ts --test test/feedback.test.ts test/play.test.ts test/bgm.test.ts test/sfx.test.ts`.

## Cue sheet for contributors

| Observed event | Picture and sound | Limit |
| --- | --- | --- |
| SCAN or SCRY | Lantern and a page rustle | Routine tool sounds share a 500 ms limit per hero. Every action remains in the log. |
| FORGE, CAST, TRIAL | Anvil, staff or drawn bow | Each sound marks an attempt. Only an HP change lands a hit. |
| SUMMON, INVOKE | Portal | A request alone cannot announce delivery. |
| A turn with a delivered note | Pass the light with a soft reply | Missing, interrupted or stale notes stay in the log. |
| No new activity for six seconds | Map, last step and softer music | No timer noise or estimate. A prompt, activity or exit ends the wait. |
| Block, denied permission or timeout | Shield and wooden tap | No damage to the hero. The permission rules still apply. |
| Current permission or tactical question | One knock with quieter music | Refusal starts selected for permissions. A tactical pause has its own rules and may expire. |
| Progress or verdict | Armor falls, with a heavier hit for two or more points | Pincer displays the best copy. A per-copy heal is already counted in progress. |
| Combo and save | Link when ready, duet on use, journal stamp on save | A save point is still a draft. |
| Pending battle | Review caption and a knock | The Vault checks the selected revision, goals and reviews. Answering a goal cannot apply work. |
| Kept win | Party salute and the victory sound | The server's [kept victory](../src/enemies.ts) and [route availability](../src/queue.ts) are separate facts. A partial Keep or Undo earns no fanfare. |

## Sound and motion

Choose **All**, **Questions only** or **Off** in Settings. Questions only includes permission requests, interactive checkpoints and pending Vault reviews. The focused game window can play effects after a user gesture. Historical events stay silent, including on reconnect. Music has a separate switch and volume. It starts off. Reduced motion disables music and keeps captions and still props. The existing town and battle themes stay in place, with a softer mix in quiet rooms and during decisions.

## How to contribute

- Pick one moment above. Describe what a player should understand with sound on and with sound off. For a mockup or recording, include the origin, redistribution rights and credits in the [community review process](COMMUNITY_PLAYBOOK.md).
- For code, start with the [event mapping](../src/web/feedback.js), [field props](../src/web/battle.js), [effects](../src/web/sfx.js) and [mix](../src/web/bgm.js). Keep the short local Web Audio voices inexpensive. Add English and Japanese captions together. Preserve mute, focus, replay and reduced motion.
- For music proposals, try a quiet Tavern arrangement that leaves space for a knock, a battle rhythm that can settle during a long check, or a gentle Vault theme. Submit an original sketch for review. Keep licensing and attribution attached. The game loads no community audio automatically.
- Check a short fight on both platforms with fast and normal speed. Include a refusal, an expired prompt, repeated checks, partial Keep, a confirmed win and a return to an old battle. Review at 768×432 as well as the contributor guide sizes.

The presentation never sends commands on the player's behalf, spends currency, changes permissions, grades work, or starts a dependent quest.

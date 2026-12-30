# The guild pane

Your guild beside the Claude Code chat: who is fighting, how the enemy is doing, and who needs you.

**Add it:** in the game, open Settings, then Guild Setup, and press **Add the pane** on the Claude Code card. Then start a new Claude Code session and type `/guild`. Type it again to close the pane; once opened, it comes back by itself in new sessions until you close it. Remove it in the same place.

It works in the Claude desktop app's Code tab, in the terminal (Claude Code 2.1.287 or later), and in the VS Code extension.

**What it does, and what it doesn't**

- It only shows things. Answer your heroes in the game.
- Each running game writes a small status file in the installed pane’s folder. It holds hero names, quest names and what waits for you. It has no keys, prompts, file names or commands in it.
- Games using the same Claude Code folder share the pane, even with separate game settings. It shows up to three guilds. Closing one game leaves the others visible. Removing the pane removes it for all of them.
- During an upgrade, an older game can still write in its own settings folder. The updated pane reads its live status there. The game also makes temporary display copies for sessions opened before the upgrade.
- If the updated game stops unexpectedly and an older guild disappears, start a new Claude Code session and type `/guild`. A session opened before the upgrade can still have the old reader. If an older game never reported its settings folder, reopen that project in the updated game.
- It makes no network requests and starts no programs. The only things it saves are whether it was open and your language. Claude never sees what it shows.
- When the game isn't running, it says so and waits.

To check for yourself, `claude plugin validate` on this folder lists everything it asks Claude Code to do.

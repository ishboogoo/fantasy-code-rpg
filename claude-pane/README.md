# The guild pane

Your guild beside the Claude Code chat: who is fighting, how the enemy is doing, and who needs you.

**Add it:** in the game, open Settings, then Guild Setup, and press **Add the pane** on the Claude Code card. Then start a new Claude Code session and type `/guild`. Type it again to close the pane; once opened, it comes back by itself in new sessions until you close it. Remove it in the same place.

It works in the Claude desktop app's Code tab, in the terminal (Claude Code 2.1.287 or later), and in the VS Code extension.

**What it does, and what it doesn't**

- It only shows things. Answer your heroes in the game.
- It reads one small file that the game writes for it while the game runs. The file holds hero names, quest names and what waits for you. It has no keys, prompts, file names or commands in it.
- It makes no network requests and starts no programs. The only things it saves are whether it was open and your language. Claude never sees what it shows.
- When the game isn't running, it says so and waits.

To check for yourself, `claude plugin validate` on this folder lists everything it asks Claude Code to do.

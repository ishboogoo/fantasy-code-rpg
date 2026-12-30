# Code signing policy

**The Windows app is not signed yet, and no signing service is set up.** Windows may warn before it opens the installer. Until the app is signed, installed copies only notify about a new release and never download or install it themselves.

The plan is to ask [SignPath Foundation](https://signpath.org/), which signs open source projects for free. The project hasn't been accepted, and this page will say so if that changes. The rest of this page is the policy the project follows now and would sign under.

## Team roles

- **Authors, committers and reviewers:** [ishboogoo](https://github.com/ishboogoo), the repository owner. Every change from anyone else is a pull request and is reviewed before it lands. Build scripts and CI workflows get the same review as application code.
- **Approvers:** [ishboogoo](https://github.com/ishboogoo). Each signing request, once signing is enabled, needs approval from an approver.

## Privacy policy

The app has no accounts, no telemetry and no advertising. The desktop app looks on GitHub for a newer version by itself, shortly after it opens and every six hours. The other services below are ones the player set up or turned on.

What it contacts:

- **This computer.** The game's server listens on `127.0.0.1` only.
- **GitHub releases** (`api.github.com`). The version check. The request names the app and nothing about the player's project, and the app only shows a notice with a link to the release page.
- **The player's AI tools.** Claude Code, Codex, Gemini CLI, or an API the player configured. They talk to their own vendors under their own terms.
- **GitHub, through the player's own `gh` program and sign-in.** To see whether `gh` is signed in, to give a project a private home, and for quests, raids and check results that come from GitHub.
- **Picture services in the Art Forge.** OpenAI or Google Gemini, with the player's own key. Also two online painters the player can turn on: Cloudflare with the player's own key, and AI Horde behind its own warning. They receive the description of the picture. All but AI Horde can also receive an example picture from the game's own art, for the style.

## What would be signed

Nothing is signed today. The plan covers the Windows installer `Fantasy-Code-RPG-Setup.exe` and the unpacked app built from this repository. If the maintainer sets `DESKTOP_UPDATE_SIGNING_KEY`, release files also carry a separate minisign signature. That is not a Windows signature, and no key is set up yet.

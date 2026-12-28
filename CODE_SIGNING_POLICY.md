# Code signing policy

Free code signing provided by SignPath.io, certificate by SignPath Foundation.

This page is the project's code signing policy. The Windows app is not signed yet. Until a SignPath Foundation certificate is in place, installed copies only notify about a new release and never download or install it themselves.

## Team roles

- **Authors, committers and reviewers:** [ishboogoo](https://github.com/ishboogoo), the repository owner. Every change from anyone else is a pull request and is reviewed before it lands. Build scripts and CI workflows get the same review as application code.
- **Approvers:** [ishboogoo](https://github.com/ishboogoo). Each signing request, once signing is enabled, needs approval from an approver.

Maintainers use multi-factor authentication for GitHub. SignPath accounts will use MFA as well if the project is accepted.

## Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

What it does contact, and only for that purpose:

- **This computer.** The game's server listens on `127.0.0.1` only.
- **GitHub releases** (`github.com`, `api.github.com`) — the desktop app checks whether a newer version exists and, until the app is code-signed, only shows a notice with a link to the release page.
- **The AI tools the player already installed** — Claude Code, Codex, Gemini CLI, or an API the player configured. Those tools talk to their own vendors under their own terms.

The app has no accounts, no telemetry and no advertising.

## What would be signed

The Windows installer `Fantasy-Code-RPG-Setup.exe` and the unpacked app built from this repository. Until signing is enabled, release files may carry a separate minisign signature when `DESKTOP_UPDATE_SIGNING_KEY` is set; that is not a Windows Authenticode signature.

# Fantasy Code RPG, the desktop app

Double-click to play, no terminal, and new versions install themselves. Windows first.

The app is a thin window around the game, not a second version of it. Inside it are the **exact files published to npm** and an official **Node**, and it runs the same local server as `fcrpg play`: on `127.0.0.1` only, with a one-time key. The npm package knows nothing about this folder and keeps its zero dependencies.

## What a player needs

| To… | Needs |
|---|---|
| Play the practice guild | Nothing else |
| Fight real battles | **Git for Windows** (save points, and the Git Bash that the Gatekeeper's check runs in) and one AI tool that is signed in. **Claude Code** is the easy one: the start page has Install and Sign in buttons |

The Claude *desktop* app isn't enough on its own. It has its own copy of Claude Code for its Code tab, and [the `claude` command is a separate install](https://code.claude.com/docs/en/desktop-quickstart).

The first time an unsigned installer is opened, Windows may say **"Windows protected your PC"**: choose **More info → Run anyway**. On a PC with Smart App Control turned on, Windows blocks unsigned apps with no such button. A code-signing certificate removes both.

## How it fits together

| File | What it does |
|---|---|
| `src/main.js` | The window, the questions it asks, opening and closing a guild |
| `src/shell/` | The app's own page: start screen, what's missing, updates (English and Japanese, `words.js`) |
| `src/game.js`, `src/host.mjs` | Start the game's server with the Node in the app; stop it with everything it started |
| `src/tree.js` | Finds and stops a program's whole family tree |
| `src/env.js` | The current PATH, so a tool installed a minute ago is found |
| `src/folders.js` | Which folders are fine to open; turning on save points |
| `src/tools.js` | The two set-up commands the app can open, in a window the player can see |
| `src/updates.js` | When an update may install |

**Why a separate Node?** The Gatekeeper is a command Claude Code runs before every tool a hero uses, and the game builds it from the program it is running on. If that were the app itself, each check would try to open another window. It also lets the app switch off Electron's "run as Node" mode.

## Safety

- The game's page runs in its own sandboxed view with **no connection to the app**. It can reach the game's server and nothing else. The app's own page can only press a fixed list of buttons (`ACTIONS` in `main.js`).
- Pages can't use the camera, microphone, location or notifications, or read the clipboard. The game may copy to the clipboard, and its screenshot button can capture its own page only. Links open in the player's browser, `https` only.
- Drives, the home folder and system folders can't be opened as a project.
- Closing during a battle asks first, then stops the heroes and everything they started. If the app crashes or is ended from Task Manager, the game notices and does the same.
- Updates come only from this repository's GitHub releases, are checked against the release's own checksum, and never install during a battle. Until the app is signed, that means whoever can publish a release here can update every installed copy, the same trust npm users place in the package.

## Working on it

```bash
cd desktop
npm install
npm start          # runs the game from ../src with your own Node
npm test
node test/app/measure.mjs --runs 3   # size, speed and memory
```

`npm run prepare-game && npm run dist -- --win nsis --x64` builds the installer on Windows, with the Node version named in `package.json` (`bundledNode`). To move to a newer Node, change it there and in `.github/workflows/desktop.yml`.

Every pull request that touches the game or the app builds the installer and tries it on a real Windows machine (`test/app/windows.mjs`). The installer and pictures are at the bottom of the run's page, under Artifacts.

## Small, steady speed-ups

Each run also measures download and installed size, start-up time, memory at rest and in a battle, and update size, shows them on the run's page, and **fails if one is clearly worse** than `budgets.json`. Sizes hardly vary, so they have little room; time and memory vary from machine to machine, so they have more. When a number improves, lower it in `budgets.json` so the gain is kept. When it's worth getting worse, raise it in the same pull request and say why.

## Releases

One merge does both. When `main` gets a new version, the Release workflow publishes to npm and creates the GitHub release as before, then builds and tests this app for the same version and attaches the installer to that release. Installed copies look there when they open and every six hours. A merge without a new version publishes nothing.

If the app part fails, npm is already out and players' apps simply stay on the version they have: open the run on GitHub and choose **Re-run failed jobs**.

## Mac

The code runs on a Mac, but there is no Mac build yet. Apple only lets an app replace itself if it is signed, so automatic updates need an Apple Developer membership (US$99 a year), a Developer ID certificate and notarization. After that it needs a Mac build job and the update file for Mac. An unsigned Mac app would open only through System Settings › Privacy & Security › Open Anyway, and every update would be a manual download.

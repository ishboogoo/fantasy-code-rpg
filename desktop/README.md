# Fantasy Code RPG, the desktop app

Double-click to play, no terminal. Until the app is code-signed, a new release is only a notice with a link. Windows first.

The app is a thin window around the game, not a second version of it. Inside it are the **exact files published to npm** and an official **Node**, and it runs the same local server as `fcrpg play`: on `127.0.0.1` only, with a one-time key. The npm package knows nothing about this folder and keeps its zero dependencies.

## What a player needs

| To… | Needs |
|---|---|
| Play the practice guild | Nothing else |
| Fight real battles | **Git for Windows** (save points, and the Git Bash that the Gatekeeper's check runs in) and one AI tool that is signed in. **Claude Code** is the easy one: the start page has Install and Sign in buttons |

The Claude *desktop* app isn't enough on its own. It has its own copy of Claude Code for its Code tab, and [the `claude` command is a separate install](https://code.claude.com/docs/en/desktop-quickstart).

## Starting and finding projects

Choose **New project** on the title screen. Give it a name and choose a parent folder. If your home folder already has a `Projects` directory, you can use it or browse elsewhere. Check the full path before creating one empty folder. If a project already lives there, choose **Open a project folder** instead. Creating a new project inside another repository or guild is blocked to keep their save points separate. Git setup and any upload are separate decisions.

**Guild archive** remembers local shortcuts beyond the six recent projects. Search by project name or folder. Pin a favorite to the top or move a shortcut to **Archived** and restore it later. Removing a shortcut leaves all files in place. If a drive is offline, reconnect it. For a moved project, use **Find moved folder** and check the old and new paths. The new location goes through the usual checks the next time you open it. To switch projects from the game, leave full screen and choose **Change project**.

**新しいプロジェクト** で名前と親フォルダを選び、場所を確認すると空のフォルダが一つできます。保存やアップロードは別に選びます。既存のプロジェクトには **プロジェクトのフォルダを開く** を使います。**ギルドの書庫** では名前や場所で検索し、固定・保管・復元できます。一覧から外してもファイルは消えません。移動した場合は **移動先を探す** で新旧の場所を確認してください。ゲームからは全画面表示を解除して **プロジェクトを変える** を選びます。

The Windows installer is unsigned. If Windows blocks it, keep your protection settings on and use the [browser demo](../README.md) instead.

Windows 版のインストーラーは未署名です。Windows で起動を止められた場合は、安全設定を変えずに[ブラウザー版](../README.ja.md)をお試しください。

## How it fits together

| File | What it does |
|---|---|
| `src/main.js` | The window, the questions it asks, opening and closing a guild |
| `src/shell/` | The app's own page: start screen, what's missing, updates (English and Japanese, `words.js`) |
| `src/game.js`, `src/host.mjs` | Start the game's server with the Node in the app; stop it with everything it started |
| `src/tree.js` | Finds and stops a program's whole family tree |
| `src/env.js` | The current PATH, so a tool installed a minute ago is found |
| `src/folders.js` | Which folders are fine to open; turning on save points |
| `src/projects.js`, `src/settings.js` | Check local folder choices, create one approved directory and store shortcuts |
| `src/tools.js` | The two set-up commands the app can open, in a window the player can see |
| `src/updates.js` | Checks GitHub releases. `AUTO_INSTALL` stays off until the app is code-signed: then it only shows the version and a link |
| `src/verify.js` | Refuses an unsigned or badly signed desktop file (minisign / Ed25519) |

**Why a separate Node?** The Gatekeeper is a command Claude Code runs before every tool a hero uses, and the game builds it from the program it is running on. If that were the app itself, each check would try to open another window. It also lets the app switch off Electron's "run as Node" mode.

## Safety

- The game's page runs in its own sandboxed view with **no connection to the app**. It can reach the game's server and nothing else. The app's own page can only press a fixed list of buttons (`ACTIONS` in `main.js`).
- Pages can't use the camera, microphone, location or notifications, or read the clipboard. The game may copy to the clipboard, and its screenshot button can capture its own page only. Links open in the player's browser, `https` only.
- Drives, the home folder and system folders can't be opened as a project.
- Local save points include changes in the chosen project folder. A file staged in another folder or excluded from this save stays staged for the player's own Git tools.
- If the same file has a staged version and separate edits, the game stops before saving. Review both versions in Git before opening the project again.
- After you approve closing the app, a locked settings file can prevent it from remembering the window size. Project and cleanup errors still stop the operation. The packaged Windows test times the native close request separately from PowerShell startup and confirms both process exit within 30 seconds and cleanup.
- Closing during a battle asks first, then stops the heroes and everything they started. Repeated clicks wait for that decision and cleanup. Keep playing cancels all pending close requests. If the app crashes or is ended from Task Manager, the game notices and does the same.
- The idle launcher accepts a single native close. The Windows installer test closes both a practice guild and the launcher after a return from practice. It checks the exit code and remaining processes separately. A window disappearing or an Electron quit event alone cannot establish that Windows finished shutting down the app.
- Updates come only from this repository's GitHub releases. Until the app is code-signed, the app never downloads or installs them: it shows the new version and a link to the release page. `AUTO_INSTALL` in `src/updates.js` is the one switch that turns download-and-install back on; downloaded files must then pass the minisign check.

## Working on it

Windows builds, tests and local launches compile `scripts/ProcessList.cs` with the 64-bit .NET Framework compiler included with Windows. Run `npm test` or `npm start` in this folder before invoking individual Windows scripts directly. The installer carries the resulting read-only helper next to Node. The installed game never runs the compiler.

The helper takes a fresh Windows snapshot and reports only process IDs, parent IDs and creation times. The game checks the count and the reader’s identity before selecting descendants. An unreadable timestamp in the relevant branch can trigger one fresh snapshot within the same 15 seconds. If identity is still uncertain, cleanup fails and the app can report it.

Use the Node version in `desktop/package.json` under `bundledNode` for desktop builds and tests. Install the root dependencies first with `npm ci`. The build tools require a newer Node patch than the game's minimum.

```bash
cd desktop
npm ci
npm start          # runs the game from ../src with your own Node
npm test
node test/app/measure.mjs --runs 3   # size, speed and memory
```

The desktop overrides keep the build tools compatible. Keep `node-gyp` and `tar` together because the streaming extraction API changed in tar 8. Only the tools requesting minimatch 9 or 10 move to 11. Older consumers still call minimatch as a function. When updating the builder, run `npm ls node-gyp tar minimatch` and `npm test` here, then build the installer before retiring the overrides.

`npm run prepare-game && npm run dist -- --win nsis --x64` builds the installer on Windows, with the Node version named in `package.json` (`bundledNode`). To move to a newer Node, change it there and in `.github/workflows/desktop.yml`.

Pull requests that touch the game, the app or either release workflow build and try the installer on Windows (`test/app/windows.mjs`). Look under Artifacts for pictures and measurements when available. Only a passing run uploads the installer as `windows-installer-<attempt>`.

## Small, steady speed-ups

Each run also measures download and installed size, start-up time, and memory at rest and in a battle, shows them on the run's page, and **fails if one is clearly worse** than `budgets.json`. Sizes hardly vary, so they have little room; time and memory vary from machine to machine, so they have more. When a number improves, lower it in `budgets.json` so the gain is kept. When it's worth getting worse, raise it in the same pull request and say why.

Each `startup` line breaks the launcher and guild times into waiting for the page to appear, connecting the test driver and waiting for the screen to be ready. These times include polling. The browser also reports the time from click to navigation and milestones relative to the start of navigation. They overlap the driver timings. Compare several launches on the same machine and keep the original end-to-end measurements for the budget check.

## Releases

One merge does both. When `main` gets a new version, the Release workflow publishes to npm and creates the GitHub release as before, then builds and tests this app for the same version and attaches the installer to that release. Installed copies look there when they open and every six hours. A merge without a new version publishes nothing.

If the repository secret `DESKTOP_UPDATE_SIGNING_KEY` is set (a PKCS#8 Ed25519 PEM, or a base64 32-byte seed), CI signs `Fantasy-Code-RPG-Setup.exe`, its blockmap and `latest.yml` with minisign-compatible Ed25519 signatures and attaches the `.minisig` files. If the secret is absent, signing is skipped and the rest of the release is unchanged. Put the matching public key in `desktop/src/update-key.pub` before turning `AUTO_INSTALL` on. Do not create the secret from a pull request; add it in the repository settings when you are ready.

See [CODE_SIGNING_POLICY.md](../CODE_SIGNING_POLICY.md) for the SignPath Foundation policy. The SignPath GitHub Action is present only as a commented placeholder in `.github/workflows/desktop.yml`.

If the Windows job fails, npm is already out. Follow the [retry instructions](../docs/RELEASING.md#retrying-the-windows-job) to attach only the files that passed testing.

## Mac

The code runs on a Mac, but there is no Mac build yet. Apple only lets an app replace itself if it is signed, so automatic updates need an Apple Developer membership (US$99 a year), a Developer ID certificate and notarization. After that it needs a Mac build job and the update file for Mac. An unsigned Mac app would open only through System Settings › Privacy & Security › Open Anyway, and every update would be a manual download.

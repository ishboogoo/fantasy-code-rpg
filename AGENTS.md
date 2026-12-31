# Fantasy Code RPG guide for coding agents

## Start here

- For a device or agent change, follow [the shared development guide](docs/SHARED_DEVELOPMENT.md). Check the assigned PR and full commit before editing. Use current GitHub main for new work.

- Read [the working agreement](docs/COOPERATION.md) and check the [task card](docs/TASK_CARD.md) for scope, evidence and which agent reviews next. Keep private coordination outside the source tree.

- Check `git status --short --branch` and `git worktree list`. Work in the task's own worktree and preserve changes in other checkouts. Verify the current branch and base before editing.
- Read [the handoff](docs/HANDOFF.md) for context. Its commit, version and issue list are a snapshot. Check current code and GitHub before relying on them.
- Use [CONTRIBUTING.md](CONTRIBUTING.md), [the architecture](docs/ARCHITECTURE.md) and [maintenance guide](docs/MAINTAINING.md) for project rules. Check [decisions](docs/DECISIONS.md) and [the roadmap](ROADMAP.md) before changing player-visible behaviour.

## Make focused changes

- Keep TypeScript erasable so Node can run the source directly. Keep the core free of runtime dependencies.
- Keep `src/rules.ts`, `src/economy.ts` and `src/gate.ts` pure. Cover balance changes with a test showing the intended effect.
- Enforce permissions in adapters and hooks. Deny unknown tools, adapters and missing configuration. Document limits in the adapter's `enforcement` field. Heroes must never grade their own work.
- Keep English and Japanese text in sync. For player-visible changes, update the decision log and roadmap in the same change. Follow [the art guide](docs/ART_GUIDE.md) for new assets.

## Verify locally

Before installing dependencies or running outside contributions, inspect the diff, scripts, dependencies and workflows. Wait for the maintainer to approve the run. Use a disposable environment without account access, credentials or publishing permissions. See [outside contributions](docs/COOPERATION.md).

Use Node.js 22.18 or newer. Run these commands from the root of a fresh worktree with temporary game and CLI configuration. On Windows, point `GH_CONFIG_DIR` at an empty temporary directory and unset `GH_TOKEN` and `GITHUB_TOKEN` in the test process. Keep CLI credentials isolated even when a test uses a stand-in.

```sh
npm ci
npm run typecheck
npm test
node src/cli.ts demo --battles 20
npm --prefix desktop test
```

- Use temporary game data and mock heroes by default. Report failures, skips and the platform tested. Check relevant failures against the unchanged base before attributing them to a patch.
- On Windows, record the default test result first. Older fixtures may use Unix commands such as `true` and `test -f`. For diagnosis only, append Git for Windows' `usr/bin` to the test process's `PATH` and report that result separately. Leave machine settings unchanged.
- Exercise the entry point the player uses. For CLI packaging, run `npm pack`, install the local tarball in a temporary directory and run its local `fcrpg demo --battles 5`. For browser work, use `node src/cli.ts play --demo`. For desktop work, verify the Windows app itself in addition to its unit tests.
- For UI changes, capture before and after screenshots in English and Japanese at 1152x648, 1280x800 and 1920x1080. Check applicable CI jobs, including the Windows app, before merge.
- CLI fixtures and help output do not prove a live battle works. Follow [the CLI checklist](docs/CLI_VERIFICATION.md) only when a live run is authorized.

## Maintainer decisions

- Keep feature changes at the current main version. A new version on main can publish automatically. Get explicit maintainer approval for version bumps, tags, publishing, releases or merging `claude/release-v0.5.0`. See [the release guide](docs/RELEASING.md).
- The maintainer decides merges and reviews [code-owned files](.github/CODEOWNERS). Keep public issues, comments and social posts as drafts until authorized. Get approval before changing repository settings, using real accounts or keys, making live AI calls or incurring costs.
- Keep private notes, credentials and personal data out of the repository, logs and public messages.

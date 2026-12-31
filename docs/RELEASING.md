# Releasing Fantasy Code RPG

The package is `fantasy-code-rpg` on npm. It installs the `fcrpg` command.

Before a release, [check the optional artwork](OFFLINE_ART.md) against the installed tarball. The core must work offline without the pack. An art pack needs its own rights review and explicit distribution approval. The release workflow does not publish it.

## Before the first public release (once)

1. **Name check.** Search the official trademark databases for "Fantasy Code" in classes 9 (software) and 41 (games/entertainment):
   - Japan: [J-PlatPat](https://www.j-platpat.inpit.go.jp/) → 商標 → 簡易検索 → 「ファンタジーコード」 and "FANTASY CODE"
   - US: [USPTO Trademark Search](https://tmsearch.uspto.gov/)
   - EU: [EUIPO eSearch](https://euipo.europa.eu/eSearch/)
   - Anything live and close in those classes → talk to a trademark lawyer before launch, and pick another name if needed. Avoid naming or imitating other games' trademarks in marketing (titles, logos, signature monsters or items).
2. ✅ **Placeholders filled in:** GitHub owner `ishboogoo` in `package.json`, conduct contact in `CODE_OF_CONDUCT.md`, copyright holder Alex Ishiguro in `LICENSE`.
3. **GitHub repository.** Create an empty public repository named `fantasy-code-rpg`, then push:
   ```bash
   git remote add origin https://github.com/ishboogoo/fantasy-code-rpg.git
   git push -u origin main
   ```
   In **Settings**:
   - **General** → Features: turn on Issues and Discussions.
   - **Code security** → turn on Private vulnerability reporting (SECURITY.md points people there), Dependabot alerts and secret scanning.
   - **Branches** → add a rule for `main`: require a pull request and the CI check to pass.
   - **About** (the gear on the repo's front page): description, topics `ai-agents`, `claude-code`, `codex`, `gemini-cli`, `rpg`, and the cover image under Settings → General → Social preview (`assets/brand/cover.png`).
   - **Labels**: create `quest:slime`, `quest:goblin`, `quest:orc`, `quest:dragon` (CONTRIBUTING.md mentions them) and add a few starter issues labelled `quest:slime`.
4. **npm account.** Create an account at npmjs.com, turn on two-factor authentication, then on your computer run `npm login`.

## First publish (by hand, once)

npm only lets you set up automatic publishing for a package that already exists, so the first version goes out from your computer:

```bash
git clone https://github.com/ishboogoo/fantasy-code-rpg.git && cd fantasy-code-rpg
npm install
npm test
npm pack --dry-run          # check the file list: dist/ including dist/web/, src/web/fonts/, assets/, README, LICENSE, CHANGELOG
npm publish --access public # asks for your 2FA code
git tag v0.2.0 && git push origin v0.2.0
```

Then create the release on GitHub (Releases → Draft a new release → tag `v0.2.0`, new tag on `main` → Publish). That makes the tag, and the **Release** workflow sees 0.2.0 is already on npm, skips publishing, and fills in the release notes from the changelog.

Finally, check it works the way a new player gets it, in a fresh folder:

```bash
npx fantasy-code-rpg@latest demo
npx fantasy-code-rpg@latest play --demo
```

## Turn on automatic publishing (once, right after the first publish)

On npmjs.com → your package → **Settings** → **Trusted Publisher** → GitHub Actions:
- Organization or user: `ishboogoo`
- Repository: `fantasy-code-rpg`
- Workflow filename: `release.yml`

Save. From now on, no npm token lives anywhere: GitHub proves to npm that the release workflow is publishing, and npm adds a provenance badge to each version. A new trusted publisher must be used within 2 days or it expires, so do the next release soon after, or re-save it later. Then, under the package's Settings, set publishing access to require 2FA and disallow tokens.

## Rehearse a release locally

Use a clean worktree on the reviewed commit, temporary game and CLI profiles and the Node version specified by `desktop/package.json` in `bundledNode`. Keep the version unchanged for the rehearsal. Run the [contributor checks](../AGENTS.md), including the Windows app and Linux gameplay, and use the following packaging checks.

1. Run `npm ci` at the root and `npm --prefix desktop ci`. Run `npm --prefix desktop ls node-gyp tar minimatch` and `npm --prefix desktop test` with the build tools installed.
2. Run `npm pack --dry-run` and check that the compiled CLI, web assets, fonts, licence, README and changelog are present. Exclude private projects, credentials, local profiles and the optional paintings.
3. Run `npm pack`. Install that exact tarball under a new temporary prefix, then run its own `fcrpg demo --battles 5`. Use the same installation for the [offline artwork checks](OFFLINE_ART.md). Build the pack from this commit and compare its checksum with the one the game expects.
4. In a temporary project made by the last published version, check that the new game can read a saved guild and a pending draft. Verify that older drafts need a decision on each goal. Keep the original folder and private copies available until review is complete.
5. On Windows, run `npm --prefix desktop run prepare-game` and `npm --prefix desktop run dist -- --win nsis --x64`. Check the installer in the Windows CI job, which covers install, play, process cleanup and uninstall on an isolated machine. Check English and Japanese. Record the signing state and the tested file hashes.

Prepare the player notes in the Unreleased section. Include changes to commands and saved guilds, costs and any remaining limitations. Keep rehearsal artifacts private. The current release workflow publishes npm and GitHub release notes before building the Windows installer. It does not attach the optional artwork file. Review rights, the final checksum and the intended distribution separately before offering an artwork download.

## Retrying the Windows job

The Windows job records the installer, blockmap, update manifest and any signatures before installation. It checks their hashes again after the app tests, performance checks and uninstall pass. It uploads these files together as `windows-installer-<attempt>`. A failed test can still leave pictures and measurements for diagnosis.

1. If Windows testing fails, investigate the failure before choosing **Re-run failed jobs**. A new Windows attempt must pass every check before it can supply an installer.
2. If only attachment failed, retry that job. It uses the artifact ID and checksum from the successful Windows job, even when the retry has a different attempt number. If that artifact has expired or its outputs are missing, rerun the Windows job and its dependents. Never select an archive by name or substitute a local rebuild.
3. The attachment job checks the contents and update metadata, then confirms GitHub's file hashes before publishing `latest.yml` last. A failed upload can leave a partial set. Check the release against the successful artifact before announcing it. If the existing release has signatures, keep signing enabled for the retry.

Run `npm --prefix desktop test` after installing the desktop dependencies to exercise these paths offline with a simulated GitHub release.

## Every release after that

Releases happen by themselves when a new version reaches `main`:

1. After explicit maintainer approval of the version and publication, start from the reviewed main commit. In a pull request, move the approved Unreleased notes under `## [x.y.z]` in `CHANGELOG.md`, then bump the version with `npm version x.y.z --no-git-tag-version`. Check the notes between that heading and the next `## [` heading. The workflow copies only those lines to GitHub.
2. Repeat the packaging checks on the versioned commit. Check independent review, code-owner approval, required CI, the speed comparison and the Windows installer before the maintainer authorizes the merge.

The **Release** workflow sees that `main` carries a version with no tag yet, runs the tests, publishes it to npm (with provenance, through trusted publishing), and creates the `vx.y.z` tag and GitHub release with the changelog section as notes. For a new version arriving on `main`, a missing version heading stops publication. An empty section still passes this check.

A manually pushed `v*` tag also triggers publication. It must match `package.json` and skips the changelog heading check. Get separate maintainer approval before creating any release or tag.

Version numbers: until 1.0, bump the **minor** number (0.3.0) for anything that changes commands or saved guilds, and the **patch** number (0.2.1) for fixes.

## If something goes wrong

- **Bad version on npm:** `npm deprecate fantasy-code-rpg@x.y.z "Broken, use x.y.(z+1)"`, then publish a fix. Unpublishing is only possible within 72 hours and blocks that version number forever, so prefer deprecate.
- **Release workflow fails at publish:** check the trusted publisher settings match exactly (user, repository, `release.yml`).
- **Security report:** answer within 7 days (SECURITY.md promises that), fix in a private fork from the advisory, then release and publish the advisory.

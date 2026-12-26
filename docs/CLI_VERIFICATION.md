# Verify Codex CLI and Gemini CLI on a real install

Issues [#3](https://github.com/ishboogoo/fantasy-code-rpg/issues/3) and [#4](https://github.com/ishboogoo/fantasy-code-rpg/issues/4) are done only after someone runs a real battle on a real install. This page is the checklist. Fixture tests in `test/codex-adapter.test.ts` and `test/gemini-adapter.test.ts` cover parsers and error paths; they do not replace a live run.

`fcrpg doctor` and `fcrpg test` never print API keys. If a check fails, they name the install command, the login command, and the environment-variable fallback.

## Before you start

```bash
fcrpg doctor
fcrpg test codex
fcrpg test gemini-cli
```

| CLI | Install | Sign in | API-key fallback |
|---|---|---|---|
| Codex CLI | `npm install -g @openai/codex` | `codex login` | `CODEX_API_KEY` or `OPENAI_API_KEY` |
| Gemini CLI | `npm install -g @google/gemini-cli` | run `gemini` and sign in with Google | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |

On Windows PowerShell, set a key with `$env:CODEX_API_KEY="your-key"` (same pattern for the other names). Do not paste the key into a ticket or a PR.

## Codex CLI (#3)

Record the version: `codex --version`.

1. `codex exec --help` lists `exec`, `--json`, `--sandbox`, `--skip-git-repo-check`, `-c` / `--config`, and `--model`. Sandbox modes include `read-only` and `workspace-write`.
2. `codex login status` reports a signed-in account, or `CODEX_API_KEY` is set.
3. Recruit a Novice Codex hero and start a quest that needs a write. Wait mode should ask before the write. `fcrpg allow` and `fcrpg deny` both work.
4. The stop gate fires: a hero cannot finish without proof (`no proof, no victory`).
5. A T1+ hero runs under `--sandbox workspace-write`. A T0 hero runs under `--sandbox read-only`.
6. Note the Codex version in the pull request.

The adapter runs `codex exec --json --sandbox <mode> --skip-git-repo-check …` and reads JSONL events (`thread.started`, `item.completed` with `agent_message`, `turn.completed` with `usage`). A missing `codex` binary, a logged-out CLI, a 429 / quota error, and a timeout each produce a fix step instead of a raw stack trace.

## Gemini CLI (#4)

Record the version: `gemini --version`.

1. `gemini --help` lists `-p`, `--output-format` (`stream-json`), `--approval-mode` (`default`, `auto_edit`, `yolo`), `--sandbox`, and `--model`.
2. A Google login is saved under `~/.gemini/`, or `GEMINI_API_KEY` is set.
3. Recruit a Novice Gemini hero. Wait mode should ask before a write. Allow and deny both work.
4. The AfterAgent stop gate fires.
5. Settings written for Gemini hooks (`BeforeTool`, `AfterAgent`) match the installed version. See `geminiHooks` in `src/hooks.ts`.
6. Note the Gemini CLI version in the pull request.

The adapter runs `gemini -p … --output-format stream-json --approval-mode <mode>` and reads `init`, `message`, `tool_use`, `tool_result`, `error`, and `result` events. ANSI colour, chunked lines, missing usage fields, a missing binary, auth failure, 429, and timeout are handled with the same kind of fix steps as Codex.

## What a pull request should say

- The Codex and Gemini versions you actually ran, or that the live CLIs were not installed.
- Which checklist rows passed.
- That `package.json` stays at the current version unless the maintainer asked for a release.

Do not close #3 or #4 from fixture tests alone.

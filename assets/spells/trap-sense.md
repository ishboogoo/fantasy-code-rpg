---
name: trap-sense
key: trap-sense
title: Trap Sense
title-ja: 罠感知
description: Looks through a change for bugs and security holes.
description-ja: 変更の中から、バグと安全上の穴を探します。
author: Sentry (getsentry/skills)
licence: Apache-2.0
source: https://github.com/getsentry/skills/tree/24361e7/skills/find-bugs
version: 1
changes: Finds the changes from the battle, not from GitHub. A hero may fix what its quest covers.
changes-ja: GitHubではなく、この戦いの変更を調べるようにしました。クエストの範囲なら、見つけたものを直せます。
summary-ja: この戦いで変わったところをすべて読み、入力、データベース、ログイン、外部とのやりとりなどを洗い出します。安全の確認項目をファイルごとに調べ、本当に問題かどうかを周りのコードで確かめます。大事な順に、場所、理由、直し方をつけて報告します。問題がなければ、ないと言います。
---

# Find Bugs

Review the changes made in this battle for bugs, security vulnerabilities, and code quality issues.

## Phase 1: Complete Input Gathering

1. Get the FULL diff of this battle: `git diff` against the commit the battle started from (the `FCRPG_BASE` environment variable holds it)
2. If the output is truncated, or your rank doesn't let you run the command, read each changed file individually until you have seen every changed line
3. List all files modified in this battle before proceeding

## Phase 2: Attack Surface Mapping

For each changed file, identify and list:

* All user inputs (request params, headers, body, URL components)
* All database queries
* All authentication/authorization checks
* All session/state operations
* All external calls
* All cryptographic operations

## Phase 3: Security Checklist (check EVERY item for EVERY file)

* [ ] **Injection**: SQL, command, template, header injection
* [ ] **XSS**: All outputs in templates properly escaped?
* [ ] **Authentication**: Auth checks on all protected operations?
* [ ] **Authorization/IDOR**: Access control verified, not just auth?
* [ ] **CSRF**: State-changing operations protected?
* [ ] **Race conditions**: TOCTOU in any read-then-write patterns?
* [ ] **Session**: Fixation, expiration, secure flags?
* [ ] **Cryptography**: Secure random, proper algorithms, no secrets in logs?
* [ ] **Information disclosure**: Error messages, logs, timing attacks?
* [ ] **DoS**: Unbounded operations, missing rate limits, resource exhaustion?
* [ ] **Business logic**: Edge cases, state machine violations, numeric overflow?

## Phase 4: Verification

For each potential issue:

* Check if it's already handled elsewhere in the changed code
* Search for existing tests covering the scenario
* Read surrounding context to verify the issue is real

## Phase 5: Pre-Conclusion Audit

Before finalizing, you MUST:

1. List every file you reviewed and confirm you read it completely
2. List every checklist item and note whether you found issues or confirmed it's clean
3. List any areas you could NOT fully verify and why
4. Only then provide your final findings

## Output Format

**Prioritize**: security vulnerabilities > bugs > code quality

**Skip**: stylistic/formatting issues

For each issue:

* **File:Line** - Brief description
* **Severity**: Critical/High/Medium/Low
* **Problem**: What's wrong
* **Evidence**: Why this is real (not already fixed, no existing test, etc.)
* **Fix**: Concrete suggestion
* **References**: OWASP, RFCs, or other standards if applicable

If you find nothing significant, say so - don't invent issues.

Fix a finding only when it is part of your quest. Report every other finding in your handoff.

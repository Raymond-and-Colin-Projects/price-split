# Review: TASK-001 (Round 2)

- **Task**: `.team/tasks/TASK-001-github-actions-ci.md` (`PS-1`)
- **Reviewer**: `reviewer`
- **Verdict**: `APPROVED`
- **Date**: 2026-12-28

## Files Audited

- `.agents/scripts/no-comments-guard.mjs`
- `.github/workflows/ci.yml`
- `.team/handoffs/TASK-001-backend-to-docs.md`

## Guardrail & Baseline Checks

- [x] No new or modified code comments (`node .agents/scripts/no-comments-guard.mjs --files .agents/scripts/no-comments-guard.mjs .github/workflows/ci.yml` exited `0`; `node .agents/scripts/no-comments-guard.mjs --base HEAD~1` exited `0`; `git diff` manually verified)
- [x] Scope matches task boundaries (`.github/workflows/ci.yml`, `.agents/scripts/no-comments-guard.mjs`, `.team/handoffs/TASK-001-backend-to-docs.md`)
- [x] ESLint (`npx eslint .agents/scripts/no-comments-guard.mjs`), YAML validation (`.github/workflows/ci.yml`), and unit tests (`npx vitest run tests/no-comments-guard.test.ts`: 8/8 passing) all pass
- [x] All 4 Round 1 blocking findings and all 4 actionable non-blocking suggestions verified resolved

## Round 1 Blocking Findings Verification

1. **Copy-detection (`-C`) guardrail bypass — RESOLVED** (`.agents/scripts/no-comments-guard.mjs:967-979, 1007-1017`):
   - `-C` removed from `git diff` (keeping `-M` for renames), and base comparison uses an explicit allow-list (`entry.status === "M" || entry.status === "R" || entry.status === "T"`), so even when `diff.renames=copies` is configured in Git, copied files (`C`) are scanned with `beforeText = ""`. Verified in a temporary repo with `diff.renames=copies`.
   - `.team/handoffs/TASK-001-backend-to-docs.md` updated to document `C` handling.
2. **Subdirectory invocation silently skipping files — RESOLVED** (`.agents/scripts/no-comments-guard.mjs:752-765, 827-840, 954-1017`):
   - `resolveGitTopLevel` resolves `git rev-parse --show-toplevel` and executes all git commands against `gitTopLevel`, with `--full-tree` passed to `git ls-tree` as defense in depth. Verified invoking `--base` from `sub/` detects violations with exit `1`.
3. **Fail-open exit `0` on git errors / non-git dir / unresolvable `headRef` — RESOLVED** (`.agents/scripts/no-comments-guard.mjs:738-765, 784-806, 827-840, 954-985, 1141-1158`):
   - `resolveGitTopLevel`, `resolveCommitStrict`, `isRegularFileInTree`, `readGitBlobStrict`, and `git diff` all throw descriptive errors on failure; `runCli` catches them, writes to `stderr`, and exits `2`. Verified against a non-git directory and an empty git repo with unborn `HEAD` (both exit `2`).
4. **Unresolvable symbolic `--base <ref>` silently falling back — RESOLVED** (`.agents/scripts/no-comments-guard.mjs:702-704, 842-919`):
   - Automatic fallback to `${headSha}~1` / empty tree is now restricted strictly to all-zero null SHAs (`/^0{40}(?:0{24})?$/`), unresolvable full 40/64-char hex commit SHAs (`FULL_HEX_GIT_SHA`), and `HEAD~1` / `HEAD^` / `HEAD^1` on a single-commit root repo, with explicit `Warning: ...` messages emitted to `stderr` on every fallback.
   - Typo symbolic refs (`origin/mian`) and short non-existent refs (`0`) fail closed with exit `2` (verified locally).
   - `.team/handoffs/TASK-001-backend-to-docs.md` updated to document fail-closed behavior, fallback rules, and exit codes.

## Findings

### Blocking (Must Fix Before Acceptance)
- _None_

### Non-Blocking Suggestions
- _None_ (all Round 1 hardening items were applied: `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`, `npx --no-install`, repo-relative paths passed to `isCodebaseFile`/`findAddedComments` verified under a `/build/` parent path, and tightened `ZERO_GIT_SHA` regex).

## Assumptions & Edge Cases Checked

- **Adversarial Round 2 test matrix (executed in isolated temp repos)**:
  - Copy-from-modified-legacy-file with `git config diff.renames copies` inside a `/build/` host parent directory -> detected (`sub/copied.ts` flagged, exit `1`).
  - Subdirectory CLI invocation (`cwd = <repo>/sub`) -> detected (`sub/copied.ts` flagged, exit `1`).
  - Non-git directory -> fails closed (`exit 2`, error on `stderr`).
  - Unborn `HEAD` (`git init` with 0 commits) -> fails closed (`exit 2`, error on `stderr`).
  - Typo symbolic ref (`origin/mian`) and short ref (`0`) -> fail closed (`exit 2`, error on `stderr`).
  - All-zero 40-char SHA and unreachable 40-char hex SHA -> emit `stderr` warning and fall back to `${headSha}~1`.
  - Single-commit root repository with `--base HEAD~1` -> emits `stderr` warning, falls back to empty tree, and flags initial-commit comments (`exit 1`).
- **Workflow & security**: `.github/workflows/ci.yml` validated cleanly (`contents: read`, no shell expression injection, `fetch-depth: 0`, `cancel-in-progress` scoped off `main`, `npx --no-install next typegen` + `npx --no-install tsc --noEmit`, secret-free placeholder Supabase build env vars).
- **Next pipeline step**: Ready for `tester` to add comprehensive unit/integration tests for `scanGitRefDiff` and `--base` CLI mode in `tests/no-comments-guard.test.ts`.

# Review: TASK-001 (Round 1)

- **Task**: `.team/tasks/TASK-001-github-actions-ci.md` (`PS-1`)
- **Reviewer**: `reviewer`
- **Verdict**: `CHANGES_REQUESTED`
- **Date**: 2026-12-28

## Files Audited

- `.agents/scripts/no-comments-guard.mjs`
- `.github/workflows/ci.yml`
- `.team/handoffs/TASK-001-backend-to-docs.md`

## Guardrail & Baseline Checks

- [x] No new or modified code comments (`node .agents/scripts/no-comments-guard.mjs --files .agents/scripts/no-comments-guard.mjs .github/workflows/ci.yml` exited `0`; `git diff -- .agents/scripts/no-comments-guard.mjs` verified manually)
- [x] Scope matches task boundaries (`.github/workflows/ci.yml`, `.agents/scripts/no-comments-guard.mjs`, handoff doc; zero edits to out-of-scope UI or CD files)
- [x] Workflow YAML validity, ESLint on `.agents/scripts/no-comments-guard.mjs`, and existing unit tests (`tests/no-comments-guard.test.ts`: 8/8 passing) verified
- [x] GitHub Actions security checked (no shell expression injection, `contents: read` least privilege, `env:` variable quoting, safe placeholder Supabase build env vars, `GEMINI_API_KEY` only read at request time, Next.js 16 `npx next typegen` before `npx tsc --noEmit`)
- [ ] `--base <git-ref>` guardrail enforcement is fail-closed and free of bypasses (blocked by findings below)

## Findings

### Blocking (Must Fix Before Acceptance)

1. **Copy detection (`-C`) allows newly created files to bypass the zero-comments guardrail**
   - **Location**: `.agents/scripts/no-comments-guard.mjs:854`, `.agents/scripts/no-comments-guard.mjs:890-898`, `.team/handoffs/TASK-001-backend-to-docs.md:62`
   - **Problem**: `scanGitRefDiff` runs `git diff --name-status -z -M -C ...` and only excludes `entry.status !== "A"` when loading `beforeText` from `baseTree:entry.oldPath`. When a PR modifies a legacy file containing comments (e.g., `lib/supabase/server.ts`) and creates a **brand-new file** copied from it in the same diff, Git emits `C<score> <oldPath> <newPath>`. `beforeText` is populated with the legacy file's contents, so copied comments in the new file are matched as unchanged lines and pass with `0` violations (reproduced locally: `C070 legacy.ts brand-new.ts` -> `scanGitRefDiff` returned `[]`). This violates `.agents/rules/no-code-comments.md` (legacy exemptions apply only to untouched lines of existing files, never new files) and diverges from `PreToolUse` (`write_file`) and `scanGitWorkingTree`.
   - **Required Fix**: Remove `-C` from `git diff` arguments (keep `-M` for renames) AND explicitly exclude copies in the `beforeText` condition (`entry.status !== "A" && entry.status !== "C"`) so global `diff.renames=copies` user/runner configs also treat copied files as newly added (`beforeText = ""`). Update `.team/handoffs/TASK-001-backend-to-docs.md` to document that `C` is treated as a new file.

2. **Running `--base` from a repository subdirectory silently skips every changed file and exits `0`**
   - **Location**: `.agents/scripts/no-comments-guard.mjs:766-773`, `.agents/scripts/no-comments-guard.mjs:833-881`
   - **Problem**: `git diff --name-status` always outputs repository-root-relative paths (e.g., `sub/b.ts`), while `isRegularFileInTree` runs `git ls-tree -z <ref> -- <relPath>` against `resolvedRoot` without resolving the git top-level or passing `--full-tree`. When invoked from any subdirectory (e.g., `cwd = <repo>/sub`), `git ls-tree` resolves `<relPath>` relative to `cwd`, finds nothing, returns `false`, and skips every file silently (reproduced locally: `sub/b.ts` with `// smuggled comment` exited `0` with `0 added comments since HEAD~1`).
   - **Required Fix**: Resolve the git repository top-level via `git rev-parse --show-toplevel` at the start of `scanGitRefDiff` (and/or pass `--full-tree` to `git ls-tree`), and use the resolved git top-level as the git working directory for all commands in `scanGitRefDiff`.

3. **Fail-open exit `0` when git fails, outside a git repo, or when `headRef` cannot be resolved**
   - **Location**: `.agents/scripts/no-comments-guard.mjs:834-838`, `.agents/scripts/no-comments-guard.mjs:861-863`, `.agents/scripts/no-comments-guard.mjs:1017-1029`
   - **Problem**: If `scanGitRefDiff` runs outside a git repo, hits a git failure (such as `dubious ownership` / `safe.directory` in a CI container or `ENOBUFS`), or cannot resolve `headRef`, it swallows the error and returns `[]`. `runCli` then reports `No-code-comments guardrail passed (0 added comments since ...)` and exits `0` (reproduced locally: `(cd /tmp && node ... --base totally-bogus-ref)` exited `0`). A CI compliance guardrail must fail closed on execution errors.
   - **Required Fix**: Throw a descriptive error from `scanGitRefDiff` if the git repo top-level or `headRef` cannot be resolved, or if `git diff` fails; catch it in `runCli` (`--base` branch), print the error to `stderr`, and exit `2`.

4. **Unresolvable arbitrary `--base <ref>` (typos / unfetched branches) silently falls back to `HEAD~1` and exits `0`**
   - **Location**: `.agents/scripts/no-comments-guard.mjs:775-797`, `.agents/scripts/no-comments-guard.mjs:1017-1029`
   - **Problem**: `resolveComparisonBase` silently falls back to `${headSha}~1` for *any* unresolvable `baseRef` without failing or warning. In a multi-commit PR where commit 1 adds a comment and commit 2 edits `README.md`, running `--base origin/mian` (typo) or referencing an unfetched branch silently checks only `HEAD~1..HEAD` and prints `No-code-comments guardrail passed (0 added comments since origin/mian)` with exit `0` and empty `stderr` (reproduced locally).
   - **Required Fix**: Restrict automatic `HEAD~1` / empty-tree fallback to legitimate CI edge cases only:
     - All-zero null SHA (`/^0{40}(?:0{24})?$/`),
     - Unresolvable full 40- or 64-character hex commit SHA (force-pushed / pruned `github.event.before`), or
     - `HEAD~1` / `HEAD^` when `${headSha}~1` does not exist (single-commit root repository).
     Emit a clear warning to `stderr` whenever a fallback is taken. For any other unresolvable symbolic ref (e.g., typo branch/tag name), fail closed (throw / exit `2`) with a clear error message. Update `.team/handoffs/TASK-001-backend-to-docs.md` to document the updated contract and exit codes.

### Non-Blocking Suggestions

1. **Avoid canceling in-flight `push` runs on `main`** (`.github/workflows/ci.yml:14`): Because `Check no added code comments` diffs `PUSH_BEFORE_SHA..HEAD`, `cancel-in-progress: true` on `push` to `main` can cancel run 1 (`A..B`) when run 2 (`B..C`) starts quickly, skipping the push-triggered comment audit of `A..B`. Consider `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` so PR runs cancel stale commits while `main` push runs finish sequentially.
2. **Avoid host-path sensitivity in `isCodebaseFile`** (`.agents/scripts/no-comments-guard.mjs:874-900`): Passing `path.join(resolvedRoot, entry.newPath)` to `isCodebaseFile` and `findAddedComments` checks parent directory segments outside the repo against `IGNORED_PATH_SEGMENTS` (`build`, `dist`, `out`, `coverage`). If a workspace path contains `/build/` or `/dist/`, every file in the repo would be ignored. Pass repo-relative `entry.newPath` / `entry.oldPath` instead (neither `isCodebaseFile` nor `findAddedComments` performs filesystem I/O).
3. **Tighten `ZERO_GIT_SHA` regex** (`.agents/scripts/no-comments-guard.mjs:702`): Change `/^0+$/` to `/^0{40}(?:0{24})?$/` so a hypothetical short ref named `0` is not misclassified as a null SHA.
4. **Prevent accidental remote downloads with `npx`** (`.github/workflows/ci.yml:58-59`): Consider `npx --no-install next typegen` and `npx --no-install tsc --noEmit` (or adding a `typecheck` script in `package.json`).
5. **Node 22 CI vs. Node 24 local types awareness** (`.github/workflows/ci.yml:32`): All dependencies in `package-lock.json` (`next@16.5.1`, `eslint@10.17.0`, `vitest@5.1.2`, `@google/genai@3.9.0`, `@supabase/supabase-js@2.120.0`) support Node 22.13+, matching `TASK-001`. Note that `@types/node@24.19.5` allows Node 24-only APIs during `tsc`; CI running on Node 22 will catch runtime mismatches during tests/build.

## Assumptions & Edge Cases Checked

- **GitHub Actions security**: Verified no `${{ ... }}` interpolation inside `run:` scripts, `permissions: contents: read`, no `pull_request_target`, double-quoted shell variables, `set -e` compatibility, and no secrets needed for `npm run build` (verified every `process.env` usage in `app/`, `lib/`, `components/`, and `proxy.ts`).
- **Command / option injection**: Verified `execFileSync("git", args)` avoids shell execution; verified `--base` CLI parsing rejects missing values, extra args, empty values, and values starting with `-`; verified `--` separator is passed to `git diff` and `git ls-tree`.
- **Git edge cases**: Checked three-dot `merge-base` PR isolation, detached `HEAD` (GitHub `refs/pull/<n>/merge`), all-zero `before` SHA, single-commit root repo, force-push pruned `before` SHA, Next.js `[code]` dynamic route bracket paths with `git ls-tree -z`, symlinks (`120000`) and submodules (`160000`), file renames (`R`), copies (`C`, **blocking bypass found**), subdirectory invocation (**blocking skip found**), non-git/error fail-open (**blocking found**), and typo symbolic refs (**blocking found**).
- **Next.js 16 typechecking & build**: Verified against `node_modules/next/dist/docs/app/api-reference/cli/next.md` that `npx next typegen` generates `.next/types` and gitignored `next-env.d.ts` before `npx tsc --noEmit`, and `next.config.ts` does not require runtime secrets.

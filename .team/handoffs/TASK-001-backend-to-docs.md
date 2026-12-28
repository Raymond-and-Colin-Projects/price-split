# Handoff: TASK-001 (backend -> docs)

- **Task**: `.team/tasks/TASK-001-github-actions-ci.md` (`PS-1`)
- **From**: `backend`
- **To**: `docs` (also referenced by `reviewer` and `tester`)
- **Date**: 2026-12-28

## Summary of Changes

- **`.github/workflows/ci.yml`** (created): GitHub Actions CI workflow running no-comments check, ESLint, Next.js typegen + TypeScript strict check, Vitest unit tests, and production Next.js build on `pull_request` and `push` to `main`.
- **`.agents/scripts/no-comments-guard.mjs`** (modified): Added exported fail-closed `scanGitRefDiff(repoRoot, baseRef, headRef = "HEAD")` helper and `--base <git-ref>` (also `--base=<git-ref>`) CLI mode for PR/push committed-diff comment auditing.

## Interface / Contract Details

### 1. GitHub Actions CI Workflow (`.github/workflows/ci.yml`)

- **Workflow name**: `CI`
- **Triggers**:
  - `pull_request` (all pull requests)
  - `push` on branch `main`
- **Permissions**: `contents: read` (least privilege)
- **Concurrency**:
  - `group: ${{ github.workflow }}-${{ github.ref }}`
  - `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` (cancels superseded in-progress PR runs while allowing sequential `push` runs on `main` to finish so `PUSH_BEFORE_SHA..HEAD` audits are not skipped)
- **Job**: `ci` (`Lint, Typecheck, Test, and Build`)
  - **Runner**: `ubuntu-latest`
  - **Timeout**: `15` minutes
  - **Job env**: `NEXT_TELEMETRY_DISABLED: "1"`
- **Steps (in order)**:
  1. `Checkout repository` — `actions/checkout@v4` with `fetch-depth: 0` (full history required so base refs and merge-bases resolve accurately).
  2. `Setup Node.js` — `actions/setup-node@v4` with `node-version: 22` and `cache: npm`.
  3. `Install dependencies` — `npm ci`.
  4. `Check no added code comments` — passes `github.event_name`, `github.event.pull_request.base.sha`, and `github.event.before` via step `env:` (avoiding shell expression injection) and selects `BASE_REF`:
     - On `pull_request` (when `PR_BASE_SHA` is non-empty): `PR_BASE_SHA`
     - On `push` (when `PUSH_BEFORE_SHA` is non-empty and not all-zero `0000000000000000000000000000000000000000`): `PUSH_BEFORE_SHA`
     - Fallback (e.g., initial branch push with all-zero `before`): `HEAD~1`
     - Runs: `node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"`
  5. `Lint` — `npm run lint`
  6. `Typecheck` — `npx --no-install next typegen` followed by `npx --no-install tsc --noEmit` (Next.js 16 generates gitignored `next-env.d.ts` and `.next/types/routes.d.ts` for `LayoutProps` / `PageProps` before `tsc` runs on a fresh runner, and `--no-install` prevents unexpected remote downloads).
  7. `Run unit tests` — `npm test`
  8. `Build production bundle` — `npm run build` with placeholder env vars and **no repository secrets required**:
     - `NEXT_PUBLIC_SUPABASE_URL: https://placeholder.supabase.co`
     - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: sb_publishable_ci_placeholder`
     - `GEMINI_API_KEY` is intentionally unset (receipt OCR route checks it only at request time).

### 2. No-Comments Guard `--base` Mode (`.agents/scripts/no-comments-guard.mjs`)

- **CLI usage**:
  - `node .agents/scripts/no-comments-guard.mjs --base <git-ref>`
  - `node .agents/scripts/no-comments-guard.mjs --base=<git-ref>`
  - Existing modes unchanged: `--diff` (default, uncommitted working tree) and `--files <paths...>`.
- **CLI exit codes**:
  - `0`: Zero added/modified comments in the diff range.
  - `1`: One or more newly added or modified comments detected in codebase files; prints file paths, line numbers, and comment previews to `stderr`.
  - `2`: Usage or execution error — missing/invalid `<git-ref>`, value starting with `-`, unexpected extra args, non-git directory, git execution error, unresolvable `HEAD`, or unresolvable symbolic `baseRef` (fails closed with descriptive error printed to `stderr`).
- **Exported JS helper**:
  - `scanGitRefDiff(repoRoot, baseRef, headRef = "HEAD")` -> `Array<{ filePath: string; violations: Comment[] }>` (same return shape as `scanGitWorkingTree(repoRoot)`).
  - Throws an `Error` on non-git directories, git command failures, unresolvable `headRef`, or unresolvable symbolic `baseRef`.

## Assumptions & Edge Cases

- **Fail-closed execution & subdirectory support**: `scanGitRefDiff` resolves the canonical repository top-level via `git rev-parse --show-toplevel` and executes all git commands against that root (with `--full-tree` on `git ls-tree` as defense in depth), so invoking `--base` from any repository subdirectory scans all changed files accurately and non-git / broken-git environments fail closed (throw / exit `2`).
- **Three-dot (`merge-base`) vs. two-dot resolution**: When `baseRef` resolves to a commit, `scanGitRefDiff` computes `git merge-base <baseSha> <headSha>` first (preventing unrelated commits on the target branch after branching from polluting PR diffs) and reads `beforeText` from that merge-base tree. If `merge-base` fails (unrelated histories or shallow graft), it emits a warning to `stderr` and falls back to `<baseSha>..<headSha>`.
- **Restricted CI fallback rules (with `stderr` warnings)**: Automatic fallback to `<headSha>~1` (or the empty tree via `git hash-object -t tree --stdin` if `HEAD` has no parent) is restricted strictly to:
  1. All-zero null SHA (`/^0{40}(?:0{24})?$/`) — initial branch push `github.event.before`.
  2. Unresolvable full 40- or 64-character hex commit SHA (`FULL_HEX_GIT_SHA`) — force-pushed/pruned `github.event.before` or shallow clone missing an older SHA.
  3. `HEAD~1`, `HEAD^`, or `HEAD^1` when `${headSha}~1` does not exist — single-commit root repository.
  - Every fallback writes a clear `Warning: ...` line to `stderr`.
  - Any other unresolvable ref (e.g., typo branch/tag `origin/mian`, short non-existent ref `0`) **fails closed** (throws / exits `2`).
- **File statuses handled (`git diff --name-status -z -M --no-ext-diff`)**:
  - `A` (Added): `beforeText = ""`, flags all comments in the new file.
  - `C` (Copied, e.g., if runner git config sets `diff.renames=copies`): treated as a newly created file (`beforeText = ""`) so copying a legacy file with comments into a new file cannot bypass the guardrail (`-C` is intentionally omitted from `git diff`).
  - `M` (Modified): compares `baseTree:<path>` vs `headSha:<path>`, preserving untouched legacy comments while catching added or edited comments.
  - `R` (Renamed, via `-M`): compares `baseTree:<oldPath>` vs `headSha:<newPath>` when `oldPath` is also a codebase file; if renamed from a non-codebase file (e.g., `.md` -> `.ts`), `beforeText = ""` so comments entering the codebase are caught.
  - `T` (Type change): skips entries that become symlinks/submodules; treats regular files converted from non-regular entries as `beforeText = ""`.
  - `D` (Deleted): skipped.
- **Host-path immunity, non-regular entries, and Next.js bracket routes**: Repo-relative paths (`entry.newPath` / `entry.oldPath`) are passed to `isCodebaseFile` and `findAddedComments` so parent host directories named `build`, `dist`, `out`, or `coverage` never suppress scanning. `git ls-tree --full-tree -z <ref> -- <relPath>` verifies `100*` regular blob mode (skipping symlinks/submodules) while resolving Next.js dynamic bracket routes (`app/s/[code]/page.tsx`) literally.
- **Option-injection safety**: Rejects refs starting with `-` and passes resolved SHAs and `--` separators to `git diff` and `git ls-tree`.
- **CD scope**: Per `DEC-001`, deployment workflows remain intentionally out of scope.

## Verification Run

- `npm run check:no-comments`: PASSED (`0 added comments in working tree`)
- `node .agents/scripts/no-comments-guard.mjs --base HEAD~1`: PASSED (`0 added comments since HEAD~1`)
- `node .agents/scripts/no-comments-guard.mjs --files .github/workflows/ci.yml .agents/scripts/no-comments-guard.mjs`: PASSED (exit `0`)
- `npm run lint`: PASSED (0 errors/warnings)
- `NEXT_TELEMETRY_DISABLED=1 npx --no-install next typegen && npx --no-install tsc --noEmit`: PASSED (exit `0`)
- `npm test`: PASSED (`3 test files`, `18/18 tests`)
- `NEXT_PUBLIC_SUPABASE_URL="https://placeholder.supabase.co" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_ci_placeholder" GEMINI_API_KEY="" GEMINI_OCR_MODEL="" npm run build`: PASSED (Turbopack compiled + TypeScript checked + 15/15 routes generated without secrets)
- Round 2 edge-case verification: PASSED (copy-with-`diff.renames=copies` blocked, subdirectory invocation detects violations, host `/build/` parent path scans cleanly, non-git dir / unborn HEAD / typo symbolic ref / short `0` ref fail closed with exit `2`, all-zero SHA / unreachable 40-char SHA / single-commit `HEAD~1` & `HEAD^` emit `stderr` warnings and fall back cleanly)

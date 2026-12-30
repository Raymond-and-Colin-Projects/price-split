# Continuous Integration & Guardrails

## Local Verification Scripts (`package.json`)

- `npm run verify` — Runs the full local check pipeline in order: `npm run check:no-comments && npm run lint && npm run typecheck && npm test`.
- `npm run typecheck` — Runs `next typegen && tsc --noEmit` (generates gitignored `next-env.d.ts` and `.next/types/routes.d.ts` for `LayoutProps` / `PageProps` before TypeScript checking).
- `npm run check:no-comments` — Runs `node .agents/scripts/no-comments-guard.mjs --diff` against uncommitted working-tree changes.
- `npm run build` — Production Next.js build.

## GitHub Actions CI (`.github/workflows/ci.yml`)

- **Workflow**: `CI`; job `ci` (`Lint, Typecheck, Test, and Build`) on `ubuntu-latest`, `timeout-minutes: 15`, `permissions: { contents: read }`, `NEXT_TELEMETRY_DISABLED: "1"`.
- **Triggers**: `pull_request` (all pull requests) and `push` on `main`.
- **Concurrency**: `group: ${{ github.workflow }}-${{ github.ref }}` with `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` (cancels superseded PR runs while letting sequential `main` pushes complete so `PUSH_BEFORE_SHA..HEAD` audits are not skipped).
- **Steps**:
  1. `actions/checkout@v4` with `fetch-depth: 0` (full history for base-ref and `merge-base` resolution).
  2. `actions/setup-node@v4` with `node-version: 22` and `cache: npm`.
  3. `npm ci`.
  4. **Check no added code comments**: Reads `github.event_name`, `github.event.pull_request.base.sha`, and `github.event.before` via step `env:` (preventing shell expression injection); picks `PR_BASE_SHA` on `pull_request`, non-zero `PUSH_BEFORE_SHA` on `push`, or `HEAD~1` fallback; runs `node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"`.
  5. `npm run lint`.
  6. `npm run typecheck`.
  7. `npm test` (`vitest run`).
  8. `npm run build` with placeholder env vars (`NEXT_PUBLIC_SUPABASE_URL: https://placeholder.supabase.co`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: sb_publishable_ci_placeholder`); no repository secrets are required (`GEMINI_API_KEY` is checked only at request time).
- **Deployment**: Production (`main`) and PR preview deployments are handled directly by Vercel Hobby's GitHub integration rather than a separate GitHub Actions CD workflow.

## No-Comments Guardrail (`.agents/scripts/no-comments-guard.mjs`)

Enforces the repository zero-code-comments rule across `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.css`, `.scss`, `.less`, `.sql`, `.py`, `.sh`, `.bash`, `.zsh`, `.yml`, `.yaml`, `.html`, and `.htm` files (ignoring `next-env.d.ts` and build/dependency folders). Wired locally via `.agents/hooks.json` (`PreToolUse` and `Stop`) and in CI via `--base`.

### CLI Modes

- `--diff` (default; used by `npm run check:no-comments`) — Scans uncommitted working-tree changes against `HEAD`.
- `--base <git-ref>` or `--base=<git-ref>` — Scans committed changes from `<git-ref>` (resolved via merge-base) to `HEAD`.
- `--files <paths...>` — Full-file scan for any comments in the specified files.

### Exit Codes

- `0` — Zero added or modified comments detected.
- `1` — One or more newly added or modified comments detected in codebase files (details printed to `stderr`).
- `2` — Usage or execution error (missing/invalid ref, ref starting with `-`, unexpected extra args, non-git directory, git command error, unresolvable `HEAD`, or unresolvable symbolic `baseRef`; fails closed).

### Exported Helper & `--base` Diff Semantics

- `scanGitRefDiff(repoRoot, baseRef, headRef = "HEAD")` returns `Array<{ filePath: string; violations: Comment[] }>`, resolving canonical `git rev-parse --show-toplevel` so subdirectory invocations behave identically.
- Resolves `git merge-base <baseSha> <headSha>` when `baseRef` is a local commit (preventing unrelated target-branch commits from polluting PR diffs); if no merge-base exists, logs a `Warning:` to `stderr` and falls back to `<baseSha>..<headSha>`.
- Automatic fallback to `${headSha}~1` (or empty tree via `git hash-object -t tree --stdin` when `HEAD` has no parent) logs a `Warning:` to `stderr` and is restricted strictly to:
  - All-zero null SHAs (`/^0{40}(?:0{24})?$/`)
  - Unavailable full 40- or 64-character hex commit SHAs
  - `HEAD~1`, `HEAD^`, or `HEAD^1` on a single-commit root repository
  Any other unresolvable symbolic ref fails closed with exit `2`.
- Inspects `git diff --name-status -z -M --no-ext-diff`:
  - `A` and `C` scan with `beforeText = ""` (so copies of commented legacy files cannot bypass the guard).
  - `M` and `R` compare against the base blob when `oldPath` is also a codebase file.
  - `T` skips non-regular targets and scans newly regular files from `""`.
  - `D` is skipped.
  - Regular file mode (`100*`) is verified via `git ls-tree --full-tree -z`.

# TASK-001: Add GitHub Actions CI Workflow & PR-Diff No-Comments Guard

- **Jira**: `PS-1`
- **Owner**: `backend`
- **Status**: `DONE`
- **Depends On**: None
- **Handoffs**: `.team/handoffs/TASK-001-backend-to-docs.md`

## Goal

Add a reliable GitHub Actions CI workflow (`.github/workflows/ci.yml`) covering `pull_request` and `push` to `main` that enforces code quality, zero added code comments, linting, strict TypeScript checking, unit tests, and production Next.js build verification.

## Scope & File Boundaries

- **In scope**:
  - `.github/workflows/ci.yml`
  - `.agents/scripts/no-comments-guard.mjs` (add `--base <git-ref>` mode to check committed PR/push diffs against a base commit/branch, in addition to `--diff` and `--files`)
  - `package.json` (scripts if helpful, e.g., `typecheck`)
- **Out of scope**:
  - CD deployment workflows (deferred per `DEC-001`)
  - UI components and pages

## Acceptance Criteria

- [ ] `.github/workflows/ci.yml` runs on `pull_request` and `push` to `main` with `concurrency` cancellation, Node 22 + `npm ci` caching, and clear steps: `check:no-comments`, `lint`, `tsc --noEmit`, `test`, and `build`.
- [ ] `.agents/scripts/no-comments-guard.mjs` supports `--base <ref>` so CI detects added/modified comments across all commits in a PR or push without false-positiving on untouched legacy comments.
- [ ] `npm run build` works in CI without requiring live Supabase or Gemini production secrets (uses safe placeholder `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` env values in the build step if needed, verified locally).
- [ ] Zero code comments introduced in `.yml`, `.mjs`, `.ts`, or any codebase file (`npm run check:no-comments`).
- [ ] Reviewed and `APPROVED` by `reviewer`.
- [ ] Verified by `tester` (including new tests for `--base <ref>` mode in `tests/no-comments-guard.test.ts`).

## Context & References

- `.team/decisions/DEC-001-ci-and-ui-redesign-architecture.md`
- `.team/context/project-overview.md`
- `.team/context/conventions.md`
- `.agents/scripts/no-comments-guard.mjs`

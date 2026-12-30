# TASK-009: Optimize Repo Structure, Docs Modularity, and Pre-Wave SessionRoom Refactor

- **Jira**: `PS-9`
- **Owner**: Lead Planner coordinating `frontend`, `backend`, `tester`, `reviewer`, and `docs`
- **Status**: `IN_REVIEW` (ready for commit/PR/merge on `refactor/agent-context-and-session-room`)
- **Depends On**: None
- **Branch**: `refactor/agent-context-and-session-room`
- **Handoffs**: None

## Goal

Optimize repository file layout, documentation modularity, agent rules, and `components/session/session-room.tsx` structure for AI agent context efficiency ahead of UI Redesign Waves 1–4 (`TASK-003`..`TASK-006`), while preserving 100% existing application behavior.

## Scope & File Boundaries

- **Lead Planner (`.team/**`, `.agents/**`)**:
  - Archive completed task specs (`TASK-001`, `TASK-002`, `TASK-007`, `TASK-008`) into `.team/tasks/archive/` and clean stale ephemeral local reviews in `.team/reviews/`.
  - Add a mandatory post-task doc-pruning rule to `.agents/agents/docs.md` (and operating model) so temporary/hacky/superseded notes do not linger.
  - Align ownership boundaries (`backend` -> `lib/**`, `tester` -> `tests/**`), modular `docs/**` references, and `npm run typecheck` / `npm run verify` commands across `.agents/**` and `.team/README.md`.
- **`frontend` (`components/session/**`, `public/**`)**:
  - Pre-wave refactor of `components/session/session-room.tsx` (1,460 lines) into a dedicated state/realtime/mutations hook (`components/session/use-session-room.ts`) and focused UI subcomponents under `components/session/` with strict behavioral and prop parity (`SessionRoom` export signature unchanged for `app/s/[code]/page.tsx`).
  - Remove the 5 unused starter SVGs in `public/` (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`).
- **`backend` (`package.json`, `.github/workflows/ci.yml`)**:
  - Add `"typecheck": "next typegen && tsc --noEmit"` and `"verify": "npm run check:no-comments && npm run lint && npm run typecheck && npm test"` scripts to `package.json`.
  - Update `.github/workflows/ci.yml` Typecheck step to use `npm run typecheck`.
- **`tester` (`tests/**`, removing `lib/*.test.ts`)**:
  - Move `lib/split-engine.test.ts`, `lib/receipt-parser.test.ts`, and `lib/receipt-image.test.ts` to `tests/lib/` and update import paths cleanly.
  - Add targeted tests for any pure helpers extracted during the `session-room` refactor (e.g., claim deduplication / pure state helpers) if exported, and verify the full `npm run verify` + `npm run build` suite.
- **`docs` (`docs/**`, `.team/context/**`, `README.md`)**:
  - Split `docs/integration-notes.md` into topic-scoped files (`docs/README.md`, `docs/database.md` with exact line-range index of `supabase/migrations/0001_initial_schema.sql` and `0002_harden_read_rpcs_invoker.sql`, `docs/receipt-ocr.md`, `docs/theming-heroui.md`, `docs/ci-and-guardrails.md`) and remove `docs/integration-notes.md`.
  - Deduplicate `.team/context/project-overview.md`, `.team/context/conventions.md`, and `README.md`.
  - Apply the new doc-pruning rule to remove any stale, temporary, or redundant notes across docs.
- **Out of scope**:
  - Visual HeroUI redesign of `/s/[code]` (covered by `TASK-003` / Wave 1).
  - Modifying applied SQL migrations in `supabase/migrations/`.

## Acceptance Criteria

- [x] `components/session/session-room.tsx` is decomposed into a hook + focused subcomponents under `components/session/` with no file exceeding ~400–500 lines and zero behavioral regressions.
- [x] All unit/integration tests live cleanly under `tests/` (`tests/lib/` for `lib/` unit tests) and `npm test` passes with zero dropped test cases.
- [x] `package.json` defines `typecheck` and `verify` scripts, and `.github/workflows/ci.yml` aligns with `npm run typecheck`.
- [x] Unused starter SVGs in `public/` are removed.
- [x] `.team/tasks/archive/` holds completed tasks and stale ephemeral reviews are cleared.
- [x] `.agents/agents/docs.md` enforces post-task doc pruning to prevent lingering temporary/hacky notes.
- [x] `docs/` is modularized into topic-scoped docs including an exact line-range index for `supabase/migrations/0001_initial_schema.sql`, and `.team/context/` overlap is trimmed.
- [x] Zero code comments introduced (`npm run check:no-comments`), `npm run verify` and `npm run build` pass cleanly.
- [x] Reviewed and `APPROVED` by `reviewer`, verified by `tester`, documented by `docs`, and synced to Jira (`PS-9`).

## Context & References

- `.team/context/project-overview.md`
- `.team/context/conventions.md`
- `.team/README.md`

## Implementation Notes

- **`frontend`**: Decomposed `components/session/session-room.tsx` (1,460 -> 256 lines) into `session-room-helpers.ts` (144), `use-session-realtime.ts` (175), `use-session-item-mutations.ts` (289), `use-session-room.ts` (443), and 7 focused UI sections (68–207 lines each), plus removed 5 unused starter SVGs in `public/`.
- **`backend`**: Added `typecheck` and `verify` scripts in `package.json` and aligned `.github/workflows/ci.yml` to `npm run typecheck`.
- **`tester`**: Relocated `lib/*.test.ts` to `tests/lib/`, updated CI command expectations in `tests/no-comments-guard.test.ts`, and added 34 unit tests in `tests/components/session-room-helpers.test.ts` (149/149 passing across 7 suites).
- **`reviewer`**: Round 1 audit `APPROVED` with zero blocking issues.
- **`docs`**: Split `docs/integration-notes.md` into `docs/README.md`, `docs/database.md` (with verified line-range index of `0001_initial_schema.sql`), `docs/receipt-ocr.md`, `docs/theming-heroui.md`, and `docs/ci-and-guardrails.md`; trimmed `.team/context/` and `README.md` overlap and pruned stale notes.
- **Lead Planner**: Added mandatory post-task doc-pruning rule to `.agents/agents/docs.md`, archived completed task specs (`TASK-001`, `TASK-002`, `TASK-007`, `TASK-008`) to `.team/tasks/archive/`, pruned old `.team/reviews/TASK-007-*` files, and synced `PS-9` to `In Review`.

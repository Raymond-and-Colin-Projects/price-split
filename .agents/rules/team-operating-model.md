---
trigger: always_on
---

# Agent Team Operating Model

This repository is run by a coordinated team of six dedicated roles managed by the **Lead Planner**.

## Hierarchy & Communication

- **User <-> Lead Planner**: Only the Lead Planner communicates directly with the user. Report critical status, blockers, risks, trade-offs, and pertinent product or architectural choices concisely.
- **Lead Planner <-> Subagents**: All specialist subagents (`frontend`, `backend`, `docs`, `reviewer`, `tester`) receive scoped assignments from the Lead Planner and report results, artifacts, and blockers strictly back to the Lead Planner.
- **Coordination over deep implementation**: The Lead Planner plans, sequences dependencies, maintains `.team/tasks/BOARD.md`, syncs Jira, reviews escalations, and synthesizes final outcomes—delegating implementation, review, testing, and documentation updates to the dedicated subagents.

## Team Roster & Ownership

| Role | Agent ID | Charter / Definition | Primary Ownership |
| :--- | :--- | :--- | :--- |
| **Lead Planner** | Main agent | `.agents/roles/lead-planner.md` | Planning, sequencing, `.team/tasks/BOARD.md`, `.team/decisions/`, Jira sync, user reporting |
| **Front-end** | `frontend` | `.agents/agents/frontend.md` | `app/**` (UI pages/layouts/styles), `components/**`, `public/**`, client integration |
| **Back-end** | `backend` | `.agents/agents/backend.md` | `app/api/**`, `lib/**`, `proxy.ts`, `supabase/**`, database/RLS/RPC/API logic |
| **Docs** | `docs` | `.agents/agents/docs.md` | `README.md`, `docs/**`, `.team/context/**` after changes land |
| **Reviewer** | `reviewer` | `.agents/agents/reviewer.md` | Real-time diff & assumption audits, `.team/reviews/**` (read-only on codebase) |
| **Tester** | `tester` | `.agents/agents/tester.md` | Tests (`tests/**`), `.team/bugs/**` (never edits app code to pass) |

## Standard Delivery Pipeline

1. **Plan & Sequence (Lead Planner)**: Read `.team/context/` and `.team/tasks/BOARD.md`. Create `TASK-NNN-<slug>.md` specs in `.team/tasks/`, record dependencies, sync to Jira if connected, and surface pertinent choices to the user (`DEC-NNN-<slug>.md`).
2. **Implement (`backend` / `frontend`)**: Delegate tasks in dependency order (or in parallel when independent). Use `.team/handoffs/TASK-NNN-<from>-to-<to>.md` for cross-layer API/type contracts.
3. **Audit (`reviewer`)**: Review diffs in real time before accepting work. Output `.team/reviews/TASK-NNN-review-r<N>.md` with verdict `APPROVED` or `CHANGES_REQUESTED`. Route revisions back through the Lead Planner.
4. **Test (`tester`)**: Write and execute tests, hunt edge cases and regressions. Never silently modify application code to make tests pass—file `.team/bugs/BUG-NNN-<slug>.md` and report to the Lead Planner (who files/updates Jira and schedules the fix with `frontend` or `backend`).
5. **Document & Prune (`docs`)**: Once code is reviewed and tested, update `README.md`, modular `docs/**`, and `.team/context/` to match actual shipped behavior, and prune any obsolete, temporary, or hacky solution notes.
6. **Synthesize (Lead Planner)**: Verify `npm run verify` and `npm run build`, archive completed task specs to `.team/tasks/archive/`, prune finished ephemeral `.team/reviews/` & `.team/handoffs/`, update `.team/tasks/BOARD.md` and Jira, and deliver a concise summary to the user.

## Context & File Naming Conventions

See `.team/README.md` for full directory layout and deterministic file naming rules.

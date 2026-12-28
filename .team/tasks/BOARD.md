# Shared Team Task Board

Maintained exclusively by the **Lead Planner**.

- **Active Goal**: Add GitHub Actions CI (`TASK-001` / `PS-1`, Done) and HeroUI v3 foundation (`TASK-002` / `PS-2`, Done) + sequenced reference-backed UI redesign (`TASK-003`..`TASK-006` / `PS-3`..`PS-6`). See `.team/decisions/DEC-001-ci-and-ui-redesign-architecture.md`.
- **Jira Sync**: Connected to `raymondlin.atlassian.net` — Project `PS` (`price-split`), Board `PS board` (#3) (see `.team/context/jira-sync.md`).

## Active Tasks

| Task ID | Jira | Title | Owner | Depends On | Status | Review | Tests | Docs |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `TASK-003` | `PS-3` | Redesign Wave 1: Live Table Split Room (`/s/[code]`) | `frontend` | `DEC-002` (Design refs) | `BLOCKED` | Pending | Pending | Pending |
| `TASK-004` | `PS-4` | Redesign Wave 2: Balances Dashboard, Landing & Bottom Nav (`/`) | `frontend` | `TASK-003` | `BACKLOG` | Pending | Pending | Pending |
| `TASK-005` | `PS-5` | Redesign Wave 3: New Split, Receipt Scanner & Join Flows | `frontend` | `TASK-004` | `BACKLOG` | Pending | Pending | Pending |
| `TASK-006` | `PS-6` | Redesign Wave 4: Friend Ledger, Sessions, Placeholder, Account & Login | `frontend` | `TASK-005` | `BACKLOG` | Pending | Pending | Pending |

## Open Bugs

| Bug ID | Jira | Severity | Summary | Filed By | Assigned To | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| _None yet_ | — | — | — | — | — | — |

## Pending User Decisions

| Decision ID | Topic | Owner | Status |
| :--- | :--- | :--- | :--- |
| `DEC-002` | Design reference source for Waves 1–4 after Mobbin MCP paid-plan refusal | Lead Planner | `PROPOSED` |

## Completed Tasks

| Task ID | Jira | Title | Owner | Completed |
| :--- | :--- | :--- | :--- | :--- |
| `TASK-001` | `PS-1` | Add GitHub Actions CI workflow & PR-diff no-comments guard | `backend` | 2026-12-27 |
| `TASK-002` | `PS-2` | Install HeroUI v3 foundation, Tailwind v4 theme & providers | `frontend` | 2026-12-27 |

# Team Workspace (`.team/`)

This directory maintains shared context, plans, handoffs, reviews, bugs, and decisions across the dedicated agent team.

## Directory Layout & File Naming

| Path | Naming Pattern | Owner(s) | Purpose |
| :--- | :--- | :--- | :--- |
| `.team/context/` | `<topic>.md` | Lead Planner, Docs | Persistent project architecture, conventions, and Jira sync state |
| `.team/tasks/BOARD.md` | Fixed filename | Lead Planner | Master shared task list, owners, dependencies, statuses, and Jira keys |
| `.team/tasks/` | `TASK-NNN-<slug>.md` | Lead Planner | Active or queued scoped task specifications, acceptance criteria, and status logs |
| `.team/tasks/archive/` | `TASK-NNN-<slug>.md` | Lead Planner | Completed (`DONE`) task specifications archived after shipping so `.team/tasks/` stays high-signal |
| `.team/handoffs/` | `TASK-NNN-<from>-to-<to>.md` | Implementing agent -> Consumer agent | Ephemeral local API/type/UI/DB contracts passed between roles (gitignored except `_TEMPLATE.md`; prune after task completes) |
| `.team/reviews/` | `TASK-NNN-review-r<N>.md` | Reviewer | Ephemeral local diff audits, edge cases, and `APPROVED` / `CHANGES_REQUESTED` verdicts (gitignored except `_TEMPLATE.md`; prune after task completes) |
| `.team/bugs/` | `BUG-NNN-<slug>.md` | Tester (filed), Lead Planner (triaged/synced) | Reproducible defect reports filed by Tester (never silently fixed by Tester) |
| `.team/decisions/` | `DEC-NNN-<slug>.md` | Lead Planner | Pertinent choices escalated to and decided by the user |

## Role Definitions & Enforcement (`.agents/`)

| Path | Purpose |
| :--- | :--- |
| `.agents/roles/lead-planner.md` | Manager / Lead Planner charter |
| `.agents/agents/frontend.md` | Front-end subagent definition |
| `.agents/agents/backend.md` | Back-end subagent definition |
| `.agents/agents/docs.md` | Docs subagent definition |
| `.agents/agents/reviewer.md` | Reviewer subagent definition |
| `.agents/agents/tester.md` | Tester subagent definition |
| `.agents/rules/no-code-comments.md` | Always-on zero-comments codebase rule |
| `.agents/rules/team-operating-model.md` | Always-on team workflow and reporting rules |
| `.agents/hooks.json` | Active `PreToolUse` and `Stop` lifecycle hooks blocking code comments |
| `.agents/scripts/` | AST/lexer comment guard implementation (`npm run check:no-comments`) |

## Task Status Values

`BACKLOG` -> `IN_PROGRESS` -> `IN_REVIEW` -> `CHANGES_REQUESTED` -> `IN_TESTING` -> `DOCS_PENDING` -> `DONE` (or `BLOCKED`)

## Numbering Rules

- Zero-pad sequence numbers to three digits: `TASK-001`, `BUG-001`, `DEC-001`.
- Review rounds increment per task: `TASK-001-review-r1.md`, `TASK-001-review-r2.md`.
- Keep `<slug>` lowercase kebab-case (2–5 descriptive words).
- When a Jira key is assigned (e.g., `PS-14`), record it in the file's metadata header and in `.team/tasks/BOARD.md` while keeping the local `TASK-NNN` / `BUG-NNN` filename stable.

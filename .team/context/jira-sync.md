# Jira Integration & Sync Protocol

## Connection Status

- **Status**: Connected and verified via local `twg doctor`
- **Connector**: Atlassian Teamwork Graph CLI (`twg` at `~/.local/bin/twg`, OAuth authenticated locally)
- **Jira Site**: Configured via local `twg` default auth profile (not stored in public repo)
- **Project**: `price-split` (Key: `PS`, software / next-gen)

## Issue Mapping

| Local Artifact | Jira Issue Type | Sync Owner |
| :--- | :--- | :--- |
| Goal / Milestone | Epic | Lead Planner |
| `.team/tasks/TASK-NNN-<slug>.md` | Task / Story | Lead Planner |
| `.team/bugs/BUG-NNN-<slug>.md` | Bug | Lead Planner (created from Tester bug reports) |

## Status Mapping

Verified `PS` board transitions (`twg jira workitem transition`): `11` (`To Do`), `21` (`In Progress`), `2` (`In Review`), `31` (`Done`).

| Local Board Status (`.team/tasks/BOARD.md`) | Jira Status (Transition ID) |
| :--- | :--- |
| `BACKLOG` | To Do (`11`) |
| `IN_PROGRESS` | In Progress (`21`) |
| `CHANGES_REQUESTED` | In Progress (`21`) |
| `IN_REVIEW` | In Review (`2`) |
| `IN_TESTING` | In Review (`2`) |
| `DOCS_PENDING` | In Review (`2`) |
| Open PR awaiting merge | In Review (`2`) |
| `BLOCKED` | To Do (`11`) / Flagged |
| `DONE` (merged to `main`) | Done (`31`) |

## Lead Planner CLI Commands

Always follow `twg` + `twg-jira` skills (describe write contracts and discover field metadata/transitions before mutating; omit `--site` to use the locally configured default profile or pass `--site <site>` explicitly at runtime):

- **Query open issues**: `twg --mode agent jira workitem query --jql "project = PS ORDER BY updated DESC" --output json`
- **Read issues**: `twg --mode agent jira workitem get <KEY>`
- **Discover transitions**: `twg --mode agent jira workitem transition --id <KEY> -o json`
- **Create / update / link**: Run `twg help describe` for the exact mutation command and check project field metadata before creating `Task` or `Bug` items in project `PS`.

## Operating Rules

1. **Single Jira writer**: Only the Lead Planner creates, updates, transitions, or comments on Jira issues so ticket state stays consistent with `.team/tasks/BOARD.md`.
2. **Bidirectional reference**: Every Jira ticket description links back to its local ID (`TASK-NNN` or `BUG-NNN`), and every synced local file records `Jira: PS-<N>` in its header.
3. **Subagent isolation**: Subagents (`frontend`, `backend`, `docs`, `reviewer`, `tester`) never write to Jira directly; they report completion, reviews, and `.team/bugs/BUG-NNN-<slug>.md` defects to the Lead Planner for Jira sync.
4. **Public repo hygiene**: Never commit personal Atlassian site domains, Cloud IDs, emails, or tokens into `.team/` or `.agents/`.

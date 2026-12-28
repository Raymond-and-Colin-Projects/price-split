# Jira Integration & Sync Protocol

## Connection Status

- **Status**: Connected and verified via `twg doctor`
- **Connector**: Atlassian Teamwork Graph CLI (`twg` at `~/.local/bin/twg`, OAuth authenticated with upkeep enabled)
- **Jira Site**: `raymondlin.atlassian.net`
- **Cloud ID**: `6707ff0f-e456-4d19-adfd-c9c02432b2f4`
- **Project**: `price-split` (Key: `PS`, Project ID: `10002`, software / next-gen)
- **Board**: `PS board` (Board ID: `3`, type: `simple`)
- **URL**: `https://raymondlin.atlassian.net/jira/software/projects/PS/boards/3`

## Issue Mapping

| Local Artifact | Jira Issue Type | Sync Owner |
| :--- | :--- | :--- |
| Goal / Milestone | Epic | Lead Planner |
| `.team/tasks/TASK-NNN-<slug>.md` | Task / Story | Lead Planner |
| `.team/bugs/BUG-NNN-<slug>.md` | Bug | Lead Planner (created from Tester bug reports) |

## Status Mapping

Verified `PS` board transitions (`twg jira workitem transition`): `11` (`To Do`), `21` (`In Progress`), `31` (`Done`).

| Local Board Status (`.team/tasks/BOARD.md`) | Jira Status (Transition ID) |
| :--- | :--- |
| `BACKLOG` | To Do (`11`) |
| `IN_PROGRESS` | In Progress (`21`) |
| `IN_REVIEW` | In Progress (`21`) |
| `CHANGES_REQUESTED` | In Progress (`21`) |
| `IN_TESTING` | In Progress (`21`) |
| `DOCS_PENDING` | In Progress (`21`) |
| `BLOCKED` | To Do (`11`) / Flagged |
| `DONE` | Done (`31`) |

## Lead Planner CLI Commands

Always follow `twg` + `twg-jira` skills (describe write contracts and discover field metadata/transitions before mutating):

- **Query open issues**: `twg --mode agent jira workitem query --jql "project = PS ORDER BY updated DESC" --site raymondlin.atlassian.net --output json`
- **Read issues**: `twg --mode agent jira workitem get <KEY> --site raymondlin.atlassian.net`
- **Discover transitions**: `twg --mode agent jira workitem transition --id <KEY> --site raymondlin.atlassian.net -o json`
- **Create / update / link**: Run `twg help describe` for the exact mutation command and check project field metadata before creating `Task` or `Bug` items in project `PS`.

## Operating Rules

1. **Single Jira writer**: Only the Lead Planner creates, updates, transitions, or comments on Jira issues so ticket state stays consistent with `.team/tasks/BOARD.md`.
2. **Bidirectional reference**: Every Jira ticket description links back to its local ID (`TASK-NNN` or `BUG-NNN`), and every synced local file records `Jira: PS-<N>` in its header.
3. **Subagent isolation**: Subagents (`frontend`, `backend`, `docs`, `reviewer`, `tester`) never write to Jira directly; they report completion, reviews, and `.team/bugs/BUG-NNN-<slug>.md` defects to the Lead Planner for Jira sync.

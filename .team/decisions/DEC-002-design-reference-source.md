# DEC-002: Design Reference Source for UI Redesign Waves 1–4

- **Date**: 2026-12-27
- **Status**: `PROPOSED`
- **Related Tasks**: `TASK-003` (`PS-3`), `TASK-004` (`PS-4`), `TASK-005` (`PS-5`), `TASK-006` (`PS-6`)

## Context

When querying Mobbin MCP (`search_screens`) for shipped bill-splitting, IOU ledger, receipt-scanner, and P2P settlement references, Mobbin returned:

> Mobbin MCP requires a paid plan. Upgrade at https://mobbin.com/pricing?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp to continue.

Per Mobbin guidelines and our Lead Planner escalation rules, we stopped querying Mobbin rather than working around it or fabricating references from memory. `TASK-001` (GitHub Actions CI) and `TASK-002` (HeroUI foundation) are unaffected and running in parallel.

## Options Considered

1. **Option A — Upgrade Mobbin plan & resume**: User upgrades Mobbin and confirms; we pull real iOS/web bill-splitting screens from Mobbin before starting Wave 1 (`TASK-003`).
2. **Option B — User-supplied reference screenshots / URLs**: User shares screenshots or links to real apps they like (e.g., Splitwise, Tricount, Venmo, Cash App, Revolut, Monzo) and `frontend` anchors Waves 1–4 on those screens plus HeroUI components.
3. **Option C — HeroUI official patterns & domain-tailored mobile fintech layouts**: Proceed immediately after `TASK-002` using HeroUI's official component library templates and patterns tailored specifically to `price-split`'s workflows (without Mobbin).

## Decision

Pending user choice.

## Consequences

Waves 1–4 (`TASK-003`..`TASK-006`) remain paused at `BLOCKED` until the user selects how they want real-world design references sourced.

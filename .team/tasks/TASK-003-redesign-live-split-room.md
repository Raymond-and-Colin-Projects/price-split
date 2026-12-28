# TASK-003: Redesign Wave 1 — Live Table Split Room (/s/[code]) with HeroUI

- **Jira**: `PS-3`
- **Owner**: `frontend`
- **Status**: `BLOCKED`
- **Depends On**: `TASK-002`, user design-reference confirmation (Mobbin MCP paid-plan refusal)
- **Handoffs**: None yet

## Goal

Redesign the Live Table Split Room (`/s/[code]`) using HeroUI components and agreed real-world bill-splitting references: clear claim interaction on item rows, high-visibility participant rail with active-claimer indicator, HeroUI bottom drawers/modals for tax/tip/payer, personal breakdown, and QR invites, plus a crisp locked settlement summary.

## Scope & File Boundaries

- **In scope**:
  - `components/session/session-room.tsx`
  - `components/session/item-row.tsx`
  - `components/session/participant-rail.tsx`
  - `components/session/tax-tip-payer-sheet.tsx`
  - `components/session/personal-breakdown-sheet.tsx`
  - `components/session/qr-invite-sheet.tsx`
  - `components/session/locked-summary-view.tsx`
  - `app/s/[code]/page.tsx`
- **Out of scope**:
  - Supabase RPC contracts or split math (`lib/split-engine.ts`)

## Acceptance Criteria

- [ ] Replaces hand-rolled modals/sheets, buttons, tabs, badges, and cards with HeroUI components (`Modal`/`Drawer`, `Button`, `Card`, `Chip`, `Tabs`, `Input`, `Avatar`, `Progress`/`Divider`).
- [ ] Preserves all real-time multiplayer presence, itemized/equal/custom split modes, exact integer-cent math displays, discrepancy warnings, and host finalize/reopen controls.
- [ ] Zero code comments introduced (`npm run check:no-comments`).
- [ ] Reviewed (`APPROVED`) by `reviewer` and verified by `tester`.

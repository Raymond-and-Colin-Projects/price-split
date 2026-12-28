# TASK-004: Redesign Wave 2 — Balances Dashboard, Landing & Bottom Nav (/) with HeroUI

- **Jira**: `PS-4`
- **Owner**: `frontend`
- **Status**: `BACKLOG`
- **Depends On**: `TASK-002`, `TASK-003`
- **Handoffs**: None yet

## Goal

Redesign the home Balances Dashboard, unauthenticated Landing page, and persistent Bottom Navigation using HeroUI components aligned with the Wave 1 design language: scannable net IOU hero, grouped owes-you / you-owe lists, actionable pending settlement confirmations, placeholder links, and tactile mobile navigation.

## Scope & File Boundaries

- **In scope**:
  - `app/page.tsx`
  - `components/ledger/balances-dashboard.tsx`
  - `components/bottom-nav.tsx`
  - `components/avatar.tsx`
- **Out of scope**:
  - `get_user_balances` RPC and Supabase schema

## Acceptance Criteria

- [ ] Uses HeroUI cards, buttons, chips, avatars, tabs/accordions, and clear tabular-num currency hierarchy.
- [ ] Preserves all settlement confirmation, placeholder settle/copy-link, live session jump, and anonymous-user upgrade flows.
- [ ] Zero code comments introduced (`npm run check:no-comments`).
- [ ] Reviewed (`APPROVED`) by `reviewer` and verified by `tester`.

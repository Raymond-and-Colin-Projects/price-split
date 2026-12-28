# TASK-005: Redesign Wave 3 — New Split, Receipt Scanner & Join Flows with HeroUI

- **Jira**: `PS-5`
- **Owner**: `frontend`
- **Status**: `BACKLOG`
- **Depends On**: `TASK-002`, `TASK-004`
- **Handoffs**: None yet

## Goal

Redesign the session creation flow (`/new`), AI receipt scanner (`components/receipt-scanner.tsx`), and QR/code join flows (`/join`, `/j/[code]`) with HeroUI primitives so scanning a receipt, verifying parsed line items/totals, or joining a table via QR/code feels effortless at the table.

## Scope & File Boundaries

- **In scope**:
  - `app/new/page.tsx`, `app/new/new-split-client.tsx`
  - `components/receipt-scanner.tsx`
  - `app/join/page.tsx`, `app/join/join-client.tsx`
  - `app/j/[code]/page.tsx`, `app/j/[code]/qr-join-client.tsx`
- **Out of scope**:
  - `app/api/receipts/parse/route.ts` and `lib/receipt-parser.ts`

## Acceptance Criteria

- [ ] Uses HeroUI inputs, tabs, cards, buttons, chips, and clear scan/review/error feedback states.
- [ ] Preserves Gemini receipt upload/parsing, QR scanning (`jsqr`), manual 6-char code entry, and placeholder claiming.
- [ ] Zero code comments introduced (`npm run check:no-comments`).
- [ ] Reviewed (`APPROVED`) by `reviewer` and verified by `tester`.

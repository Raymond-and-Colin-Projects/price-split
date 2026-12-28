# TASK-006: Redesign Wave 4 — Friend Ledger, Sessions, Placeholder, Account & Login with HeroUI

- **Jira**: `PS-6`
- **Owner**: `frontend`
- **Status**: `BACKLOG`
- **Depends On**: `TASK-002`, `TASK-005`
- **Handoffs**: None yet

## Goal

Complete the HeroUI redesign across all remaining screens—Friend Ledger & payment settlement (`/friends/[id]`), Sessions history (`/sessions`), Guest Placeholder pay summary (`/p/[token]`), Account & payment handles (`/account`), and Login (`/login`)—delivering full visual consistency across the entire application.

## Scope & File Boundaries

- **In scope**:
  - `app/friends/[id]/page.tsx`, `components/ledger/friend-ledger-client.tsx`
  - `app/sessions/page.tsx`, `app/sessions/sessions-client.tsx`
  - `app/p/[token]/page.tsx`, `app/p/[token]/placeholder-client.tsx`
  - `app/account/page.tsx`, `app/account/account-client.tsx`
  - `app/login/page.tsx`, `app/login/login-client.tsx`
- **Out of scope**:
  - Auth callback route (`app/auth/callback/route.ts`) and Supabase schema/RPCs

## Acceptance Criteria

- [ ] Every remaining screen uses HeroUI primitives, unified spacing/typography, and consistent semantic currency indicators (green owed-to-you, rose you-owe, neutral settled).
- [ ] Preserves 1-tap Venmo/Zelle/Cash App links, settlement recording/confirming, placeholder claiming, profile handle updates, and auth flows.
- [ ] Zero code comments introduced (`npm run check:no-comments`).
- [ ] Reviewed (`APPROVED`) by `reviewer` and verified by `tester`.

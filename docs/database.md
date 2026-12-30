# Database, RLS, RPCs & Domain Math

## Overview

- Sequential Postgres 17 migrations live in `supabase/migrations/`:
  - `0001_initial_schema.sql` — Extensions, `private` schema, 7 core tables, performance indexes, triggers, private RLS helpers, RLS policies, atomic RPCs, explicit grants, and Realtime publication.
  - `0002_harden_read_rpcs_invoker.sql` — Hardens `public.get_user_balances()` and `public.get_counterparty_ledger(uuid)` to `SECURITY INVOKER` so RLS applies directly to reads.
- Generated database types live in `lib/supabase/database.types.ts` and are extended by domain interfaces in `lib/types.ts`.
- All monetary columns use integer cents (`*_cents`) and custom percentage shares use basis points (`*_bps`, summing to `10000`).
- `public.ledger_entries` is read-only via RLS (`select` only for `authenticated`); ledger mutations occur exclusively through atomic `SECURITY DEFINER` RPCs (`finalize_session`, `reopen_session`, `claim_placeholder_by_token`, `mark_placeholder_entry_settled`).
- Realtime broadcasts changes on `split_sessions`, `session_participants`, `session_items`, and `item_claims`, with `replica identity full` on `session_items`, `item_claims`, and `session_participants` so `DELETE` payloads carry identifying columns.

## Line-Range Index: `supabase/migrations/0001_initial_schema.sql`

Total lines: `1989`.

### 1. Extensions & Private Schema (`L3–L10`)

| Item | Lines | Notes |
| :--- | :--- | :--- |
| `pgcrypto` extension | `L6` | Installed in `extensions` schema |
| `private` schema & grants | `L8–L10` | Revoked from `public`; `usage` granted to `authenticated` |

### 2. Core Tables (`L12–L116`)

| Table / Constraint | Lines | Purpose |
| :--- | :--- | :--- |
| `public.profiles` | `L15–L26` | User display name, avatar color, anonymous flag, Venmo/Zelle/Cash App handles, `default_tip_bps` |
| `public.split_sessions` | `L28–L47` | 6-char `join_code`, `host_id`, split/custom/tip modes, status (`draft`/`live`/`locked`/`cancelled`), integer-cent totals |
| `public.session_participants` | `L49–L63` | Session members & offline placeholders, `paid_cents`, equal/custom fields, `claim_token` |
| `session_participants_session_profile_uidx` | `L65–L67` | Partial unique index on `(session_id, profile_id)` where `profile_id is not null` |
| `public.session_items` | `L69–L78` | Line items (`name`, `quantity`, `total_price_cents`, `sort_order`) |
| `public.item_claims` | `L80–L88` | Per-item participant share claims (`unique (item_id, participant_id)`) |
| `public.ledger_entries` | `L90–L102` | Immutable debt obligations (`is_voided`, `settled_at`, participant & optional profile FKs) |
| `public.settlements` | `L104–L116` | Peer-to-peer payment records (`pending`/`confirmed`/`rejected`, `method`, `initiated_by`) |

### 3. Foreign Key & Query Performance Indexes (`L118–L146`)

| Table | Lines | Indexes |
| :--- | :--- | :--- |
| `split_sessions` | `L121–L122` | `split_sessions_host_id_idx`, `split_sessions_status_created_idx` |
| `session_participants` | `L124–L125` | `session_participants_session_id_idx`, `session_participants_profile_id_idx` |
| `session_items` | `L127–L128` | `session_items_session_sort_idx`, `session_items_created_by_idx` |
| `item_claims` | `L130–L132` | `item_claims_session_id_idx`, `item_claims_item_id_idx`, `item_claims_participant_id_idx` |
| `ledger_entries` | `L134–L142` | `ledger_entries_session_id_idx`, `ledger_entries_debtor_participant_idx`, `ledger_entries_creditor_participant_idx`, partial active profile indexes (`L137–L142`) |
| `settlements` | `L144–L146` | `settlements_from_profile_idx`, `settlements_to_profile_idx`, `settlements_initiated_by_idx` |

### 4. Updated-At & Integrity Triggers (`L148–L276`)

| Function / Trigger | Lines | Purpose |
| :--- | :--- | :--- |
| `private.touch_updated_at()` | `L151–L160` | Sets `new.updated_at := now()` |
| `profiles_touch_updated_at`, `split_sessions_touch_updated_at` | `L162–L168` | `before update` triggers on `profiles` and `split_sessions` |
| `private.handle_auth_user_sync()` + `on_auth_user_created_or_updated` | `L171–L211` | `SECURITY DEFINER` trigger on `auth.users` auto-creating/syncing `public.profiles` |
| `private.validate_item_claim_session()` + `item_claims_validate_session` | `L214–L240` | Enforces item, participant, and claim share identical `session_id` |
| `private.guard_participant_update()` + `session_participants_guard_update` | `L243–L276` | Blocks non-host users from altering `session_id`, `profile_id`, `role`, `paid_cents`, or `claim_token` |

### 5. Private RLS Helper Functions (`L278–L365`)

| Function | Lines | Purpose |
| :--- | :--- | :--- |
| `private.is_session_participant(uuid)` | `L281–L294` | True when caller is a participant in `p_session_id` |
| `private.is_session_host(uuid)` | `L296–L309` | True when caller is `host_id` of `p_session_id` |
| `private.is_session_live(uuid)` | `L311–L324` | True when `p_session_id` has `status = 'live'` |
| `private.can_view_profile(uuid)` | `L326–L355` | True for self or counterparties sharing a session, ledger entry, or settlement |
| Helper revokes & `authenticated` execute grants | `L357–L365` | Revoked from `public, anon`; executable by `authenticated` |

### 6. Row Level Security Policies (`L367–L625`)

| Group | Lines | Policies |
| :--- | :--- | :--- |
| Enable RLS on all 7 tables | `L370–L376` | `alter table ... enable row level security` |
| `profiles` | `L379–L393` | `profiles_select_visible`, `profiles_insert_own`, `profiles_update_own` |
| `split_sessions` | `L396–L418` | `sessions_select_member_or_host`, `sessions_insert_host`, `sessions_update_host`, `sessions_delete_host_draft` |
| `session_participants` | `L421–L464` | `participants_select_session_member`, `participants_insert_host_placeholder`, `participants_update_self_or_host`, `participants_delete_host_placeholder` |
| `session_items` | `L467–L501` | `items_select_session_member`, `items_insert_host_live`, `items_update_host_live`, `items_delete_host_live` |
| `item_claims` | `L504–L574` | `claims_select_session_member`, `claims_insert_self_or_host_live`, `claims_update_self_or_host_live`, `claims_delete_self_or_host_live` |
| `ledger_entries` | `L577–L585` | `ledger_select_involved` (read-only via RLS) |
| `settlements` | `L588–L625` | `settlements_select_involved`, `settlements_insert_involved`, `settlements_update_creditor_confirm`, `settlements_delete_initiator_pending` |

### 7. Private Helpers, Public RPCs & Grants (`L627–L1977`)

| Function / Grant Block | Lines | Security Mode | Execute Roles | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `private.generate_join_code()` | `L632–L661` | Invoker (internal) | Internal | Generates unique 6-char code excluding `0/O/1/I` |
| `public.create_split_session(...)` | `L664–L806` | `SECURITY DEFINER` | `authenticated` | Atomically creates live session, host participant, and optional initial items |
| `public.get_session_preview_by_code(text)` | `L809–L879` | `SECURITY DEFINER` | `anon, authenticated` | Safe pre-auth preview for `/j/[code]` including open placeholders |
| `public.join_session_by_code(...)` | `L882–L986` | `SECURITY DEFINER` | `authenticated` | Joins live session via 6-char code or claims an open placeholder slot |
| `private.allocate_proportional(...)` | `L989–L1056` | Invoker (internal) | Internal | Deterministic Hamilton's Largest Remainder integer-cent allocator |
| `public.finalize_session(uuid, boolean)` | `L1059–L1416` | `SECURITY DEFINER` | `authenticated` | Host-only lock: computes exact cent breakdown, writes `ledger_entries`, sets `status = 'locked'` |
| `public.reopen_session(uuid)` | `L1419–L1462` | `SECURITY DEFINER` | `authenticated` | Host-only unlock: voids active `ledger_entries` and restores `status = 'live'` |
| `public.get_placeholder_summary(text)` | `L1465–L1553` | `SECURITY DEFINER` | `anon, authenticated` | Shareable read summary for `/p/[token]` |
| `public.claim_placeholder_by_token(text)` | `L1556–L1616` | `SECURITY DEFINER` | `authenticated` | Binds placeholder participant & ledger rows to signed-in user |
| `public.get_user_balances()` | `L1619–L1785` | `SECURITY INVOKER` (via `0002`) | `authenticated` | Returns `counterparties`, unclaimed `placeholders`, and `pending_confirmations` for `/` |
| `public.mark_placeholder_entry_settled(uuid)` | `L1788–L1825` | `SECURITY DEFINER` | `authenticated` | Marks an unclaimed offline placeholder ledger row settled (`settled_at = now()`) |
| `public.get_counterparty_ledger(uuid)` | `L1828–L1945` | `SECURITY INVOKER` (via `0002`) | `authenticated` | Full pairwise timeline and net cents for `/friends/[id]` |
| Table grants (`authenticated`) | `L1948–L1954` | — | `authenticated` | Explicit Data API grants paired with RLS |
| RPC revokes & execute grants | `L1957–L1977` | — | Role-scoped | Revokes broad `PUBLIC` execute and grants strictly to intended roles |

### 8. Realtime Publication Configuration (`L1979–L1989`)

| Statement Block | Lines | Tables |
| :--- | :--- | :--- |
| `replica identity full` | `L1982–L1984` | `session_items`, `item_claims`, `session_participants` |
| `supabase_realtime` publication | `L1986–L1989` | `split_sessions`, `session_participants`, `session_items`, `item_claims` |

## Line-Range Index: `supabase/migrations/0002_harden_read_rpcs_invoker.sql`

Total lines: `3`.

| Lines | Change |
| :--- | :--- |
| `L2` | `alter function public.get_user_balances() security invoker;` |
| `L3` | `alter function public.get_counterparty_ledger(uuid) security invoker;` |

## Split Engine & Payment Links

- `lib/split-engine.ts` mirrors `finalize_session` math in TypeScript with exact integer-cent allocations:
  - `allocateProportional` implements deterministic Hamilton's Largest Remainder Method (ties broken by deterministic participant join order).
  - Supports `itemized`, `equal`, and `custom` (`amount` or `percent` in basis points) modes, `proportional` or `equal` tip splits, receipt discrepancy detection, and minimal debtor-to-creditor transfer matching.
- `lib/payment-links.ts` builds deep links (`buildVenmoUrl` returning `appUrl` + `webUrl`, `buildCashAppUrl`) and formatted handles (`formatZelleHandle`) from `venmo_handle`, `zelle_handle`, and `cashapp_handle` stored on `profiles`.

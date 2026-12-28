# Price Split — Integration Notes

Maintained by the **Docs** agent after implementation changes land so documented behavior matches shipped code.

## Environment Variables

Defined in `.env.example` (runtime secrets live in `.env.local`, gitignored):

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable/anon key
- `GEMINI_API_KEY` — Server-only key for receipt OCR (`app/api/receipts/parse/route.ts`)
- `GEMINI_OCR_MODEL` — Optional Gemini model override (defaults to `gemini-2.5-flash`)

## Request Proxy & Authentication

- `proxy.ts` delegates matching non-static requests to `updateSession` in `lib/supabase/proxy.ts` to keep Supabase auth cookies refreshed (Next.js 16 `proxy.ts` convention).
- Server components and route handlers use `createClient()` from `lib/supabase/server.ts` and `getCurrentProfile()` from `lib/auth.ts`.
- OAuth/auth callbacks terminate at `app/auth/callback/`.

## Database & Supabase RPCs

- Migrations live sequentially in `supabase/migrations/`:
  - `0001_initial_schema.sql` — Core tables (`profiles`, `split_sessions`, `session_participants`, `session_items`, `item_claims`, `ledger_entries`, `settlements`), RLS policies, Realtime setup, and atomic RPCs.
  - `0002_harden_read_rpcs_invoker.sql` — Hardens read RPCs to `SECURITY INVOKER`.
- Core read RPCs used by pages include `get_user_balances` (rendered on `/`).
- Database types are generated in `lib/supabase/database.types.ts` and extended by domain interfaces in `lib/types.ts`.

## Receipt OCR Endpoint (`POST /api/receipts/parse`)

- Requires an authenticated Supabase session (`supabase.auth.getClaims()`), including anonymous guest sessions; returns `401` otherwise.
- Accepts `multipart/form-data` with field `image` (`jpeg`, `jpg`, `png`, `webp`, `heic`, `heif`), max 6 MB.
- Calls `@google/genai` with `RECEIPT_RESPONSE_JSON_SCHEMA` and normalizes output through `normalizeParsedReceipt` (`lib/receipt-parser.ts`).
- Error codes: `503` (`MISSING_API_KEY`), `429` (`RATE_LIMITED`), `400` (invalid input), `422` (unparseable receipt).

## Split Engine & Payment Links

- `lib/split-engine.ts` computes exact integer-cent allocations (`allocateProportional` via Hamilton's Largest Remainder, itemized/equal/custom modes, proportional or equal tip splits, and minimal settlement transfers).
- `lib/payment-links.ts` builds payment links for Venmo, Zelle, and Cash App handles stored on `profiles`.

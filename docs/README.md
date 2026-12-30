# Price Split — Documentation Index

Topic-scoped technical documentation maintained by the **Docs** agent to match shipped code.

## Documentation Map

| Document | Covers | When to Read |
| :--- | :--- | :--- |
| [Database & Domain Math](database.md) | Supabase migrations, core tables, RLS/RPC architecture, exact SQL line-range indexes (`0001`, `0002`), Realtime publication, split engine, and payment links | Changing schema, RLS policies, RPCs, split math, or payment links |
| [Receipt OCR](receipt-ocr.md) | `POST /api/receipts/parse` contract, auth/config, status codes, error redaction, `lib/receipt-image.ts` helpers, and `components/receipt-scanner.tsx` behavior | Working on receipt scanning, compression, upload guards, or Gemini OCR |
| [Theming & HeroUI v3](theming-heroui.md) | HeroUI v3 & Tailwind v4 cascade (`app/globals.css`, `app/themes/price-split.css`), `Providers`, `ToastProvider`, and active UI caveats | Styling screens, switching themes, or adopting HeroUI v3 components |
| [CI & Guardrails](ci-and-guardrails.md) | `npm run verify`, GitHub Actions CI (`.github/workflows/ci.yml`), deployment notes, and `.agents/scripts/no-comments-guard.mjs` CLI/helper behavior | Touching CI workflows, verification scripts, or comment guardrails |

## Environment Variables

Defined in `.env.example` (runtime secrets live in `.env.local`, gitignored):

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable/anon key
- `GEMINI_API_KEY` — Server-only key for receipt OCR (`app/api/receipts/parse/route.ts`); manual entry still works when unset
- `GEMINI_OCR_MODEL` — Optional Gemini model override (defaults to `gemini-3.5-flash-lite`)

## Request Proxy & Authentication

- `proxy.ts` delegates matching non-static requests to `updateSession` in `lib/supabase/proxy.ts` (Next.js 16 `proxy.ts` convention), calling `supabase.auth.getClaims()` to refresh auth cookies without blocking public QR/join pages.
- Server components and route handlers use `createClient()` from `lib/supabase/server.ts` alongside `getCurrentUser()` and `getCurrentProfile()` (with self-healing profile upsert) from `lib/auth.ts`.
- OAuth/auth callbacks terminate at `app/auth/callback/route.ts`, which exchanges the auth `code` for a session and validates the `next` redirect parameter (`sanitizeNext` rejects protocol-relative or external URLs).

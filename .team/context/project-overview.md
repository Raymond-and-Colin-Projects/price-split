# Project Overview: `price-split`

Live table bill-splitting and running net IOU ledger web application.

## Tech Stack

- **Framework**: Next.js `16.5.1` (App Router, `proxy.ts` request proxy) with React `19.3.1` and TypeScript `5`
- **Styling & UI**: Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `lucide-react`, `qrcode.react`, `jsqr`
- **Backend & Data**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`) with Postgres 17 schema, RLS policies, Realtime, and atomic RPCs in `supabase/migrations/`
- **Receipt OCR**: Google Gemini (`@google/genai`) via `app/api/receipts/parse/route.ts`
- **Validation & Testing**: `zod`, `vitest` (`5.1.2`), `eslint` (`10`, `eslint-config-next`)

## Codebase Map & Role Boundaries

### Front-end (`frontend` agent)
- `app/layout.tsx`, `app/globals.css`, `app/page.tsx`
- `app/new/**` — Create new split session flow
- `app/join/**`, `app/j/[code]/**` — Join session via QR or 6-char code
- `app/s/[code]/**` — Live multiplayer session room
- `app/p/[token]/**` — Placeholder guest summary & claim flow
- `app/sessions/**`, `app/friends/[id]/**`, `app/account/**`, `app/login/**`
- `components/**` — Session UI (`components/session/*`), ledger UI (`components/ledger/*`), `receipt-scanner.tsx`, `bottom-nav.tsx`, `toast-provider.tsx`, `avatar.tsx`
- `public/**` — Static assets

### Back-end (`backend` agent)
- `app/api/receipts/parse/route.ts` — Authenticated Gemini receipt OCR endpoint
- `app/auth/callback/**` — Auth callback route
- `proxy.ts` and `lib/supabase/**` — Supabase client/server/proxy wrappers and generated DB types
- `lib/auth.ts` — Current profile & auth helpers
- `lib/split-engine.ts` — Exact integer-cent bill splitting (Hamilton's Largest Remainder, proportional/equal/custom splits, minimal settlement transfers)
- `lib/receipt-parser.ts` — Zod validation & normalization for parsed receipts
- `lib/payment-links.ts`, `lib/format.ts`, `lib/types.ts` — Domain types and payment deep-link builders
- `supabase/migrations/**` — Postgres schema, indexes, RLS policies, and RPCs

### Tests (`tester` agent)
- `lib/split-engine.test.ts`
- `lib/receipt-parser.test.ts`
- `tests/**` — Cross-cutting, integration, and guardrail tests

### Documentation (`docs` agent)
- `README.md`
- `docs/integration-notes.md`
- `.team/context/**`

## Standard Verification Commands

- `npm test` — Run Vitest suite
- `npm run lint` — Run ESLint
- `npx tsc --noEmit` — Run TypeScript type check
- `npm run check:no-comments` — Verify zero added comments in working tree
- `npm run build` — Production Next.js build

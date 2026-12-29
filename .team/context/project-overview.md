# Project Overview: `price-split`

Live table bill-splitting and running net IOU ledger web application.

## Tech Stack

- **Framework**: Next.js `16.5.1` (App Router, `proxy.ts` request proxy, `cacheComponents: true`, `partialPrefetching: true`) with React `19.3.1` and TypeScript `5`
- **Styling & UI**: Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), HeroUI v3 (`@heroui/react@^3.2.9`, `@heroui/styles@^3.2.9`), `next-themes` (`^0.4.6`), `lucide-react`, `qrcode.react`, `jsqr`
- **Backend & Data**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`) with Postgres 17 schema, RLS policies, Realtime, and atomic RPCs in `supabase/migrations/`
- **Receipt OCR**: Google Gemini (`@google/genai`) via `app/api/receipts/parse/route.ts`
- **Validation, Testing & CI**: `zod`, `vitest` (`5.1.2`), `eslint` (`10`, `eslint-config-next`), GitHub Actions CI (`.github/workflows/ci.yml`, Node 22)

## Codebase Map & Role Boundaries

### Front-end (`frontend` agent)
- `app/layout.tsx`, `app/globals.css`, `app/themes/price-split.css`, `app/page.tsx`
- `app/new/**` — Create new split session flow
- `app/join/**`, `app/j/[code]/**` — Join session via QR or 6-char code
- `app/s/[code]/**` — Live multiplayer session room
- `app/p/[token]/**` — Placeholder guest summary & claim flow
- `app/sessions/**`, `app/friends/[id]/**`, `app/account/**`, `app/login/**`
- `components/**` — Root `providers.tsx` (`ThemeProvider` + `RouterProvider` + `ToastProvider`), `toast-provider.tsx`, session UI (`components/session/*`), ledger UI (`components/ledger/*`), `receipt-scanner.tsx`, `bottom-nav.tsx`, `avatar.tsx`
- `public/**` — Static assets

### Back-end (`backend` agent)
- `app/api/receipts/parse/route.ts` — Authenticated Gemini receipt OCR endpoint
- `app/auth/callback/**` — Auth callback route
- `proxy.ts` and `lib/supabase/**` — Supabase client/server/proxy wrappers and generated DB types
- `lib/auth.ts` — Current profile & auth helpers
- `lib/split-engine.ts` — Exact integer-cent bill splitting (Hamilton's Largest Remainder, proportional/equal/custom splits, minimal settlement transfers)
- `lib/receipt-parser.ts` — Zod validation & normalization for parsed receipts
- `lib/receipt-image.ts` — Shared pure receipt upload size guards (`4 MB` limit / `1.5 MB` target), MIME inference, progressive JPEG compression orchestrator, and non-JSON-safe OCR response parser
- `lib/payment-links.ts`, `lib/format.ts`, `lib/types.ts` — Domain types and payment deep-link builders
- `supabase/migrations/**` — Postgres schema, indexes, RLS policies, and RPCs
- `.github/workflows/ci.yml` — GitHub Actions CI pipeline (no-comments, lint, typecheck, test, build)

### Tests (`tester` agent)
- `lib/split-engine.test.ts`
- `lib/receipt-parser.test.ts`
- `lib/receipt-image.test.ts` — Unit tests for MIME inference, dimension scaling, progressive compression ladder, `4 MB` fallback guards, and non-JSON-safe response parsing
- `tests/receipt-parse-route.test.ts` — Route handler tests for `POST /api/receipts/parse` auth, `4 MB` payload limit (`413`), empty/unsupported MIME (`400`), `image/jpg` normalization, and Gemini error handling
- `tests/no-comments-guard.test.ts` — Unit & integration tests for the comment guardrail (`--diff` and `--base`)
- `tests/heroui-foundation.test.ts` — HeroUI v3, Tailwind v4 CSS compilation, token contrast, `Providers`, and `ToastProvider` tests

### Documentation (`docs` agent)
- `README.md`
- `docs/integration-notes.md`
- `.team/context/**`

## Standard Verification Commands

- `npm test` — Run Vitest suite (`vitest run`)
- `npm run lint` — Run ESLint
- `npx --no-install next typegen && npx --no-install tsc --noEmit` — Generate Next.js route/layout types and run TypeScript type check
- `npm run check:no-comments` — Verify zero added comments in uncommitted working tree (`--diff`)
- `node .agents/scripts/no-comments-guard.mjs --base <git-ref>` — Verify zero added comments in committed diff since `<git-ref>` (used by CI)
- `npm run build` — Production Next.js build (works in CI with placeholder `NEXT_PUBLIC_SUPABASE_*` env vars)

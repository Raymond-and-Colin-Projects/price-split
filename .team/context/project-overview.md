# Project Overview: `price-split`

Live table bill-splitting and running net IOU ledger web application. For deep domain contracts and line-level specs, start from [docs/README.md](../../docs/README.md).

## Tech Stack

- **Framework**: Next.js `16.5.1` (App Router, `proxy.ts`, `cacheComponents: true`, `partialPrefetching: true`) with React `19.3.1` and TypeScript `5`
- **Styling & UI**: Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), HeroUI v3 (`@heroui/react@^3.2.9`, `@heroui/styles@^3.2.9`), `next-themes@^0.4.6`, `lucide-react`, `qrcode.react`, `jsqr`
- **Backend & Data**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`) with Postgres 17 schema, RLS, Realtime, and atomic RPCs (`supabase/migrations/`)
- **Receipt OCR**: Google Gemini (`@google/genai`) via `POST /api/receipts/parse`
- **Validation, Testing & CI**: `zod`, `vitest` (`5.1.2`), `eslint` (`10`, `eslint-config-next`), GitHub Actions CI (`.github/workflows/ci.yml`, Node 22)

## Codebase Map & Role Boundaries

### Front-end (`frontend` agent)
- `app/layout.tsx`, `app/globals.css`, `app/themes/price-split.css`, `app/page.tsx`
- `app/new/**`, `app/join/**`, `app/j/[code]/**`, `app/s/[code]/**`, `app/p/[token]/**`, `app/sessions/**`, `app/friends/[id]/**`, `app/account/**`, `app/login/**`
- `components/providers.tsx`, `components/toast-provider.tsx`, `components/receipt-scanner.tsx`, `components/bottom-nav.tsx`, `components/avatar.tsx`, `components/ledger/*`
- `components/session/**` — Modular live session room:
  - State, mutations & helpers: `use-session-room.ts`, `use-session-item-mutations.ts`, `use-session-realtime.ts`, `session-room-helpers.ts`
  - Orchestrator & chrome: `session-room.tsx`, `session-room-header.tsx`, `session-mode-controls.tsx`, `participant-rail.tsx`, `live-bottom-bar.tsx`, `locked-summary-view.tsx`
  - Split mode sections: `itemized-split-section.tsx`, `item-row.tsx`, `equal-split-section.tsx`, `custom-split-section.tsx`
  - Modal sheets: `qr-invite-sheet.tsx`, `tax-tip-payer-sheet.tsx`, `personal-breakdown-sheet.tsx`, `finalize-confirm-sheet.tsx`
- `public/**` — Static assets

### Back-end (`backend` agent)
- `app/api/receipts/parse/route.ts` — Authenticated Gemini receipt OCR endpoint
- `app/auth/callback/route.ts` — OAuth/auth callback handler
- `proxy.ts`, `lib/supabase/**`, `lib/auth.ts` — Supabase client/server/proxy wrappers, generated DB types, and profile/auth helpers
- `lib/split-engine.ts`, `lib/receipt-parser.ts`, `lib/receipt-image.ts`, `lib/payment-links.ts`, `lib/format.ts`, `lib/types.ts` — Integer-cent split math, receipt parsing/compression helpers, payment deep links, and shared domain types
- `supabase/migrations/**` — Postgres schema, indexes, RLS policies, and RPCs
- `package.json` scripts & `.github/workflows/ci.yml` — Verification scripts and CI pipeline

### Tests (`tester` agent)
- `tests/lib/split-engine.test.ts` — Integer-cent split engine & settlement transfer tests
- `tests/lib/receipt-parser.test.ts` — Receipt Zod validation & normalization tests
- `tests/lib/receipt-image.test.ts` — MIME inference, scaling, compression ladder, `4 MB` guard, and response parser tests
- `tests/components/session-room-helpers.test.ts` — Pure session room state & claim helper tests
- `tests/receipt-parse-route.test.ts` — `POST /api/receipts/parse` route handler tests
- `tests/no-comments-guard.test.ts` — Comment guardrail (`--diff` and `--base`) tests
- `tests/heroui-foundation.test.ts` — HeroUI v3, Tailwind v4 cascade, token contrast, `Providers`, and `ToastProvider` tests
- `tests/fixtures/receipts/` — EXIF-scrubbed sample receipt JPEGs for manual/integration OCR testing

### Documentation (`docs` agent)
- `README.md` — Local setup, scripts, CI overview, and doc entry points
- `docs/README.md` — Modular docs index, env vars, and auth proxy overview
- `docs/database.md` — Migrations, exact SQL line-range indexes (`0001`, `0002`), RLS/RPCs, split engine, and payment links
- `docs/receipt-ocr.md` — OCR endpoint contract, `lib/receipt-image.ts`, and `ReceiptScanner` behavior
- `docs/theming-heroui.md` — HeroUI v3, Tailwind v4 cascade, theme tokens, providers, and UI caveats
- `docs/ci-and-guardrails.md` — CI workflow, `npm run verify`, and no-comments guard CLI/helper behavior
- `.team/context/**` — Concise team overview and conventions

## Standard Verification Commands

- `npm run verify` — Run full local gate (`check:no-comments`, `lint`, `typecheck`, `test`)
- `npm run typecheck` — Generate Next.js route/layout types and run TypeScript check (`next typegen && tsc --noEmit`)
- `npm test` — Run Vitest suite (`vitest run`)
- `npm run lint` — Run ESLint
- `npm run check:no-comments` — Verify zero added comments in uncommitted working tree (`--diff`)
- `npm run build` — Production Next.js build (works in CI with placeholder `NEXT_PUBLIC_SUPABASE_*` env vars)

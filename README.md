# Price Split

Mobile-first live table bill-splitting and running net IOU tracker. Scan a QR code or enter a 6-character code at the table, tap what you ordered in real time, scan paper receipts with Gemini OCR, calculate exact integer-cent splits (itemized, equal, or custom), and track who owes whom across sessions.

## Tech Stack

- **Framework**: Next.js `16.5.1` (App Router, `proxy.ts` request proxy, `cacheComponents: true`) with React `19.3.1` and TypeScript `5`
- **UI & Styling**: Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), HeroUI v3 (`@heroui/react@^3.2.9`, `@heroui/styles@^3.2.9`), `next-themes@^0.4.6`, `lucide-react`, `qrcode.react`, `jsqr`
- **Backend & Data**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`) with Postgres schema, RLS policies, Realtime, and atomic RPCs in `supabase/migrations/`
- **Receipt OCR**: Google Gemini (`@google/genai`) via `POST /api/receipts/parse` (client-side progressive JPEG compression targeting `<= 1.5 MB`; `4 MB` max upload aligned with Vercel's 4.5 MB Serverless Function payload cap)
- **Validation & Testing**: `zod`, `vitest` (`5.1.2`), `eslint` (`10`, `eslint-config-next`)

## Local Setup

### Prerequisites

- Node.js `22+` and `npm`
- A Supabase project with the sequential SQL migrations in `supabase/migrations/` applied (`0001_initial_schema.sql`, `0002_harden_read_rpcs_invoker.sql`)
- *(Optional)* A Google Gemini API key for receipt photo parsing

### Configure Environment

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable/anon key |
| `GEMINI_API_KEY` | Optional | Server-only API key for `POST /api/receipts/parse` (manual entry still works if unset) |
| `GEMINI_OCR_MODEL` | Optional | Gemini model override (defaults to `gemini-3.5-flash-lite`) |

### Install & Run

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production Next.js bundle |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Generate Next.js route/layout types and run TypeScript checking (`next typegen && tsc --noEmit`) |
| `npm test` | Run the Vitest unit and integration test suite (`vitest run`) |
| `npm run check:no-comments` | Verify zero added code comments in uncommitted working-tree changes (`--diff`) |
| `npm run verify` | Run all local quality checks (`check:no-comments`, `lint`, `typecheck`, `test`) |

## Continuous Integration

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and every push to `main` on `ubuntu-latest` with Node `22` and read-only `contents: read` permissions:

1. **No added code comments** — `node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"` (with `fetch-depth: 0` full history)
2. **Lint** — `npm run lint`
3. **Typecheck** — `npm run typecheck`
4. **Unit tests** — `npm test`
5. **Production build** — `npm run build` using placeholder `NEXT_PUBLIC_SUPABASE_*` values (no repository secrets required)

## Documentation

- [Docs Index](docs/README.md) — Environment variables, request proxy & auth overview, and full documentation map:
  - [Database & Domain Math](docs/database.md) — Supabase migrations, exact SQL line-range indexes (`0001`, `0002`), RLS/RPCs, split engine, and payment links
  - [Receipt OCR](docs/receipt-ocr.md) — `POST /api/receipts/parse` contract, status codes, `lib/receipt-image.ts`, and `ReceiptScanner` behavior
  - [Theming & HeroUI v3](docs/theming-heroui.md) — Tailwind v4 cascade, semantic theme tokens, providers, toast bridge, and UI caveats
  - [CI & Guardrails](docs/ci-and-guardrails.md) — GitHub Actions CI, `npm run verify`, and no-comments guard CLI/helper behavior
- [Project Overview](.team/context/project-overview.md) — Full tech stack, codebase map, and verification commands
- [Engineering Conventions](.team/context/conventions.md) — Guardrails, Next.js 16 rules, HeroUI v3 conventions, and team role boundaries

# Price Split — Integration Notes

Maintained by the **Docs** agent after implementation changes land so documented behavior matches shipped code.

## Environment Variables

Defined in `.env.example` (runtime secrets live in `.env.local`, gitignored):

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable/anon key
- `GEMINI_API_KEY` — Server-only key for receipt OCR (`app/api/receipts/parse/route.ts`)
- `GEMINI_OCR_MODEL` — Optional Gemini model override (defaults to `gemini-3.5-flash-lite`)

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

- **Authentication & configuration**:
  - Requires an authenticated Supabase session (`supabase.auth.getClaims()`), including anonymous guest sessions; returns `401` otherwise.
  - Checks `GEMINI_API_KEY` before parsing the multipart body; returns `503` (`code: "MISSING_API_KEY"`) when unset.
- **Request contract (`app/api/receipts/parse/route.ts`)**:
  - Accepts `multipart/form-data` with field `image` (`File`), max `4 MB` (`RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024` bytes), leaving ~500 KB headroom for multipart boundaries and headers beneath Vercel's 4.5 MB Serverless Function request payload cap.
  - Infers MIME type via `inferReceiptMimeType(file.type, file.name)` and validates against `RECEIPT_ALLOWED_MIME_TYPES` (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`).
  - Normalizes `image/jpg` to `image/jpeg` when passing `inlineData.mimeType` to `@google/genai`.
  - Calls `@google/genai` (model from `GEMINI_OCR_MODEL`, defaulting to `gemini-3.5-flash-lite`, with `thinkingConfig: { thinkingBudget: 0 }` on `2.5` models) using `RECEIPT_RESPONSE_JSON_SCHEMA` and normalizes output through `normalizeParsedReceipt` (`lib/receipt-parser.ts`).
- **Response status codes, error shapes & logging**:
  - `200` — `{ receipt: NormalizedReceipt }`
  - `400` — Invalid multipart form data, missing `image` field, empty file (`file.size === 0`, `code: "EMPTY_IMAGE"`), or unsupported/unknown MIME type (echoed MIME truncated to 64 characters).
  - `401` — Unauthenticated session (`{ error: "Please start a session before scanning a receipt." }`).
  - `413` — File exceeds `4 MB` (`{ error: "Image must be under 4 MB.", code: "PAYLOAD_TOO_LARGE" }`).
  - `422` — Empty Gemini response, non-quota/non-config Gemini request failure, or unparseable receipt (`{ error: string }`).
  - `429` — Gemini rate limit or quota exhaustion (`code: "RATE_LIMITED"`).
  - `500` — Unexpected request or auth error (`{ error: string }`).
  - `503` — Missing `GEMINI_API_KEY` (`code: "MISSING_API_KEY"`), unavailable/deprecated model (`code: "MODEL_UNAVAILABLE"`), or invalid/unauthorized API key (`code: "INVALID_API_KEY"`).
  - **Safe error logging**: Gemini request error logs pass messages through `sanitizeErrorMessage` (redacting the configured `GEMINI_API_KEY`, `key=`/`api_key=` query parameters, and `AIza...` tokens, truncated to 300 characters); JSON/schema parse errors log only `{ stage: "parse", errorName }` and never log raw receipt text; unexpected top-level errors log only `{ errorName }`.
- **Shared pure helpers (`lib/receipt-image.ts`)**:
  - Browser-agnostic module shared by `components/receipt-scanner.tsx`, `app/api/receipts/parse/route.ts`, and Node Vitest tests.
  - Constants:
    - `RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024` (`4 MB`)
    - `RECEIPT_TARGET_COMPRESSED_BYTES = 1_500_000` (`1.5 MB`)
    - `RECEIPT_SKIP_COMPRESSION_BYTES = 450 * 1024` (`450 KB`)
    - `RECEIPT_ALLOWED_MIME_TYPES`: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`
    - `RECEIPT_COMPRESSION_STEPS`: progressive JPEG step-down ladder (`1400px @ 0.82` -> `1400px @ 0.68` -> `1200px @ 0.6` -> `1000px @ 0.5` -> `800px @ 0.42` -> `640px @ 0.38`)
  - `inferReceiptMimeType(fileType, fileName)` & `isAllowedReceiptMimeType(mimeType)` — Lowercases and strips `;...` MIME parameters; infers from `.jpg`, `.jpeg`, `.png`, `.webp`, `.heic`, or `.heif` filename extensions when `fileType` is empty or generic `"application/octet-stream"` (e.g., desktop HEIC/HEIF uploads).
  - `computeScaledDimensions(width, height, maxDim)` — Preserves aspect ratio without upscaling and clamps dimensions to `>= 1`.
  - `shouldSkipReceiptCompression(file, fileName)` — Returns `true` for non-empty `image/jpeg` or `image/jpg` files strictly under `RECEIPT_SKIP_COMPRESSION_BYTES` (`450 KB`).
  - `validateReceiptUploadSize(sizeBytes, options)` & `prepareUncompressedReceiptFallback(file, fileName, options)` — Rejects empty (`EMPTY_IMAGE`) or `> 4 MB` (`IMAGE_TOO_LARGE`) payloads with differentiated fallback vs post-compression messages, preserving the original filename and inferred MIME type on valid fallbacks.
  - `compressReceiptWithEncoder(input, options)` — Runs `RECEIPT_COMPRESSION_STEPS` sequentially, tracking the smallest non-empty encoded `Blob` and stopping once `<= Math.min(targetBytes, maxBytes)`. Falls back cleanly to `prepareUncompressedReceiptFallback` on invalid dimensions, failed encoding, or when an allowed original `<= maxBytes` is smaller than an oversized encoded output.
  - `parseReceiptApiResponse(response)` — Reads `response.text()` and parses JSON inside `try/catch` so non-JSON responses never throw `SyntaxError`. Preserves JSON `error`/`code` on `!response.ok`, maps non-JSON `413` to `code: "PAYLOAD_TOO_LARGE"` and `502`/`503`/`504` to `code: "UPSTREAM_UNAVAILABLE"`, and validates the full `NormalizedReceipt` shape on `200` (returning `code: "INVALID_RESPONSE"` if malformed).
- **Client-side scanner behavior (`components/receipt-scanner.tsx`)**:
  - Rejects `0`-byte files immediately with an error toast before `onEnsureAuth()` or image decoding; bypasses canvas re-encoding for small JPEGs (`< 450 KB`) via `shouldSkipReceiptCompression`.
  - Decodes via `URL.createObjectURL(file)` + `new Image()` (revoking the decode URL via an idempotent cleanup helper once encoding settles or fails) and runs `compressReceiptWithEncoder` against a `<canvas>` JPEG encoder (`encodeImageToJpeg`) targeting `<= 1.5 MB`.
  - Fills `#ffffff` before `drawImage` so transparent PNGs do not render with black backgrounds in JPEG, and resets `canvas.width = 0; canvas.height = 0` after every pass (including failure paths) to release mobile bitmap memory promptly.
  - On browser decode failure (`img.onerror`, `img.onabort`, `img.src` error, or missing 2D context), falls back to `prepareUncompressedReceiptFallback(file, file.name)`: rejects uncompressed files `> 4 MB` client-side with an error toast before `fetch`, while preserving original filename and inferred MIME type for valid `<= 4 MB` fallbacks (such as desktop HEIC).
  - Validates `prepared.mimeType` via `isAllowedReceiptMimeType` (truncating echoed MIME strings to 64 characters in the error toast) before uploading `FormData`.
  - Parses responses via `parseReceiptApiResponse(res)` so platform `413`/`502`/`503`/`504` or HTML errors surface clean error toasts without raw `JSON.parse` exceptions.
  - Prevents overlapping scans via `inFlightRef` + `scanning` state before `await onEnsureAuth()`, and cleans up on unmount via `AbortController`, `mountedRef`, and preview URL revocation to abort in-flight uploads and suppress stale `toast`/`onParsed` callbacks.

## Split Engine & Payment Links

- `lib/split-engine.ts` computes exact integer-cent allocations (`allocateProportional` via Hamilton's Largest Remainder, itemized/equal/custom modes, proportional or equal tip splits, and minimal settlement transfers).
- `lib/payment-links.ts` builds payment links for Venmo, Zelle, and Cash App handles stored on `profiles`.

## HeroUI v3, Tailwind CSS v4 & Theme Foundation

- **Installed packages (`package.json`)**:
  - `@heroui/react@^3.2.9` — HeroUI v3 compound components built on React Aria Components (React 19 native; no `framer-motion` or legacy `HeroUIProvider`).
  - `@heroui/styles@^3.2.9` — Layered Tailwind CSS v4 component styles and design tokens (no legacy `@heroui/theme` or Tailwind JS plugin).
  - `next-themes@^0.4.6` — SSR-safe light/dark/system theme controller on `<html>`.
- **Stylesheet cascade (`app/globals.css`)**:
  - Imports `"tailwindcss"`, `"@heroui/styles"`, and `"./themes/price-split.css"` in order.
  - Overrides `@custom-variant dark` after `@import "@heroui/styles"` using zero-specificity `:where(...)` selectors:
    - Explicit dark branch: `&:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *)`
    - System dark fallback: `@media (prefers-color-scheme: dark)` with `&:where(:not(.light, .light *, [data-theme="light"], [data-theme="light"] *))`
    - This fixes a HeroUI `3.2.9` `variants/index.css` fallback selector issue (`&:not(...) &`) while keeping `dark:*` utilities at `(0, 1, 0)` specificity so `hover:*` and `focus:*` state variants override base `dark:*` utilities cleanly.
  - Preserves `@theme inline` (`--color-surface-subtle: var(--surface-subtle)`, system `--font-sans` / `--font-mono`), base `html, body` background/foreground rules, and helper utilities (`.tabular-nums`, `.pb-safe`, `.pt-safe`, `.no-scrollbar`).
- **Semantic theme tokens (`app/themes/price-split.css`)**:
  - Scoped inside `@layer base` across three synchronized blocks: Light (`:root, .light, [data-theme="light"]`), Dark (`.dark, [data-theme="dark"]`), and pre-hydration/no-JS system dark (`@media (prefers-color-scheme: dark)` on `:root:not(.light):not([data-theme="light"])`).
  - Core tokens: `--radius: 0.5rem`, `--field-radius: 0.75rem`, `--field-border-width: 1px`; canvas `--background` (`#f8fafc` / `#09090b`) and `--foreground` (`#09090b` / `#fafafa`); surfaces `--surface` (`#ffffff` / `#121215`), `--surface-secondary` & `--surface-subtle` (`#f1f5f9` / `#1c1c21`), `--overlay` (`#ffffff` / `#18181b`); muted/borders `--muted` (`#64748b` / `#a1a1aa`), `--border` & `--separator` (`#e2e8f0` / `#27272a`); brand/status `--accent` & `--success` (`#047857` / `#10b981`), `--danger` (`#e11d48` / `#fb7185`), `--warning` (`#f59e0b` / `#fbbf24`), plus foreground, hover, and `*-soft` counterparts verified at WCAG AA/AAA contrast.
- **Root layout & providers (`app/layout.tsx`, `components/providers.tsx`)**:
  - `app/layout.tsx` sets `suppressHydrationWarning` on `<html>`, wraps the `max-w-md` mobile shell (`sm:border-x sm:border-border/70`) in `<Providers>`, and renders `<Suspense fallback={null}><BottomNav /></Suspense>`.
  - `components/providers.tsx` (`"use client"`) composes:
    1. `ThemeProvider` (`next-themes`) with module-scoped `THEME_ATTRIBUTES: Attribute[] = ["class", "data-theme"]`, `defaultTheme="system"`, `enableSystem`, and `disableTransitionOnChange`.
    2. `RouterProvider` (`@heroui/react`) wired to Next.js `useRouter().push` with `routerOptions` forwarding via `declare module "@react-types/shared"` (`RouterConfig`).
    3. `ToastProvider` (`@/components/toast-provider`).
- **Backward-compatible toast bridge (`components/toast-provider.tsx`)**:
  - Preserves `useToast()` (`toast(message, kind?: "success" | "error" | "info")`; throws `"useToast must be used within ToastProvider"` if used outside the provider).
  - Delegates to HeroUI v3's global `toast` queue:
    - `"success"` -> `heroToast.success(message, { timeout: 3200 })`
    - `"error"` -> `heroToast.danger(message, { timeout: 4000 })`
    - `"info"`, omitted, or unrecognized kind -> neutral default `heroToast(message, { timeout: 3200 })` (visually distinct from emerald `"success"`).
  - Mounts `<HeroUIToastProvider placement="top" width={416} maxVisibleToasts={3} className="top-[max(1rem,env(safe-area-inset-top))] sm:max-w-[26rem]" />`.
- **Known UI caveats**:
  - Theme switching should use `useTheme()` from `next-themes` (not `@heroui/react`).
  - With `--field-border-width: 1px`, HeroUI `3.2.9`'s `number-field.css` applies `border-width: var(--border-width-field)` to all four sides of stepper buttons without resetting outer/vertical borders (resulting in a 2px border); add a targeted `@layer components` reset if adopting `NumberField`.
  - In light mode, `--muted` (`#64748b`) passes WCAG AA on `--surface` (`#ffffff`, `4.76:1`) and `--background` (`#f8fafc`, `4.55:1`), but sits at `4.34:1` on `--surface-secondary` / `--surface-subtle` (`#f1f5f9`); prefer `--foreground` or darker slate copy for small labels on inset surfaces.

## GitHub Actions CI & No-Comments Guardrail

- **Workflow (`.github/workflows/ci.yml`)**:
  - Name: `CI`; job: `ci` (`Lint, Typecheck, Test, and Build`) on `ubuntu-latest`, `timeout-minutes: 15`, `permissions: { contents: read }`, `NEXT_TELEMETRY_DISABLED: "1"`.
  - Triggers: `pull_request` (all pull requests) and `push` on `main`.
  - Concurrency: `group: ${{ github.workflow }}-${{ github.ref }}` with `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` (cancels superseded PR runs while allowing sequential `main` pushes to complete so `PUSH_BEFORE_SHA..HEAD` audits are not skipped).
  - Steps in order:
    1. `actions/checkout@v4` with `fetch-depth: 0` (full history for base-ref and `merge-base` resolution).
    2. `actions/setup-node@v4` with `node-version: 22` and `cache: npm`.
    3. `npm ci`.
    4. Comment audit: reads `github.event_name`, `github.event.pull_request.base.sha`, and `github.event.before` via step `env:` (avoiding shell expression injection); picks `PR_BASE_SHA` on `pull_request`, non-zero `PUSH_BEFORE_SHA` on `push`, or `HEAD~1` fallback; runs `node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"`.
    5. `npm run lint`.
    6. `npx --no-install next typegen` followed by `npx --no-install tsc --noEmit` (generates gitignored `next-env.d.ts` and `.next/types/routes.d.ts` for `LayoutProps` / `PageProps` on clean runners).
    7. `npm test` (`vitest run`).
    8. `npm run build` with placeholder env vars (`NEXT_PUBLIC_SUPABASE_URL: https://placeholder.supabase.co`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: sb_publishable_ci_placeholder`); no repository secrets are required (`GEMINI_API_KEY` is intentionally unset and checked only at request time).
  - Deployment (CD) workflows are not configured yet.
- **No-comments guard CLI & helper (`.agents/scripts/no-comments-guard.mjs`)**:
  - Modes: `--diff` (default, uncommitted working tree via `npm run check:no-comments`), `--base <git-ref>` / `--base=<git-ref>` (committed diff against merge-base), and `--files <paths...>` (full-file scan).
  - Exported JS helper: `scanGitRefDiff(repoRoot, baseRef, headRef = "HEAD")` returns `Array<{ filePath: string; violations: Comment[] }>`, resolving canonical `git rev-parse --show-toplevel` so subdirectory invocations work identically.
  - Exit codes:
    - `0` — Zero added or modified comments detected.
    - `1` — One or more newly added or modified comments detected in codebase files (details printed to `stderr`).
    - `2` — Usage or execution error (missing/invalid ref, ref starting with `-`, unexpected extra args, non-git directory, git command error, unresolvable `HEAD`, or unresolvable symbolic `baseRef`; fails closed).
  - Diff & fallback behavior:
    - Resolves `git merge-base <baseSha> <headSha>` when `baseRef` is a local commit (preventing unrelated target-branch commits from polluting PR diffs); if no merge-base exists, logs a `Warning:` to `stderr` and falls back to `<baseSha>..<headSha>`.
    - Automatic fallback to `${headSha}~1` (or empty tree via `git hash-object -t tree --stdin` when `HEAD` has no parent) logs a `Warning:` to `stderr` and is restricted strictly to: all-zero null SHAs (`/^0{40}(?:0{24})?$/`), unavailable full 40- or 64-character hex commit SHAs, and `HEAD~1` / `HEAD^` / `HEAD^1` on a single-commit root repo. Any other unresolvable symbolic ref fails closed with exit `2`.
    - Inspects `git diff --name-status -z -M --no-ext-diff`: `A` and `C` scan with `beforeText = ""` (so copies of commented legacy files cannot bypass the guard), `M` and `R` compare against the base blob when `oldPath` is also a codebase file, `T` skips non-regular targets and scans newly regular files from `""`, and `D` is skipped. Regular file mode (`100*`) is verified via `git ls-tree --full-tree -z`.

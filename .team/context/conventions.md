# Engineering & Team Conventions

## 1. Zero Comments in Codebase (Hard Guardrail)
- Never write any comment (`//`, `/* */`, `/** */`, `{/* */}`, `--`, `#`, `<!-- -->`) in any codebase source file.
- Enforced mechanically by `.agents/hooks.json` (`PreToolUse` and `Stop`), `npm run check:no-comments` (local uncommitted working tree via `--diff`), and GitHub Actions CI (`.github/workflows/ci.yml` running `node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"`).
- **CI `--base` guardrail behavior**: Compares committed changes against `git merge-base <baseSha> HEAD`, treats added (`A`) and copied (`C`) files as new (`beforeText = ""`), and fails closed (`exit 2`) on non-git directories, git command failures, or unresolvable symbolic refs. Automatic fallback to `${headSha}~1` / empty tree (with a `Warning:` on `stderr`) is limited strictly to all-zero null SHAs, unavailable 40/64-char hex commit SHAs, or `HEAD~1`/`HEAD^`/`HEAD^1` on a single-commit root repository.
- Put design rationale, integration contracts, and usage notes in `docs/` or `.team/` Markdown files instead.

## 2. Next.js 16 Rules
- This project runs Next.js `16.5.1` (note `proxy.ts` instead of legacy `middleware.ts`, async request APIs, `cacheComponents: true`, and `LayoutProps`).
- On fresh checkouts and in CI, run `npx --no-install next typegen` before `npx --no-install tsc --noEmit` so gitignored `next-env.d.ts` and `.next/types/routes.d.ts` are generated first.
- Check `node_modules/next/dist/docs/` before modifying Next.js APIs or routing conventions.
- Do not delete the managed Next.js blocks in root `AGENTS.md`.

## 3. HeroUI v3 & Theme Conventions
- **HeroUI v3 native stack**: Use compound components from `@heroui/react` (`^3.2.9`) styled by `@heroui/styles` (`^3.2.9`) and `app/themes/price-split.css`. Do not reintroduce legacy v2 dependencies (`framer-motion`, `@heroui/theme`, or `HeroUIProvider`).
- **Single theme controller**: Always read or toggle themes with `useTheme()` from `next-themes` (not `@heroui/react`) so light/dark/system state stays synced with `components/providers.tsx` (`THEME_ATTRIBUTES = ["class", "data-theme"]`, kept module-scoped to preserve `ThemeScript` memoization).
- **Zero-specificity dark variant**: Preserve the `@custom-variant dark` override in `app/globals.css` using `:where(...)` (never `:is(...)`) after `@import "@heroui/styles"` so `dark:*` utilities stay at `(0, 1, 0)` specificity and `hover:*` / `focus:*` state variants cleanly override base `dark:*` classes.
- **Toast API**: Existing screens may continue using `useToast()` from `@/components/toast-provider` (`"success"` -> `toast.success`, `"error"` -> `toast.danger`, `"info"`/default -> neutral `toast`) or call `toast` from `@heroui/react` directly; both share the single top safe-area `ToastProvider` region.
- **Wave 3 `NumberField` border caveat**: Because `app/themes/price-split.css` sets `--field-border-width: 1px`, HeroUI `3.2.9`'s `number-field.css` applies `border-width: var(--border-width-field)` to all four sides of `.number-field__increment-button` and `.number-field__decrement-button` (yielding a 2px border). Add a targeted `@layer components` reset if adopting `NumberField`.
- **Light inset contrast**: `--muted` (`#64748b`) passes WCAG AA on `--surface` (`#ffffff`, `4.76:1`) and `--background` (`#f8fafc`, `4.55:1`), but sits at `4.34:1` on `--surface-secondary` / `--surface-subtle` (`#f1f5f9`). Prefer `--foreground` or darker slate text for small `text-xs` labels on inset tracks.

## 4. Domain & Database Standards
- **Exact integer cents**: All currency calculations use integer cents (`*_cents`) and basis points (`*_bps`)—never floating-point dollars in ledger or split math.
- **Supabase security**: Respect RLS policies, `SECURITY INVOKER` read RPCs, and explicit `auth.getClaims()` / session checks on API routes.
- **Schema changes**: Express Postgres changes via sequential migrations in `supabase/migrations/` and update `lib/supabase/database.types.ts` alongside TypeScript interfaces in `lib/types.ts`.

## 5. Role Boundaries
- `frontend` does not alter SQL migrations or backend RPCs without a coordinated `backend` task and handoff.
- `backend` writes a handoff in `.team/handoffs/` whenever changing API responses, RPC signatures, or `lib/types.ts` consumed by `frontend`.
- `reviewer` never edits application code—only reads/audits and writes `.team/reviews/TASK-NNN-review-r<N>.md`.
- `tester` never silently modifies production code to make a test pass—writes/runs tests and files defects in `.team/bugs/BUG-NNN-<slug>.md`.
- `docs` updates `README.md`, `docs/integration-notes.md`, and `.team/context/` after changes are reviewed and tested.

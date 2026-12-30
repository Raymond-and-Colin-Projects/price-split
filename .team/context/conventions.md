# Engineering & Team Conventions

Concise working rules for all agents. Deep implementation details live in [docs/README.md](../../docs/README.md) and its topic docs.

## 1. Zero Comments in Codebase (Hard Guardrail)
- Never write any comment (`//`, `/* */`, `/** */`, `{/* */}`, `--`, `#`, `<!-- -->`) in any codebase source file.
- Enforced locally by `.agents/hooks.json` (`PreToolUse` / `Stop`) and `npm run check:no-comments`, and in CI via `node .agents/scripts/no-comments-guard.mjs --base "$BASE_REF"`. See [docs/ci-and-guardrails.md](../../docs/ci-and-guardrails.md) for `--base` merge-base, fallback, and exit-code semantics.
- Put design rationale, contracts, and usage notes in `docs/` or `.team/` Markdown files instead.

## 2. Next.js 16 Rules
- Runs Next.js `16.5.1` (`proxy.ts`, async request APIs, `cacheComponents: true`, `partialPrefetching: true`, `LayoutProps`).
- Always use `npm run typecheck` (`next typegen && tsc --noEmit`) so gitignored `next-env.d.ts` and `.next/types/routes.d.ts` are generated before `tsc` on clean checkouts and in CI.
- Check `node_modules/next/dist/docs/` before changing Next.js APIs or routing conventions.
- Never delete the managed Next.js blocks in root `AGENTS.md`.

## 3. HeroUI v3 & Theme Rules
- Use HeroUI v3 native compound components (`@heroui/react@^3.2.9`, `@heroui/styles@^3.2.9`) and `app/themes/price-split.css`; never add legacy v2 packages (`framer-motion`, `@heroui/theme`, `HeroUIProvider`).
- Control theme exclusively via `useTheme()` from `next-themes` (not `@heroui/react`), preserving module-scoped `THEME_ATTRIBUTES` in `components/providers.tsx` and the zero-specificity `:where(...)` `@custom-variant dark` override in `app/globals.css`.
- Use `useToast()` from `@/components/toast-provider` or HeroUI's `toast` directly; both share one top safe-area `ToastProvider`.
- Check [docs/theming-heroui.md](../../docs/theming-heroui.md) for semantic tokens and active UI caveats (`NumberField` border width with `--field-border-width: 1px`, light-mode `--muted` contrast on inset tracks).

## 4. Domain & Database Standards
- Keep all money in integer cents (`*_cents`) and custom shares in basis points (`*_bps`, totaling `10000`)—never floating-point dollars.
- Respect RLS policies, `SECURITY INVOKER` read RPCs, and explicit `supabase.auth.getClaims()` checks on API routes.
- Express schema changes as sequential migrations in `supabase/migrations/` and keep `lib/supabase/database.types.ts` and `lib/types.ts` in sync. See [docs/database.md](../../docs/database.md) for the exact migration line-range index and RPC list.

## 5. Role Boundaries
- **`frontend`** (`app/**` UI, `components/**`, `public/**`): Does not alter SQL migrations, API routes, or backend logic in `lib/**` without a coordinated `backend` task and handoff.
- **`backend`** (`app/api/**`, `app/auth/callback/**`, `lib/**`, `proxy.ts`, `supabase/migrations/**`, `package.json` scripts, `.github/workflows/**`): Writes a handoff in `.team/handoffs/` whenever changing API responses, RPC signatures, or `lib/types.ts` consumed by `frontend`.
- **`reviewer`** (read-only): Audits diffs and writes `.team/reviews/TASK-NNN-review-r<N>.md`; never edits application code.
- **`tester`** (`tests/**` only): Writes and runs tests under `tests/**` and files defects in `.team/bugs/BUG-NNN-<slug>.md`; never silently edits production code to pass a test.
- **`docs`** (`README.md`, `docs/**`, `.team/context/**`): Updates modular `docs/**`, `README.md`, and `.team/context/` after review & testing, and prunes obsolete, temporary, or redundant notes after every task.

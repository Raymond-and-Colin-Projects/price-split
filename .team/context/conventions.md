# Engineering & Team Conventions

## 1. Zero Comments in Codebase (Hard Guardrail)
- Never write any comment (`//`, `/* */`, `/** */`, `{/* */}`, `--`, `#`, `<!-- -->`) in any codebase source file.
- Enforced mechanically by `.agents/hooks.json` (`PreToolUse` and `Stop`) and `npm run check:no-comments`.
- Put design rationale, integration contracts, and usage notes in `docs/` or `.team/` Markdown files instead.

## 2. Next.js 16 Rules
- This project runs Next.js `16.5.1` (note `proxy.ts` instead of legacy `middleware.ts`, async request APIs, and `LayoutProps`).
- Check `node_modules/next/dist/docs/` before modifying Next.js APIs or routing conventions.
- Do not delete the managed Next.js blocks in root `AGENTS.md`.

## 3. Domain & Database Standards
- **Exact integer cents**: All currency calculations use integer cents (`*_cents`) and basis points (`*_bps`)—never floating-point dollars in ledger or split math.
- **Supabase security**: Respect RLS policies, `SECURITY INVOKER` read RPCs, and explicit `auth.getClaims()` / session checks on API routes.
- **Schema changes**: Express Postgres changes via sequential migrations in `supabase/migrations/` and update `lib/supabase/database.types.ts` alongside TypeScript interfaces in `lib/types.ts`.

## 4. Role Boundaries
- `frontend` does not alter SQL migrations or backend RPCs without a coordinated `backend` task and handoff.
- `backend` writes a handoff in `.team/handoffs/` whenever changing API responses, RPC signatures, or `lib/types.ts` consumed by `frontend`.
- `reviewer` never edits application code—only reads/audits and writes `.team/reviews/TASK-NNN-review-r<N>.md`.
- `tester` never silently modifies production code to make a test pass—writes/runs tests and files defects in `.team/bugs/BUG-NNN-<slug>.md`.
- `docs` updates `README.md`, `docs/integration-notes.md`, and `.team/context/` after changes are reviewed and tested.

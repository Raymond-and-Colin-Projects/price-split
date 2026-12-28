# TASK-008: Configure Vercel CD Deployment & Supabase Migration Workflow

- **Jira**: `PS-8`
- **Owner**: `backend`
- **Status**: `BACKLOG`
- **Depends On**: `TASK-001`, Vercel project link / authentication
- **Handoffs**: `.team/handoffs/TASK-008-backend-to-docs.md`

## Goal

Set up automated continuous deployment to Vercel (production on `main` + PR previews) gated by GitHub Actions CI (`.github/workflows/ci.yml`), document required Vercel/Supabase environment variables and `/auth/callback` redirect URLs, and add an optional reproducible GitHub Actions workflow for `supabase/migrations/**`.

## Scope & File Boundaries

- **In scope**:
  - Vercel project configuration (`vercel.json` if needed, linking `price-split` to Vercel Hobby)
  - `.github/workflows/deploy.yml` (if GitHub Actions-driven Vercel deploys are used) and/or `.github/workflows/supabase-migrate.yml` (manual `workflow_dispatch` + `main` migration push when `supabase/migrations/**` changes)
  - `.team/handoffs/TASK-008-backend-to-docs.md` (exact Vercel env vars, Supabase dev/prod split, Auth Redirect URLs, and GitHub Branch Protection settings)
- **Out of scope**:
  - Application UI redesign (`TASK-003`–`TASK-006`)
  - Committing any live secrets, API keys, or personal Vercel/Supabase tokens

## Acceptance Criteria

- [ ] `price-split` deploys cleanly to Vercel Hobby with Next.js `16.5.1`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and server-only `GEMINI_API_KEY`.
- [ ] Production & Preview `/auth/callback` redirect URLs are documented and verified against Supabase Auth.
- [ ] CD workflow(s) contain zero YAML comments (`npm run check:no-comments`), least-privilege `permissions`, and no shell expression injection.
- [ ] Reviewed (`APPROVED`) by `reviewer`, verified by `tester`, and documented by `docs` in `README.md` and `docs/integration-notes.md`.

# DEC-003: Public Repo, Vercel Hobby Deployment & Receipt Compression Hardening

- **Date**: 2026-12-27
- **Status**: `APPROVED`
- **Related Tasks**: `TASK-007`, `TASK-008`

## Context

`Raymond-and-Colin-Projects/price-split` is now a public repository with only a future voluntary donation link planned (permitted under Vercel Hobby Fair Use Guidelines). `price-split` is a dynamic Next.js `16.5.1` app using `cacheComponents`, `partialPrefetching`, `proxy.ts`, Supabase Auth/RLS/Realtime, and `POST /api/receipts/parse` (Gemini OCR).

## Decision

1. **Hosting Platform**: Deploy to **Vercel Hobby** (\$0/mo) with native Next.js `16.5.1` support, HTTPS, and PR preview deployments.
2. **Public Repo Hygiene**: Scrub personal Atlassian site URL and Cloud ID from `.team/` and `.agents/` so tracked files reference only project key `PS` and local `twg` auth profiles.
3. **Receipt Payload Hardening (`TASK-007`)**: Harden existing client-side image compression in `components/receipt-scanner.tsx` (progressive size step-down, explicit pre-upload <= 4 MB guard, safe handling of non-JSON `413` responses) and align `app/api/receipts/parse/route.ts` `MAX_BYTES` (`4 MB`) so receipt uploads never hit Vercel Serverless Function's 4.5 MB payload cap unexpectedly.
4. **CD & Database Migrations (`TASK-008`)**: Configure Vercel production/preview deployment workflow, Supabase dev/prod env var hygiene and `/auth/callback` redirect URLs, and reproducible Supabase migration deployment (`supabase/migrations/**`).

## Consequences

- `TASK-007` and `TASK-008` are queued in Jira (`PS`) and ready for execution while Mobbin subscription activation completes for UI Waves 1–4 (`TASK-003`–`TASK-006`).

# TASK-002: Install HeroUI Foundation, Tailwind v4 Theme & App Providers

- **Jira**: `PS-2`
- **Owner**: `frontend`
- **Status**: `DONE`
- **Depends On**: None
- **Handoffs**: `.team/handoffs/TASK-002-frontend-to-docs.md`

## Goal

Install and configure HeroUI (`@heroui/react` and peer dependencies such as `framer-motion`) cleanly with Next.js `16.5.1`, React `19.3.1`, and Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), establishing semantic light/dark design tokens tailored for `price-split` and wrapping the app in a client `Providers` boundary so Waves 1–4 can build on real HeroUI primitives.

## Scope & File Boundaries

- **In scope**:
  - `package.json` & `package-lock.json` (HeroUI dependencies)
  - `hero.ts` (or `app/hero.ts`) HeroUI Tailwind v4 plugin & custom `price-split` semantic palette (emerald/mint primary accent for money owed-to-you, rose danger for you-owe/alerts, neutral elevated surfaces, crisp light/dark contrast)
  - `app/globals.css` (`@plugin`, `@source`, semantic tokens, tabular-nums, safe-area utilities)
  - `components/providers.tsx` (`HeroUIProvider` + Next.js router integration + toast integration)
  - `app/layout.tsx` (wrap app cleanly with `Providers` while preserving mobile shell, metadata, viewport, and `BottomNav`)
  - Optional shared UI wrappers under `components/ui/` if needed for consistent HeroUI mobile sheets/drawers or currency pills
- **Out of scope**:
  - Full screen redesigns of `/s/[code]`, `/`, `/new`, `/join`, `/friends/[id]`, `/sessions`, `/account`, `/login` (covered in `TASK-003`..`TASK-006`)
  - Backend logic, API routes, or SQL migrations

## Acceptance Criteria

- [ ] `@heroui/react` and required peer dependencies install cleanly with React 19 + Next.js 16 + Tailwind v4 (`@tailwindcss/turbopack`) with no build errors.
- [ ] Custom `price-split` HeroUI theme is configured in `hero.ts` and registered in `app/globals.css` with `@source` scanning `@heroui/theme/dist`.
- [ ] `HeroUIProvider` is wired cleanly in `components/providers.tsx` and `app/layout.tsx` without breaking SSR, `cacheComponents: true`, or dark/light mode.
- [ ] Zero code comments introduced (`npm run check:no-comments`).
- [ ] `npm run lint`, `npx tsc --noEmit`, `npm test`, and `npm run build` all pass cleanly.
- [ ] Reviewed and `APPROVED` by `reviewer` and verified by `tester`.

## Context & References

- `.team/decisions/DEC-001-ci-and-ui-redesign-architecture.md`
- `.team/context/project-overview.md`
- `.team/context/conventions.md`
- `next.config.ts`, `app/globals.css`, `app/layout.tsx`

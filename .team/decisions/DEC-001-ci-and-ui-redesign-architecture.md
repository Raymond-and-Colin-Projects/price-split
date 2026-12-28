# DEC-001: GitHub Actions CI Scope & HeroUI Redesign Strategy

- **Date**: 2026-12-27
- **Status**: `APPROVED`
- **Related Tasks**: `TASK-001`, `TASK-002`, `TASK-003`, `TASK-004`, `TASK-005`, `TASK-006`

## Context

The user requested two parallel initiatives on `price-split`:
1. GitHub Actions CI/CD automation.
2. A cohesive frontend UI redesign built on a real component library and grounded in real-world reference designs tailored to bill-splitting workflows.

## Options Considered

1. **CI/CD scope**: Vercel CD vs. Vercel + Supabase migrations vs. CI checks only for now vs. GHCR Docker.
2. **Component library**: shadcn/ui vs. Base UI vs. HeroUI vs. Mantine UI.
3. **UI redesign sequence**: Single screen first vs. all core screens in sequenced waves (Live Split Room -> Balances Home -> New Split/Join -> Ledger/Account).
4. **Execution sequencing**: Commit team setup first, create Jira tasks in `PS`, then run CI + UI foundation in parallel.

## Decision

User selected:
- **CI/CD**: **CI checks only for now** (`lint`, `typecheck`, `tests`, `build`, `no-comments`) — defer CD deployment target until chosen later.
- **Component library**: **HeroUI v3** (`@heroui/react@^3.2.9`, `@heroui/styles@^3.2.9`, `next-themes@^0.4.6` — pure Tailwind CSS v4 + React 19 + React Aria Components; no legacy v2 `framer-motion` or `HeroUIProvider`).
- **UI redesign scope**: **All core screens in sequenced waves**:
  - Foundation: HeroUI installation, Tailwind v4 theme tokens, and `HeroUIProvider`.
  - Wave 1: Live Table Split Room (`/s/[code]`)
  - Wave 2: Balances Home & Landing (`/`) + Bottom Nav
  - Wave 3: New Split & AI Receipt Scanner (`/new`) + Join (`/join`, `/j/[code]`)
  - Wave 4: Friend Ledger (`/friends/[id]`), Sessions (`/sessions`), Guest Placeholder (`/p/[token]`), Account (`/account`), and Login (`/login`)
- **Workflow**: Team setup committed first (`cc715bd`), Jira tasks tracked in `PS`, CI (`TASK-001`) and HeroUI Foundation (`TASK-002`) executed in parallel.

## Consequences

- `.agents/scripts/no-comments-guard.mjs` must support a `--base <ref>` mode so GitHub Actions CI validates every added/modified comment in PR diffs, not just local uncommitted changes.
- HeroUI must be verified against Next.js `16.5.1`, React `19.3.1`, and Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`) in `npm run build` before starting Wave 1.
- **Note on Mobbin references**: Mobbin MCP returned a paid-plan refusal during reference lookup (`Mobbin MCP requires a paid plan`). Waves 1–4 await user confirmation on reference source (upgrade Mobbin, supply reference screenshots/URLs, or proceed with HeroUI patterns).

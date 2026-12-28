# Review: TASK-002 (Round 2)

- **Task**: `.team/tasks/TASK-002-heroui-foundation.md` (Jira `PS-2`)
- **Reviewer**: `reviewer`
- **Verdict**: `APPROVED`
- **Date**: 2026-12-28

## Files Audited

- `app/globals.css`
- `app/themes/price-split.css`
- `app/layout.tsx`
- `components/providers.tsx`
- `components/toast-provider.tsx`
- `.team/handoffs/TASK-002-frontend-to-docs.md`

## Guardrail & Baseline Checks

- [x] No new or modified code comments (`node .agents/scripts/no-comments-guard.mjs --files app/globals.css app/themes/price-split.css app/layout.tsx components/providers.tsx components/toast-provider.tsx` exited `0`; manual inspection confirmed zero comments across all 5 files)
- [x] Scope matches task boundaries (Round 1 blocking issue resolved and all non-blocking polish items applied cleanly)
- [x] Type safety, tests, lint, and Next.js 16 `cacheComponents: true` production build pass (`npm run lint`, `npx tsc --noEmit`, `npm test` 18/18, `npm run build` 15/15 routes)

## Findings

### Blocking (Must Fix Before Acceptance)
- _None_

### Non-Blocking Suggestions
- _None_ (all Round 1 non-blocking items were addressed in code and documented in `.team/handoffs/TASK-002-frontend-to-docs.md`; only reminder is for Lead Planner to reflect the HeroUI v3 architecture when checking off `TASK-002` acceptance criteria)

## Assumptions & Edge Cases Checked

- **Compiled dark-mode specificity (`app/globals.css:5-15`)**: Inspected `.next/static/chunks/2b-l328keu3nr.css` directly:
  - Zero `dark:*` selectors use `:is(...)`.
  - Explicit dark branch compiles to `.dark\:border-zinc-700:where(.dark,.dark *,[data-theme=dark],[data-theme=dark] *)` — exact `(0, 1, 0)` specificity.
  - Pre-hydration system dark fallback compiles to `@media (prefers-color-scheme:dark){.dark\:border-zinc-700:where(:not(.light,.light *,[data-theme=light],[data-theme=light] *))}` — exact `(0, 1, 0)` specificity.
  - Unprefixed state variants (`.hover\:border-emerald-500:hover`, `.hover\:border-zinc-500:hover`, `(0, 2, 0)`) now properly beat base `dark:*` utilities (`(0, 1, 0)`), while `dark:hover:*` (`(0, 2, 0)`, emitted later) continues beating `hover:*`.
- **Provider memoization & `RouterConfig` augmentation (`components/providers.tsx:9-39`)**:
  - Verified via TypeScript compiler type-checker that `declare module "@react-types/shared"` augments `RouterProviderProps.navigate` to `(path: string, routerOptions: NavigateOptions | undefined) => void` and matches `navigate` without `any`/`never` leakage.
  - Verified `THEME_ATTRIBUTES: Attribute[] = ["class", "data-theme"]` is module-scoped, preserving `React.memo` on `next-themes`'s internal `ThemeScript` across route transitions.
- **Toast neutral info variant & mobile safe-area positioning (`components/toast-provider.tsx:24-47`)**:
  - `kind === "info"` (and omitted `kind`) now invokes default neutral `heroToast(message, { timeout: 3200 })`, keeping informational toasts visually distinct from emerald `"success"` toasts while preserving the exact `useToast()` contract.
  - Confirmed `top-[max(1rem,env(safe-area-inset-top))]` and `sm:max-w-[26rem]` compile into `@layer utilities` (`pos: 489081` and `pos: 516461`), cleanly overriding `.toast-region--top`'s `top-4` (`@layer components`) and constraining long desktop error toasts to the `max-w-md` shell.
- **Handoff fidelity (`.team/handoffs/TASK-002-frontend-to-docs.md`)**: Accurately reflects the updated `:where(...)` dark variant, `THEME_ATTRIBUTES`, `RouterConfig` forwarding, neutral info toast + safe-area positioning, Wave 3 `NumberField` border caveat, and light `--muted` inset contrast note.

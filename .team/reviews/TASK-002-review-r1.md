# Review: TASK-002 (Round 1)

- **Task**: `.team/tasks/TASK-002-heroui-foundation.md` (Jira `PS-2`)
- **Reviewer**: `reviewer`
- **Verdict**: `CHANGES_REQUESTED`
- **Date**: 2026-12-28

## Files Audited

- `package.json`
- `package-lock.json`
- `app/globals.css`
- `app/themes/price-split.css`
- `app/layout.tsx`
- `components/providers.tsx`
- `components/toast-provider.tsx`
- `.team/handoffs/TASK-002-frontend-to-docs.md`

## Guardrail & Baseline Checks

- [x] No new or modified code comments (`node .agents/scripts/no-comments-guard.mjs --files app/globals.css app/themes/price-split.css app/layout.tsx components/providers.tsx components/toast-provider.tsx` exited `0`; manual inspection confirmed zero comments across all 5 files)
- [x] Scope matches task boundaries (HeroUI v3 CSS architecture accurately documented in `.team/handoffs/TASK-002-frontend-to-docs.md` in place of legacy v2 `framer-motion`/`hero.ts`/`HeroUIProvider`)
- [x] Type safety, tests, lint, and Next.js 16 `cacheComponents: true` production build pass (`npm run lint`, `npx tsc --noEmit`, `npm test` 18/18, `npm run build` 15/15 routes)

## Findings

### Blocking (Must Fix Before Acceptance)

1. **`app/globals.css:5-15` — `@custom-variant dark` uses `:is(...)` instead of `:where(...)`, inflating specificity of all `dark:*` utilities and breaking state variants (`hover:*`, `focus:*`, etc.) in dark mode.**
   - **Evidence**: Both `&:is(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *)` and `&:not(:is(.light, .light *, [data-theme="light"], [data-theme="light"] *))` add `(0, 1, 0)` specificity, raising every `dark:*` utility from `(0, 1, 0)` to `(0, 2, 0)`. In the compiled production stylesheet (`.next/static/chunks/1tw3q2oeppa7g.css`), Tailwind emits `dark:*` utilities *after* `hover:*` and `focus:*` in `@layer utilities` (e.g., `.hover\:border-emerald-500:hover` at byte 513912 vs `.dark\:border-emerald-800\/70:is(...)` at byte 521255; `.hover\:border-zinc-500:hover` at byte 513983 vs `.dark\:border-zinc-700:is(...)` at byte 523331). Because both rules now share `(0, 2, 0)` specificity and `dark:*` comes later, `dark:*` silently overrides unprefixed state variants in dark mode.
   - **Confirmed regressions on existing screens**:
     - `components/ledger/balances-dashboard.tsx:246` (`hover:border-emerald-500 dark:border-emerald-800/70`)
     - `components/session/session-room.tsx:1065` (`hover:border-zinc-500 dark:border-zinc-700`)
     - `components/session/participant-rail.tsx:198` (`hover:border-zinc-500 dark:border-zinc-700`)
     - Any Wave 1–4 screen combining `dark:*` with `hover:*`, `focus:*`, `active:*`, `disabled:*`, or `data-*:*` on the same CSS property will hit the same trap.
   - **Required fix**: Switch both branches in `app/globals.css:5-15` to zero-specificity `:where(...)` (matching Tailwind CSS v4's official `@custom-variant dark` pattern):
     ```css
     @custom-variant dark {
       &:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *) {
         @slot;
       }

       @media (prefers-color-scheme: dark) {
         &:where(:not(.light, .light *, [data-theme="light"], [data-theme="light"] *)) {
           @slot;
         }
       }
     }
     ```
     Verified against the installed `tailwindcss@4.3.3` compiler: `dark:*` remains `(0, 1, 0)` so it still overrides base utilities (`bg-zinc-950 dark:bg-emerald-500`), `hover:*` / `focus:*` `(0, 2, 0)` properly override `dark:*`, and `dark:hover:*` / `dark:focus:*` `(0, 2, 0)` still override `hover:*` / `focus:*`.

### Non-Blocking Suggestions

1. **`components/providers.tsx:21` — Hoist `attribute={["class", "data-theme"]}` to a module-level constant.**
   - Passing a fresh inline array literal on every render of `Providers` defeats `React.memo` shallow equality on `next-themes`'s internal `ThemeScript` (`node_modules/next-themes/dist/index.mjs`), causing it to re-render on route transitions. A module-level `const THEME_ATTRIBUTES: Attribute[] = ["class", "data-theme"];` avoids unnecessary re-renders.
2. **`components/toast-provider.tsx:32` — `"info"` toasts render emerald-green title text identical to `"success"` toasts.**
   - `heroToast.info(...)` maps to HeroUI's `"accent"` variant (`text-accent-soft-foreground`). Because `price-split` sets `--accent` equal to `--success` (emerald), neutral informational toasts (`"Signed out"`, `"Removed diner"`, `"Cancelled pending payment"`, `"Session reopened for editing"`) render emerald title text (differing from success only by the neutral info icon). Calling `heroToast(message, { timeout: 3200 })` (`variant: "default"`) would preserve a neutral visual distinction from `"success"` toasts.
3. **`components/toast-provider.tsx:41-45` — Top toast safe-area clearance and desktop max-width.**
   - `app/layout.tsx:22` enables `viewportFit: "cover"`, but HeroUI's `.toast-region--top` uses `top-4` without `env(safe-area-inset-top)`. Passing `className="top-[max(1rem,env(safe-area-inset-top))] sm:max-w-[26rem]"` keeps top toasts clear of notched iOS status bars and prevents long error strings on `sm:` viewports (`sm:w-auto sm:min-w-(--toast-width)`) from stretching wider than the `max-w-md` (`448px`) shell.
4. **`app/themes/price-split.css:9` — Heads-up for Wave 3 `NumberField` with `--field-border-width: 1px`.**
   - `--field-border-width: 1px` works cleanly with HeroUI's `Input`, `InputGroup`, and `InputOTP`, but HeroUI `3.2.9`'s `number-field.css` applies `border-width: var(--border-width-field)` to all four sides of `.number-field__increment-button` / `.number-field__decrement-button` without resetting top/bottom/outer borders (creating a 2px inner/outer border on stepper buttons). Worth overriding in `@layer components` if `NumberField` is adopted in `TASK-005`.
5. **`app/themes/price-split.css:25` — Light `--muted` contrast on inset `--surface-secondary` / `--surface-subtle`.**
   - `#64748b` passes WCAG AA on `#ffffff` (`4.76:1`) and `#f8fafc` (`4.55:1`), but drops slightly below AA normal text (`4.34:1`) on `#f1f5f9` (`--surface-secondary` / `--surface-subtle`). Pre-existing palette value, worth keeping in mind for small `text-xs text-muted` copy on inset surfaces.
6. **`components/providers.tsx:12-17` — Optional `routerOptions` forwarding for HeroUI `<Link>`.**
   - `navigate` currently accepts `(href: string)` and drops React Aria's optional second `routerOptions` argument. Safe today; if Waves 1–4 need `routerOptions={{ scroll: false }}` on HeroUI `<Link>`, forward `options` to `router.push(href, options)` and declare the `@react-types/shared` `RouterConfig` module augmentation.
7. **Task spec acceptance criteria alignment (`TASK-002`).**
   - `.team/tasks/TASK-002-heroui-foundation.md` still references legacy HeroUI v2 artifacts (`framer-motion`, `hero.ts`, `@heroui/theme`, `HeroUIProvider`). `.team/handoffs/TASK-002-frontend-to-docs.md` accurately documents the HeroUI v3 (`3.2.9`) architecture and all verified package versions/exports; Lead Planner should note this alignment when closing `TASK-002`.

## Assumptions & Edge Cases Checked

- **CSS cascade & layer precedence**: Verified compiled `.next/static/chunks/1tw3q2oeppa7g.css` top-level layer order is strictly `properties -> theme (HeroUI defaults in theme.theme.base) -> base (Tailwind preflight + HeroUI base + price-split.css + html/body) -> components (HeroUI BEM) -> utilities`. `app/themes/price-split.css` reliably overrides HeroUI's default light/dark tokens and preserves inherited non-color tokens (`--spacing`, `--disabled-opacity`, `--scrollbar-*`, `--z-index-overlay/toast`).
- **Pre-hydration dark mode & explicit light/dark switching**: Verified the `.dark, [data-theme="dark"]` block and `@media (prefers-color-scheme: dark) { :root:not(.light):not([data-theme="light"]) }` block in `app/themes/price-split.css` are 100% token-identical. Confirmed `next-themes@0.4.6` preserves existing `class="h-full antialiased"` on `<html>`, applies both `class` and `data-theme`, and sets `style.colorScheme`, with `suppressHydrationWarning` on `<html>` in `app/layout.tsx:31`.
- **WCAG contrast verification**: Computed exact contrast ratios for all custom semantic pairs in light and dark modes (Light: fg/bg `19.02:1`, accent `5.48:1`, danger `4.70:1`, accent-soft `7.29:1`, danger-soft `5.72:1`, warning-soft `4.84:1`; Dark: fg/bg `19.06:1`, fg/surface `17.91:1`, accent `7.84:1`, danger `7.39:1`, warning `11.92:1`; secondary button `--accent-soft-foreground` on `--default` clears `7:1` in both modes).
- **Next.js 16 `cacheComponents: true` & client boundaries**: `Providers` (`"use client"`) wraps `RootLayout` cleanly without opting static routes out of prerendering; `useRouter()` inside `Providers` and `<Suspense fallback={null}><BottomNav /></Suspense>` preserve all 15 static/partial-prerender/dynamic routes in `npm run build`.
- **Backward compatibility of `useToast()`**: Audited all 13 consumer files (~55 call sites) across `app/` and `components/`. Hook signature `(message: string, kind?: "success" | "error" | "info") => void`, return shape `{ toast }`, missing-provider throw error, and SSR safety (`useSyncExternalStore` inside HeroUI `ToastProvider`) remain intact.
- **Handoff & lockfile fidelity**: Verified `package-lock.json` resolves exact versions `@heroui/react@3.2.9`, `@heroui/styles@3.2.9`, `next-themes@0.4.6`, `react-aria@3.54.0`, `react-aria-components@1.23.0`, `@internationalized/date@3.12.4`, and confirmed all 45 component/hook/utility exports listed in `.team/handoffs/TASK-002-frontend-to-docs.md` exist in `@heroui/react/dist/index.js`.

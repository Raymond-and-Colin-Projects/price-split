# HeroUI v3, Tailwind CSS v4 & Theme Foundation

## Installed Stack (`package.json`)

- `@heroui/react@^3.2.9` — HeroUI v3 compound components built on React Aria Components (React 19 native; no `framer-motion` or legacy `HeroUIProvider`).
- `@heroui/styles@^3.2.9` — Layered Tailwind CSS v4 component styles and design tokens (no legacy `@heroui/theme` or Tailwind JS plugin).
- `next-themes@^0.4.6` — SSR-safe light/dark/system theme controller on `<html>`.

## Stylesheet Cascade (`app/globals.css`)

- Imports `"tailwindcss"`, `"@heroui/styles"`, and `"./themes/price-split.css"` in order.
- Overrides `@custom-variant dark` after `@import "@heroui/styles"` using zero-specificity `:where(...)` selectors:
  - Explicit dark branch: `&:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *)`
  - System dark fallback: `@media (prefers-color-scheme: dark)` with `&:where(:not(.light, .light *, [data-theme="light"], [data-theme="light"] *))`
  - This fixes a HeroUI `3.2.9` `variants/index.css` fallback selector issue (`&:not(...) &`) while keeping `dark:*` utilities at `(0, 1, 0)` specificity so `hover:*` and `focus:*` state variants cleanly override base `dark:*` utilities.
- Preserves `@theme inline` (`--color-surface-subtle: var(--surface-subtle)`, system `--font-sans` / `--font-mono`), `@layer base` `html, body` background/foreground rules, and helper utilities (`.tabular-nums`, `.pb-safe`, `.pt-safe`, `.no-scrollbar`).

## Semantic Theme Tokens (`app/themes/price-split.css`)

- Scoped inside `@layer base` across three synchronized blocks:
  - Light: `:root, .light, [data-theme="light"]`
  - Dark: `.dark, [data-theme="dark"]`
  - Pre-hydration / no-JS system dark: `@media (prefers-color-scheme: dark)` on `:root:not(.light):not([data-theme="light"])`
- Core tokens (Light / Dark):
  - Geometry: `--radius: 0.5rem`, `--field-radius: 0.75rem`, `--field-border-width: 1px`
  - Canvas: `--background` (`#f8fafc` / `#09090b`), `--foreground` (`#09090b` / `#fafafa`)
  - Surfaces: `--surface` (`#ffffff` / `#121215`), `--surface-secondary` & `--surface-subtle` (`#f1f5f9` / `#1c1c21`), `--overlay` (`#ffffff` / `#18181b`)
  - Muted & borders: `--muted` (`#64748b` / `#a1a1aa`), `--border` & `--separator` (`#e2e8f0` / `#27272a`)
  - Brand & status: `--accent` & `--success` (`#047857` / `#10b981`), `--danger` (`#e11d48` / `#fb7185`), `--warning` (`#f59e0b` / `#fbbf24`), plus foreground, hover, and `*-soft` counterparts.

## Root Layout, Providers & Toast Bridge

- `app/layout.tsx` sets `suppressHydrationWarning` on `<html>`, wraps the `max-w-md` mobile shell (`sm:border-x sm:border-border/70`) in `<Providers>`, and renders `<Suspense fallback={null}><BottomNav /></Suspense>`.
- `components/providers.tsx` (`"use client"`) composes:
  1. `ThemeProvider` (`next-themes`) with module-scoped `THEME_ATTRIBUTES: Attribute[] = ["class", "data-theme"]` (kept module-scoped to preserve `ThemeScript` memoization), `defaultTheme="system"`, `enableSystem`, and `disableTransitionOnChange`.
  2. `RouterProvider` (`@heroui/react`) wired to Next.js `useRouter().push` with `routerOptions` forwarding via `declare module "@react-types/shared"` (`RouterConfig`).
  3. `ToastProvider` (`@/components/toast-provider`).
- `components/toast-provider.tsx` preserves `useToast()` (`toast(message, kind?: "success" | "error" | "info")`; throws `"useToast must be used within ToastProvider"` outside the provider) and delegates to HeroUI v3's global `toast` queue:
  - `"success"` -> `heroToast.success(message, { timeout: 3200 })`
  - `"error"` -> `heroToast.danger(message, { timeout: 4000 })`
  - `"info"`, omitted, or unrecognized kind -> neutral default `heroToast(message, { timeout: 3200 })` (visually distinct from emerald `"success"`).
  - Mounts `<HeroUIToastProvider placement="top" width={416} maxVisibleToasts={3} className="top-[max(1rem,env(safe-area-inset-top))] sm:max-w-[26rem]" />`.

## Active Known UI Caveats

- **Theme controller**: Always read or toggle themes with `useTheme()` from `next-themes` (not `@heroui/react`).
- **HeroUI `3.2.9` `NumberField` border width**: With `--field-border-width: 1px`, HeroUI `3.2.9`'s `number-field.css` applies `border-width: var(--border-width-field)` to all four sides of `.number-field__increment-button` and `.number-field__decrement-button` (yielding a 2px border). Add a targeted `@layer components` reset if adopting `NumberField`.
- **Light-mode inset contrast**: `--muted` (`#64748b`) passes WCAG AA on `--surface` (`#ffffff`, `4.76:1`) and `--background` (`#f8fafc`, `4.55:1`), but sits at `4.34:1` on `--surface-secondary` / `--surface-subtle` (`#f1f5f9`). Prefer `--foreground` or darker slate copy for small `text-xs` labels on inset surfaces.

# TASK-002 Handoff: HeroUI v3 Foundation (`frontend` -> `docs` & Waves 1–4)

- **Task**: `TASK-002` (Jira `PS-2`)
- **From**: `frontend`
- **To**: `docs` (and `frontend` reference for `TASK-003`..`TASK-006`)
- **Date**: 2026-12-28

## 1. Installed Packages & Architecture (HeroUI v3 vs Legacy v2)

`@heroui/react` `latest` on npm is **HeroUI v3 (`3.2.9`)**, which is natively architected for **React 19** (`>=19.0.0`) and **Tailwind CSS v4** (`>=4.0.0`, including `@tailwindcss/turbopack` `4.3.3`) on top of React Aria Components.

### Direct dependencies added to `package.json`
- `@heroui/react`: `^3.2.9` (full React Aria compound component bundle; peer deps `react-aria@3.54.0`, `react-aria-components@1.23.0`, `@internationalized/date@3.12.4` resolved cleanly with zero React 19 or Tailwind v4 conflicts)
- `@heroui/styles`: `^3.2.9` (layered Tailwind CSS v4 styles, tokens, and BEM component classes)
- `next-themes`: `^0.4.6` (SSR-safe light/dark/system theme synchronization on `<html>`, officially recommended by HeroUI v3's Next.js dark-mode guide)

### Key differences from legacy HeroUI v2
- **No `framer-motion` needed**: HeroUI v3 uses pure CSS transitions (`overlay-motion.css` + `--ease-out-fluid`) and React Aria rather than `framer-motion`, keeping the mobile JS bundle smaller.
- **No `hero.ts` Tailwind JS `@plugin` or `@heroui/theme`**: HeroUI v3 uses native CSS imports (`@import "@heroui/styles";`) and CSS custom properties layered in `@layer theme, base, components, utilities`.
- **No `HeroUIProvider`**: Replaced by React Aria's `RouterProvider` (exported from `@heroui/react`), HeroUI's `ToastProvider`, and `next-themes`'s `ThemeProvider`.

## 2. Files Created & Modified

- `app/themes/price-split.css` *(new)* — Custom `price-split` HeroUI v3 semantic token overrides in `@layer base` for Light (`:root`, `.light`, `[data-theme="light"]`), Dark (`.dark`, `[data-theme="dark"]`), and SSR/no-JS system dark fallback (`@media (prefers-color-scheme: dark)` on `:root:not(.light):not([data-theme="light"])`).
- `app/globals.css` *(updated)* — Imports `tailwindcss`, `@heroui/styles`, and `./themes/price-split.css`; overrides `@custom-variant dark` using zero-specificity `:where(...)` selectors to fix a HeroUI `3.2.9` `variants/index.css` fallback bug (`&:not(...) &`) while keeping `dark:*` utilities at `(0, 1, 0)` specificity so `hover:*` / `focus:*` state variants override base `dark:*` classes cleanly; preserves `--color-surface-subtle`, font stacks, `.tabular-nums`, `.pb-safe`, `.pt-safe`, and `.no-scrollbar`.
- `components/providers.tsx` *(new, `"use client"`)* — Wraps children in `ThemeProvider` (module-level `THEME_ATTRIBUTES = ["class", "data-theme"]`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`), HeroUI `RouterProvider` wired to Next.js `useRouter().push` with `routerOptions` forwarding (`@react-types/shared` `RouterConfig` augmentation), and `ToastProvider`.
- `components/toast-provider.tsx` *(updated)* — Preserves the existing `useToast()` hook signature (`toast(message, "success" | "error" | "info")`) across all existing screens while delegating directly to HeroUI v3's `toast` queue (`toast.success`, `toast.danger`, and neutral default `toast` for `"info"` so info stays visually distinct from emerald success) rendered via `<HeroUIToastProvider placement="top" width={416} maxVisibleToasts={3} className="top-[max(1rem,env(safe-area-inset-top))] sm:max-w-[26rem]" />`.
- `app/layout.tsx` *(updated)* — Adds `suppressHydrationWarning` to `<html>` (required by `next-themes` / Next.js 16 hydration guidance), replaces `<ToastProvider>` with `<Providers>`, and uses semantic `sm:border-border/70` on the `max-w-md` mobile shell while keeping `LayoutProps<"/">`, `metadata`, `viewport`, and `<Suspense><BottomNav /></Suspense>` intact.

## 3. Custom `price-split` Semantic Tokens

All primary and status foreground/background pairs are verified to meet WCAG AA/AAA contrast:

| Role | CSS Variable | Light Value | Dark Value | Intended Usage |
| :--- | :--- | :--- | :--- | :--- |
| Canvas | `--background` / `--foreground` | `#f8fafc` / `#09090b` | `#09090b` / `#fafafa` | App shell background & primary copy |
| Card surface | `--surface` / `--surface-foreground` | `#ffffff` / `#09090b` | `#121215` / `#fafafa` | Cards, panels, grouped rows |
| Secondary surface | `--surface-secondary` (`--surface-subtle`) | `#f1f5f9` | `#1c1c21` | Inset containers, segmented tracks, legacy `bg-surface-subtle` |
| Floating overlay | `--overlay` | `#ffffff` | `#18181b` | Modals, bottom sheets, popovers, dropdowns |
| Muted / Border | `--muted` / `--border` / `--separator` | `#64748b` / `#e2e8f0` | `#a1a1aa` / `#27272a` | Secondary metadata, dividers, hairline borders |
| Primary Accent | `--accent` / `--accent-foreground` | `#047857` / `#ffffff` (5.48:1) | `#10b981` / `#09090b` (7.84:1) | Primary CTAs, positive/owed-to-you emphasis, focus rings |
| Success | `--success` / `--success-soft` | `#047857` / `#ecfdf5` | `#10b981` / 16% emerald tint | Owed-to-you badges, settled confirmations |
| Danger | `--danger` / `--danger-foreground` | `#e11d48` / `#ffffff` (4.70:1) | `#fb7185` / `#09090b` (7.39:1) | You-owe indicators, destructive actions, errors |
| Warning | `--warning` / `--warning-soft` | `#f59e0b` / `#fffbeb` | `#fbbf24` / 16% amber tint | Unclaimed items, pending settle requests |
| Radius | `--radius` / `--field-radius` | `0.5rem` / `0.75rem` | `0.5rem` / `0.75rem` | Preserves Tailwind v4 `rounded-xl`/`2xl`/`3xl` scale |

## 4. Verified HeroUI v3 Component Patterns for Waves 1–4

HeroUI v3 uses a **compound component API** imported from `@heroui/react` (or tree-shakeable subpaths like `@heroui/react/button`, `@heroui/react/sheet`). Key verified components available in `3.2.9`:

- **Buttons & Groups**: `Button` (`variant="primary" | "secondary" | "tertiary" | "outline" | "ghost" | "danger" | "danger-soft"`, `size="sm" | "md" | "lg"`, `isIconOnly`, `onPress`), `ButtonGroup`, `ToggleButton`, `ToggleButtonGroup`.
- **Mobile Bottom Sheets & Overlays**:
  - `Sheet` (`Sheet.Trigger`, `Sheet.Backdrop`, `Sheet.Content`, `Sheet.Dialog`, `Sheet.Handle`, `Sheet.CloseTrigger`, `Sheet.Header`, `Sheet.Heading`, `Sheet.Body`, `Sheet.Footer`, `Sheet.Close`) — swipeable drag-to-dismiss mobile bottom sheets for QR invite, settle-up, add item, and edit guest modals.
  - `Modal`, `AlertDialog`, `Drawer`, `Popover`, `Dropdown`, `Tooltip`.
- **Cards, Surfaces & Status**:
  - `Card` (`Card.Header`, `Card.Title`, `Card.Description`, `Card.Content`, `Card.Footer`), `Surface`, `Separator`.
  - `Chip` (`color="default" | "accent" | "success" | "warning" | "danger"`, `variant="primary" | "secondary" | "tertiary" | "soft"`, `size="sm" | "md" | "lg"`), `Badge`, `Tag`, `TagGroup`, `Alert`, `EmptyState`.
- **Navigation & Tabs**:
  - `Tabs` (`Tabs.ListContainer`, `Tabs.List`, `Tabs.Tab`, `Tabs.Indicator`, `Tabs.Panel`) — ideal for Live Split Room tabs (`Items` / `Summary` / `People`) and New Split mode switcher.
  - `Link` (automatically uses Next.js SPA routing via `RouterProvider`).
- **Forms & Inputs**:
  - `TextField`, `Input`, `InputGroup` (`InputGroup.Prefix`, `InputGroup.Input`, `InputGroup.Suffix`), `TextArea`, `Label`, `Description`, `FieldError`, `Form`.
  - `NumberField` (`NumberField.Group`, `NumberField.DecrementButton`, `NumberField.Input`, `NumberField.IncrementButton`) — ideal for item quantities and currency amounts.
  - `InputOTP` (`InputOTP.Group`, `InputOTP.Slot`, `InputOTP.Separator`, `REGEXP_ONLY_DIGITS_AND_CHARS`) — ideal for 6-character room code entry on `/join`.
  - `Select`, `Switch`, `Checkbox`, `RadioGroup`, `Slider`.
- **Avatars, Feedback & Loading**:
  - `Avatar` (`Avatar.Image`, `Avatar.Fallback`), `AvatarGroup` (`AvatarGroup.Count`).
  - `toast` (`toast.success`, `toast.danger`, `toast.info`, `toast.warning`, `toast.promise`) from `@heroui/react`, or legacy `useToast()` from `@/components/toast-provider` — both render into the single top-placed `ToastProvider` region (`z-index: 100001`).
  - `Skeleton`, `Spinner`, `ProgressBar`, `Meter`.
- **Theme Switching (Wave 4 `/account`)**:
  - Use `useTheme()` from `next-themes` (not `@heroui/react`'s `useTheme`) so there is a single theme controller in Next.js.

## 5. Caveats & Notes Verified on This Stack

1. **HeroUI `3.2.9` `@custom-variant dark` fallback quirk & specificity**: `@heroui/styles@3.2.9`'s `variants/index.css` emits `&:not(...) &` inside its `@media (prefers-color-scheme: dark)` branch, which breaks `dark:*` utilities when `.dark` is absent. Overriding `@custom-variant dark` in `app/globals.css` with zero-specificity `:where(...)` resolves this while keeping `dark:*` at `(0, 1, 0)` specificity so `hover:*` and `focus:*` state variants continue overriding base `dark:*` utilities in dark mode.
2. **Wave 3 `NumberField` with `--field-border-width: 1px`**: HeroUI `3.2.9`'s `number-field.css` applies `border-width: var(--border-width-field)` to all four sides of `.number-field__increment-button` and `.number-field__decrement-button` without resetting top/bottom/outer borders (producing a 2px border on stepper buttons). If `NumberField` is adopted in `TASK-005`, add a targeted reset in `@layer components`.
3. **Light `--muted` on inset `--surface-secondary` / `--surface-subtle`**: `#64748b` passes WCAG AA on `--surface` (`#ffffff`, `4.76:1`) and `--background` (`#f8fafc`, `4.55:1`), and sits at `4.34:1` on `#f1f5f9` (`--surface-secondary`). Prefer `--foreground` or darker slate copy for small `text-xs` labels on inset tracks in Waves 1–4.
4. **Turbopack + Tailwind v4 + `cacheComponents: true`**: `npm run build` compiles cleanly with all 15 static/partial-prerender/dynamic routes intact and zero Next.js or TypeScript errors.
5. **Zero-comment guardrail**: All `.css`, `.ts`, and `.tsx` files remain strictly comment-free (`npm run check:no-comments` passes).

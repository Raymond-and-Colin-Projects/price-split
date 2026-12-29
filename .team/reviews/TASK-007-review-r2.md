# Review: TASK-007 (Round 2)

- **Task**: `.team/tasks/TASK-007-receipt-compression-vercel-limit.md` (`PS-7`)
- **Reviewer**: `reviewer`
- **Verdict**: `APPROVED`
- **Date**: 2026-12-29

## Files Audited

- `lib/receipt-image.ts`
- `app/api/receipts/parse/route.ts`
- `components/receipt-scanner.tsx`
- `.team/handoffs/TASK-007-backend-to-frontend.md`
- `.team/handoffs/TASK-007-frontend-to-docs.md`

## Guardrail & Baseline Checks

- [x] No new or modified code comments (`npm run check:no-comments` — PASS, 0 added comments in working tree)
- [x] Scope matches task boundaries (no visual redesign or out-of-scope edits; HeroUI styling untouched)
- [x] Type safety and Next.js 16 / Supabase conventions respected (`npm run lint` PASS with 0 warnings/errors, `npx --no-install tsc --noEmit` PASS, `supabase.auth.getClaims()` preserved first in `POST /api/receipts/parse`)

## Findings

### Blocking (Must Fix Before Acceptance)
- _None_

### Non-Blocking Suggestions
- _None_ — all Round 1 blocking issues (#1–#4) and minor/nit suggestions (#1–#6) have been cleanly resolved.

## Round 1 Resolution & Edge Cases Verified

- **Invalid/zero dimensions (`lib/receipt-image.ts:306-315`)**: `compressReceiptWithEncoder` now rejects non-finite or `<= 0` `width`/`height` before the compression loop and delegates to `prepareUncompressedReceiptFallback(input.file, input.fileName, { maxBytes })`, preventing silent 1×1 blank white JPEG uploads.
- **`decodeUrl` lifetime & cleanup (`components/receipt-scanner.tsx:73-121`)**: `decodeUrl` stays alive across all asynchronous `encodeImageToJpeg` passes on iOS Safari / WebKit and is revoked exactly once via an idempotent `revokeDecodeUrl`/`finish` helper in `.then`, `.catch`, `.finally`, `img.onerror`, `img.onabort`, and synchronous `try/catch` around `img.src = decodeUrl`.
- **Concurrency, StrictMode, & unmount lifecycle (`components/receipt-scanner.tsx:128-256`, `303-328`)**:
  - `mountedRef.current = true` is explicitly set in `useEffect` setup, making React StrictMode double-mount/unmount remounts safe.
  - Empty files (`file.size === 0`) are rejected with a toast before `onEnsureAuth()` and before setting `inFlightRef`.
  - `inFlightRef.current = true` and `setScanning(true)` engage immediately before `await onEnsureAuth()`, and `finally` resets `inFlightRef.current = false`, clears/revokes `activePreviewUrlRef`, clears `activeAbortRef`, and updates React state only while mounted — preventing double-tap races across all early-return (`!authed`), error, and abort paths.
  - Unmounting (e.g., switching to "Itemized" / "Skip scan") aborts any in-flight `fetch` via `AbortController`, revokes any active preview URL immediately, and suppresses stale `toast`/`onParsed`/`setState` calls.
- **Desktop `"application/octet-stream"` HEIC/HEIF handling (`lib/receipt-image.ts:83`, `148-175`)**: `inferReceiptMimeType` infers from known image extensions when `fileType` is empty or `"application/octet-stream"`, falling back to `"application/octet-stream"` when no allowed image extension matches (so genuine `.bin`/`.exe` files are still rejected while explicit non-image types like `"text/plain"` with `.jpg` filenames remain rejected).
- **Custom option bounds & fallback consistency (`lib/receipt-image.ts:91-95`, `219`, `276-296`, `341`, `354-382`)**: Non-finite/non-positive byte limits fall back to defaults, `effectiveTargetBytes = Math.min(targetBytes, maxBytes)` prevents premature loop termination, small-JPEG fast path respects `effectiveTargetBytes`/`maxBytes`, and both fallback comparisons check `isAllowedReceiptMimeType(originalMimeType)`.
- **Strict `NormalizedReceipt` guard & error hygiene (`lib/receipt-image.ts:114-146`, `app/api/receipts/parse/route.ts:89`, `components/receipt-scanner.tsx:193`)**: `isNormalizedReceipt` validates all numeric fields (`isFiniteNumber`), nullable totals (`isNullableFiniteNumber`), and every `items` entry (`isNormalizedReceiptItem`). Reflected unsupported MIME strings are truncated to 64 characters on both server and client.
- **Handoff contracts**: Both `.team/handoffs/TASK-007-backend-to-frontend.md` and `.team/handoffs/TASK-007-frontend-to-docs.md` accurately match the final implementation.

# Review: TASK-007 (Round 1)

- **Task**: `.team/tasks/TASK-007-receipt-compression-vercel-limit.md` (`PS-7`)
- **Reviewer**: `reviewer`
- **Verdict**: `CHANGES_REQUESTED`
- **Date**: 2026-12-29

## Files Audited

- `lib/receipt-image.ts`
- `app/api/receipts/parse/route.ts`
- `components/receipt-scanner.tsx`
- `.team/handoffs/TASK-007-backend-to-frontend.md`
- `.team/handoffs/TASK-007-frontend-to-docs.md`

## Guardrail & Baseline Checks

- [x] No new or modified code comments (`npm run check:no-comments` — PASS, 0 added comments in working tree; untouched legacy comments in `app/api/receipts/parse/route.ts:24` and `components/receipt-scanner.tsx:191` preserved)
- [x] Scope matches task boundaries (no visual redesign or out-of-scope edits)
- [x] Type safety and Next.js 16 / Supabase conventions respected (`npm run lint` PASS, `npx --no-install tsc --noEmit` PASS, `npm test` PASS 52/52; `supabase.auth.getClaims()` preserved first in `POST /api/receipts/parse`)

## Findings

### Blocking (Must Fix Before Acceptance)

1. **[Major] Invalid/zero dimensions silently encode a 1×1 blank white JPEG instead of falling back (`lib/receipt-image.ts:266-293`)**
   - **Details**: `compressReceiptWithEncoder` passes `input.width` and `input.height` directly to `computeScaledDimensions` (`lib/receipt-image.ts:150-152`), which clamps `0`, negative, or `NaN`/`Infinity` values to `{ width: 1, height: 1 }`. When an image triggers `onload` with `naturalWidth === 0` or `naturalHeight === 0` (e.g., malformed image or unsized SVG), `encodeImageToJpeg` draws onto a 1×1 white canvas and returns a ~600-byte blank white JPEG. Because `600 <= targetBytes`, `compressReceiptWithEncoder` returns `{ ok: true, wasCompressed: true }` and silently uploads a 1×1 blank image instead of falling back or rejecting an oversized file.
   - **Required Fix**: Before the `steps` loop in `compressReceiptWithEncoder`, validate `!Number.isFinite(input.width) || !Number.isFinite(input.height) || input.width <= 0 || input.height <= 0` and immediately return `prepareUncompressedReceiptFallback(input.file, input.fileName, { maxBytes })`.

2. **[Major] Premature `URL.revokeObjectURL(decodeUrl)` before async multi-pass canvas encoding + missing `onabort`/sync-throw cleanup (`components/receipt-scanner.tsx:73-99`)**
   - **Details**:
     - `img.onload` revokes `decodeUrl` immediately at line 78 **before** the asynchronous 6-step `compressReceiptWithEncoder` loop finishes calling `encodeImageToJpeg` (`ctx.drawImage(img, ...)` + `await canvas.toBlob(...)`). On memory-constrained iOS Safari / WebKit (the primary mobile target for large receipt photos), WebKit can purge the decoded image backing store between async passes and attempt to re-decode from `img.src`; revoking `decodeUrl` early can cause later passes to render blank frames or fail.
     - `img.onabort` is not handled, and a synchronous throw while setting `img.src = decodeUrl` would leak `decodeUrl` and leave `prepareReceiptImage` unresolved (sticking `scanning` at `true`).
   - **Required Fix**: Use an idempotent cleanup helper to revoke `decodeUrl` in `.finally()` after `compressReceiptWithEncoder(...)` settles (and in `img.onerror`, `img.onabort`, and a `try/catch` around `img.src = decodeUrl`), guaranteeing `decodeUrl` stays live for all `drawImage` passes and is always revoked once.

3. **[Major] Concurrent scan race during `await onEnsureAuth()` and unmounted/stale scan clobbering manual entry (`components/receipt-scanner.tsx:109-168`)**
   - **Details**:
     - `scanning` is not set to `true` until line 119, **after** `await onEnsureAuth()` (line 114), which performs network auth + profile updates for guest hosts. During that window, the "Take Photo" and "Upload Image" buttons remain active; tapping again launches overlapping `handleFileChange` runs that race `previewUrl`, `scanning`, and `onParsed`.
     - If the user clicks "Itemized", "Quick Total", or "Skip scan and enter items manually" in `app/new/new-split-client.tsx` while a slow upload/Gemini OCR call is in flight, `ReceiptScanner` unmounts without aborting `fetch` or suppressing completion. When the response later arrives, it still fires `toast(...)` and `onParsed(parsed.receipt)`, overwriting the user's manually entered items and switching tabs unexpectedly.
   - **Required Fix**: Guard `handleFileChange` with an `inFlightRef` checked/set before `await onEnsureAuth()` (and disable trigger buttons or show scanning state immediately so double taps cannot overlap), and add an unmount `useEffect` cleanup with an `AbortController` (passing `signal` to `fetch`) + mounted ref so unmounting aborts in-flight uploads, revokes any active preview `objectUrl`, and suppresses stale `toast`/`onParsed`/`setState` calls.

4. **[Major] Desktop `"application/octet-stream"` MIME type falsely rejects valid `<= 4 MB` `.heic`/`.heif` fallback uploads (`lib/receipt-image.ts:120-138`)**
   - **Details**: On Windows/Linux desktop browsers where HEIC/HEIF is not registered in the OS MIME database, browsers frequently populate `file.type` as `"application/octet-stream"` rather than `""`. Because `inferReceiptMimeType` returns any non-empty normalized `fileType` immediately (lines 121-124), `inferReceiptMimeType("application/octet-stream", "receipt.heic")` returns `"application/octet-stream"` without inspecting the `.heic` extension. Both the client guard (`components/receipt-scanner.tsx:127`) and server route (`app/api/receipts/parse/route.ts:85`) then reject valid `<= 4 MB` desktop HEIC uploads with `Unsupported image type: application/octet-stream`.
   - **Required Fix**: In `inferReceiptMimeType`, treat `"application/octet-stream"` as an uninformative generic MIME type: check `EXTENSION_MIME_MAP` from `fileName` when `normalizedType` is empty or `"application/octet-stream"`, falling back to `normalizedType` (so genuinely unsupported `.bin`/`.exe` files still return `"application/octet-stream"` and are rejected).

### Non-Blocking Suggestions

1. **[Minor] `compressReceiptWithEncoder` skip/target logic with custom `options` (`lib/receipt-image.ts:251-264`, `290`)**
   - `shouldSkipReceiptCompression` checks the global `RECEIPT_SKIP_COMPRESSION_BYTES` (`450 KB`) without checking `input.file.size <= targetBytes && input.file.size <= maxBytes`. If a caller/test passes `maxBytes < 450 KB` or `targetBytes < 450 KB`, a 300 KB JPEG skips compression and fails validation instead of compressing.
   - Likewise, clamping `const effectiveTargetBytes = Math.min(targetBytes, maxBytes)` prevents early loop exit if a caller passes `targetBytes > maxBytes`.
2. **[Minor] Inconsistent MIME check between oversized-encoded fallback and above-target fallback (`lib/receipt-image.ts:303-327`)**
   - Line 304 falls back to `prepareUncompressedReceiptFallback` without checking `isAllowedReceiptMimeType(originalMimeType)`, whereas line 322 checks `isAllowedReceiptMimeType(originalMimeType)`. Adding the same `isAllowedReceiptMimeType(originalMimeType)` check on line 304 keeps the helper's contract consistent when a decodable but disallowed format (e.g. `image/bmp`) encodes above `maxBytes`.
3. **[Minor] Tighten `isNormalizedReceipt` type guard (`lib/receipt-image.ts:106-118`)**
   - Validate `receipt_total_cents === null || typeof value.receipt_total_cents === "number"`, `discrepancy_cents === null || typeof value.discrepancy_cents === "number"`, and that every element in `value.items` is a record with `name: string`, `quantity: number`, and `total_price_cents: number`. Without this, a malformed 200 JSON payload like `{ receipt: { ..., items: [null] } }` passes the guard and crashes `NewSplitClient.handleReceiptParsed` or renders `$NaN`.
4. **[Minor] Guard non-finite/non-positive `maxBytes` in `validateReceiptUploadSize` (`lib/receipt-image.ts:182-192`)**
   - If `maxBytes` is `NaN`, `sizeBytes > NaN` evaluates to `false` and returns `{ ok: true }`. Falling back to `RECEIPT_MAX_UPLOAD_BYTES` when `!Number.isFinite(maxBytes) || maxBytes <= 0` hardens the pure helper.
5. **[Nit] Check empty file before creating an anonymous session (`components/receipt-scanner.tsx:109-116`)**
   - Checking `file.size === 0` before calling `await onEnsureAuth()` avoids spinning up an anonymous Supabase auth session for an immediately invalid 0-byte file.
6. **[Nit] Cap reflected MIME type length in error messages (`app/api/receipts/parse/route.ts:89`, `components/receipt-scanner.tsx:130`)**
   - Truncating `mimeType.slice(0, 64)` when echoing an unsupported MIME type in error responses avoids overly long error messages/toasts if a client sends a malformed header value.

## Assumptions & Edge Cases Checked

- **Auth & API ordering (`app/api/receipts/parse/route.ts`)**: Verified `supabase.auth.getClaims()` executes first (before `GEMINI_API_KEY` check, `request.formData()`, or Gemini API calls), returning `401` when unauthenticated. `GEMINI_API_KEY` and internal errors are not leaked to clients.
- **4 MB payload cap alignment**: Verified `RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024` is shared between client (`lib/receipt-image.ts`, `components/receipt-scanner.tsx`) and server (`app/api/receipts/parse/route.ts`), leaving ~500 KB headroom below Vercel's 4.5 MB Serverless Function cap. Boundary (`=== 4 MB` accepted, `4 MB + 1` -> `413` with `code: "PAYLOAD_TOO_LARGE"`) is consistent across client and server.
- **Empty & malformed requests (`app/api/receipts/parse/route.ts`)**: Verified malformed multipart bodies return `400` instead of `422`, missing `image` returns `400`, `file.size === 0` returns `400` (`EMPTY_IMAGE`), and `image/jpg` normalizes to `image/jpeg` for Gemini `inlineData.mimeType`.
- **Non-JSON / platform error responses (`parseReceiptApiResponse`)**: Verified `response.text()` errors are caught, invalid JSON / HTML `200` login redirects return `INVALID_RESPONSE` instead of throwing `SyntaxError`, non-JSON `413` maps to `PAYLOAD_TOO_LARGE`, JSON `413` preserves custom server `error`/`code`, and `502`/`503`/`504` map to `UPSTREAM_UNAVAILABLE`.
- **Compression ladder & fallback (`compressReceiptWithEncoder`, `encodeImageToJpeg`)**: Verified empty `steps`, throwing/null/0-byte `encode` callbacks, white `#ffffff` canvas fill for transparent PNGs, and `canvas.width = 0; canvas.height = 0` cleanup. Found blocking issues with `width/height <= 0` clamping to 1×1 JPEG, premature `decodeUrl` revocation before async encoding passes, concurrent `handleFileChange` / unmount races, and `"application/octet-stream"` HEIC MIME inference.

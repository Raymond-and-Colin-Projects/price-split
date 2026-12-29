# Handoff: TASK-007 (`frontend` -> `docs`)

- **Task**: `.team/tasks/TASK-007-receipt-compression-vercel-limit.md` (`PS-7`)
- **From**: `frontend`
- **To**: `docs`
- **Date**: 2026-12-29

## Summary of Shipped Frontend Behavior

Refactored [`components/receipt-scanner.tsx`](file:///home/raymond_lin/projects/price-split/components/receipt-scanner.tsx) to use the shared client/server receipt image helpers from [`lib/receipt-image.ts`](file:///home/raymond_lin/projects/price-split/lib/receipt-image.ts), preventing mobile camera photos and unsupported formats from hitting Vercel's 4.5 MB Serverless Function request payload cap (`413 FUNCTION_PAYLOAD_TOO_LARGE`) or crashing JSON parsing on non-JSON platform error responses.

## Key User-Facing & Technical Details to Document

### 1. Client-Side Progressive Compression Ladder (`ReceiptScanner`)
- **Pre-auth empty-file & small JPEG fast paths**: Empty files (`0` bytes) are rejected immediately with an error toast before `onEnsureAuth()`, image decoding, or upload; JPEG files under `450 KB` (`RECEIPT_SKIP_COMPRESSION_BYTES`) bypass canvas re-encoding via `shouldSkipReceiptCompression`.
- **Browser decode & canvas JPEG encoder**:
  - Decodes the selected `File` via `URL.createObjectURL(file)` and `new Image()`, keeping the decode object URL alive across all async compression passes and revoking it via an idempotent cleanup helper once `compressReceiptWithEncoder` settles (as well as on `onerror`, `onabort`, or synchronous `img.src` errors).
  - Passes natural image dimensions (`img.naturalWidth || img.width`, `img.naturalHeight || img.height`) to `compressReceiptWithEncoder` with a canvas JPEG encoder (`encodeImageToJpeg`).
  - Fills a solid white (`#ffffff`) background before drawing onto `<canvas>` so transparent PNGs do not encode with black backgrounds in JPEG.
  - Resets `canvas.width = 0; canvas.height = 0` after each encoding pass (including failure paths) to release mobile bitmap memory promptly.
- **Step-down schedule**: Progressively scales and lowers JPEG quality through `RECEIPT_COMPRESSION_STEPS` (`1400px @ 0.82` -> `1400px @ 0.68` -> `1200px @ 0.60` -> `1000px @ 0.50` -> `800px @ 0.42` -> `640px @ 0.38`), stopping as soon as an encoded JPEG is `<= 1.5 MB` (`RECEIPT_TARGET_COMPRESSED_BYTES`) and tracking the smallest non-empty result across steps.

### 2. Pre-Upload 4 MB Fallback, MIME & Lifecycle Guards
- **Uncompressed fallback (`img.onerror` / `img.onabort` / unavailable 2D context)**: Calls `prepareUncompressedReceiptFallback(file, file.name)`.
  - Files exceeding `4 MB` (`RECEIPT_MAX_UPLOAD_BYTES`, leaving ~500 KB headroom for `multipart/form-data` overhead under Vercel's 4.5 MB limit) are rejected client-side with a user-facing error toast (`useToast()`) and never trigger `POST /api/receipts/parse`.
  - Valid fallback files `<= 4 MB` (such as HEIC photos on desktop browsers that cannot decode HEIC onto `<canvas>`) preserve their original filename and inferred MIME type instead of forcing `"receipt.jpg"` / `"image/jpeg"`.
- **Client-side MIME guard**: Before calling `fetch("/api/receipts/parse")`, `ReceiptScanner` verifies `prepared.mimeType` against `isAllowedReceiptMimeType` (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`), showing a clear error toast (with echoed MIME strings truncated to 64 characters) and aborting upload for unsupported or unknown types.
- **Concurrency & unmount cancellation**: Guards `handleFileChange` and trigger buttons with `inFlightRef` + `scanning` state before `await onEnsureAuth()` to prevent overlapping scans, and cleans up on unmount via `AbortController` + `mountedRef` + preview URL revocation so switching tabs (e.g., to manual entry) aborts in-flight uploads and suppresses stale `toast`/`onParsed` callbacks.

### 3. Safe Non-JSON Error Response Handling
- Replaced raw `await res.json()` with `await parseReceiptApiResponse(res)`.
- Platform-level non-JSON HTML/plain-text responses (`413`, `502`, `503`, `504`) and malformed responses never throw raw `SyntaxError` / `JSON.parse` exceptions; they surface clear, actionable error toasts to the user instead.

## Scope Notes
- Visual layout and HeroUI styling of `ReceiptScanner` were intentionally kept unchanged (reserved for Wave 3 / `TASK-005`).
- Server-side `POST /api/receipts/parse` contract details are documented in `.team/handoffs/TASK-007-backend-to-frontend.md`.

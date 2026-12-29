# Handoff: TASK-007 (`backend` -> `frontend`)

- **Task**: `.team/tasks/TASK-007-receipt-compression-vercel-limit.md` (`PS-7`)
- **From**: `backend`
- **To**: `frontend`
- **Date**: 2026-12-29

## Summary of Changes

- Created [`lib/receipt-image.ts`](file:///home/raymond_lin/projects/price-split/lib/receipt-image.ts) as a pure, browser-agnostic TypeScript module providing shared receipt upload size constants, MIME inference/validation, progressive compression orchestration, uncompressed fallback validation, and safe non-JSON-tolerant API response parsing.
- Updated [`app/api/receipts/parse/route.ts`](file:///home/raymond_lin/projects/price-split/app/api/receipts/parse/route.ts) to use `RECEIPT_MAX_UPLOAD_BYTES` (`4 MB`), `inferReceiptMimeType`, and `isAllowedReceiptMimeType`, separating empty-file `400` (`EMPTY_IMAGE`) from oversized `413` (`PAYLOAD_TOO_LARGE`) and handling malformed multipart bodies cleanly.

## Interface / Contract Details

### 1. Exported Constants (`@/lib/receipt-image`)

```ts
export const RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const RECEIPT_TARGET_COMPRESSED_BYTES = 1_500_000;
export const RECEIPT_SKIP_COMPRESSION_BYTES = 450 * 1024;

export const RECEIPT_ALLOWED_MIME_TYPES: ReadonlySet<string>;
// Set { "image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif" }

export interface ReceiptCompressionStep {
  readonly maxDim: number;
  readonly quality: number;
}

export const RECEIPT_COMPRESSION_STEPS: ReadonlyArray<ReceiptCompressionStep>;
// [
//   { maxDim: 1400, quality: 0.82 },
//   { maxDim: 1400, quality: 0.68 },
//   { maxDim: 1200, quality: 0.6 },
//   { maxDim: 1000, quality: 0.5 },
//   { maxDim: 800, quality: 0.42 },
//   { maxDim: 640, quality: 0.38 },
// ]
```

### 2. Exported Types (`@/lib/receipt-image`)

```ts
export type ReceiptImageValidationCode = "EMPTY_IMAGE" | "IMAGE_TOO_LARGE";

export type ReceiptUploadSizeValidation =
  | { ok: true }
  | { ok: false; error: string; code: ReceiptImageValidationCode };

export type ReceiptImagePreparationResult =
  | {
      ok: true;
      blob: Blob;
      filename: string;
      mimeType: string;
      wasCompressed: boolean;
    }
  | {
      ok: false;
      error: string;
      code: ReceiptImageValidationCode;
    };

export interface CompressReceiptInput {
  file: Blob;
  fileName?: string;
  width: number;
  height: number;
  encode: (width: number, height: number, quality: number) => Promise<Blob | null>;
}

export interface CompressReceiptOptions {
  targetBytes?: number;
  maxBytes?: number;
  steps?: ReadonlyArray<ReceiptCompressionStep>;
}

export interface ReceiptApiResponseLike {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}

export type ParsedReceiptApiResponse =
  | { ok: true; receipt: NormalizedReceipt }
  | { ok: false; error: string; code?: string };
```

### 3. Exported Helpers (`@/lib/receipt-image`)

- `inferReceiptMimeType(fileType: string, fileName?: string): string`
  - Returns normalized lowercase `fileType` (stripping optional `;charset=...` parameters) when non-empty and not `"application/octet-stream"`. When `fileType` is empty or `"application/octet-stream"`, infers from `.jpg`, `.jpeg`, `.png`, `.webp`, `.heic`, `.heif` extensions on `fileName`; if no allowed extension matches, falls back to the normalized `fileType` (`""` or `"application/octet-stream"`).
- `isAllowedReceiptMimeType(mimeType: string): boolean`
  - Checks normalized `mimeType` against `RECEIPT_ALLOWED_MIME_TYPES`.
- `computeScaledDimensions(width: number, height: number, maxDim: number): { width: number; height: number }`
  - Preserves aspect ratio, never upscales smaller images, and clamps all dimensions to at least `1`.
- `shouldSkipReceiptCompression(file: Pick<Blob, "size" | "type">, fileName?: string): boolean`
  - Returns `true` when `0 < file.size < RECEIPT_SKIP_COMPRESSION_BYTES` and inferred MIME type is `"image/jpeg"` or `"image/jpg"`.
- `validateReceiptUploadSize(sizeBytes: number, options?: { wasFallback?: boolean; maxBytes?: number }): ReceiptUploadSizeValidation`
  - Validates `0 < sizeBytes <= maxBytes` (defaulting non-finite/non-positive `maxBytes` to `RECEIPT_MAX_UPLOAD_BYTES`). Returns differentiated user-facing error copy for uncompressible browser fallback files (`wasFallback: true`) vs post-compression oversized files.
- `prepareUncompressedReceiptFallback(file: Blob, fileName?: string, options?: { maxBytes?: number }): ReceiptImagePreparationResult`
  - Use on browser decode failures (e.g. `img.onerror`, missing canvas 2D context) or when bypassing canvas encoding. Validates size with `{ wasFallback: true }`, preserves the original `Blob`, safe filename (defaults to `"receipt.jpg"` only if `fileName` is omitted/blank), and inferred MIME type without mislabeling raw HEIC/PNG as `"image/jpeg"`.
- `compressReceiptWithEncoder(input: CompressReceiptInput, options?: CompressReceiptOptions): Promise<ReceiptImagePreparationResult>`
  - Immediately checks empty file, skips compression only when `shouldSkipReceiptCompression(...) && input.file.size <= effectiveTargetBytes && input.file.size <= maxBytes` (where `effectiveTargetBytes = Math.min(targetBytes, maxBytes)`), and validates `Number.isFinite(input.width) && Number.isFinite(input.height) && input.width > 0 && input.height > 0` before encoding (falling back via `prepareUncompressedReceiptFallback` on zero/invalid dimensions instead of producing a 1x1 blank JPEG).
  - Runs `steps` sequentially via `computeScaledDimensions` and `input.encode(width, height, quality)`.
  - Tracks the smallest non-empty encoded `Blob`, stopping immediately when `encoded.size <= effectiveTargetBytes`.
  - Swallows `encode` exceptions or `null`/empty results and falls back cleanly to `prepareUncompressedReceiptFallback` if no step succeeds.
  - Compares against the original `file` when the smallest encoded result exceeds `maxBytes` or `effectiveTargetBytes` and the original is smaller, `<= maxBytes`, and passes `isAllowedReceiptMimeType`, preserving original filename/MIME on fallback.
  - Validates the final chosen `Blob` against `maxBytes` before returning.
- `parseReceiptApiResponse(response: ReceiptApiResponseLike): Promise<ParsedReceiptApiResponse>`
  - Safely reads `await response.text()` and parses JSON inside `try/catch` (never throws `SyntaxError` on Vercel HTML/plain-text `413` or `504` responses).
  - Returns server JSON `error`/`code` when `!response.ok`, maps non-JSON `413` to a clear 4 MB error (`code: "PAYLOAD_TOO_LARGE"`), maps non-JSON `502`/`503`/`504` to a clear temporary-unavailability error (`code: "UPSTREAM_UNAVAILABLE"`), and validates the full `NormalizedReceipt` shape (including item fields and finite/null totals) on `response.ok`.

### 4. `POST /api/receipts/parse` Contract

- Request: `multipart/form-data` with field `image` (`File`).
- Responses:
  - `200`: `{ receipt: NormalizedReceipt }`
  - `400`: Missing/invalid multipart form data or missing `image` field (`{ error: string }`)
  - `400`: Empty file (`file.size === 0`) -> `{ error: "Attached receipt image is empty.", code: "EMPTY_IMAGE" }`
  - `400`: Unsupported/unknown MIME type -> `{ error: "Unsupported image type: <mime (truncated to 64 chars)>" | "Unsupported or unknown image type." }`
  - `401`: Unauthenticated session -> `{ error: "Please start a session before scanning a receipt." }`
  - `413`: Oversized file (`file.size > 4 * 1024 * 1024`) -> `{ error: "Image must be under 4 MB.", code: "PAYLOAD_TOO_LARGE" }`
  - `422`: Unreadable receipt / Gemini parse error -> `{ error: string }`
  - `429`: Gemini rate limit -> `{ error: string, code: "RATE_LIMITED" }`
  - `503`: Missing `GEMINI_API_KEY` -> `{ error: string, code: "MISSING_API_KEY" }`

## Recommended Frontend Integration (`components/receipt-scanner.tsx`)

1. If `shouldSkipReceiptCompression(file, file.name)` is true, validate via `validateReceiptUploadSize(file.size)` or pass directly into `prepareUncompressedReceiptFallback` / upload without decoding onto a canvas.
2. When decoding onto `<canvas>`:
   - On `img.onerror` or missing `ctx`, return `prepareUncompressedReceiptFallback(file, file.name)` (rejecting > 4 MB files client-side with a toast before `fetch`).
   - On `img.onload`, call `compressReceiptWithEncoder({ file, fileName: file.name, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, encode })` where `encode` resizes the canvas and resolves `canvas.toBlob(..., "image/jpeg", quality)`.
3. If `!prepared.ok`, show `toast(prepared.error, "error")` and abort before `fetch`.
4. Build upload `FormData` with `new File([prepared.blob], prepared.filename, { type: prepared.mimeType })` so original HEIC/PNG MIME types are preserved on fallback instead of forcing `"image/jpeg"`.
5. Replace `await res.json()` with `const parsed = await parseReceiptApiResponse(res); if (!parsed.ok) throw new Error(parsed.error);`.

## Assumptions & Edge Cases

- `4 MB` (`4 * 1024 * 1024` bytes) leaves ~500 KB headroom for `multipart/form-data` boundaries and headers below Vercel's 4.5 MB Serverless Function request payload cap.
- `image/jpg` is accepted in validation and normalized to `image/jpeg` when sent to Gemini `inlineData.mimeType`.
- `lib/receipt-image.ts` has zero DOM or Node-only imports so it works identically in browser client components, Next.js route handlers, and Node Vitest tests.

## Verification Run

- `npm run check:no-comments` — PASS (`0 added comments in working tree`)
- `npm run lint` — PASS (0 warnings/errors)
- `npx --no-install next typegen && npx --no-install tsc --noEmit` — PASS (route types generated, 0 TypeScript errors)
- `npm test` — PASS (`4 passed (4)`, `52 passed (52)`)

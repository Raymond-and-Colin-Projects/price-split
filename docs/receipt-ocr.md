# Receipt OCR & Client-Side Compression

## Endpoint Contract (`POST /api/receipts/parse`)

Implemented in `app/api/receipts/parse/route.ts`.

### Authentication & Configuration

- Requires an authenticated Supabase session (`supabase.auth.getClaims()`), including anonymous guest sessions; returns `401` otherwise.
- Checks `GEMINI_API_KEY` before parsing the multipart body; returns `503` (`code: "MISSING_API_KEY"`) when unset.

### Request Contract

- Accepts `multipart/form-data` with field `image` (`File`), max `4 MB` (`RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024` bytes), leaving ~500 KB headroom for multipart boundaries and headers beneath Vercel's 4.5 MB Serverless Function request payload cap.
- Infers MIME type via `inferReceiptMimeType(file.type, file.name)` and validates against `RECEIPT_ALLOWED_MIME_TYPES` (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`).
- Normalizes `image/jpg` to `image/jpeg` when passing `inlineData.mimeType` to `@google/genai`.
- Calls `@google/genai` (model from `GEMINI_OCR_MODEL`, defaulting to `gemini-3.5-flash-lite`, adding `thinkingConfig: { thinkingBudget: 0 }` on `2.5` models) using `RECEIPT_RESPONSE_JSON_SCHEMA` and normalizes output through `normalizeParsedReceipt` (`lib/receipt-parser.ts`).

### Status Codes & Error Shapes

| Status | Payload / `code` | Trigger |
| :--- | :--- | :--- |
| `200` | `{ receipt: NormalizedReceipt }` | Successfully extracted and normalized receipt |
| `400` | `{ error }` or `{ error, code: "EMPTY_IMAGE" }` | Invalid multipart form data, missing `image` field, `file.size === 0`, or unsupported/unknown MIME type (echoed MIME truncated to 64 chars) |
| `401` | `{ error: "Please start a session before scanning a receipt." }` | Unauthenticated session |
| `413` | `{ error: "Image must be under 4 MB.", code: "PAYLOAD_TOO_LARGE" }` | `file.size > RECEIPT_MAX_UPLOAD_BYTES` |
| `422` | `{ error }` | Empty Gemini response, non-quota/non-config Gemini request failure, or unparseable JSON/schema output |
| `429` | `{ error, code: "RATE_LIMITED" }` | Gemini rate limit or quota exhaustion (`429`, `quota`, `resource_exhausted`) |
| `500` | `{ error }` | Unexpected request or auth error |
| `503` | `{ error, code }` | `MISSING_API_KEY`, `MODEL_UNAVAILABLE` (`404`/missing model), or `INVALID_API_KEY` (`401`/`403`/invalid key) |

### Safe Error Redaction & Logging

- Gemini request error logs pass messages through `sanitizeErrorMessage` (redacting the configured `GEMINI_API_KEY`, `key=`/`api_key=` query parameters, and `AIza...` tokens, truncated to 300 characters).
- JSON/schema parse errors log only `{ stage: "parse", errorName }` and never log raw receipt text.
- Unexpected top-level errors log only `{ errorName }`.

## Shared Pure Helpers (`lib/receipt-image.ts`)

Browser-agnostic module shared by `components/receipt-scanner.tsx`, `app/api/receipts/parse/route.ts`, and Node Vitest tests (`tests/lib/receipt-image.test.ts`).

### Constants

- `RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024` (`4 MB`)
- `RECEIPT_TARGET_COMPRESSED_BYTES = 1_500_000` (`1.5 MB`)
- `RECEIPT_SKIP_COMPRESSION_BYTES = 450 * 1024` (`450 KB`)
- `RECEIPT_ALLOWED_MIME_TYPES`: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`
- `RECEIPT_COMPRESSION_STEPS`: progressive JPEG step-down ladder (`1400px @ 0.82` -> `1400px @ 0.68` -> `1200px @ 0.6` -> `1000px @ 0.5` -> `800px @ 0.42` -> `640px @ 0.38`)

### Exported Functions

- `inferReceiptMimeType(fileType, fileName)` & `isAllowedReceiptMimeType(mimeType)` — Lowercases and strips `;...` MIME parameters; infers from `.jpg`, `.jpeg`, `.png`, `.webp`, `.heic`, or `.heif` filename extensions when `fileType` is empty or generic `"application/octet-stream"` (e.g., desktop HEIC/HEIF uploads).
- `computeScaledDimensions(width, height, maxDim)` — Preserves aspect ratio without upscaling and clamps dimensions to `>= 1`.
- `shouldSkipReceiptCompression(file, fileName)` — Returns `true` for non-empty `image/jpeg` or `image/jpg` files strictly under `RECEIPT_SKIP_COMPRESSION_BYTES` (`450 KB`).
- `validateReceiptUploadSize(sizeBytes, options)` & `prepareUncompressedReceiptFallback(file, fileName, options)` — Rejects empty (`EMPTY_IMAGE`) or `> 4 MB` (`IMAGE_TOO_LARGE`) payloads with differentiated fallback vs post-compression messages, preserving the original filename and inferred MIME type on valid fallbacks.
- `compressReceiptWithEncoder(input, options)` — Runs `RECEIPT_COMPRESSION_STEPS` sequentially, tracking the smallest non-empty encoded `Blob` and stopping once `<= Math.min(targetBytes, maxBytes)`. Falls back cleanly to `prepareUncompressedReceiptFallback` on invalid dimensions, failed encoding, or when an allowed original `<= maxBytes` is smaller than an oversized encoded output.
- `parseReceiptApiResponse(response)` — Reads `response.text()` and parses JSON inside `try/catch` so non-JSON platform responses never throw `SyntaxError`. Preserves JSON `error`/`code` on `!response.ok`, maps non-JSON `413` to `code: "PAYLOAD_TOO_LARGE"` and `502`/`503`/`504` to `code: "UPSTREAM_UNAVAILABLE"`, and validates the full `NormalizedReceipt` shape on `200` (returning `code: "INVALID_RESPONSE"` if malformed).

## Client-Side Scanner (`components/receipt-scanner.tsx`)

- Rejects `0`-byte files immediately with an error toast before `onEnsureAuth()` or image decoding; bypasses canvas re-encoding for small JPEGs (`< 450 KB`) via `shouldSkipReceiptCompression`.
- Decodes via `URL.createObjectURL(file)` + `new Image()` (revoking the decode URL via an idempotent cleanup helper once encoding settles or fails) and runs `compressReceiptWithEncoder` against a `<canvas>` JPEG encoder (`encodeImageToJpeg`) targeting `<= 1.5 MB`.
- Fills `#ffffff` before `drawImage` so transparent PNGs do not render with black backgrounds in JPEG, and resets `canvas.width = 0; canvas.height = 0` after every pass (including failure paths) to release mobile bitmap memory promptly.
- On browser decode failure (`img.onerror`, `img.onabort`, `img.src` error, or missing 2D context), falls back to `prepareUncompressedReceiptFallback(file, file.name)`: rejects uncompressed files `> 4 MB` client-side with an error toast before `fetch`, while preserving original filename and inferred MIME type for valid `<= 4 MB` fallbacks (such as desktop HEIC).
- Validates `prepared.mimeType` via `isAllowedReceiptMimeType` (truncating echoed MIME strings to 64 characters in the error toast) before uploading `FormData`.
- Parses responses via `parseReceiptApiResponse(res)` so platform `413`/`502`/`503`/`504` or HTML errors surface clean error toasts without raw `JSON.parse` exceptions.
- Prevents overlapping scans via `inFlightRef` + `scanning` state before `await onEnsureAuth()`, and cleans up on unmount via `AbortController`, `mountedRef`, and preview URL revocation to abort in-flight uploads and suppress stale `toast`/`onParsed` callbacks.

## Sample Test Fixtures

EXIF-scrubbed JPEG receipt samples for manual and integration verification live under `tests/fixtures/receipts/` (see [tests/fixtures/receipts/README.md](../tests/fixtures/receipts/README.md)).

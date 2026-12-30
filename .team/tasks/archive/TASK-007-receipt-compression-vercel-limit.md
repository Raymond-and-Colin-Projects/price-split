# TASK-007: Harden Receipt Image Compression & Vercel 4.5 MB Payload Guard

- **Jira**: `PS-7`
- **Owner**: `frontend` (with `backend` contract alignment on `app/api/receipts/parse/route.ts`)
- **Status**: `DONE`
- **Depends On**: None
- **Handoffs**: `.team/handoffs/TASK-007-backend-to-frontend.md`, `.team/handoffs/TASK-007-frontend-to-docs.md`

## Goal

Ensure mobile receipt photos never trigger Vercel Serverless Function's 4.5 MB request body limit (`413 FUNCTION_PAYLOAD_TOO_LARGE`) or crash JSON response parsing in `components/receipt-scanner.tsx`.

## Scope & File Boundaries

- **In scope**:
  - `components/receipt-scanner.tsx` (progressive canvas downscale/quality step-down targeting <= 1.5 MB JPEG, explicit pre-upload guard rejecting uncompressed fallback files > 4 MB with a clear user-facing toast, safe non-JSON error handling if the server/edge returns `413` or HTML)
  - `app/api/receipts/parse/route.ts` (align `MAX_BYTES` to `4 * 1024 * 1024` matching Vercel's 4.5 MB platform limit with clear error message)
  - `lib/receipt-image.ts` (optional pure helper if extracting compression/size-guard logic for deterministic Vitest testing)
- **Out of scope**:
  - Visual redesign of `ReceiptScanner` UI (covered in Wave 3 / `TASK-005`)

## Acceptance Criteria

- [x] Large camera photos (e.g., 5–12 MB) are compressed cleanly below 1.5 MB via progressive dimension/quality reduction before upload.
- [x] Uncompressible fallback files (e.g., unsupported HEIC on desktop browsers where `img.onerror` fires) > 4 MB are rejected client-side with a helpful toast instead of hitting Vercel `413`.
- [x] Non-JSON HTTP responses (such as platform `413` or `504` errors) are handled gracefully without throwing raw `JSON.parse` errors.
- [x] `app/api/receipts/parse/route.ts` enforces `4 MB` max upload cleanly.
- [x] Zero code comments introduced (`npm run check:no-comments`).
- [x] Reviewed (`APPROVED`) by `reviewer` and verified by `tester` with unit tests.

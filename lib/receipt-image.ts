import type { NormalizedReceipt, NormalizedReceiptItem } from "@/lib/receipt-parser";

export const RECEIPT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const RECEIPT_TARGET_COMPRESSED_BYTES = 1_500_000;
export const RECEIPT_SKIP_COMPRESSION_BYTES = 450 * 1024;

export const RECEIPT_ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export interface ReceiptCompressionStep {
  readonly maxDim: number;
  readonly quality: number;
}

export const RECEIPT_COMPRESSION_STEPS: ReadonlyArray<ReceiptCompressionStep> = [
  { maxDim: 1400, quality: 0.82 },
  { maxDim: 1400, quality: 0.68 },
  { maxDim: 1200, quality: 0.6 },
  { maxDim: 1000, quality: 0.5 },
  { maxDim: 800, quality: 0.42 },
  { maxDim: 640, quality: 0.38 },
];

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

const EXTENSION_MIME_MAP: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

const GENERIC_BINARY_MIME_TYPE = "application/octet-stream";

function normalizeMimeTypeValue(mimeType: string): string {
  const trimmed = mimeType.trim().toLowerCase();
  if (!trimmed) return "";
  return trimmed.split(";")[0]?.trim() ?? "";
}

function resolvePositiveByteLimit(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function resolveSafeFilename(fileName?: string, fallbackName = "receipt.jpg"): string {
  const trimmed = fileName?.trim();
  return trimmed ? trimmed : fallbackName;
}

function formatMegabyteLimit(maxBytes: number): string {
  if (maxBytes === RECEIPT_MAX_UPLOAD_BYTES) {
    return "4 MB";
  }
  const megabytes = maxBytes / (1024 * 1024);
  return `${megabytes.toFixed(1).replace(/\.0$/, "")} MB`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isNormalizedReceiptItem(value: unknown): value is NormalizedReceiptItem {
  if (!isRecord(value)) return false;
  return (
    typeof value.name === "string" &&
    isFiniteNumber(value.quantity) &&
    isFiniteNumber(value.total_price_cents)
  );
}

function isNormalizedReceipt(value: unknown): value is NormalizedReceipt {
  if (!isRecord(value)) return false;
  return (
    typeof value.merchant === "string" &&
    Array.isArray(value.items) &&
    value.items.every(isNormalizedReceiptItem) &&
    isFiniteNumber(value.subtotal_cents) &&
    isFiniteNumber(value.tax_cents) &&
    isFiniteNumber(value.tip_cents) &&
    isFiniteNumber(value.fee_cents) &&
    isFiniteNumber(value.discount_cents) &&
    isNullableFiniteNumber(value.receipt_total_cents) &&
    isFiniteNumber(value.computed_total_cents) &&
    isNullableFiniteNumber(value.discrepancy_cents)
  );
}

function inferMimeTypeFromFileName(fileName?: string): string {
  const trimmedName = fileName?.trim().toLowerCase();
  if (!trimmedName) {
    return "";
  }

  const dotIndex = trimmedName.lastIndexOf(".");
  if (dotIndex < 0) {
    return "";
  }

  const ext = trimmedName.slice(dotIndex);
  return EXTENSION_MIME_MAP[ext] ?? "";
}

export function inferReceiptMimeType(fileType: string, fileName?: string): string {
  const normalizedType = normalizeMimeTypeValue(fileType);
  if (normalizedType && normalizedType !== GENERIC_BINARY_MIME_TYPE) {
    return normalizedType;
  }

  const inferredFromName = inferMimeTypeFromFileName(fileName);
  if (inferredFromName) {
    return inferredFromName;
  }

  return normalizedType;
}

export function isAllowedReceiptMimeType(mimeType: string): boolean {
  const normalized = normalizeMimeTypeValue(mimeType);
  return RECEIPT_ALLOWED_MIME_TYPES.has(normalized);
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDim: number,
): { width: number; height: number } {
  const safeWidth = Number.isFinite(width) ? Math.max(1, Math.round(width)) : 1;
  const safeHeight = Number.isFinite(height) ? Math.max(1, Math.round(height)) : 1;
  const safeMaxDim = Number.isFinite(maxDim) ? Math.max(1, Math.round(maxDim)) : 1;

  const longestEdge = Math.max(safeWidth, safeHeight);
  if (longestEdge <= safeMaxDim) {
    return { width: safeWidth, height: safeHeight };
  }

  const scale = safeMaxDim / longestEdge;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

export function shouldSkipReceiptCompression(
  file: Pick<Blob, "size" | "type">,
  fileName?: string,
): boolean {
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= RECEIPT_SKIP_COMPRESSION_BYTES) {
    return false;
  }

  const mimeType = inferReceiptMimeType(file.type, fileName);
  return mimeType === "image/jpeg" || mimeType === "image/jpg";
}

export function validateReceiptUploadSize(
  sizeBytes: number,
  options?: { wasFallback?: boolean; maxBytes?: number },
): ReceiptUploadSizeValidation {
  const maxBytes = resolvePositiveByteLimit(options?.maxBytes, RECEIPT_MAX_UPLOAD_BYTES);

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return {
      ok: false,
      error: "Selected receipt image is empty. Please choose another photo.",
      code: "EMPTY_IMAGE",
    };
  }

  if (sizeBytes > maxBytes) {
    const limitLabel = formatMegabyteLimit(maxBytes);
    if (options?.wasFallback) {
      return {
        ok: false,
        error: `This image couldn't be compressed in your browser and exceeds the ${limitLabel} upload limit. Try converting it to JPEG or taking a smaller photo.`,
        code: "IMAGE_TOO_LARGE",
      };
    }

    return {
      ok: false,
      error: `Receipt image is still over ${limitLabel} after compression. Try cropping the photo or taking a closer shot.`,
      code: "IMAGE_TOO_LARGE",
    };
  }

  return { ok: true };
}

export function prepareUncompressedReceiptFallback(
  file: Blob,
  fileName?: string,
  options?: { maxBytes?: number },
): ReceiptImagePreparationResult {
  const validation = validateReceiptUploadSize(file.size, {
    wasFallback: true,
    maxBytes: options?.maxBytes,
  });

  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    blob: file,
    filename: resolveSafeFilename(fileName, "receipt.jpg"),
    mimeType: inferReceiptMimeType(file.type, fileName),
    wasCompressed: false,
  };
}

export async function compressReceiptWithEncoder(
  input: CompressReceiptInput,
  options?: CompressReceiptOptions,
): Promise<ReceiptImagePreparationResult> {
  const maxBytes = resolvePositiveByteLimit(options?.maxBytes, RECEIPT_MAX_UPLOAD_BYTES);
  const targetBytes = resolvePositiveByteLimit(
    options?.targetBytes,
    RECEIPT_TARGET_COMPRESSED_BYTES,
  );
  const effectiveTargetBytes = Math.min(targetBytes, maxBytes);
  const steps = options?.steps ?? RECEIPT_COMPRESSION_STEPS;

  if (!Number.isFinite(input.file.size) || input.file.size <= 0) {
    return {
      ok: false,
      error: "Selected receipt image is empty. Please choose another photo.",
      code: "EMPTY_IMAGE",
    };
  }

  if (
    shouldSkipReceiptCompression(input.file, input.fileName) &&
    input.file.size <= effectiveTargetBytes &&
    input.file.size <= maxBytes
  ) {
    return {
      ok: true,
      blob: input.file,
      filename: resolveSafeFilename(input.fileName, "receipt.jpg"),
      mimeType: inferReceiptMimeType(input.file.type, input.fileName) || "image/jpeg",
      wasCompressed: false,
    };
  }

  if (
    !Number.isFinite(input.width) ||
    !Number.isFinite(input.height) ||
    input.width <= 0 ||
    input.height <= 0
  ) {
    return prepareUncompressedReceiptFallback(input.file, input.fileName, {
      maxBytes,
    });
  }

  let smallestEncoded: Blob | null = null;

  for (const step of steps) {
    const { width, height } = computeScaledDimensions(
      input.width,
      input.height,
      step.maxDim,
    );

    let encoded: Blob | null = null;
    try {
      encoded = await input.encode(width, height, step.quality);
    } catch {
      encoded = null;
    }

    if (!encoded || encoded.size <= 0) {
      continue;
    }

    if (!smallestEncoded || encoded.size < smallestEncoded.size) {
      smallestEncoded = encoded;
    }

    if (encoded.size <= effectiveTargetBytes) {
      break;
    }
  }

  if (!smallestEncoded) {
    return prepareUncompressedReceiptFallback(input.file, input.fileName, {
      maxBytes,
    });
  }

  const originalMimeType = inferReceiptMimeType(input.file.type, input.fileName);

  if (smallestEncoded.size > maxBytes) {
    if (
      input.file.size < smallestEncoded.size &&
      input.file.size <= maxBytes &&
      isAllowedReceiptMimeType(originalMimeType)
    ) {
      return prepareUncompressedReceiptFallback(input.file, input.fileName, {
        maxBytes,
      });
    }

    const encodedValidation = validateReceiptUploadSize(smallestEncoded.size, {
      maxBytes,
    });
    if (!encodedValidation.ok) {
      return encodedValidation;
    }
  }

  if (
    smallestEncoded.size > effectiveTargetBytes &&
    input.file.size < smallestEncoded.size &&
    input.file.size <= maxBytes &&
    isAllowedReceiptMimeType(originalMimeType)
  ) {
    return prepareUncompressedReceiptFallback(input.file, input.fileName, {
      maxBytes,
    });
  }

  const encodedValidation = validateReceiptUploadSize(smallestEncoded.size, {
    maxBytes,
  });
  if (!encodedValidation.ok) {
    return encodedValidation;
  }

  return {
    ok: true,
    blob: smallestEncoded,
    filename: "receipt.jpg",
    mimeType: inferReceiptMimeType(smallestEncoded.type) || "image/jpeg",
    wasCompressed: true,
  };
}

export async function parseReceiptApiResponse(
  response: ReceiptApiResponseLike,
): Promise<ParsedReceiptApiResponse> {
  let rawBody = "";
  try {
    rawBody = await response.text();
  } catch {
    rawBody = "";
  }

  let parsed: unknown = null;
  if (rawBody.trim().length > 0) {
    try {
      parsed = JSON.parse(rawBody) as unknown;
    } catch {
      parsed = null;
    }
  }

  const parsedRecord = isRecord(parsed) ? parsed : null;
  const jsonError =
    parsedRecord && typeof parsedRecord.error === "string" && parsedRecord.error.trim().length > 0
      ? parsedRecord.error.trim()
      : undefined;
  const jsonCode =
    parsedRecord && typeof parsedRecord.code === "string" && parsedRecord.code.trim().length > 0
      ? parsedRecord.code.trim()
      : undefined;

  if (!response.ok) {
    if (jsonError) {
      return jsonCode
        ? { ok: false, error: jsonError, code: jsonCode }
        : { ok: false, error: jsonError };
    }

    if (response.status === 413) {
      return {
        ok: false,
        error: "Receipt image is too large (must be under 4 MB). Please try a smaller or cropped photo.",
        code: "PAYLOAD_TOO_LARGE",
      };
    }

    if (response.status === 502 || response.status === 503 || response.status === 504) {
      return {
        ok: false,
        error: "The receipt scanner timed out or is temporarily unavailable. Please retry in a moment or enter items manually.",
        code: "UPSTREAM_UNAVAILABLE",
      };
    }

    return {
      ok: false,
      error: "Could not scan this receipt right now. Please retry or enter items manually.",
    };
  }

  if (parsedRecord && isNormalizedReceipt(parsedRecord.receipt)) {
    return {
      ok: true,
      receipt: parsedRecord.receipt,
    };
  }

  if (jsonError) {
    return jsonCode
      ? { ok: false, error: jsonError, code: jsonCode }
      : { ok: false, error: jsonError };
  }

  return {
    ok: false,
    error: "Received an unexpected response from the receipt scanner. Please retry or enter items manually.",
    code: "INVALID_RESPONSE",
  };
}

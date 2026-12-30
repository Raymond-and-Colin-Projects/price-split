import { describe, expect, it, vi } from "vitest";
import type { NormalizedReceipt } from "../../lib/receipt-parser";
import {
  compressReceiptWithEncoder,
  computeScaledDimensions,
  inferReceiptMimeType,
  isAllowedReceiptMimeType,
  parseReceiptApiResponse,
  prepareUncompressedReceiptFallback,
  RECEIPT_COMPRESSION_STEPS,
  RECEIPT_MAX_UPLOAD_BYTES,
  RECEIPT_SKIP_COMPRESSION_BYTES,
  RECEIPT_TARGET_COMPRESSED_BYTES,
  shouldSkipReceiptCompression,
  validateReceiptUploadSize,
  type ReceiptApiResponseLike,
} from "../../lib/receipt-image";

function makeBlob(sizeBytes: number, type = "image/jpeg"): Blob {
  return new Blob([new Uint8Array(sizeBytes)], { type });
}

function makeResponse(
  status: number,
  body: string,
  ok = status >= 200 && status < 300,
): ReceiptApiResponseLike {
  return {
    ok,
    status,
    text: async () => body,
  };
}

function makeValidReceipt(): NormalizedReceipt {
  return {
    merchant: "Noodle House",
    items: [
      { name: "Dan Dan Noodles", quantity: 1, total_price_cents: 1650 },
      { name: "Pork Dumplings", quantity: 2, total_price_cents: 1400 },
    ],
    subtotal_cents: 3050,
    tax_cents: 267,
    tip_cents: 610,
    fee_cents: 0,
    discount_cents: 0,
    receipt_total_cents: 3927,
    computed_total_cents: 3927,
    discrepancy_cents: 0,
  };
}

describe("computeScaledDimensions", () => {
  it("scales tall receipt photos proportionally to maxDim", () => {
    expect(computeScaledDimensions(1200, 4000, 1400)).toEqual({
      width: 420,
      height: 1400,
    });
  });

  it("scales wide photos proportionally to maxDim", () => {
    expect(computeScaledDimensions(4000, 3000, 1400)).toEqual({
      width: 1400,
      height: 1050,
    });
  });

  it("does not upscale images already within maxDim", () => {
    expect(computeScaledDimensions(800, 1200, 1400)).toEqual({
      width: 800,
      height: 1200,
    });
    expect(computeScaledDimensions(1400, 1400, 1400)).toEqual({
      width: 1400,
      height: 1400,
    });
  });

  it("clamps extreme aspect ratios to at least 1px on the short edge", () => {
    expect(computeScaledDimensions(10, 40000, 1400)).toEqual({
      width: 1,
      height: 1400,
    });
  });

  it("clamps non-positive and non-finite inputs safely to positive integers", () => {
    expect(computeScaledDimensions(0, 0, 1400)).toEqual({ width: 1, height: 1 });
    expect(computeScaledDimensions(-800, -1200, 1400)).toEqual({
      width: 1,
      height: 1,
    });
    expect(computeScaledDimensions(Number.NaN, Number.POSITIVE_INFINITY, 1400)).toEqual({
      width: 1,
      height: 1,
    });
    expect(computeScaledDimensions(2000, 1000, 0)).toEqual({
      width: 1,
      height: 1,
    });
    expect(computeScaledDimensions(2000, 1000, Number.NaN)).toEqual({
      width: 1,
      height: 1,
    });
  });
});

describe("inferReceiptMimeType and isAllowedReceiptMimeType", () => {
  it("recognizes standard allowed receipt MIME types", () => {
    const allowed = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
    ];
    for (const mime of allowed) {
      expect(inferReceiptMimeType(mime)).toBe(mime);
      expect(isAllowedReceiptMimeType(mime)).toBe(true);
    }
  });

  it("normalizes uppercase and MIME parameters such as charset", () => {
    expect(inferReceiptMimeType("IMAGE/JPEG; charset=utf-8")).toBe("image/jpeg");
    expect(inferReceiptMimeType("  Image/HEIC ; profile=display  ")).toBe("image/heic");
    expect(isAllowedReceiptMimeType("IMAGE/PNG; charset=binary")).toBe(true);
    expect(isAllowedReceiptMimeType("  IMAGE/WEBP ; foo=bar ")).toBe(true);
  });

  it("infers allowed MIME types from filename extensions when file.type is empty", () => {
    expect(inferReceiptMimeType("", "IMG_0001.HEIC")).toBe("image/heic");
    expect(inferReceiptMimeType("", "scan.heif")).toBe("image/heif");
    expect(inferReceiptMimeType("", "receipt.jpg")).toBe("image/jpeg");
    expect(inferReceiptMimeType("", "receipt.JPEG")).toBe("image/jpeg");
    expect(inferReceiptMimeType("", "receipt.png")).toBe("image/png");
    expect(inferReceiptMimeType("", "  receipt.webp  ")).toBe("image/webp");
  });

  it("infers HEIC and HEIF for desktop application/octet-stream uploads", () => {
    const heicMime = inferReceiptMimeType("application/octet-stream", "IMG_4321.HEIC");
    const heifMime = inferReceiptMimeType(
      "application/octet-stream; charset=binary",
      "photo.heif",
    );

    expect(heicMime).toBe("image/heic");
    expect(isAllowedReceiptMimeType(heicMime)).toBe(true);
    expect(heifMime).toBe("image/heif");
    expect(isAllowedReceiptMimeType(heifMime)).toBe(true);
  });

  it("keeps application/octet-stream and rejects unknown extensions", () => {
    const binMime = inferReceiptMimeType("application/octet-stream", "payload.bin");
    const noExtMime = inferReceiptMimeType("application/octet-stream", "README");

    expect(binMime).toBe("application/octet-stream");
    expect(isAllowedReceiptMimeType(binMime)).toBe(false);
    expect(noExtMime).toBe("application/octet-stream");
    expect(isAllowedReceiptMimeType(noExtMime)).toBe(false);
  });

  it("returns empty string and rejects when type is empty and extension is unknown", () => {
    expect(inferReceiptMimeType("", "document.pdf")).toBe("");
    expect(inferReceiptMimeType("", "noextension")).toBe("");
    expect(inferReceiptMimeType("")).toBe("");
    expect(isAllowedReceiptMimeType("")).toBe(false);
  });

  it("does not override explicit non-image MIME types using image filename extensions", () => {
    const textMime = inferReceiptMimeType("text/plain", "receipt.jpg");
    const pdfMime = inferReceiptMimeType("application/pdf", "receipt.png");

    expect(textMime).toBe("text/plain");
    expect(isAllowedReceiptMimeType(textMime)).toBe(false);
    expect(pdfMime).toBe("application/pdf");
    expect(isAllowedReceiptMimeType(pdfMime)).toBe(false);
  });

  it("rejects unsupported image types such as GIF and SVG", () => {
    expect(isAllowedReceiptMimeType("image/gif")).toBe(false);
    expect(isAllowedReceiptMimeType("image/svg+xml")).toBe(false);
  });
});

describe("shouldSkipReceiptCompression", () => {
  it("skips small JPEG files strictly under 450 KB", () => {
    expect(
      shouldSkipReceiptCompression(
        { size: RECEIPT_SKIP_COMPRESSION_BYTES - 1, type: "image/jpeg" },
        "small.jpg",
      ),
    ).toBe(true);
    expect(
      shouldSkipReceiptCompression(
        { size: 120_000, type: "image/jpg" },
        "small.jpg",
      ),
    ).toBe(true);
    expect(
      shouldSkipReceiptCompression(
        { size: 120_000, type: "" },
        "small.jpeg",
      ),
    ).toBe(true);
  });

  it("does not skip JPEG files at or above 450 KB", () => {
    expect(
      shouldSkipReceiptCompression(
        { size: RECEIPT_SKIP_COMPRESSION_BYTES, type: "image/jpeg" },
        "border.jpg",
      ),
    ).toBe(false);
    expect(
      shouldSkipReceiptCompression(
        { size: 800_000, type: "image/jpeg" },
        "medium.jpg",
      ),
    ).toBe(false);
  });

  it("does not skip small non-JPEG images such as PNG, WebP, or HEIC", () => {
    expect(
      shouldSkipReceiptCompression({ size: 100_000, type: "image/png" }, "small.png"),
    ).toBe(false);
    expect(
      shouldSkipReceiptCompression({ size: 100_000, type: "image/heic" }, "small.heic"),
    ).toBe(false);
    expect(
      shouldSkipReceiptCompression({ size: 100_000, type: "image/webp" }, "small.webp"),
    ).toBe(false);
  });

  it("does not skip 0-byte or invalid-size JPEG files", () => {
    expect(
      shouldSkipReceiptCompression({ size: 0, type: "image/jpeg" }, "empty.jpg"),
    ).toBe(false);
    expect(
      shouldSkipReceiptCompression({ size: -10, type: "image/jpeg" }, "neg.jpg"),
    ).toBe(false);
    expect(
      shouldSkipReceiptCompression({ size: Number.NaN, type: "image/jpeg" }, "nan.jpg"),
    ).toBe(false);
  });
});

describe("validateReceiptUploadSize", () => {
  it("rejects empty or non-finite sizes with EMPTY_IMAGE", () => {
    for (const size of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = validateReceiptUploadSize(size);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("EMPTY_IMAGE");
      }
    }
  });

  it("accepts exact 4 MB limit and rejects 4 MB + 1 byte with appropriate copy", () => {
    expect(validateReceiptUploadSize(RECEIPT_MAX_UPLOAD_BYTES)).toEqual({ ok: true });

    const defaultReject = validateReceiptUploadSize(RECEIPT_MAX_UPLOAD_BYTES + 1);
    expect(defaultReject.ok).toBe(false);
    if (!defaultReject.ok) {
      expect(defaultReject.code).toBe("IMAGE_TOO_LARGE");
      expect(defaultReject.error).toContain("4 MB");
      expect(defaultReject.error).toContain("after compression");
    }

    const fallbackReject = validateReceiptUploadSize(RECEIPT_MAX_UPLOAD_BYTES + 1, {
      wasFallback: true,
    });
    expect(fallbackReject.ok).toBe(false);
    if (!fallbackReject.ok) {
      expect(fallbackReject.code).toBe("IMAGE_TOO_LARGE");
      expect(fallbackReject.error).toContain("4 MB");
      expect(fallbackReject.error).toContain("couldn't be compressed");
    }
  });

  it("falls back safely to 4 MB when custom maxBytes is non-finite or <= 0", () => {
    for (const badMax of [0, -1024, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        validateReceiptUploadSize(RECEIPT_MAX_UPLOAD_BYTES, { maxBytes: badMax }),
      ).toEqual({ ok: true });

      const overLimit = validateReceiptUploadSize(RECEIPT_MAX_UPLOAD_BYTES + 1, {
        maxBytes: badMax,
      });
      expect(overLimit.ok).toBe(false);
      if (!overLimit.ok) {
        expect(overLimit.code).toBe("IMAGE_TOO_LARGE");
        expect(overLimit.error).toContain("4 MB");
      }
    }
  });

  it("enforces positive custom maxBytes", () => {
    const twoMb = 2 * 1024 * 1024;
    expect(validateReceiptUploadSize(twoMb, { maxBytes: twoMb })).toEqual({ ok: true });
    const over = validateReceiptUploadSize(twoMb + 1, { maxBytes: twoMb });
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.code).toBe("IMAGE_TOO_LARGE");
      expect(over.error).toContain("2 MB");
    }
  });
});

describe("prepareUncompressedReceiptFallback", () => {
  it("rejects desktop HEIC files over 4 MB with IMAGE_TOO_LARGE", () => {
    const hugeHeic = makeBlob(
      RECEIPT_MAX_UPLOAD_BYTES + 1,
      "application/octet-stream",
    );
    const result = prepareUncompressedReceiptFallback(hugeHeic, "IMG_9999.HEIC");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("IMAGE_TOO_LARGE");
      expect(result.error).toContain("couldn't be compressed");
      expect(result.error).toContain("4 MB");
    }
  });

  it("preserves original filename and inferred MIME type for <= 4 MB HEIC and PNG", () => {
    const heicBlob = makeBlob(2 * 1024 * 1024, "application/octet-stream");
    const heicResult = prepareUncompressedReceiptFallback(heicBlob, "IMG_1234.HEIC");
    expect(heicResult).toEqual({
      ok: true,
      blob: heicBlob,
      filename: "IMG_1234.HEIC",
      mimeType: "image/heic",
      wasCompressed: false,
    });

    const pngBlob = makeBlob(1024 * 1024, "image/png");
    const pngResult = prepareUncompressedReceiptFallback(pngBlob, "dinner.png");
    expect(pngResult).toEqual({
      ok: true,
      blob: pngBlob,
      filename: "dinner.png",
      mimeType: "image/png",
      wasCompressed: false,
    });
  });

  it("defaults empty or whitespace filename to receipt.jpg", () => {
    const blob = makeBlob(500_000, "image/jpeg");
    const emptyName = prepareUncompressedReceiptFallback(blob, "");
    expect(emptyName.ok).toBe(true);
    if (emptyName.ok) {
      expect(emptyName.filename).toBe("receipt.jpg");
    }

    const whitespaceName = prepareUncompressedReceiptFallback(blob, "   ");
    expect(whitespaceName.ok).toBe(true);
    if (whitespaceName.ok) {
      expect(whitespaceName.filename).toBe("receipt.jpg");
    }
  });
});

describe("compressReceiptWithEncoder", () => {
  it("steps progressively through RECEIPT_COMPRESSION_STEPS and stops once <= 1.5 MB", async () => {
    const original = makeBlob(10 * 1024 * 1024, "image/jpeg");
    const passSizes = [3_200_000, 2_100_000, 1_350_000, 900_000];
    const calls: Array<{ width: number; height: number; quality: number }> = [];

    const encode = vi.fn(async (width: number, height: number, quality: number) => {
      const idx = calls.length;
      calls.push({ width, height, quality });
      return makeBlob(passSizes[idx] ?? 500_000, "image/jpeg");
    });

    const result = await compressReceiptWithEncoder({
      file: original,
      fileName: "IMG_8888.JPG",
      width: 3024,
      height: 4032,
      encode,
    });

    expect(encode).toHaveBeenCalledTimes(3);
    expect(calls).toEqual([
      {
        width: 1050,
        height: 1400,
        quality: RECEIPT_COMPRESSION_STEPS[0].quality,
      },
      {
        width: 1050,
        height: 1400,
        quality: RECEIPT_COMPRESSION_STEPS[1].quality,
      },
      {
        width: 900,
        height: 1200,
        quality: RECEIPT_COMPRESSION_STEPS[2].quality,
      },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.wasCompressed).toBe(true);
      expect(result.filename).toBe("receipt.jpg");
      expect(result.mimeType).toBe("image/jpeg");
      expect(result.blob.size).toBe(1_350_000);
      expect(result.blob.size).toBeLessThanOrEqual(RECEIPT_TARGET_COMPRESSED_BYTES);
    }
  });

  it("skips compression for small JPEGs within targetBytes and maxBytes, but compresses when custom limits are tighter", async () => {
    const smallJpeg = makeBlob(300_000, "image/jpeg");
    const encodeSkip = vi.fn(async () => makeBlob(100_000, "image/jpeg"));

    const skipped = await compressReceiptWithEncoder({
      file: smallJpeg,
      fileName: "quick.jpg",
      width: 1200,
      height: 1600,
      encode: encodeSkip,
    });

    expect(encodeSkip).not.toHaveBeenCalled();
    expect(skipped).toEqual({
      ok: true,
      blob: smallJpeg,
      filename: "quick.jpg",
      mimeType: "image/jpeg",
      wasCompressed: false,
    });

    const encodeTightTarget = vi.fn(async () => makeBlob(150_000, "image/jpeg"));
    const compressedForTarget = await compressReceiptWithEncoder(
      {
        file: smallJpeg,
        fileName: "quick.jpg",
        width: 1200,
        height: 1600,
        encode: encodeTightTarget,
      },
      { targetBytes: 200_000 },
    );

    expect(encodeTightTarget).toHaveBeenCalledTimes(1);
    expect(compressedForTarget.ok).toBe(true);
    if (compressedForTarget.ok) {
      expect(compressedForTarget.wasCompressed).toBe(true);
      expect(compressedForTarget.blob.size).toBe(150_000);
    }

    const encodeTightMax = vi.fn(async () => makeBlob(120_000, "image/jpeg"));
    const compressedForMax = await compressReceiptWithEncoder(
      {
        file: smallJpeg,
        fileName: "quick.jpg",
        width: 1200,
        height: 1600,
        encode: encodeTightMax,
      },
      { maxBytes: 200_000 },
    );

    expect(encodeTightMax).toHaveBeenCalledTimes(1);
    expect(compressedForMax.ok).toBe(true);
    if (compressedForMax.ok) {
      expect(compressedForMax.wasCompressed).toBe(true);
      expect(compressedForMax.blob.size).toBe(120_000);
    }
  });

  it("rejects empty files without invoking encoder", async () => {
    const encode = vi.fn(async () => makeBlob(1000, "image/jpeg"));
    const result = await compressReceiptWithEncoder({
      file: makeBlob(0, "image/jpeg"),
      fileName: "empty.jpg",
      width: 1000,
      height: 1000,
      encode,
    });

    expect(encode).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("EMPTY_IMAGE");
    }
  });

  it("falls back without calling encoder when dimensions are zero, negative, or non-finite", async () => {
    const smallPng = makeBlob(1_000_000, "image/png");
    const hugePng = makeBlob(RECEIPT_MAX_UPLOAD_BYTES + 100, "image/png");
    const invalidPairs: Array<[number, number]> = [
      [0, 1000],
      [1000, 0],
      [-500, 1000],
      [Number.NaN, 1000],
      [1000, Number.POSITIVE_INFINITY],
    ];

    for (const [width, height] of invalidPairs) {
      const encode = vi.fn(async () => makeBlob(1000, "image/jpeg"));
      const fallbackOk = await compressReceiptWithEncoder({
        file: smallPng,
        fileName: "broken.png",
        width,
        height,
        encode,
      });
      expect(encode).not.toHaveBeenCalled();
      expect(fallbackOk).toEqual({
        ok: true,
        blob: smallPng,
        filename: "broken.png",
        mimeType: "image/png",
        wasCompressed: false,
      });

      const fallbackFail = await compressReceiptWithEncoder({
        file: hugePng,
        fileName: "huge.png",
        width,
        height,
        encode,
      });
      expect(encode).not.toHaveBeenCalled();
      expect(fallbackFail.ok).toBe(false);
      if (!fallbackFail.ok) {
        expect(fallbackFail.code).toBe("IMAGE_TOO_LARGE");
      }
    }
  });

  it("handles encoder returning null, 0-byte blobs, or throwing on some passes by selecting smallest valid blob", async () => {
    const original = makeBlob(6 * 1024 * 1024, "image/jpeg");
    let attempt = 0;

    const encode = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) return null;
      if (attempt === 2) return makeBlob(0, "image/jpeg");
      if (attempt === 3) throw new Error("canvas failed");
      if (attempt === 4) return makeBlob(2_400_000, "image/jpeg");
      if (attempt === 5) return makeBlob(1_900_000, "image/jpeg");
      return makeBlob(2_100_000, "image/jpeg");
    });

    const result = await compressReceiptWithEncoder({
      file: original,
      fileName: "noisy.jpg",
      width: 4000,
      height: 3000,
      encode,
    });

    expect(encode).toHaveBeenCalledTimes(RECEIPT_COMPRESSION_STEPS.length);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.wasCompressed).toBe(true);
      expect(result.blob.size).toBe(1_900_000);
      expect(result.filename).toBe("receipt.jpg");
    }
  });

  it("falls back to allowed original <= 4 MB when all encoder passes fail, and rejects > 4 MB original", async () => {
    const encodeAlwaysFail = vi.fn(async () => {
      throw new Error("toBlob unavailable");
    });

    const underLimit = makeBlob(2_000_000, "image/png");
    const fallbackResult = await compressReceiptWithEncoder({
      file: underLimit,
      fileName: "receipt.png",
      width: 2000,
      height: 3000,
      encode: encodeAlwaysFail,
    });

    expect(fallbackResult).toEqual({
      ok: true,
      blob: underLimit,
      filename: "receipt.png",
      mimeType: "image/png",
      wasCompressed: false,
    });

    const overLimit = makeBlob(5 * 1024 * 1024, "image/png");
    const failResult = await compressReceiptWithEncoder({
      file: overLimit,
      fileName: "giant.png",
      width: 2000,
      height: 3000,
      encode: async () => null,
    });

    expect(failResult.ok).toBe(false);
    if (!failResult.ok) {
      expect(failResult.code).toBe("IMAGE_TOO_LARGE");
      expect(failResult.error).toContain("couldn't be compressed");
    }
  });

  it("succeeds with smallest encoded blob between targetBytes and 4 MB, and fails when both encoded and original exceed 4 MB", async () => {
    const largeOriginal = makeBlob(8 * 1024 * 1024, "image/jpeg");
    const encodedSizes = [3_600_000, 2_900_000, 2_200_000, 2_300_000, 2_400_000, 2_500_000];
    let idx = 0;

    const okResult = await compressReceiptWithEncoder({
      file: largeOriginal,
      fileName: "dense.jpg",
      width: 3000,
      height: 4000,
      encode: async () => makeBlob(encodedSizes[idx++] ?? 2_500_000, "image/jpeg"),
    });

    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.wasCompressed).toBe(true);
      expect(okResult.blob.size).toBe(2_200_000);
      expect(okResult.filename).toBe("receipt.jpg");
    }

    const tooLargeResult = await compressReceiptWithEncoder({
      file: largeOriginal,
      fileName: "dense.jpg",
      width: 3000,
      height: 4000,
      encode: async () => makeBlob(RECEIPT_MAX_UPLOAD_BYTES + 50_000, "image/jpeg"),
    });

    expect(tooLargeResult.ok).toBe(false);
    if (!tooLargeResult.ok) {
      expect(tooLargeResult.code).toBe("IMAGE_TOO_LARGE");
      expect(tooLargeResult.error).toContain("after compression");
    }
  });

  it("falls back to original <= 4 MB when encoded output is > 4 MB and original MIME is allowed, but rejects disallowed original MIME", async () => {
    const allowedOriginal = makeBlob(3_000_000, "image/png");
    const allowedFallback = await compressReceiptWithEncoder({
      file: allowedOriginal,
      fileName: "scan.png",
      width: 2400,
      height: 3200,
      encode: async () => makeBlob(RECEIPT_MAX_UPLOAD_BYTES + 10_000, "image/jpeg"),
    });

    expect(allowedFallback).toEqual({
      ok: true,
      blob: allowedOriginal,
      filename: "scan.png",
      mimeType: "image/png",
      wasCompressed: false,
    });

    const disallowedOriginal = makeBlob(3_000_000, "application/octet-stream");
    const disallowedResult = await compressReceiptWithEncoder({
      file: disallowedOriginal,
      fileName: "unknown.bin",
      width: 2400,
      height: 3200,
      encode: async () => makeBlob(RECEIPT_MAX_UPLOAD_BYTES + 10_000, "image/jpeg"),
    });

    expect(disallowedResult.ok).toBe(false);
    if (!disallowedResult.ok) {
      expect(disallowedResult.code).toBe("IMAGE_TOO_LARGE");
    }
  });

  it("prefers smaller allowed original over larger encoded output when encoded exceeds targetBytes", async () => {
    const smallerOriginal = makeBlob(1_800_000, "image/png");
    const result = await compressReceiptWithEncoder({
      file: smallerOriginal,
      fileName: "crisp.png",
      width: 2000,
      height: 3000,
      encode: async () => makeBlob(2_400_000, "image/jpeg"),
    });

    expect(result).toEqual({
      ok: true,
      blob: smallerOriginal,
      filename: "crisp.png",
      mimeType: "image/png",
      wasCompressed: false,
    });
  });

  it("clamps effectiveTargetBytes to maxBytes when custom targetBytes exceeds maxBytes", async () => {
    const original = makeBlob(3_000_000, "image/jpeg");
    const sizes = [1_200_000, 800_000];
    let pass = 0;

    const encode = vi.fn(async () => makeBlob(sizes[pass++] ?? 800_000, "image/jpeg"));
    const result = await compressReceiptWithEncoder(
      {
        file: original,
        fileName: "photo.jpg",
        width: 2400,
        height: 3200,
        encode,
      },
      { targetBytes: 2_000_000, maxBytes: 1_000_000 },
    );

    expect(encode).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.blob.size).toBe(800_000);
    }
  });
});

describe("parseReceiptApiResponse", () => {
  it("parses a valid 200 JSON NormalizedReceipt response", async () => {
    const receipt = makeValidReceipt();
    const res = await parseReceiptApiResponse(
      makeResponse(200, JSON.stringify({ receipt })),
    );

    expect(res).toEqual({ ok: true, receipt });
  });

  it("accepts nullable receipt_total_cents and discrepancy_cents on valid 200 response", async () => {
    const receipt: NormalizedReceipt = {
      ...makeValidReceipt(),
      receipt_total_cents: null,
      discrepancy_cents: null,
    };
    const res = await parseReceiptApiResponse(
      makeResponse(200, JSON.stringify({ receipt })),
    );

    expect(res).toEqual({ ok: true, receipt });
  });

  it("handles 200 HTML response without throwing SyntaxError", async () => {
    const res = await parseReceiptApiResponse(
      makeResponse(200, "<!DOCTYPE html><html><body>Sign in</body></html>"),
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("INVALID_RESPONSE");
    }
  });

  it("rejects 200 JSON missing receipt or containing malformed receipt fields", async () => {
    const valid = makeValidReceipt();
    const invalidPayloads: unknown[] = [
      {},
      { receipt: null },
      { receipt: { ...valid, items: "not-an-array" } },
      { receipt: { ...valid, items: [{ name: "Tea", quantity: "1", total_price_cents: 400 }] } },
      { receipt: { ...valid, items: [{ name: 123, quantity: 1, total_price_cents: 400 }] } },
      { receipt: { ...valid, subtotal_cents: "3050" } },
      { receipt: { ...valid, tax_cents: null } },
      { receipt: { ...valid, merchant: 42 } },
      { receipt: { ...valid, receipt_total_cents: "3927" } },
      { receipt: { ...valid, computed_total_cents: undefined } },
    ];

    for (const payload of invalidPayloads) {
      const res = await parseReceiptApiResponse(
        makeResponse(200, JSON.stringify(payload)),
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("INVALID_RESPONSE");
      }
    }
  });

  it("returns friendly 4 MB error for plain-text 413 and preserves JSON 413 server error", async () => {
    const edge413 = await parseReceiptApiResponse(
      makeResponse(413, "Request Entity Too Large\nFUNCTION_PAYLOAD_TOO_LARGE", false),
    );

    expect(edge413.ok).toBe(false);
    if (!edge413.ok) {
      expect(edge413.code).toBe("PAYLOAD_TOO_LARGE");
      expect(edge413.error).toContain("4 MB");
    }

    const json413 = await parseReceiptApiResponse(
      makeResponse(
        413,
        JSON.stringify({
          error: "Image must be under 4 MB.",
          code: "PAYLOAD_TOO_LARGE",
        }),
        false,
      ),
    );

    expect(json413).toEqual({
      ok: false,
      error: "Image must be under 4 MB.",
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("returns friendly timeout/unavailable message for 502, 503, and 504 non-JSON HTML responses", async () => {
    for (const status of [502, 503, 504]) {
      const res = await parseReceiptApiResponse(
        makeResponse(status, "<html><body>504 Gateway Timeout</body></html>", false),
      );

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("UPSTREAM_UNAVAILABLE");
        expect(res.error.toLowerCase()).toContain("timed out");
      }
    }
  });

  it("preserves server error and code on 429 RATE_LIMITED JSON responses", async () => {
    const res = await parseReceiptApiResponse(
      makeResponse(
        429,
        JSON.stringify({
          error: "Gemini free-tier rate limit reached right now.",
          code: "RATE_LIMITED",
        }),
        false,
      ),
    );

    expect(res).toEqual({
      ok: false,
      error: "Gemini free-tier rate limit reached right now.",
      code: "RATE_LIMITED",
    });
  });

  it("handles response.text() rejection cleanly without throwing", async () => {
    const rejectingOk = await parseReceiptApiResponse({
      ok: true,
      status: 200,
      text: async () => {
        throw new Error("stream interrupted");
      },
    });
    expect(rejectingOk.ok).toBe(false);
    if (!rejectingOk.ok) {
      expect(rejectingOk.code).toBe("INVALID_RESPONSE");
    }

    const rejecting413 = await parseReceiptApiResponse({
      ok: false,
      status: 413,
      text: async () => {
        throw new Error("body unreadable");
      },
    });
    expect(rejecting413.ok).toBe(false);
    if (!rejecting413.ok) {
      expect(rejecting413.code).toBe("PAYLOAD_TOO_LARGE");
      expect(rejecting413.error).toContain("4 MB");
    }
  });
});

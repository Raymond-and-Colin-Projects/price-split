import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECEIPT_MAX_UPLOAD_BYTES } from "../lib/receipt-image";

const getClaimsMock = vi.fn();
const generateContentMock = vi.fn();
const googleGenAiConstructorSpy = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getClaims: getClaimsMock,
    },
  })),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: generateContentMock,
    };
    constructor(options: { apiKey?: string }) {
      googleGenAiConstructorSpy(options);
    }
  },
}));

vi.mock("@/lib/receipt-parser", async () => {
  return await import("../lib/receipt-parser");
});

vi.mock("@/lib/receipt-image", async () => {
  return await import("../lib/receipt-image");
});

import { POST } from "../app/api/receipts/parse/route";

const SAMPLE_GEMINI_RECEIPT_JSON = JSON.stringify({
  merchant: "Bistro Verde",
  items: [
    { name: "Margherita Pizza", quantity: 1, totalPriceDollars: 18.5 },
    { name: "House Salad", quantity: 1, totalPriceDollars: 11.0 },
  ],
  subtotalDollars: 29.5,
  taxDollars: 2.58,
  tipDollars: 5.9,
  feeDollars: 0,
  discountDollars: 0,
  totalDollars: 37.98,
});

function makeUploadRequest(file: File): Request {
  const formData = new FormData();
  formData.append("image", file);
  return new Request("http://localhost/api/receipts/parse", {
    method: "POST",
    body: formData,
  });
}

describe("POST /api/receipts/parse", () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_OCR_MODEL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.GEMINI_OCR_MODEL;
    getClaimsMock.mockResolvedValue({
      data: { claims: { sub: "user-123" } },
    });
    generateContentMock.mockResolvedValue({
      text: SAMPLE_GEMINI_RECEIPT_JSON,
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalApiKey;
    }
    if (originalModel === undefined) {
      delete process.env.GEMINI_OCR_MODEL;
    } else {
      process.env.GEMINI_OCR_MODEL = originalModel;
    }
  });

  it("returns 401 when unauthenticated or missing sub claim", async () => {
    getClaimsMock.mockResolvedValueOnce({ data: null });
    const reqNull = makeUploadRequest(
      new File([new Uint8Array([1, 2, 3])], "receipt.jpg", { type: "image/jpeg" }),
    );
    const resNull = await POST(reqNull);
    expect(resNull.status).toBe(401);
    expect(generateContentMock).not.toHaveBeenCalled();

    getClaimsMock.mockResolvedValueOnce({ data: { claims: {} } });
    const reqNoSub = makeUploadRequest(
      new File([new Uint8Array([1, 2, 3])], "receipt.jpg", { type: "image/jpeg" }),
    );
    const resNoSub = await POST(reqNoSub);
    expect(resNoSub.status).toBe(401);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 503 with MISSING_API_KEY when GEMINI_API_KEY is unset or blank", async () => {
    delete process.env.GEMINI_API_KEY;
    const reqUnset = makeUploadRequest(
      new File([new Uint8Array([1, 2, 3])], "receipt.jpg", { type: "image/jpeg" }),
    );
    const resUnset = await POST(reqUnset);
    const bodyUnset = await resUnset.json();

    expect(resUnset.status).toBe(503);
    expect(bodyUnset.code).toBe("MISSING_API_KEY");
    expect(generateContentMock).not.toHaveBeenCalled();

    process.env.GEMINI_API_KEY = "   ";
    const reqBlank = makeUploadRequest(
      new File([new Uint8Array([1, 2, 3])], "receipt.jpg", { type: "image/jpeg" }),
    );
    const resBlank = await POST(reqBlank);
    const bodyBlank = await resBlank.json();

    expect(resBlank.status).toBe(503);
    expect(bodyBlank.code).toBe("MISSING_API_KEY");
  });

  it("returns 400 on malformed non-multipart request body", async () => {
    const req = new Request("http://localhost/api/receipts/parse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ not: "multipart" }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("multipart");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 400 when image form field is missing or not a File", async () => {
    const emptyForm = new FormData();
    const resMissing = await POST(
      new Request("http://localhost/api/receipts/parse", {
        method: "POST",
        body: emptyForm,
      }),
    );
    expect(resMissing.status).toBe(400);

    const textForm = new FormData();
    textForm.append("image", "not-a-file");
    const resText = await POST(
      new Request("http://localhost/api/receipts/parse", {
        method: "POST",
        body: textForm,
      }),
    );
    expect(resText.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 400 with EMPTY_IMAGE when uploaded file is 0 bytes", async () => {
    const emptyFile = new File([], "empty.jpg", { type: "image/jpeg" });
    const res = await POST(makeUploadRequest(emptyFile));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe("EMPTY_IMAGE");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 413 with PAYLOAD_TOO_LARGE when uploaded file exceeds 4 MB", async () => {
    const oversizedFile = new File(
      [new Uint8Array(RECEIPT_MAX_UPLOAD_BYTES + 1)],
      "huge.jpg",
      { type: "image/jpeg" },
    );

    const res = await POST(makeUploadRequest(oversizedFile));
    const body = await res.json();

    expect(res.status).toBe(413);
    expect(body.code).toBe("PAYLOAD_TOO_LARGE");
    expect(body.error).toContain("4 MB");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("accepts a file at the exact 4 MB boundary", async () => {
    const exactLimitFile = new File(
      [new Uint8Array(RECEIPT_MAX_UPLOAD_BYTES)],
      "exact.jpg",
      { type: "image/jpeg" },
    );

    const res = await POST(makeUploadRequest(exactLimitFile));
    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it("returns 400 on unsupported MIME types and truncates long MIME values to <= 64 chars", async () => {
    const pdfFile = new File([new Uint8Array([1, 2, 3])], "receipt.pdf", {
      type: "application/pdf",
    });
    const pdfRes = await POST(makeUploadRequest(pdfFile));
    const pdfBody = await pdfRes.json();

    expect(pdfRes.status).toBe(400);
    expect(pdfBody.error).toBe("Unsupported image type: application/pdf");

    const longMime = `application/${"x".repeat(120)}`;
    const longMimeFile = new File([new Uint8Array([1, 2, 3])], "weird.bin", {
      type: longMime,
    });
    const longRes = await POST(makeUploadRequest(longMimeFile));
    const longBody = await longRes.json();

    expect(longRes.status).toBe(400);
    expect(longBody.error).toBe(`Unsupported image type: ${longMime.slice(0, 64)}`);
    const reflectedMime = (longBody.error as string).replace(
      "Unsupported image type: ",
      "",
    );
    expect(reflectedMime.length).toBeLessThanOrEqual(64);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 200 and normalized receipt for a valid JPEG under 4 MB", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const jpegFile = new File([bytes], "receipt.jpg", { type: "image/jpeg" });

    const res = await POST(makeUploadRequest(jpegFile));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(googleGenAiConstructorSpy).toHaveBeenCalledWith({
      apiKey: "test-gemini-key",
    });
    expect(generateContentMock).toHaveBeenCalledTimes(1);

    const callArg = generateContentMock.mock.calls[0]?.[0];
    expect(callArg.model).toBe("gemini-2.5-flash");
    expect(callArg.contents[0].parts[1].inlineData).toEqual({
      mimeType: "image/jpeg",
      data: Buffer.from(bytes).toString("base64"),
    });
    expect(body.receipt).toEqual({
      merchant: "Bistro Verde",
      items: [
        { name: "Margherita Pizza", quantity: 1, total_price_cents: 1850 },
        { name: "House Salad", quantity: 1, total_price_cents: 1100 },
      ],
      subtotal_cents: 2950,
      tax_cents: 258,
      tip_cents: 590,
      fee_cents: 0,
      discount_cents: 0,
      receipt_total_cents: 3798,
      computed_total_cents: 3798,
      discrepancy_cents: 0,
    });
  });

  it("normalizes image/jpg to image/jpeg before calling Gemini", async () => {
    const jpgFile = new File([new Uint8Array([1, 2, 3, 4])], "photo.jpg", {
      type: "image/jpg",
    });

    const res = await POST(makeUploadRequest(jpgFile));
    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    const callArg = generateContentMock.mock.calls[0]?.[0];
    expect(callArg.contents[0].parts[1].inlineData.mimeType).toBe("image/jpeg");
  });

  it("infers image/heic for desktop .heic uploaded as application/octet-stream and forwards to Gemini", async () => {
    const heicFile = new File([new Uint8Array([5, 6, 7, 8])], "IMG_2026.HEIC", {
      type: "application/octet-stream",
    });

    const res = await POST(makeUploadRequest(heicFile));
    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    const callArg = generateContentMock.mock.calls[0]?.[0];
    expect(callArg.contents[0].parts[1].inlineData.mimeType).toBe("image/heic");
  });

  it("returns 429 with RATE_LIMITED when Gemini throws quota or 429 error", async () => {
    generateContentMock.mockRejectedValueOnce(
      new Error("429 RESOURCE_EXHAUSTED: Quota exceeded"),
    );

    const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(makeUploadRequest(file));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.code).toBe("RATE_LIMITED");
  });

  it("returns 422 when Gemini returns empty text", async () => {
    generateContentMock.mockResolvedValueOnce({ text: "" });

    const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(makeUploadRequest(file));
    const body = await res.json();

    expect(res.status).toBe(422);
    expect(body.error).toContain("Could not read text");
  });

  it("returns 422 when Gemini returns malformed JSON", async () => {
    generateContentMock.mockResolvedValueOnce({ text: "{not valid json" });

    const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(makeUploadRequest(file));
    const body = await res.json();

    expect(res.status).toBe(422);
    expect(body.error).toContain("Could not parse this receipt image");
  });
});

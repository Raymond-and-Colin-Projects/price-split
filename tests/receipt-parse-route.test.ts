import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECEIPT_MAX_UPLOAD_BYTES } from "../lib/receipt-image";

const getClaimsMock = vi.fn();
const createClientMock = vi.fn();
const generateContentMock = vi.fn();
const googleGenAiConstructorSpy = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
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
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.GEMINI_OCR_MODEL;
    createClientMock.mockResolvedValue({
      auth: {
        getClaims: getClaimsMock,
      },
    });
    getClaimsMock.mockResolvedValue({
      data: { claims: { sub: "user-123" } },
    });
    generateContentMock.mockResolvedValue({
      text: SAMPLE_GEMINI_RECEIPT_JSON,
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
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
    expect(callArg.model).toBe("gemini-3.5-flash-lite");
    expect(callArg.config.thinkingConfig).toBeUndefined();
    expect("thinkingConfig" in callArg.config).toBe(false);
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

  it("includes thinkingConfig when GEMINI_OCR_MODEL is overridden to a 2.5 model", async () => {
    process.env.GEMINI_OCR_MODEL = "gemini-2.5-flash";
    const jpegFile = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });

    const res = await POST(makeUploadRequest(jpegFile));
    expect(res.status).toBe(200);
    expect(generateContentMock).toHaveBeenCalledTimes(1);

    const callArg = generateContentMock.mock.calls[0]?.[0];
    expect(callArg.model).toBe("gemini-2.5-flash");
    expect(callArg.config.thinkingConfig).toEqual({ thinkingBudget: 0 });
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

  it("returns 429 with RATE_LIMITED when Gemini rejects with numeric status 429", async () => {
    const rateLimitError = Object.assign(new Error("Too many requests"), {
      status: 429,
    });
    generateContentMock.mockRejectedValueOnce(rateLimitError);

    const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(makeUploadRequest(file));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.code).toBe("RATE_LIMITED");
  });

  it("returns 503 with MODEL_UNAVAILABLE when Gemini rejects with status 404 or retired model message", async () => {
    const notFoundError = Object.assign(new Error("Not found"), { status: 404 });
    generateContentMock.mockRejectedValueOnce(notFoundError);

    const file1 = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res404 = await POST(makeUploadRequest(file1));
    const body404 = await res404.json();

    expect(res404.status).toBe(503);
    expect(body404.code).toBe("MODEL_UNAVAILABLE");

    generateContentMock.mockRejectedValueOnce(
      new Error("models/gemini-2.5-flash is no longer available"),
    );

    const file2 = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const resRetired = await POST(makeUploadRequest(file2));
    const bodyRetired = await resRetired.json();

    expect(resRetired.status).toBe(503);
    expect(bodyRetired.code).toBe("MODEL_UNAVAILABLE");
  });

  it("returns 503 with INVALID_API_KEY when Gemini rejects with 401, 403, or invalid key 400", async () => {
    const cases = [
      Object.assign(new Error("Unauthorized"), { status: 401 }),
      Object.assign(new Error("Forbidden"), { status: 403 }),
      Object.assign(new Error("API key not valid. Please pass a valid API key."), {
        status: 400,
      }),
    ];

    for (const err of cases) {
      generateContentMock.mockRejectedValueOnce(err);
      const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
        type: "image/jpeg",
      });
      const res = await POST(makeUploadRequest(file));
      const body = await res.json();

      expect(res.status).toBe(503);
      expect(body.code).toBe("INVALID_API_KEY");
    }
  });

  it("returns 422 without MODEL_UNAVAILABLE or raw receipt text logging when Gemini returns non-JSON containing not found", async () => {
    generateContentMock.mockResolvedValueOnce({ text: "Receipt is not found" });

    const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(makeUploadRequest(file));
    const body = await res.json();

    expect(res.status).toBe(422);
    expect(body.code).toBeUndefined();
    expect(body.error).toContain("Could not parse this receipt image");
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const serializedLog = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(serializedLog).not.toContain("Receipt is not found");
  });

  it("redacts literal GEMINI_API_KEY, query key parameters, and AIza keys in error logs", async () => {
    const secretEnvKey = "my-custom-secret-key-xyz";
    const querySecret = "query-secret-value-456";
    const aizaKey = "AIzaSyD1234567890abcdef";
    process.env.GEMINI_API_KEY = secretEnvKey;

    generateContentMock.mockRejectedValueOnce(
      new Error(
        `Request to https://generativelanguage.googleapis.com/v1beta?key=${querySecret} failed for ${secretEnvKey} and ${aizaKey}`,
      ),
    );

    const file = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const res = await POST(makeUploadRequest(file));
    expect(res.status).toBe(422);

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const loggedPayload = consoleErrorSpy.mock.calls[0]?.[1] as {
      message?: string;
    };
    expect(loggedPayload?.message).toBeDefined();
    expect(loggedPayload.message).not.toContain(secretEnvKey);
    expect(loggedPayload.message).not.toContain(querySecret);
    expect(loggedPayload.message).not.toContain(aizaKey);
    expect(loggedPayload.message).toContain("[REDACTED]");
  });

  it("returns 500 when createClient or getClaims throws an error with status 401 or 404", async () => {
    createClientMock.mockRejectedValueOnce(
      Object.assign(new Error("Supabase auth error"), { status: 401 }),
    );

    const file1 = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const resCreate = await POST(makeUploadRequest(file1));
    const bodyCreate = await resCreate.json();

    expect(resCreate.status).toBe(500);
    expect(bodyCreate.code).toBeUndefined();
    expect(generateContentMock).not.toHaveBeenCalled();

    getClaimsMock.mockRejectedValueOnce(
      Object.assign(new Error("Session endpoint not found"), { status: 404 }),
    );

    const file2 = new File([new Uint8Array([1, 2, 3])], "receipt.jpg", {
      type: "image/jpeg",
    });
    const resClaims = await POST(makeUploadRequest(file2));
    const bodyClaims = await resClaims.json();

    expect(resClaims.status).toBe(500);
    expect(bodyClaims.code).toBeUndefined();
    expect(generateContentMock).not.toHaveBeenCalled();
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

import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeParsedReceipt,
  RECEIPT_RESPONSE_JSON_SCHEMA,
} from "@/lib/receipt-parser";
import {
  inferReceiptMimeType,
  isAllowedReceiptMimeType,
  RECEIPT_MAX_UPLOAD_BYTES,
} from "@/lib/receipt-image";

const DEFAULT_GEMINI_OCR_MODEL = "gemini-3.5-flash-lite";

const RECEIPT_PROMPT = `Extract all line items and charges from this restaurant or retail receipt image.
Rules:
- Return clean, human-readable item names (expand obvious truncation only if unambiguous).
- If a line shows a quantity (e.g. "2 Margaritas 24.00"), set quantity=2 and totalPriceDollars=24.00 (the total price for that line, NOT unit price).
- Exclude $0 modifiers (like "no ice" or "medium rare") unless they have an upcharge.
- Put taxes in taxDollars, tips/gratuity in tipDollars, service fees/surcharges in feeDollars, discounts/coupons as a positive number in discountDollars, and the printed grand total in totalDollars.
- Never double-count per-item discounts: either set each item's totalPriceDollars to its pre-discount price and put the total discount in discountDollars, OR set each item's totalPriceDollars to its net post-discount price and do not also include that item's discount in discountDollars, so sum(items) + tax + tip + fee - discount matches totalDollars.
- Return valid JSON matching the schema.`;

function extractErrorStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null || !("status" in err)) {
    return undefined;
  }
  const rawStatus = (err as { status?: unknown }).status;
  return typeof rawStatus === "number" && Number.isFinite(rawStatus)
    ? rawStatus
    : undefined;
}

function sanitizeErrorMessage(message: string, apiKey: string): string {
  let sanitized = message;
  if (apiKey) {
    sanitized = sanitized.split(apiKey).join("[REDACTED]");
  }
  sanitized = sanitized.replace(/([?&](?:api_)?key=)[^&\s"'`]+/gi, "$1[REDACTED]");
  sanitized = sanitized.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED]");
  return sanitized;
}

export async function POST(request: Request) {
  try {
    // Require any authenticated session (including anonymous guests) to protect API quota
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    if (!claimsData?.claims?.sub) {
      return NextResponse.json(
        { error: "Please start a session before scanning a receipt." },
        { status: 401 },
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Receipt scanner isn't configured yet (missing GEMINI_API_KEY). You can still add items manually.",
          code: "MISSING_API_KEY",
        },
        { status: 503 },
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid multipart form data. Please attach a receipt image." },
        { status: 400 },
      );
    }

    const file = formData.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a receipt image." },
        { status: 400 },
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        {
          error: "Attached receipt image is empty.",
          code: "EMPTY_IMAGE",
        },
        { status: 400 },
      );
    }

    if (file.size > RECEIPT_MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error: "Image must be under 4 MB.",
          code: "PAYLOAD_TOO_LARGE",
        },
        { status: 413 },
      );
    }

    const mimeType = inferReceiptMimeType(file.type, file.name);
    if (!mimeType || !isAllowedReceiptMimeType(mimeType)) {
      return NextResponse.json(
        {
          error: mimeType
            ? `Unsupported image type: ${mimeType.slice(0, 64)}`
            : "Unsupported or unknown image type.",
        },
        { status: 400 },
      );
    }

    const geminiMimeType = mimeType === "image/jpg" ? "image/jpeg" : mimeType;
    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");

    const model = process.env.GEMINI_OCR_MODEL?.trim() || DEFAULT_GEMINI_OCR_MODEL;
    let rawText: string | undefined;

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { text: RECEIPT_PROMPT },
              {
                inlineData: {
                  mimeType: geminiMimeType,
                  data: base64,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: RECEIPT_RESPONSE_JSON_SCHEMA,
          ...(model.includes("2.5")
            ? { thinkingConfig: { thinkingBudget: 0 } }
            : {}),
        },
      });
      rawText = response.text;
    } catch (err: unknown) {
      const status = extractErrorStatus(err);
      const message = err instanceof Error ? err.message : "Failed to call Gemini OCR";
      const lowerMessage = message.toLowerCase();

      console.error("Receipt Gemini request failed:", {
        status,
        message: sanitizeErrorMessage(message, apiKey).slice(0, 300),
      });

      const isRateLimit =
        status === 429 ||
        message.includes("429") ||
        lowerMessage.includes("quota") ||
        lowerMessage.includes("resource_exhausted");

      if (isRateLimit) {
        return NextResponse.json(
          {
            error:
              "Gemini free-tier rate limit reached right now. Wait a moment or enter items manually.",
            code: "RATE_LIMITED",
          },
          { status: 429 },
        );
      }

      const isModelUnavailable =
        status === 404 ||
        (lowerMessage.includes("model") &&
          (lowerMessage.includes("not_found") ||
            lowerMessage.includes("is not found") ||
            lowerMessage.includes("is no longer available")));

      if (isModelUnavailable) {
        return NextResponse.json(
          {
            error:
              "Configured Gemini OCR model is unavailable. Check GEMINI_OCR_MODEL or enter items manually.",
            code: "MODEL_UNAVAILABLE",
          },
          { status: 503 },
        );
      }

      const isInvalidApiKey =
        status === 401 ||
        status === 403 ||
        lowerMessage.includes("api_key_invalid") ||
        lowerMessage.includes("api key not valid") ||
        lowerMessage.includes("permission_denied");

      if (isInvalidApiKey) {
        return NextResponse.json(
          {
            error:
              "Gemini API key is invalid or unauthorized. Check GEMINI_API_KEY or enter items manually.",
            code: "INVALID_API_KEY",
          },
          { status: 503 },
        );
      }

      return NextResponse.json(
        {
          error: "Could not parse this receipt image. You can retry or enter items manually.",
        },
        { status: 422 },
      );
    }

    if (!rawText) {
      return NextResponse.json(
        { error: "Could not read text from this receipt. Try a clearer photo or enter manually." },
        { status: 422 },
      );
    }

    try {
      const parsedJson = JSON.parse(rawText) as unknown;
      const normalized = normalizeParsedReceipt(parsedJson);
      return NextResponse.json({ receipt: normalized });
    } catch (err: unknown) {
      console.error("Receipt OCR response parse failed:", {
        stage: "parse",
        errorName: err instanceof Error ? err.name : "UnknownError",
      });

      return NextResponse.json(
        {
          error: "Could not parse this receipt image. You can retry or enter items manually.",
        },
        { status: 422 },
      );
    }
  } catch (err: unknown) {
    console.error("Unexpected receipt scan error:", {
      errorName: err instanceof Error ? err.name : "UnknownError",
    });

    return NextResponse.json(
      {
        error: "Unexpected error while scanning receipt. Please retry or enter items manually.",
      },
      { status: 500 },
    );
  }
}

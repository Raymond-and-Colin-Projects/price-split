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

const RECEIPT_PROMPT = `Extract all line items and charges from this restaurant or retail receipt image.
Rules:
- Return clean, human-readable item names (expand obvious truncation only if unambiguous).
- If a line shows a quantity (e.g. "2 Margaritas 24.00"), set quantity=2 and totalPriceDollars=24.00 (the total price for that line, NOT unit price).
- Exclude $0 modifiers (like "no ice" or "medium rare") unless they have an upcharge.
- Put taxes in taxDollars, tips/gratuity in tipDollars, service fees/surcharges in feeDollars, discounts/coupons as a positive number in discountDollars, and the printed grand total in totalDollars.
- Return valid JSON matching the schema.`;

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

    const model = process.env.GEMINI_OCR_MODEL?.trim() || "gemini-2.5-flash";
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

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Could not read text from this receipt. Try a clearer photo or enter manually." },
        { status: 422 },
      );
    }

    const parsedJson = JSON.parse(rawText) as unknown;
    const normalized = normalizeParsedReceipt(parsedJson);

    return NextResponse.json({ receipt: normalized });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to parse receipt";
    const isRateLimit =
      message.includes("429") ||
      message.toLowerCase().includes("quota") ||
      message.toLowerCase().includes("resource_exhausted");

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

    return NextResponse.json(
      {
        error: "Could not parse this receipt image. You can retry or enter items manually.",
      },
      { status: 422 },
    );
  }
}

import { z } from "zod";

export const RawReceiptItemSchema = z.object({
  name: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(99).optional().default(1),
  totalPriceDollars: z.number(),
});

export const RawReceiptSchema = z.object({
  merchant: z.string().trim().optional().default("Restaurant Split"),
  items: z.array(RawReceiptItemSchema).default([]),
  subtotalDollars: z.number().nullable().optional().default(null),
  taxDollars: z.number().nullable().optional().default(0),
  tipDollars: z.number().nullable().optional().default(0),
  feeDollars: z.number().nullable().optional().default(0),
  discountDollars: z.number().nullable().optional().default(0),
  totalDollars: z.number().nullable().optional().default(null),
});

export interface NormalizedReceiptItem {
  name: string;
  quantity: number;
  total_price_cents: number;
}

export interface NormalizedReceipt {
  merchant: string;
  items: NormalizedReceiptItem[];
  subtotal_cents: number;
  tax_cents: number;
  tip_cents: number;
  fee_cents: number;
  discount_cents: number;
  receipt_total_cents: number | null;
  computed_total_cents: number;
  discrepancy_cents: number | null;
}

function toSafeCents(dollars: number | null | undefined): number {
  if (typeof dollars !== "number" || !Number.isFinite(dollars)) return 0;
  return Math.max(0, Math.round(Math.abs(dollars) * 100));
}

/**
 * Validates and normalizes LLM/OCR receipt JSON into safe integer cents.
 * Negative line items (e.g. "-$5.00 Happy Hour Discount") are folded into discount_cents.
 */
export function normalizeParsedReceipt(raw: unknown): NormalizedReceipt {
  const parsed = RawReceiptSchema.parse(raw);

  const items: NormalizedReceiptItem[] = [];
  let extraDiscountCents = 0;

  for (const item of parsed.items) {
    if (!Number.isFinite(item.totalPriceDollars)) continue;
    const rawCents = Math.round(item.totalPriceDollars * 100);
    if (rawCents < 0) {
      extraDiscountCents += Math.abs(rawCents);
      continue;
    }
    if (rawCents === 0) {
      // Skip $0 modifiers/notes like "No Onions"
      continue;
    }
    items.push({
      name: item.name.slice(0, 140),
      quantity: Math.max(1, Math.min(99, Math.round(item.quantity || 1))),
      total_price_cents: rawCents,
    });
  }

  const itemsSumCents = items.reduce((sum, i) => sum + i.total_price_cents, 0);
  const subtotal_cents =
    itemsSumCents > 0 ? itemsSumCents : toSafeCents(parsed.subtotalDollars);
  const tax_cents = toSafeCents(parsed.taxDollars);
  const tip_cents = toSafeCents(parsed.tipDollars);
  const fee_cents = toSafeCents(parsed.feeDollars);
  const discount_cents = toSafeCents(parsed.discountDollars) + extraDiscountCents;

  const computed_total_cents = Math.max(
    0,
    subtotal_cents + tax_cents + tip_cents + fee_cents - discount_cents,
  );

  const receipt_total_cents =
    typeof parsed.totalDollars === "number" &&
    Number.isFinite(parsed.totalDollars) &&
    parsed.totalDollars > 0
      ? Math.round(parsed.totalDollars * 100)
      : null;

  const discrepancy_cents =
    receipt_total_cents !== null
      ? computed_total_cents - receipt_total_cents
      : null;

  return {
    merchant: (parsed.merchant || "Restaurant Split").slice(0, 120),
    items,
    subtotal_cents,
    tax_cents,
    tip_cents,
    fee_cents,
    discount_cents,
    receipt_total_cents,
    computed_total_cents,
    discrepancy_cents,
  };
}

export const RECEIPT_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    merchant: {
      type: "string",
      description: "Restaurant or store name printed on the receipt",
    },
    items: {
      type: "array",
      description:
        "Purchased line items (do not include subtotal, tax, tip, fees, or grand total here). For quantity > 1, set totalPriceDollars to the extended line total shown on the right.",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "integer" },
          totalPriceDollars: { type: "number" },
        },
        required: ["name", "quantity", "totalPriceDollars"],
      },
    },
    subtotalDollars: { type: ["number", "null"] },
    taxDollars: { type: ["number", "null"] },
    tipDollars: { type: ["number", "null"] },
    feeDollars: {
      type: ["number", "null"],
      description: "Service charges, kitchen fees, or automatic surcharges if separate from tip",
    },
    discountDollars: {
      type: ["number", "null"],
      description: "Positive dollar amount of any coupons, comps, or discounts",
    },
    totalDollars: {
      type: ["number", "null"],
      description: "Printed grand total on the receipt",
    },
  },
  required: ["merchant", "items"],
} as const;

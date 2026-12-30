import { describe, expect, it } from "vitest";
import { normalizeParsedReceipt } from "../../lib/receipt-parser";

describe("normalizeParsedReceipt", () => {
  it("converts valid receipt JSON to exact integer cents with 0 discrepancy", () => {
    const res = normalizeParsedReceipt({
      merchant: "Sushi Den",
      items: [
        { name: "Spicy Tuna Roll", quantity: 2, totalPriceDollars: 24.0 },
        { name: "Ramen", quantity: 1, totalPriceDollars: 17.5 },
        { name: "No Scallions", quantity: 1, totalPriceDollars: 0 },
      ],
      subtotalDollars: 41.5,
      taxDollars: 3.63,
      tipDollars: 8.3,
      feeDollars: 0,
      discountDollars: 0,
      totalDollars: 53.43,
    });

    expect(res.merchant).toBe("Sushi Den");
    expect(res.items).toHaveLength(2);
    expect(res.subtotal_cents).toBe(4150);
    expect(res.tax_cents).toBe(363);
    expect(res.tip_cents).toBe(830);
    expect(res.computed_total_cents).toBe(5343);
    expect(res.discrepancy_cents).toBe(0);
  });

  it("folds negative discount line items into discount_cents and flags discrepancies", () => {
    const res = normalizeParsedReceipt({
      merchant: "Taco Joint",
      items: [
        { name: "3x Margarita", quantity: 3, totalPriceDollars: 36 },
        { name: "Happy Hour Promo", quantity: 1, totalPriceDollars: -6 },
      ],
      taxDollars: 2.5,
      totalDollars: 35.0,
    });

    expect(res.items).toHaveLength(1);
    expect(res.subtotal_cents).toBe(3600);
    expect(res.discount_cents).toBe(600);
    expect(res.computed_total_cents).toBe(3250);
    expect(res.receipt_total_cents).toBe(3500);
    expect(res.discrepancy_cents).toBe(-250);
  });
});

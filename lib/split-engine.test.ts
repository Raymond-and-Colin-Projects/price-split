import { describe, expect, it } from "vitest";
import {
  allocateProportional,
  computeSplit,
  type SplitClaimInput,
  type SplitItemInput,
  type SplitParticipantInput,
  type SplitSessionInput,
} from "./split-engine";

function makeParticipant(
  id: string,
  name: string,
  joinedAt: string,
  overrides: Partial<SplitParticipantInput> = {},
): SplitParticipantInput {
  return {
    id,
    profile_id: id,
    display_name: name,
    avatar_color: "#10b981",
    role: "member",
    paid_cents: 0,
    is_included_equal: true,
    custom_amount_cents: 0,
    custom_share_bps: 0,
    is_ready: false,
    joined_at: joinedAt,
    ...overrides,
  };
}

describe("allocateProportional (Hamilton's Largest Remainder)", () => {
  it("splits $10.00 across 3 people to exact cents (334, 333, 333)", () => {
    const res = allocateProportional(1000, ["a", "b", "c"], [1, 1, 1]);
    expect(res.get("a")).toBe(334);
    expect(res.get("b")).toBe(333);
    expect(res.get("c")).toBe(333);
    expect((res.get("a") ?? 0) + (res.get("b") ?? 0) + (res.get("c") ?? 0)).toBe(1000);
  });

  it("allocates weighted 2:1 shares cleanly on 3x Margarita ($36.00)", () => {
    const res = allocateProportional(3600, ["alice", "bob"], [2, 1]);
    expect(res.get("alice")).toBe(2400);
    expect(res.get("bob")).toBe(1200);
  });

  it("preserves exact total across 100 randomized bills and weights", () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const n = 2 + (seed % 7);
      const amount = (seed * 997) % 50000;
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const weights = ids.map((_, i) => ((seed * (i + 3)) % 19) + 1);
      const res = allocateProportional(amount, ids, weights);
      const sum = Array.from(res.values()).reduce((a, b) => a + b, 0);
      expect(sum).toBe(amount);
    }
  });
});

describe("computeSplit", () => {
  it("computes itemized shared plates + proportional tax & tip to the exact penny", () => {
    const participants = [
      makeParticipant("p1", "Raymond", "2026-12-12T19:00:00Z", { role: "host", paid_cents: 6695 }),
      makeParticipant("p2", "Maya", "2026-12-12T19:00:10Z"),
      makeParticipant("p3", "Sam", "2026-12-12T19:00:20Z", { profile_id: null, role: "placeholder" }),
    ];

    const items: SplitItemInput[] = [
      { id: "i1", name: "Ramen", quantity: 1, total_price_cents: 1800, sort_order: 0 },
      { id: "i2", name: "Katsu Curry", quantity: 1, total_price_cents: 2200, sort_order: 1 },
      { id: "i3", name: "Shared Gyoza", quantity: 1, total_price_cents: 1200, sort_order: 2 },
    ];

    const claims: SplitClaimInput[] = [
      { item_id: "i1", participant_id: "p1", shares: 1 },
      { item_id: "i2", participant_id: "p2", shares: 1 },
      { item_id: "i3", participant_id: "p1", shares: 1 },
      { item_id: "i3", participant_id: "p2", shares: 1 },
      { item_id: "i3", participant_id: "p3", shares: 1 },
    ];

    const session: SplitSessionInput = {
      split_mode: "itemized",
      custom_mode: "amount",
      subtotal_cents: 5200,
      tax_cents: 455,
      tip_cents: 1040,
      tip_split_mode: "proportional",
      fee_cents: 0,
      discount_cents: 0,
      receipt_total_cents: 6695,
    };

    const result = computeSplit(session, participants, items, claims);
    expect(result.billTotalCents).toBe(6695);
    expect(result.discrepancyCents).toBe(0);
    expect(result.unclaimedItemIds).toHaveLength(0);

    // Subtotals: p1 = 1800+400=2200, p2 = 2200+400=2600, p3 = 400
    expect(result.breakdowns.p1.baseSubtotalCents).toBe(2200);
    expect(result.breakdowns.p2.baseSubtotalCents).toBe(2600);
    expect(result.breakdowns.p3.baseSubtotalCents).toBe(400);

    const sumOwed = result.orderedBreakdowns.reduce((s, b) => s + b.totalOwedCents, 0);
    expect(sumOwed).toBe(6695);

    // Host paid everything -> p2 and p3 owe p1
    expect(result.transfers).toHaveLength(2);
    const totalTransfers = result.transfers.reduce((s, t) => s + t.amountCents, 0);
    expect(totalTransfers).toBe(result.breakdowns.p2.totalOwedCents + result.breakdowns.p3.totalOwedCents);
  });

  it("supports equal tip split mode vs proportional tax", () => {
    const participants = [
      makeParticipant("p1", "Alice", "2026-12-12T19:00:00Z", { role: "host" }),
      makeParticipant("p2", "Bob", "2026-12-12T19:00:01Z"),
    ];
    const items: SplitItemInput[] = [
      { id: "i1", name: "Steak", quantity: 1, total_price_cents: 4000, sort_order: 0 },
      { id: "i2", name: "Salad", quantity: 1, total_price_cents: 1000, sort_order: 1 },
    ];
    const claims: SplitClaimInput[] = [
      { item_id: "i1", participant_id: "p1", shares: 1 },
      { item_id: "i2", participant_id: "p2", shares: 1 },
    ];
    const session: SplitSessionInput = {
      split_mode: "itemized",
      custom_mode: "amount",
      subtotal_cents: 5000,
      tax_cents: 500,
      tip_cents: 1000,
      tip_split_mode: "equal",
      fee_cents: 0,
      discount_cents: 0,
      receipt_total_cents: null,
    };

    const result = computeSplit(session, participants, items, claims);
    expect(result.breakdowns.p1.taxCents).toBe(400);
    expect(result.breakdowns.p2.taxCents).toBe(100);
    expect(result.breakdowns.p1.tipCents).toBe(500);
    expect(result.breakdowns.p2.tipCents).toBe(500);
  });

  it("solves multi-payer sessions with minimal transfers", () => {
    const participants = [
      makeParticipant("p1", "Alex", "2026-12-12T19:00:00Z", { role: "host", paid_cents: 8000 }),
      makeParticipant("p2", "Bea", "2026-12-12T19:00:01Z", { paid_cents: 4000 }),
      makeParticipant("p3", "Cal", "2026-12-12T19:00:02Z", { paid_cents: 0 }),
      makeParticipant("p4", "Dee", "2026-12-12T19:00:03Z", { paid_cents: 0 }),
    ];

    const session: SplitSessionInput = {
      split_mode: "equal",
      custom_mode: "amount",
      subtotal_cents: 12000,
      tax_cents: 0,
      tip_cents: 0,
      tip_split_mode: "proportional",
      fee_cents: 0,
      discount_cents: 0,
      receipt_total_cents: 12000,
    };

    const result = computeSplit(session, participants, [], []);
    // Each owes $30 -> Alex +50, Bea +10, Cal -30, Dee -30
    expect(result.paidDiscrepancyCents).toBe(0);
    expect(result.transfers).toEqual([
      { debtorParticipantId: "p3", creditorParticipantId: "p1", amountCents: 3000 },
      { debtorParticipantId: "p4", creditorParticipantId: "p1", amountCents: 2000 },
      { debtorParticipantId: "p4", creditorParticipantId: "p2", amountCents: 1000 },
    ]);
  });

  it("tracks unclaimed items and receipt total discrepancies", () => {
    const participants = [makeParticipant("p1", "Host", "2026-12-12T19:00:00Z", { role: "host" })];
    const items: SplitItemInput[] = [
      { id: "i1", name: "Burger", quantity: 1, total_price_cents: 1500, sort_order: 0 },
      { id: "i2", name: "Fries", quantity: 1, total_price_cents: 600, sort_order: 1 },
    ];
    const claims: SplitClaimInput[] = [{ item_id: "i1", participant_id: "p1", shares: 1 }];
    const session: SplitSessionInput = {
      split_mode: "itemized",
      custom_mode: "amount",
      subtotal_cents: 2100,
      tax_cents: 200,
      tip_cents: 0,
      tip_split_mode: "proportional",
      fee_cents: 0,
      discount_cents: 0,
      receipt_total_cents: 2500, // $2.00 discrepancy!
    };

    const result = computeSplit(session, participants, items, claims);
    expect(result.unclaimedItemIds).toEqual(["i2"]);
    expect(result.unclaimedCents).toBe(600);
    expect(result.discrepancyCents).toBe(-200);
  });

  it("handles custom exact amount and percentage modes", () => {
    const participants = [
      makeParticipant("p1", "A", "2026-12-12T19:00:00Z", {
        role: "host",
        custom_amount_cents: 7000,
        custom_share_bps: 6000,
      }),
      makeParticipant("p2", "B", "2026-12-12T19:00:01Z", {
        custom_amount_cents: 3000,
        custom_share_bps: 4000,
      }),
    ];

    const amtRes = computeSplit(
      {
        split_mode: "custom",
        custom_mode: "amount",
        subtotal_cents: 10000,
        tax_cents: 1000,
        tip_cents: 0,
        tip_split_mode: "proportional",
        fee_cents: 0,
        discount_cents: 0,
        receipt_total_cents: null,
      },
      participants,
      [],
      [],
    );
    expect(amtRes.customRemainingCents).toBe(0);
    expect(amtRes.breakdowns.p1.totalOwedCents).toBe(7700);
    expect(amtRes.breakdowns.p2.totalOwedCents).toBe(3300);

    const pctRes = computeSplit(
      {
        split_mode: "custom",
        custom_mode: "percent",
        subtotal_cents: 10000,
        tax_cents: 0,
        tip_cents: 0,
        tip_split_mode: "proportional",
        fee_cents: 0,
        discount_cents: 0,
        receipt_total_cents: null,
      },
      participants,
      [],
      [],
    );
    expect(pctRes.customRemainingBps).toBe(0);
    expect(pctRes.breakdowns.p1.totalOwedCents).toBe(6000);
    expect(pctRes.breakdowns.p2.totalOwedCents).toBe(4000);
  });
});

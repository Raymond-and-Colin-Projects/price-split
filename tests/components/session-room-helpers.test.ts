import { describe, expect, it } from "vitest";
import {
  buildEqualCustomSeedAllocations,
  buildSplitQuantityRows,
  calculateItemsSubtotalCents,
  dedupeClaims,
  groupClaimsByItemId,
  parseCustomPercentToBps,
  removeClaimByOldRow,
  resolveActiveParticipantId,
  shouldSeedCustomDefaults,
  upsertSortedSessionItem,
} from "../../components/session/session-room-helpers";
import type { ItemClaim, SessionItem } from "../../lib/types";

function makeClaim(overrides: Partial<ItemClaim> = {}): ItemClaim {
  return {
    id: "claim-1",
    session_id: "sess-1",
    item_id: "item-1",
    participant_id: "part-1",
    shares: 1,
    created_at: "2026-12-29T18:00:00Z",
    ...overrides,
  };
}

function makeItem(overrides: Partial<SessionItem> = {}): SessionItem {
  return {
    id: "item-1",
    session_id: "sess-1",
    name: "Ramen",
    quantity: 1,
    total_price_cents: 1800,
    sort_order: 0,
    created_by: "user-1",
    created_at: "2026-12-29T18:00:00Z",
    ...overrides,
  };
}

describe("dedupeClaims", () => {
  it("returns an empty array for empty input", () => {
    expect(dedupeClaims([])).toEqual([]);
  });

  it("keeps claims with distinct item_id and participant_id pairs", () => {
    const claims = [
      makeClaim({ id: "c1", item_id: "i1", participant_id: "p1" }),
      makeClaim({ id: "c2", item_id: "i1", participant_id: "p2" }),
      makeClaim({ id: "c3", item_id: "i2", participant_id: "p1" }),
    ];

    expect(dedupeClaims(claims)).toEqual(claims);
  });

  it("keeps the last entry for duplicate (item_id, participant_id) keys while preserving first-seen key order", () => {
    const optimistic = makeClaim({
      id: "temp-1",
      item_id: "i1",
      participant_id: "p1",
      shares: 1,
    });
    const other = makeClaim({
      id: "c2",
      item_id: "i2",
      participant_id: "p2",
      shares: 1,
    });
    const persisted = makeClaim({
      id: "real-1",
      item_id: "i1",
      participant_id: "p1",
      shares: 2,
    });

    const result = dedupeClaims([optimistic, other, persisted]);
    expect(result).toEqual([persisted, other]);
  });

  it("collapses multiple consecutive updates for the same key to the final record", () => {
    const first = makeClaim({ id: "temp-1", shares: 1 });
    const second = makeClaim({ id: "real-1", shares: 2 });
    const third = makeClaim({ id: "real-1", shares: 3 });

    expect(dedupeClaims([first, second, third])).toEqual([third]);
  });
});

describe("removeClaimByOldRow", () => {
  it("removes a claim matching oldRow.id", () => {
    const c1 = makeClaim({ id: "c1", item_id: "i1", participant_id: "p1" });
    const c2 = makeClaim({ id: "c2", item_id: "i1", participant_id: "p2" });
    const original = [c1, c2];

    const result = removeClaimByOldRow(original, { id: "c1" });
    expect(result).toEqual([c2]);
    expect(original).toHaveLength(2);
  });

  it("removes a claim matching composite (item_id, participant_id) when id is absent", () => {
    const c1 = makeClaim({ id: "temp-1", item_id: "i1", participant_id: "p1" });
    const c2 = makeClaim({ id: "c2", item_id: "i1", participant_id: "p2" });
    const c3 = makeClaim({ id: "c3", item_id: "i2", participant_id: "p1" });

    const result = removeClaimByOldRow([c1, c2, c3], {
      item_id: "i1",
      participant_id: "p1",
    });
    expect(result).toEqual([c2, c3]);
  });

  it("removes both id-matched and composite-matched entries when both match distinct rows", () => {
    const byId = makeClaim({ id: "c1", item_id: "i9", participant_id: "p9" });
    const byComposite = makeClaim({ id: "temp-1", item_id: "i1", participant_id: "p1" });
    const unrelated = makeClaim({ id: "c2", item_id: "i2", participant_id: "p2" });

    const result = removeClaimByOldRow([byId, byComposite, unrelated], {
      id: "c1",
      item_id: "i1",
      participant_id: "p1",
    });
    expect(result).toEqual([unrelated]);
  });

  it("preserves all claims for empty or incomplete partial oldRow payloads", () => {
    const claims = [
      makeClaim({ id: "c1", item_id: "i1", participant_id: "p1" }),
      makeClaim({ id: "c2", item_id: "i2", participant_id: "p2" }),
    ];

    expect(removeClaimByOldRow(claims, {})).toEqual(claims);
    expect(removeClaimByOldRow(claims, { item_id: "i1" })).toEqual(claims);
    expect(removeClaimByOldRow(claims, { participant_id: "p1" })).toEqual(claims);
    expect(removeClaimByOldRow(claims, { id: "missing" })).toEqual(claims);
  });
});

describe("upsertSortedSessionItem", () => {
  it("returns the original array reference when added.id already exists", () => {
    const existing = [
      makeItem({ id: "i1", sort_order: 0 }),
      makeItem({ id: "i2", sort_order: 1 }),
    ];
    const duplicate = makeItem({ id: "i1", name: "Edited Name", sort_order: 5 });

    const result = upsertSortedSessionItem(existing, duplicate);
    expect(result).toBe(existing);
  });

  it("inserts into an empty array", () => {
    const added = makeItem({ id: "i1", sort_order: 0 });
    expect(upsertSortedSessionItem([], added)).toEqual([added]);
  });

  it("inserts and sorts ascending by sort_order without mutating input", () => {
    const i1 = makeItem({ id: "i1", sort_order: 0 });
    const i3 = makeItem({ id: "i3", sort_order: 5 });
    const initial = [i3, i1];
    const i2 = makeItem({ id: "i2", sort_order: 2 });
    const i0 = makeItem({ id: "i0", sort_order: -1 });

    const afterMid = upsertSortedSessionItem(initial, i2);
    expect(afterMid.map((i) => i.id)).toEqual(["i1", "i2", "i3"]);
    expect(initial.map((i) => i.id)).toEqual(["i3", "i1"]);

    const afterNeg = upsertSortedSessionItem(afterMid, i0);
    expect(afterNeg.map((i) => i.id)).toEqual(["i0", "i1", "i2", "i3"]);
  });

  it("breaks ties on equal sort_order using created_at ascending", () => {
    const later = makeItem({
      id: "i-later",
      sort_order: 1,
      created_at: "2026-12-29T18:05:00Z",
    });
    const earliest = makeItem({
      id: "i-earliest",
      sort_order: 1,
      created_at: "2026-12-29T18:00:00Z",
    });
    const middle = makeItem({
      id: "i-middle",
      sort_order: 1,
      created_at: "2026-12-29T18:02:30Z",
    });

    const step1 = upsertSortedSessionItem([later], earliest);
    const step2 = upsertSortedSessionItem(step1, middle);
    expect(step2.map((i) => i.id)).toEqual(["i-earliest", "i-middle", "i-later"]);
  });
});

describe("groupClaimsByItemId", () => {
  it("returns an empty Map for an empty claim list", () => {
    const grouped = groupClaimsByItemId([]);
    expect(grouped.size).toBe(0);
  });

  it("groups claims by item_id while preserving insertion order per item", () => {
    const c1 = makeClaim({ id: "c1", item_id: "i1", participant_id: "p1" });
    const c2 = makeClaim({ id: "c2", item_id: "i2", participant_id: "p1" });
    const c3 = makeClaim({ id: "c3", item_id: "i1", participant_id: "p2" });
    const c4 = makeClaim({ id: "c4", item_id: "i1", participant_id: "p3" });

    const grouped = groupClaimsByItemId([c1, c2, c3, c4]);
    expect(grouped.size).toBe(2);
    expect(grouped.get("i1")).toEqual([c1, c3, c4]);
    expect(grouped.get("i2")).toEqual([c2]);
    expect(grouped.get("i3")).toBeUndefined();
  });
});

describe("resolveActiveParticipantId", () => {
  const participants = [{ id: "p1" }, { id: "p2" }];

  it("returns activeParticipantId when present in participants", () => {
    expect(resolveActiveParticipantId("p2", participants, "p1")).toBe("p2");
  });

  it("falls back to myParticipantId when activeParticipantId is null, empty, or removed", () => {
    expect(resolveActiveParticipantId(null, participants, "p1")).toBe("p1");
    expect(resolveActiveParticipantId("", participants, "p1")).toBe("p1");
    expect(resolveActiveParticipantId("removed-placeholder", participants, "p1")).toBe("p1");
    expect(resolveActiveParticipantId("p2", [], "p1")).toBe("p1");
  });

  it("returns null when activeParticipantId is invalid and myParticipantId is null", () => {
    expect(resolveActiveParticipantId(null, participants, null)).toBeNull();
    expect(resolveActiveParticipantId("missing", participants, null)).toBeNull();
  });
});

describe("calculateItemsSubtotalCents", () => {
  it("returns 0 for an empty item list", () => {
    expect(calculateItemsSubtotalCents([])).toBe(0);
  });

  it("sums item total_price_cents including zero and large cent values", () => {
    expect(
      calculateItemsSubtotalCents([
        { total_price_cents: 0 },
        { total_price_cents: 1850 },
        { total_price_cents: 2499 },
        { total_price_cents: 500000 },
      ]),
    ).toBe(504349);
  });
});

describe("buildSplitQuantityRows", () => {
  it("returns an empty array when quantity is 1, 0, or negative", () => {
    for (const quantity of [1, 0, -1, -5]) {
      const item = makeItem({ quantity, total_price_cents: 1200 });
      expect(buildSplitQuantityRows(item, "sess-1", "user-1")).toEqual([]);
    }
  });

  it("splits exact multiples evenly with incremented sort_order and numbered labels", () => {
    const item = makeItem({
      name: "Margarita",
      quantity: 3,
      total_price_cents: 3600,
      sort_order: 4,
    });

    expect(buildSplitQuantityRows(item, "sess-9", "host-1")).toEqual([
      {
        session_id: "sess-9",
        name: "Margarita #1",
        quantity: 1,
        total_price_cents: 1200,
        sort_order: 4,
        created_by: "host-1",
      },
      {
        session_id: "sess-9",
        name: "Margarita #2",
        quantity: 1,
        total_price_cents: 1200,
        sort_order: 5,
        created_by: "host-1",
      },
      {
        session_id: "sess-9",
        name: "Margarita #3",
        quantity: 1,
        total_price_cents: 1200,
        sort_order: 6,
        created_by: "host-1",
      },
    ]);
  });

  it("distributes penny remainders +1 across the first rem rows", () => {
    const split1000 = buildSplitQuantityRows(
      makeItem({ name: "Taco", quantity: 3, total_price_cents: 1000 }),
      "s1",
      "u1",
    );
    expect(split1000.map((r) => r.total_price_cents)).toEqual([334, 333, 333]);

    const split1001 = buildSplitQuantityRows(
      makeItem({ name: "Taco", quantity: 3, total_price_cents: 1001 }),
      "s1",
      "u1",
    );
    expect(split1001.map((r) => r.total_price_cents)).toEqual([334, 334, 333]);

    const splitOneCent = buildSplitQuantityRows(
      makeItem({ name: "Tiny", quantity: 3, total_price_cents: 1 }),
      "s1",
      "u1",
    );
    expect(splitOneCent.map((r) => r.total_price_cents)).toEqual([1, 0, 0]);

    const splitZero = buildSplitQuantityRows(
      makeItem({ name: "Free", quantity: 3, total_price_cents: 0 }),
      "s1",
      "u1",
    );
    expect(splitZero.map((r) => r.total_price_cents)).toEqual([0, 0, 0]);
  });

  it("preserves exact total cents and max-min <= 1 across varied quantities and totals", () => {
    for (let quantity = 2; quantity <= 12; quantity += 1) {
      for (const total of [0, 1, 7, 100, 999, 10000, 1234567]) {
        const rows = buildSplitQuantityRows(
          makeItem({ name: "Drink", quantity, total_price_cents: total }),
          "s1",
          "u1",
        );
        expect(rows).toHaveLength(quantity);
        const cents = rows.map((r) => r.total_price_cents);
        const sum = cents.reduce((a, b) => a + b, 0);
        expect(sum).toBe(total);
        expect(Math.max(...cents) - Math.min(...cents)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("shouldSeedCustomDefaults", () => {
  it("returns false for empty participants", () => {
    expect(shouldSeedCustomDefaults([])).toBe(false);
  });

  it("returns true only when every participant has zero amount and zero bps", () => {
    expect(
      shouldSeedCustomDefaults([
        { custom_amount_cents: 0, custom_share_bps: 0 },
        { custom_amount_cents: 0, custom_share_bps: 0 },
      ]),
    ).toBe(true);
  });

  it("returns false when any participant has a non-zero custom_amount_cents or custom_share_bps", () => {
    expect(
      shouldSeedCustomDefaults([
        { custom_amount_cents: 0, custom_share_bps: 0 },
        { custom_amount_cents: 500, custom_share_bps: 0 },
      ]),
    ).toBe(false);

    expect(
      shouldSeedCustomDefaults([
        { custom_amount_cents: 0, custom_share_bps: 2500 },
        { custom_amount_cents: 0, custom_share_bps: 0 },
      ]),
    ).toBe(false);

    expect(
      shouldSeedCustomDefaults([
        { custom_amount_cents: 1000, custom_share_bps: 10000 },
      ]),
    ).toBe(false);
  });
});

describe("buildEqualCustomSeedAllocations", () => {
  it("returns an empty array when participants is empty", () => {
    expect(buildEqualCustomSeedAllocations(5000, [])).toEqual([]);
  });

  it("allocates full subtotal and 10000 bps to a single participant", () => {
    expect(buildEqualCustomSeedAllocations(4250, [{ id: "p1" }])).toEqual([
      { id: "p1", custom_amount_cents: 4250, custom_share_bps: 10000 },
    ]);
  });

  it("distributes amount and bps remainders +1 to the first rem participants", () => {
    const res = buildEqualCustomSeedAllocations(1000, [
      { id: "p1" },
      { id: "p2" },
      { id: "p3" },
    ]);

    expect(res).toEqual([
      { id: "p1", custom_amount_cents: 334, custom_share_bps: 3334 },
      { id: "p2", custom_amount_cents: 333, custom_share_bps: 3333 },
      { id: "p3", custom_amount_cents: 333, custom_share_bps: 3333 },
    ]);
  });

  it("handles 0 subtotal cents while still distributing 10000 bps evenly", () => {
    const res = buildEqualCustomSeedAllocations(0, [
      { id: "p1" },
      { id: "p2" },
      { id: "p3" },
    ]);

    expect(res.map((r) => r.custom_amount_cents)).toEqual([0, 0, 0]);
    expect(res.map((r) => r.custom_share_bps)).toEqual([3334, 3333, 3333]);
  });

  it("preserves exact subtotal and 10000 bps sum invariants across 1..15 participants", () => {
    for (let n = 1; n <= 15; n += 1) {
      const participants = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}` }));
      for (const subtotal of [0, 1, 99, 1000, 9999, 543210]) {
        const res = buildEqualCustomSeedAllocations(subtotal, participants);
        expect(res).toHaveLength(n);

        const amounts = res.map((r) => r.custom_amount_cents);
        const bps = res.map((r) => r.custom_share_bps);

        expect(amounts.reduce((a, b) => a + b, 0)).toBe(subtotal);
        expect(bps.reduce((a, b) => a + b, 0)).toBe(10000);
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
        expect(Math.max(...bps) - Math.min(...bps)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("parseCustomPercentToBps", () => {
  it("converts valid integer and fractional percentage strings to rounded basis points", () => {
    expect(parseCustomPercentToBps("0")).toBe(0);
    expect(parseCustomPercentToBps("25")).toBe(2500);
    expect(parseCustomPercentToBps("100")).toBe(10000);
    expect(parseCustomPercentToBps("12.5")).toBe(1250);
    expect(parseCustomPercentToBps("33.33")).toBe(3333);
    expect(parseCustomPercentToBps("33.334")).toBe(3333);
    expect(parseCustomPercentToBps("33.335")).toBe(3334);
    expect(parseCustomPercentToBps("0.01")).toBe(1);
    expect(parseCustomPercentToBps("0.004")).toBe(0);
    expect(parseCustomPercentToBps("0.005")).toBe(1);
    expect(parseCustomPercentToBps("  12.5%  ")).toBe(1250);
  });

  it("clamps negative and invalid inputs to 0", () => {
    expect(parseCustomPercentToBps("")).toBe(0);
    expect(parseCustomPercentToBps("   ")).toBe(0);
    expect(parseCustomPercentToBps("abc")).toBe(0);
    expect(parseCustomPercentToBps("NaN")).toBe(0);
    expect(parseCustomPercentToBps("-0")).toBe(0);
    expect(parseCustomPercentToBps("-1")).toBe(0);
    expect(parseCustomPercentToBps("-50.75")).toBe(0);
    expect(parseCustomPercentToBps("-Infinity")).toBe(0);
  });

  it("clamps overflow inputs above 100 to 10000 bps", () => {
    expect(parseCustomPercentToBps("100.01")).toBe(10000);
    expect(parseCustomPercentToBps("150")).toBe(10000);
    expect(parseCustomPercentToBps("99999")).toBe(10000);
    expect(parseCustomPercentToBps("Infinity")).toBe(10000);
  });
});

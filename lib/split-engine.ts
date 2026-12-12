export type SplitMode = "itemized" | "equal" | "custom";
export type CustomMode = "amount" | "percent";
export type TipSplitMode = "proportional" | "equal";

export interface SplitParticipantInput {
  id: string;
  profile_id: string | null;
  display_name: string;
  avatar_color: string;
  role: "host" | "member" | "placeholder";
  paid_cents: number;
  is_included_equal: boolean;
  custom_amount_cents: number;
  custom_share_bps: number;
  is_ready: boolean;
  joined_at: string;
}

export interface SplitItemInput {
  id: string;
  name: string;
  quantity: number;
  total_price_cents: number;
  sort_order: number;
}

export interface SplitClaimInput {
  item_id: string;
  participant_id: string;
  shares: number;
}

export interface SplitSessionInput {
  split_mode: SplitMode;
  custom_mode: CustomMode;
  subtotal_cents: number;
  tax_cents: number;
  tip_cents: number;
  tip_split_mode: TipSplitMode;
  fee_cents: number;
  discount_cents: number;
  receipt_total_cents: number | null;
}

export interface ClaimedItemDetail {
  itemId: string;
  name: string;
  itemTotalCents: number;
  participantShares: number;
  totalShares: number;
  allocatedCents: number;
}

export interface ParticipantBreakdown {
  participantId: string;
  displayName: string;
  baseSubtotalCents: number;
  taxCents: number;
  feeCents: number;
  tipCents: number;
  discountCents: number;
  totalOwedCents: number;
  paidCents: number;
  netCents: number; // paid - owed (positive = owed money back, negative = owes money)
  claimedItems: ClaimedItemDetail[];
}

export interface TransferObligation {
  debtorParticipantId: string;
  creditorParticipantId: string;
  amountCents: number;
}

export interface SplitComputation {
  effectiveSubtotalCents: number;
  taxCents: number;
  feeCents: number;
  tipCents: number;
  discountCents: number;
  billTotalCents: number;
  discrepancyCents: number | null; // billTotal - receiptTotal (null if no receipt total)
  unclaimedItemIds: string[];
  unclaimedCents: number;
  customRemainingCents: number;
  customRemainingBps: number;
  totalPaidCents: number;
  paidDiscrepancyCents: number;
  breakdowns: Record<string, ParticipantBreakdown>;
  orderedBreakdowns: ParticipantBreakdown[];
  transfers: TransferObligation[];
}

/**
 * Deterministic Hamilton's Largest Remainder Method allocator.
 * Guarantees sum(allocated) === amountCents for any non-negative integer cents.
 * Ties in fractional remainder are broken deterministically by input order (joined_at, id).
 */
export function allocateProportional(
  amountCents: number,
  ids: string[],
  weights: number[],
): Map<string, number> {
  const result = new Map<string, number>();
  const count = ids.length;
  if (count === 0) return result;

  const safeAmount = Math.max(0, Math.round(amountCents));
  if (safeAmount === 0) {
    for (const id of ids) result.set(id, 0);
    return result;
  }

  let normalizedWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  let totalWeight = normalizedWeights.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    normalizedWeights = ids.map(() => 1);
    totalWeight = count;
  }

  const rows = ids.map((id, ord) => {
    const exact = (safeAmount * normalizedWeights[ord]) / totalWeight;
    const base = Math.floor(exact);
    // Avoid floating point drift in fractional tie-breaking using BigInt exact remainder
    const scaledNum = BigInt(safeAmount) * BigInt(Math.round(normalizedWeights[ord] * 1_000_000));
    const scaledDen = BigInt(Math.round(totalWeight * 1_000_000));
    const zero = BigInt(0);
    const exactBase = scaledDen > zero ? Number(scaledNum / scaledDen) : base;
    const exactRem = scaledDen > zero ? scaledNum % scaledDen : zero;
    return { id, ord, base: exactBase, rem: exactRem };
  });

  const baseSum = rows.reduce((acc, r) => acc + r.base, 0);
  const remainder = safeAmount - baseSum;

  const sorted = [...rows].sort((a, b) => {
    if (a.rem !== b.rem) return b.rem > a.rem ? 1 : -1;
    return a.ord - b.ord;
  });

  for (let i = 0; i < sorted.length; i += 1) {
    const row = sorted[i];
    result.set(row.id, row.base + (i < remainder ? 1 : 0));
  }

  return result;
}

function compareParticipants(a: SplitParticipantInput, b: SplitParticipantInput): number {
  const timeDiff = a.joined_at.localeCompare(b.joined_at);
  if (timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}

/**
 * Pure cent-exact split computation mirroring Postgres `finalize_session`.
 */
export function computeSplit(
  session: SplitSessionInput,
  participants: SplitParticipantInput[],
  items: SplitItemInput[],
  claims: SplitClaimInput[],
): SplitComputation {
  const orderedParticipants = [...participants].sort(compareParticipants);
  const partIds = orderedParticipants.map((p) => p.id);

  const itemsSubtotalCents = items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.total_price_cents)),
    0,
  );

  const effectiveSubtotalCents =
    session.split_mode === "itemized"
      ? itemsSubtotalCents
      : session.subtotal_cents > 0
        ? Math.round(session.subtotal_cents)
        : itemsSubtotalCents;

  const baseMap = new Map<string, number>(partIds.map((id) => [id, 0]));
  const claimedItemsMap = new Map<string, ClaimedItemDetail[]>(
    partIds.map((id) => [id, []]),
  );

  const unclaimedItemIds: string[] = [];
  let unclaimedCents = 0;
  let customRemainingCents = 0;
  let customRemainingBps = 0;

  if (session.split_mode === "itemized") {
    const participantOrderIndex = new Map<string, number>(
      orderedParticipants.map((p, idx) => [p.id, idx]),
    );
    const claimsByItem = new Map<string, SplitClaimInput[]>();
    for (const c of claims) {
      if (c.shares <= 0 || !participantOrderIndex.has(c.participant_id)) continue;
      const list = claimsByItem.get(c.item_id) ?? [];
      list.push(c);
      claimsByItem.set(c.item_id, list);
    }

    const sortedItems = [...items].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
    for (const item of sortedItems) {
      const price = Math.max(0, Math.round(item.total_price_cents));
      if (price === 0) continue;

      const itemClaims = (claimsByItem.get(item.id) ?? []).sort(
        (a, b) =>
          (participantOrderIndex.get(a.participant_id) ?? 0) -
          (participantOrderIndex.get(b.participant_id) ?? 0),
      );

      if (itemClaims.length === 0) {
        unclaimedItemIds.push(item.id);
        unclaimedCents += price;
        continue;
      }

      const claimIds = itemClaims.map((c) => c.participant_id);
      const claimWeights = itemClaims.map((c) => c.shares);
      const totalShares = claimWeights.reduce((acc, s) => acc + s, 0);
      const alloc = allocateProportional(price, claimIds, claimWeights);

      for (const c of itemClaims) {
        const shareCents = alloc.get(c.participant_id) ?? 0;
        baseMap.set(c.participant_id, (baseMap.get(c.participant_id) ?? 0) + shareCents);
        claimedItemsMap.get(c.participant_id)?.push({
          itemId: item.id,
          name: item.name,
          itemTotalCents: price,
          participantShares: c.shares,
          totalShares,
          allocatedCents: shareCents,
        });
      }
    }
  } else if (session.split_mode === "equal") {
    const weights = orderedParticipants.map((p) => (p.is_included_equal ? 1 : 0));
    const alloc = allocateProportional(effectiveSubtotalCents, partIds, weights);
    for (const [id, cents] of alloc) baseMap.set(id, cents);
  } else {
    if (session.custom_mode === "amount") {
      let sumCustom = 0;
      for (const p of orderedParticipants) {
        const amt = Math.max(0, Math.round(p.custom_amount_cents));
        baseMap.set(p.id, amt);
        sumCustom += amt;
      }
      customRemainingCents = effectiveSubtotalCents - sumCustom;
    } else {
      const weights = orderedParticipants.map((p) => Math.max(0, Math.round(p.custom_share_bps)));
      const sumBps = weights.reduce((acc, b) => acc + b, 0);
      customRemainingBps = 10_000 - sumBps;
      if (sumBps > 0) {
        const alloc = allocateProportional(effectiveSubtotalCents, partIds, weights);
        for (const [id, cents] of alloc) baseMap.set(id, cents);
      }
    }
  }

  const taxCents = Math.max(0, Math.round(session.tax_cents));
  const feeCents = Math.max(0, Math.round(session.fee_cents));
  const tipCents = Math.max(0, Math.round(session.tip_cents));
  const discountCents = Math.max(0, Math.round(session.discount_cents));

  const baseWeights = orderedParticipants.map((p) => baseMap.get(p.id) ?? 0);
  const hasAnyBase = baseWeights.some((w) => w > 0);
  const tipWeights =
    session.tip_split_mode === "equal"
      ? orderedParticipants.map((p) =>
          (baseMap.get(p.id) ?? 0) > 0 || !hasAnyBase ? 1 : 0,
        )
      : baseWeights;

  const taxAlloc = allocateProportional(taxCents, partIds, baseWeights);
  const feeAlloc = allocateProportional(feeCents, partIds, baseWeights);
  const discAlloc = allocateProportional(discountCents, partIds, baseWeights);
  const tipAlloc = allocateProportional(tipCents, partIds, tipWeights);

  const billTotalCents = Math.max(
    0,
    effectiveSubtotalCents + taxCents + feeCents + tipCents - discountCents,
  );

  // Sync single-payer display smoothly if exactly one payer or none assigned yet
  const rawPaidTotal = orderedParticipants.reduce(
    (acc, p) => acc + Math.max(0, Math.round(p.paid_cents)),
    0,
  );
  const positivePayers = orderedParticipants.filter((p) => p.paid_cents > 0);
  const effectivePaidById = new Map<string, number>();
  if (rawPaidTotal === billTotalCents) {
    for (const p of orderedParticipants) effectivePaidById.set(p.id, p.paid_cents);
  } else if (positivePayers.length === 1) {
    for (const p of orderedParticipants) {
      effectivePaidById.set(p.id, p.id === positivePayers[0].id ? billTotalCents : 0);
    }
  } else if (positivePayers.length === 0 && orderedParticipants.length > 0) {
    const host = orderedParticipants.find((p) => p.role === "host") ?? orderedParticipants[0];
    for (const p of orderedParticipants) {
      effectivePaidById.set(p.id, p.id === host.id ? billTotalCents : 0);
    }
  } else {
    for (const p of orderedParticipants) effectivePaidById.set(p.id, p.paid_cents);
  }

  const totalPaidCents = Array.from(effectivePaidById.values()).reduce((a, b) => a + b, 0);
  const paidDiscrepancyCents = totalPaidCents - billTotalCents;

  const breakdowns: Record<string, ParticipantBreakdown> = {};
  const orderedBreakdowns: ParticipantBreakdown[] = [];

  for (const p of orderedParticipants) {
    const base = baseMap.get(p.id) ?? 0;
    const tax = taxAlloc.get(p.id) ?? 0;
    const fee = feeAlloc.get(p.id) ?? 0;
    const tip = tipAlloc.get(p.id) ?? 0;
    const disc = discAlloc.get(p.id) ?? 0;
    const totalOwedCents = Math.max(0, base + tax + fee + tip - disc);
    const paidCents = effectivePaidById.get(p.id) ?? 0;

    const breakdown: ParticipantBreakdown = {
      participantId: p.id,
      displayName: p.display_name,
      baseSubtotalCents: base,
      taxCents: tax,
      feeCents: fee,
      tipCents: tip,
      discountCents: disc,
      totalOwedCents,
      paidCents,
      netCents: paidCents - totalOwedCents,
      claimedItems: claimedItemsMap.get(p.id) ?? [],
    };
    breakdowns[p.id] = breakdown;
    orderedBreakdowns.push(breakdown);
  }

  // Greedy minimal transfer solver (matches Postgres finalize_session loop)
  const debtors = orderedBreakdowns
    .filter((b) => b.netCents < 0)
    .map((b) => ({ id: b.participantId, remaining: -b.netCents }));
  const creditors = orderedBreakdowns
    .filter((b) => b.netCents > 0)
    .map((b) => ({ id: b.participantId, remaining: b.netCents }));

  const transfers: TransferObligation[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amt = Math.min(debtors[d].remaining, creditors[c].remaining);
    if (amt > 0) {
      transfers.push({
        debtorParticipantId: debtors[d].id,
        creditorParticipantId: creditors[c].id,
        amountCents: amt,
      });
    }
    debtors[d].remaining -= amt;
    creditors[c].remaining -= amt;
    if (debtors[d].remaining === 0) d += 1;
    if (creditors[c].remaining === 0) c += 1;
  }

  const discrepancyCents =
    session.receipt_total_cents !== null
      ? billTotalCents - Math.round(session.receipt_total_cents)
      : null;

  return {
    effectiveSubtotalCents,
    taxCents,
    feeCents,
    tipCents,
    discountCents,
    billTotalCents,
    discrepancyCents,
    unclaimedItemIds,
    unclaimedCents,
    customRemainingCents,
    customRemainingBps,
    totalPaidCents,
    paidDiscrepancyCents,
    breakdowns,
    orderedBreakdowns,
    transfers,
  };
}

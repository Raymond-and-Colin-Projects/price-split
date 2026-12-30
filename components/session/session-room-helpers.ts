import type { ItemClaim, SessionItem, SessionParticipant } from "@/lib/types";

export interface SplitQuantityItemInsert {
  session_id: string;
  name: string;
  quantity: number;
  total_price_cents: number;
  sort_order: number;
  created_by: string;
}

export interface CustomSeedAllocation {
  id: string;
  custom_amount_cents: number;
  custom_share_bps: number;
}

export function dedupeClaims(list: ItemClaim[]): ItemClaim[] {
  const byKey = new Map<string, ItemClaim>();
  for (const c of list) {
    byKey.set(`${c.item_id}:${c.participant_id}`, c);
  }
  return Array.from(byKey.values());
}

export function removeClaimByOldRow(
  claims: ItemClaim[],
  oldRow: Partial<ItemClaim>,
): ItemClaim[] {
  return claims.filter((c) => {
    if (oldRow.id && c.id === oldRow.id) return false;
    if (
      oldRow.item_id &&
      oldRow.participant_id &&
      c.item_id === oldRow.item_id &&
      c.participant_id === oldRow.participant_id
    ) {
      return false;
    }
    return true;
  });
}

export function upsertSortedSessionItem(
  items: SessionItem[],
  added: SessionItem,
): SessionItem[] {
  if (items.some((i) => i.id === added.id)) {
    return items;
  }
  return [...items, added].sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      a.created_at.localeCompare(b.created_at),
  );
}

export function groupClaimsByItemId(
  claims: ItemClaim[],
): Map<string, ItemClaim[]> {
  const map = new Map<string, ItemClaim[]>();
  for (const c of claims) {
    const arr = map.get(c.item_id) ?? [];
    arr.push(c);
    map.set(c.item_id, arr);
  }
  return map;
}

export function resolveActiveParticipantId(
  activeParticipantId: string | null,
  participants: ReadonlyArray<Pick<SessionParticipant, "id">>,
  myParticipantId: string | null,
): string | null {
  if (
    activeParticipantId &&
    participants.some((p) => p.id === activeParticipantId)
  ) {
    return activeParticipantId;
  }
  return myParticipantId;
}

export function calculateItemsSubtotalCents(
  items: ReadonlyArray<Pick<SessionItem, "total_price_cents">>,
): number {
  return items.reduce((sum, it) => sum + it.total_price_cents, 0);
}

export function buildSplitQuantityRows(
  item: SessionItem,
  sessionId: string,
  createdBy: string,
): SplitQuantityItemInsert[] {
  if (item.quantity <= 1) return [];
  const count = item.quantity;
  const baseUnit = Math.floor(item.total_price_cents / count);
  const rem = item.total_price_cents - baseUnit * count;

  return Array.from({ length: count }, (_, idx) => ({
    session_id: sessionId,
    name: `${item.name} #${idx + 1}`,
    quantity: 1,
    total_price_cents: baseUnit + (idx < rem ? 1 : 0),
    sort_order: item.sort_order + idx,
    created_by: createdBy,
  }));
}

export function shouldSeedCustomDefaults(
  participants: ReadonlyArray<
    Pick<SessionParticipant, "custom_amount_cents" | "custom_share_bps">
  >,
): boolean {
  return (
    participants.length > 0 &&
    participants.every(
      (p) => p.custom_amount_cents === 0 && p.custom_share_bps === 0,
    )
  );
}

export function buildEqualCustomSeedAllocations(
  effectiveSubtotalCents: number,
  participants: ReadonlyArray<Pick<SessionParticipant, "id">>,
): CustomSeedAllocation[] {
  const n = participants.length;
  if (n === 0) return [];
  const baseAmt = Math.floor(effectiveSubtotalCents / n);
  const remAmt = effectiveSubtotalCents - baseAmt * n;
  const baseBps = Math.floor(10000 / n);
  const remBps = 10000 - baseBps * n;

  return participants.map((p, idx) => ({
    id: p.id,
    custom_amount_cents: baseAmt + (idx < remAmt ? 1 : 0),
    custom_share_bps: baseBps + (idx < remBps ? 1 : 0),
  }));
}

export function parseCustomPercentToBps(raw: string): number {
  const pct = Math.max(0, Math.min(100, Number.parseFloat(raw) || 0));
  return Math.round(pct * 100);
}

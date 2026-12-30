"use client";

import { useRef, useState, type FormEvent } from "react";
import { Plus, Sparkles } from "lucide-react";
import { formatCents, parseDollarsToCents } from "@/lib/format";
import type { ItemClaim, SessionItem, SessionParticipant } from "@/lib/types";
import { ItemRow } from "./item-row";

interface ItemizedSplitSectionProps {
  items: SessionItem[];
  claimsByItemId: Map<string, ItemClaim[]>;
  participantsById: Map<string, SessionParticipant>;
  activeParticipantId: string | null;
  unclaimedItemIds: string[];
  unclaimedCents: number;
  isHost: boolean;
  isLive: boolean;
  onToggleClaim: (itemId: string) => void;
  onSetShares: (itemId: string, shares: number) => void;
  onAddItem: (input: {
    name: string;
    quantity: number;
    totalPriceCents: number;
  }) => Promise<boolean>;
  onEditItem: (
    itemId: string,
    updates: { name: string; quantity: number; total_price_cents: number },
  ) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onSplitQuantity: (item: SessionItem) => Promise<void>;
  onSplitUnclaimedEvenly: () => Promise<void>;
}

export function ItemizedSplitSection({
  items,
  claimsByItemId,
  participantsById,
  activeParticipantId,
  unclaimedItemIds,
  unclaimedCents,
  isHost,
  isLive,
  onToggleClaim,
  onSetShares,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onSplitQuantity,
  onSplitUnclaimedEvenly,
}: ItemizedSplitSectionProps) {
  const [addingItem, setAddingItem] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState("1");
  const [newItemPrice, setNewItemPrice] = useState("");
  const firstUnclaimedRef = useRef<HTMLDivElement | null>(null);

  async function handleSubmitAddItem(e: FormEvent) {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed || !isHost || !isLive) return;
    const priceCents = parseDollarsToCents(newItemPrice);
    const qty = Math.max(1, Number.parseInt(newItemQty, 10) || 1);

    const added = await onAddItem({
      name: trimmed,
      quantity: qty,
      totalPriceCents: priceCents,
    });
    if (!added) return;

    setNewItemName("");
    setNewItemQty("1");
    setNewItemPrice("");
    setAddingItem(false);
  }

  return (
    <section className="space-y-2.5 px-4 pt-3">
      {unclaimedItemIds.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
          <button
            type="button"
            onClick={() =>
              firstUnclaimedRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              })
            }
            className="font-semibold text-amber-900 tabular-nums dark:text-amber-200"
          >
            {unclaimedItemIds.length} unclaimed · {formatCents(unclaimedCents)}{" "}
            left
          </button>
          {isHost && (
            <button
              type="button"
              onClick={onSplitUnclaimedEvenly}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition active:scale-95"
            >
              <Sparkles className="h-3 w-3" />
              Split evenly
            </button>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-surface p-6 text-center">
          <p className="text-sm font-semibold">No items added yet</p>
          <p className="mt-1 text-xs text-muted">
            {isHost
              ? "Add dishes and drinks below so everyone can tap what they ordered."
              : "Waiting for the host to add receipt items…"}
          </p>
        </div>
      ) : (
        items.map((item) => {
          const isFirstUnclaimed = unclaimedItemIds[0] === item.id;
          return (
            <div
              key={item.id}
              ref={isFirstUnclaimed ? firstUnclaimedRef : undefined}
            >
              <ItemRow
                item={item}
                claims={claimsByItemId.get(item.id) ?? []}
                participantsById={participantsById}
                activeParticipantId={activeParticipantId}
                isHost={isHost}
                isLive={isLive}
                onToggleClaim={onToggleClaim}
                onSetShares={onSetShares}
                onEditItem={onEditItem}
                onDeleteItem={onDeleteItem}
                onSplitQuantity={onSplitQuantity}
              />
            </div>
          );
        })
      )}

      {isHost &&
        isLive &&
        (addingItem ? (
          <form
            onSubmit={handleSubmitAddItem}
            className="rounded-2xl border border-zinc-950/30 bg-surface p-3.5 shadow-sm dark:border-emerald-500/40"
          >
            <div className="grid grid-cols-12 gap-2">
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="Item name (e.g. Spicy Ramen)"
                maxLength={140}
                autoFocus
                required
                className="col-span-6 h-10 rounded-xl border border-border bg-background px-2.5 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
              />
              <input
                type="number"
                min={1}
                max={99}
                value={newItemQty}
                onChange={(e) => setNewItemQty(e.target.value)}
                aria-label="Quantity"
                className="col-span-2 h-10 rounded-xl border border-border bg-background px-2 text-center text-sm tabular-nums outline-none"
              />
              <input
                type="text"
                inputMode="decimal"
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(e.target.value)}
                placeholder="$0.00"
                required
                className="col-span-4 h-10 rounded-xl border border-border bg-background px-2.5 text-right text-sm tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
              />
            </div>
            <div className="mt-2.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingItem(false)}
                className="h-9 rounded-xl px-3 text-xs font-semibold text-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
              >
                Add Item
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingItem(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 bg-surface text-xs font-semibold text-zinc-700 transition hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-300"
          >
            <Plus className="h-4 w-4" />
            Add item
          </button>
        ))}
    </section>
  );
}

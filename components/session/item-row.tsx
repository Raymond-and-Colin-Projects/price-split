"use client";

import { useState, type FormEvent } from "react";
import { Check, Minus, Pencil, Plus, Scissors, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { centsToInputString, formatCents, parseDollarsToCents } from "@/lib/format";
import type { ItemClaim, SessionItem, SessionParticipant } from "@/lib/types";

interface ItemRowProps {
  item: SessionItem;
  claims: ItemClaim[];
  participantsById: Map<string, SessionParticipant>;
  activeParticipantId: string | null;
  isHost: boolean;
  isLive: boolean;
  onToggleClaim: (itemId: string) => void;
  onSetShares: (itemId: string, shares: number) => void;
  onEditItem: (
    itemId: string,
    updates: { name: string; quantity: number; total_price_cents: number },
  ) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onSplitQuantity: (item: SessionItem) => Promise<void>;
}

export function ItemRow({
  item,
  claims,
  participantsById,
  activeParticipantId,
  isHost,
  isLive,
  onToggleClaim,
  onSetShares,
  onEditItem,
  onDeleteItem,
  onSplitQuantity,
}: ItemRowProps) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(item.name);
  const [editQty, setEditQty] = useState(String(item.quantity));
  const [editPrice, setEditPrice] = useState(centsToInputString(item.total_price_cents));
  const [saving, setSaving] = useState(false);

  const activeClaim = activeParticipantId
    ? claims.find((c) => c.participant_id === activeParticipantId)
    : undefined;
  const activeShares = activeClaim?.shares ?? 0;
  const totalShares = claims.reduce((sum, c) => sum + c.shares, 0);
  const isUnclaimed = claims.length === 0 && item.total_price_cents > 0;

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await onEditItem(item.id, {
        name: trimmed,
        quantity: Math.max(1, Number.parseInt(editQty, 10) || 1),
        total_price_cents: parseDollarsToCents(editPrice),
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="rounded-2xl border border-zinc-950/30 bg-surface p-3.5 shadow-sm dark:border-emerald-500/40"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted">Edit item</span>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-lg p-1 text-muted hover:bg-surface-subtle"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-12 gap-2">
          <input
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            placeholder="Item name"
            maxLength={140}
            required
            className="col-span-6 h-10 rounded-xl border border-border bg-background px-2.5 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
          />
          <input
            type="number"
            min={1}
            max={99}
            value={editQty}
            onChange={(e) => setEditQty(e.target.value)}
            aria-label="Quantity"
            className="col-span-2 h-10 rounded-xl border border-border bg-background px-2 text-center text-sm tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
          />
          <input
            type="text"
            inputMode="decimal"
            value={editPrice}
            onChange={(e) => setEditPrice(e.target.value)}
            placeholder="0.00"
            aria-label="Total price"
            className="col-span-4 h-10 rounded-xl border border-border bg-background px-2.5 text-right text-sm tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onDeleteItem(item.id)}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            {item.quantity > 1 && (
              <button
                type="button"
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onSplitQuantity(item);
                    setEditing(false);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-xs font-semibold text-foreground transition hover:bg-zinc-200 dark:hover:bg-zinc-800"
              >
                <Scissors className="h-3.5 w-3.5" />
                Split into {item.quantity} rows
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
          >
            <Check className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      className={`relative rounded-2xl border transition-all ${
        activeShares > 0
          ? "border-emerald-500/70 bg-emerald-50/40 shadow-xs dark:border-emerald-500/50 dark:bg-emerald-950/20"
          : isUnclaimed
            ? "border-amber-300/80 bg-surface dark:border-amber-700/60"
            : "border-border bg-surface"
      }`}
    >
      <div className="flex items-center gap-3 px-3.5 py-3">
        <button
          type="button"
          disabled={!isLive || !activeParticipantId}
          onClick={() => onToggleClaim(item.id)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
        >
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
              activeShares > 0
                ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                : "border-zinc-300 bg-background dark:border-zinc-700"
            }`}
          >
            {activeShares > 0 && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {item.quantity > 1 && (
                <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-muted">
                  {item.quantity}×
                </span>
              )}
              <span className="truncate text-sm font-semibold">{item.name}</span>
            </div>

            <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
              <span className="font-semibold tabular-nums text-foreground">
                {formatCents(item.total_price_cents)}
              </span>
              {claims.length > 0 ? (
                <span className="tabular-nums">
                  {claims.length === 1
                    ? participantsById.get(claims[0].participant_id)?.display_name
                    : `Split ${claims.length} ways`}
                </span>
              ) : (
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  Tap to claim
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Live avatar stack */}
        <div className="flex shrink-0 items-center gap-1.5">
          {claims.length > 0 && (
            <div className="flex -space-x-1.5">
              {claims.slice(0, 4).map((claim) => {
                const participant = participantsById.get(claim.participant_id);
                if (!participant) return null;
                return (
                  <div key={claim.participant_id} className="relative">
                    <Avatar
                      name={participant.display_name}
                      color={participant.avatar_color}
                      size="xs"
                      ring
                    />
                    {claim.shares > 1 && (
                      <span className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-zinc-950 px-0.5 text-[9px] font-bold text-white dark:bg-white dark:text-zinc-950">
                        {claim.shares}
                      </span>
                    )}
                  </div>
                );
              })}
              {claims.length > 4 && (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-bold text-zinc-700 ring-2 ring-white dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-900">
                  +{claims.length - 4}
                </span>
              )}
            </div>
          )}

          {isHost && isLive && (
            <button
              type="button"
              onClick={() => {
                setEditName(item.name);
                setEditQty(String(item.quantity));
                setEditPrice(centsToInputString(item.total_price_cents));
                setEditing(true);
              }}
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-subtle hover:text-foreground"
              aria-label={`Edit ${item.name}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline share weight stepper when claimed by active user */}
      {isLive && activeShares > 0 && (
        <div className="flex items-center justify-between border-t border-emerald-200/70 px-3.5 py-1.5 text-xs dark:border-emerald-900/50">
          <span className="text-muted tabular-nums">
            Share:{" "}
            <strong className="text-foreground">
              {activeShares}/{totalShares}
            </strong>{" "}
            ({formatCents(Math.round((item.total_price_cents * activeShares) / Math.max(1, totalShares)))})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetShares(item.id, activeShares - 1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-foreground transition active:scale-95"
              aria-label="Decrease share"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-5 text-center font-bold tabular-nums">{activeShares}</span>
            <button
              type="button"
              onClick={() => onSetShares(item.id, activeShares + 1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-foreground transition active:scale-95"
              aria-label="Increase share"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

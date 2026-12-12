"use client";

import { X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { formatCents } from "@/lib/format";
import type { ParticipantBreakdown } from "@/lib/split-engine";
import type { SessionParticipant } from "@/lib/types";

interface PersonalBreakdownSheetProps {
  participant: SessionParticipant | null;
  breakdown: ParticipantBreakdown | null;
  onClose: () => void;
}

export function PersonalBreakdownSheet({
  participant,
  breakdown,
  onClose,
}: PersonalBreakdownSheetProps) {
  if (!participant || !breakdown) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${participant.display_name} breakdown`}
    >
      <div
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar name={participant.display_name} color={participant.avatar_color} size="md" />
            <div>
              <h2 className="text-base font-bold">{participant.display_name}</h2>
              <p className="text-xs text-muted">Itemized live share</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-subtle text-muted"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-background">
          {breakdown.claimedItems.length > 0 ? (
            breakdown.claimedItems.map((ci) => (
              <div
                key={ci.itemId}
                className="flex items-center justify-between px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0 pr-3">
                  <div className="truncate font-medium">{ci.name}</div>
                  {ci.totalShares > ci.participantShares && (
                    <div className="text-[11px] text-muted tabular-nums">
                      {ci.participantShares}/{ci.totalShares} of {formatCents(ci.itemTotalCents)}
                    </div>
                  )}
                </div>
                <span className="shrink-0 font-semibold tabular-nums">
                  {formatCents(ci.allocatedCents)}
                </span>
              </div>
            ))
          ) : (
            <div className="px-3.5 py-3 text-xs text-muted">
              {breakdown.baseSubtotalCents > 0
                ? "Allocated via Equal / Custom split"
                : "No items claimed yet"}
            </div>
          )}
        </div>

        <div className="mt-3 space-y-1.5 rounded-2xl bg-surface-subtle p-3.5 text-xs">
          <div className="flex justify-between">
            <span className="text-muted">Subtotal</span>
            <span className="font-semibold tabular-nums">
              {formatCents(breakdown.baseSubtotalCents)}
            </span>
          </div>
          {breakdown.taxCents > 0 && (
            <div className="flex justify-between">
              <span className="text-muted">Tax</span>
              <span className="font-semibold tabular-nums">
                {formatCents(breakdown.taxCents)}
              </span>
            </div>
          )}
          {breakdown.feeCents > 0 && (
            <div className="flex justify-between">
              <span className="text-muted">Fees</span>
              <span className="font-semibold tabular-nums">
                {formatCents(breakdown.feeCents)}
              </span>
            </div>
          )}
          {breakdown.tipCents > 0 && (
            <div className="flex justify-between">
              <span className="text-muted">Tip</span>
              <span className="font-semibold tabular-nums">
                {formatCents(breakdown.tipCents)}
              </span>
            </div>
          )}
          {breakdown.discountCents > 0 && (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Discount</span>
              <span className="font-semibold tabular-nums">
                -{formatCents(breakdown.discountCents)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
            <span>Total Share</span>
            <span className="tabular-nums">{formatCents(breakdown.totalOwedCents)}</span>
          </div>
          {breakdown.paidCents > 0 && (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Already paid at table</span>
              <span className="font-semibold tabular-nums">
                {formatCents(breakdown.paidCents)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

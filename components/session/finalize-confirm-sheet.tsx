"use client";

import { formatCents } from "@/lib/format";

interface FinalizeConfirmSheetProps {
  open: boolean;
  unclaimedCount: number;
  unclaimedCents: number;
  participantCount: number;
  finalizing: boolean;
  onConfirmSplitEvenly: () => void;
  onClose: () => void;
}

export function FinalizeConfirmSheet({
  open,
  unclaimedCount,
  unclaimedCents,
  participantCount,
  finalizing,
  onConfirmSplitEvenly,
  onClose,
}: FinalizeConfirmSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold">
          {unclaimedCount} item(s) still unclaimed
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          There is{" "}
          <strong className="text-foreground">
            {formatCents(unclaimedCents)}
          </strong>{" "}
          unclaimed on the bill. Would you like to split the remaining unclaimed
          items evenly across all {participantCount} diners and finalize?
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={finalizing}
            onClick={onConfirmSplitEvenly}
            className="h-12 w-full rounded-2xl bg-zinc-950 text-sm font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
          >
            {finalizing ? "Finalizing…" : "Split Remaining Evenly & Finalize"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-full rounded-2xl border border-border bg-surface text-xs font-semibold text-muted"
          >
            Go Back &amp; Assign Manually
          </button>
        </div>
      </div>
    </div>
  );
}

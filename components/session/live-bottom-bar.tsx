"use client";

import { Check, ChevronRight, Lock, Users } from "lucide-react";
import { formatCents } from "@/lib/format";
import type { SessionParticipant } from "@/lib/types";

interface LiveBottomBarProps {
  myParticipant: SessionParticipant | null;
  myTotalOwedCents: number;
  readyCount: number;
  participantCount: number;
  isHost: boolean;
  finalizing: boolean;
  onInspectMe: () => void;
  onToggleReady: () => void;
  onRequestFinalize: () => void;
}

export function LiveBottomBar({
  myParticipant,
  myTotalOwedCents,
  readyCount,
  participantCount,
  isHost,
  finalizing,
  onInspectMe,
  onToggleReady,
  onRequestFinalize,
}: LiveBottomBarProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t border-border bg-surface/95 px-4 pt-3 backdrop-blur-xl pb-safe">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onInspectMe}
          className="min-w-0 text-left"
        >
          <div className="flex items-center gap-1 text-[11px] font-semibold text-muted">
            <span>Your live share</span>
            <ChevronRight className="h-3 w-3" />
          </div>
          <div className="text-xl font-bold tabular-nums">
            {formatCents(myTotalOwedCents)}
          </div>
          <div className="text-[10px] text-muted tabular-nums">
            <Users className="mr-1 inline h-3 w-3" />
            {readyCount}/{participantCount} ready
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          {!isHost && myParticipant && (
            <button
              type="button"
              onClick={onToggleReady}
              className={`inline-flex h-12 items-center gap-2 rounded-2xl px-5 text-sm font-semibold transition active:scale-[0.98] ${
                myParticipant.is_ready
                  ? "border border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
              }`}
            >
              <Check className="h-4 w-4" />
              {myParticipant.is_ready ? "Ready!" : "I'm Ready"}
            </button>
          )}

          {isHost && (
            <button
              type="button"
              disabled={finalizing}
              onClick={onRequestFinalize}
              className="inline-flex h-12 items-center gap-2 rounded-2xl bg-zinc-950 px-5 text-sm font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
            >
              <Lock className="h-4 w-4" />
              {finalizing ? "Finalizing…" : "Finalize Split"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

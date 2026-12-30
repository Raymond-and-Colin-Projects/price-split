"use client";

import { Avatar } from "@/components/avatar";
import {
  centsToInputString,
  formatCents,
  parseDollarsToCents,
} from "@/lib/format";
import type { CustomMode, ParticipantBreakdown } from "@/lib/split-engine";
import type { SessionParticipant } from "@/lib/types";
import { parseCustomPercentToBps } from "./session-room-helpers";

interface CustomSplitSectionProps {
  customMode: string;
  effectiveSubtotalCents: number;
  customRemainingCents: number;
  customRemainingBps: number;
  participants: SessionParticipant[];
  breakdowns: Record<string, ParticipantBreakdown>;
  myParticipantId: string | null;
  isHost: boolean;
  onSwitchCustomMode: (nextMode: CustomMode) => Promise<void>;
  onUpdateCustomValue: (
    participantId: string,
    field: "custom_amount_cents" | "custom_share_bps",
    value: number,
  ) => Promise<void>;
}

export function CustomSplitSection({
  customMode,
  effectiveSubtotalCents,
  customRemainingCents,
  customRemainingBps,
  participants,
  breakdowns,
  myParticipantId,
  isHost,
  onSwitchCustomMode,
  onUpdateCustomValue,
}: CustomSplitSectionProps) {
  const isBalanced =
    (customMode === "amount" && customRemainingCents === 0) ||
    (customMode === "percent" && customRemainingBps === 0);

  return (
    <section className="space-y-3 px-4 pt-4">
      <div className="flex items-center justify-between rounded-2xl border border-border bg-surface p-3.5">
        <div>
          <span className="text-[11px] font-semibold text-muted">
            Subtotal to allocate
          </span>
          <div className="text-lg font-bold tabular-nums">
            {formatCents(effectiveSubtotalCents)}
          </div>
        </div>
        {isHost && (
          <div className="flex rounded-xl border border-border bg-background p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onSwitchCustomMode("amount")}
              className={`rounded-lg px-3 py-1.5 ${
                customMode === "amount"
                  ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                  : "text-muted"
              }`}
            >
              $ Exact
            </button>
            <button
              type="button"
              onClick={() => onSwitchCustomMode("percent")}
              className={`rounded-lg px-3 py-1.5 ${
                customMode === "percent"
                  ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                  : "text-muted"
              }`}
            >
              % Share
            </button>
          </div>
        )}
      </div>

      <div
        className={`flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-semibold tabular-nums ${
          isBalanced
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
            : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
        }`}
      >
        <span>Remaining to allocate</span>
        <span>
          {customMode === "amount"
            ? formatCents(customRemainingCents)
            : `${(customRemainingBps / 100).toFixed(1)}%`}
        </span>
      </div>

      <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {participants.map((p) => {
          const canEditRow = isHost || p.id === myParticipantId;
          const shareTotal = breakdowns[p.id]?.totalOwedCents ?? 0;
          return (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar
                  name={p.display_name}
                  color={p.avatar_color}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">
                    {p.id === myParticipantId ? "You" : p.display_name}
                  </div>
                  <div className="text-[11px] text-muted tabular-nums">
                    With tax/tip: {formatCents(shareTotal)}
                  </div>
                </div>
              </div>
              {customMode === "amount" ? (
                <div className="relative w-28 shrink-0">
                  <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted">
                    $
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!canEditRow}
                    defaultValue={centsToInputString(p.custom_amount_cents)}
                    onBlur={(e) =>
                      onUpdateCustomValue(
                        p.id,
                        "custom_amount_cents",
                        parseDollarsToCents(e.target.value),
                      )
                    }
                    placeholder="0.00"
                    className="h-9 w-full rounded-xl border border-border bg-background pr-2.5 pl-6 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
                  />
                </div>
              ) : (
                <div className="relative w-24 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    disabled={!canEditRow}
                    defaultValue={(p.custom_share_bps / 100).toString()}
                    onBlur={(e) =>
                      onUpdateCustomValue(
                        p.id,
                        "custom_share_bps",
                        parseCustomPercentToBps(e.target.value),
                      )
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background pr-6 pl-2.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted">
                    %
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Avatar } from "@/components/avatar";
import {
  centsToInputString,
  formatCents,
  parseDollarsToCents,
} from "@/lib/format";
import type { ParticipantBreakdown } from "@/lib/split-engine";
import type { SessionParticipant } from "@/lib/types";

interface EqualSplitSectionProps {
  effectiveSubtotalCents: number;
  participants: SessionParticipant[];
  breakdowns: Record<string, ParticipantBreakdown>;
  myParticipantId: string | null;
  isHost: boolean;
  onSaveSubtotal: (nextSubtotalCents: number) => Promise<void>;
  onToggleEqualIncluded: (participant: SessionParticipant) => Promise<void>;
}

export function EqualSplitSection({
  effectiveSubtotalCents,
  participants,
  breakdowns,
  myParticipantId,
  isHost,
  onSaveSubtotal,
  onToggleEqualIncluded,
}: EqualSplitSectionProps) {
  const [editingSubtotal, setEditingSubtotal] = useState(false);
  const [subtotalDraft, setSubtotalDraft] = useState(() =>
    centsToInputString(effectiveSubtotalCents),
  );

  async function handleSave() {
    const nextSub = parseDollarsToCents(subtotalDraft);
    setEditingSubtotal(false);
    await onSaveSubtotal(nextSub);
  }

  return (
    <section className="space-y-3 px-4 pt-4">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted">
            Bill Subtotal
          </span>
          {isHost && !editingSubtotal && (
            <button
              type="button"
              onClick={() => {
                setSubtotalDraft(centsToInputString(effectiveSubtotalCents));
                setEditingSubtotal(true);
              }}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
            >
              Edit
            </button>
          )}
        </div>
        {editingSubtotal ? (
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={subtotalDraft}
              onChange={(e) => setSubtotalDraft(e.target.value)}
              autoFocus
              className="h-10 flex-1 rounded-xl border border-border bg-background px-3 text-right text-base font-bold tabular-nums outline-none"
            />
            <button
              type="button"
              onClick={handleSave}
              className="h-10 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
            >
              Save
            </button>
          </div>
        ) : (
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {formatCents(effectiveSubtotalCents)}
          </div>
        )}
      </div>

      <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {participants.map((p) => {
          const share = breakdowns[p.id]?.totalOwedCents ?? 0;
          const canToggle = isHost || p.id === myParticipantId;
          return (
            <button
              key={p.id}
              type="button"
              disabled={!canToggle}
              onClick={() => onToggleEqualIncluded(p)}
              className="flex w-full items-center justify-between px-3.5 py-3 text-left transition hover:bg-surface-subtle/50 disabled:cursor-default"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                    p.is_included_equal
                      ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                      : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {p.is_included_equal && (
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  )}
                </span>
                <Avatar
                  name={p.display_name}
                  color={p.avatar_color}
                  size="sm"
                />
                <span className="text-sm font-semibold">
                  {p.id === myParticipantId ? "You" : p.display_name}
                </span>
              </div>
              <span className="text-sm font-bold tabular-nums">
                {formatCents(share)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

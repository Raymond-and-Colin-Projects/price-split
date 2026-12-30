"use client";

import { AlertTriangle } from "lucide-react";
import { formatCents } from "@/lib/format";
import type { SplitMode } from "@/lib/split-engine";

interface SessionModeControlsProps {
  splitMode: string;
  isHost: boolean;
  discrepancyCents: number | null;
  receiptTotalCents: number | null;
  onSwitchMode: (mode: SplitMode) => void;
}

const SPLIT_MODE_OPTIONS: ReadonlyArray<readonly [SplitMode, string]> = [
  ["itemized", "Itemized"],
  ["equal", "Equal"],
  ["custom", "Custom"],
];

export function SessionModeControls({
  splitMode,
  isHost,
  discrepancyCents,
  receiptTotalCents,
  onSwitchMode,
}: SessionModeControlsProps) {
  return (
    <>
      <div className="px-4 pt-1">
        <div className="grid grid-cols-3 rounded-2xl bg-surface-subtle p-1">
          {SPLIT_MODE_OPTIONS.map(([modeKey, label]) => (
            <button
              key={modeKey}
              type="button"
              disabled={!isHost}
              onClick={() => onSwitchMode(modeKey)}
              className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                splitMode === modeKey
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted hover:text-foreground disabled:opacity-60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {discrepancyCents !== null && discrepancyCents !== 0 && (
        <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              Math Check: bill is{" "}
              {discrepancyCents > 0
                ? `${formatCents(discrepancyCents)} over`
                : `${formatCents(-discrepancyCents)} under`}{" "}
              printed receipt ({formatCents(receiptTotalCents ?? 0)})
            </p>
            <p className="mt-0.5 opacity-80">
              Check items, tax, fees, or tip before finalizing.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { ArrowLeft, Lock, QrCode, SlidersHorizontal } from "lucide-react";
import { formatCents } from "@/lib/format";

interface SessionRoomHeaderProps {
  title: string;
  joinCode: string;
  billTotalCents: number;
  isLive: boolean;
  onOpenCharges: () => void;
  onOpenQr: () => void;
}

export function SessionRoomHeader({
  title,
  joinCode,
  billTotalCents,
  isLive,
  onOpenCharges,
  onOpenQr,
}: SessionRoomHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/sessions"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-surface-subtle"
            aria-label="Back to sessions"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-sm font-bold tracking-tight">
                {title}
              </h1>
              {isLive ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  <Lock className="h-2.5 w-2.5" />
                  LOCKED
                </span>
              )}
            </div>
            <p className="text-[11px] font-medium tabular-nums text-muted">
              Code <span className="font-mono font-bold">{joinCode}</span> ·
              Total{" "}
              <span className="font-semibold text-foreground">
                {formatCents(billTotalCents)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isLive && (
            <button
              type="button"
              onClick={onOpenCharges}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold transition hover:bg-surface-subtle"
              aria-label="Tax, tip, and payer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden xs:inline">Tax/Tip</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenQr}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-950 px-3 text-xs font-semibold text-white transition active:scale-95 dark:bg-emerald-500 dark:text-zinc-950"
          >
            <QrCode className="h-3.5 w-3.5" />
            QR
          </button>
        </div>
      </div>
    </header>
  );
}

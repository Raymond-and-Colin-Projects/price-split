"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Lock, Plus, QrCode, Radio, Receipt } from "lucide-react";
import { formatCents, formatRelativeDate } from "@/lib/format";
import type { SplitSession } from "@/lib/types";

interface SessionsClientProps {
  sessions: SplitSession[];
  currentUserId: string | null;
}

type Filter = "all" | "live" | "locked";

export function SessionsClient({
  sessions,
  currentUserId,
}: SessionsClientProps) {
  const [filter, setFilter] = useState<Filter>("all");

  const filtered = sessions.filter((s) => {
    if (filter === "all") return true;
    return s.status === filter;
  });

  return (
    <div className="space-y-4 px-4 py-5 pb-28">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Sessions</h1>
          <p className="text-xs text-muted">Live tables and finalized splits</p>
        </div>
        <Link
          href="/join"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-950 px-3 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
        >
          <QrCode className="h-3.5 w-3.5" />
          Join QR
        </Link>
      </header>

      <div className="grid grid-cols-3 rounded-2xl bg-surface-subtle p-1">
        {(
          [
            ["all", "All"],
            ["live", "Live"],
            ["locked", "Finalized"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-xl py-1.5 text-xs font-semibold transition ${
              filter === key
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!currentUserId ? (
        <div className="rounded-3xl border border-dashed border-border bg-surface p-8 text-center">
          <Receipt className="mx-auto h-8 w-8 text-muted" />
          <h2 className="mt-3 text-base font-bold">No sessions yet</h2>
          <p className="mt-1 text-xs text-muted">
            Start a live split or join a table by QR code—your outings will show up here.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <Link
              href="/new"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
            >
              <Plus className="h-3.5 w-3.5" />
              New Split
            </Link>
            <Link
              href="/login?next=/sessions"
              className="inline-flex h-10 items-center rounded-xl border border-border bg-background px-4 text-xs font-semibold"
            >
              Sign in
            </Link>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="text-sm font-semibold">No {filter === "all" ? "" : filter} sessions</p>
          <p className="mt-1 text-xs text-muted">
            Tap the + button below to start splitting a bill.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((s) => {
            const totalCents = Math.max(
              0,
              s.subtotal_cents +
                s.tax_cents +
                s.tip_cents +
                s.fee_cents -
                s.discount_cents,
            );
            const isLive = s.status === "live";
            const isHost = s.host_id === currentUserId;
            return (
              <Link
                key={s.id}
                href={`/s/${s.join_code}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 transition hover:bg-surface-subtle/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isLive
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-surface-subtle text-muted"
                    }`}
                  >
                    {isLive ? (
                      <Radio className="h-5 w-5 animate-pulse" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold">{s.title}</span>
                      {isHost && (
                        <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          Host
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      <span className="font-mono font-semibold">{s.join_code}</span> ·{" "}
                      <span className="capitalize">{s.split_mode}</span> ·{" "}
                      {formatRelativeDate(s.created_at)}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-sm font-bold tabular-nums">
                    {formatCents(totalCents)}
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

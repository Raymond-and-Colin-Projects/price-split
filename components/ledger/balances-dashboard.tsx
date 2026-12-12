"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Link2,
  Plus,
  QrCode,
  Radio,
  Sparkles,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatCents, formatRelativeDate } from "@/lib/format";
import type {
  Profile,
  SplitSession,
  UserBalancesResponse,
} from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast-provider";

interface BalancesDashboardProps {
  profile: Profile;
  isAnonymous: boolean;
  initialBalances: UserBalancesResponse;
  liveSessions: SplitSession[];
}

export function BalancesDashboard({
  profile,
  isAnonymous,
  initialBalances,
  liveSessions,
}: BalancesDashboardProps) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();

  const [balances, setBalances] = useState<UserBalancesResponse>(initialBalances);
  const [showSettled, setShowSettled] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeCounterparties = balances.counterparties.filter(
    (c) => c.net_cents !== 0 || c.incoming_pending_count > 0 || c.outgoing_pending_count > 0,
  );
  const settledCounterparties = balances.counterparties.filter(
    (c) => c.net_cents === 0 && c.incoming_pending_count === 0 && c.outgoing_pending_count === 0,
  );

  const youOweList = activeCounterparties.filter((c) => c.net_cents < 0);
  const owesYouList = activeCounterparties.filter((c) => c.net_cents > 0);
  const pendingOnlyList = activeCounterparties.filter((c) => c.net_cents === 0);

  const totalOwedToYou =
    owesYouList.reduce((s, c) => s + c.net_cents, 0) +
    balances.placeholders
      .filter((p) => p.signed_cents > 0)
      .reduce((s, p) => s + p.signed_cents, 0);

  const totalYouOwe =
    youOweList.reduce((s, c) => s + Math.abs(c.net_cents), 0) +
    balances.placeholders
      .filter((p) => p.signed_cents < 0)
      .reduce((s, p) => s + Math.abs(p.signed_cents), 0);

  const netTotal = totalOwedToYou - totalYouOwe;

  async function refreshBalances() {
    const { data } = await supabase.rpc("get_user_balances");
    if (data) {
      setBalances(data as unknown as UserBalancesResponse);
    }
    router.refresh();
  }

  async function handleConfirmSettlement(
    settlementId: string,
    status: "confirmed" | "rejected",
  ) {
    setBusyId(settlementId);
    try {
      const { error } = await supabase
        .from("settlements")
        .update({
          status,
          confirmed_at: status === "confirmed" ? new Date().toISOString() : null,
        })
        .eq("id", settlementId);
      if (error) throw error;
      toast(
        status === "confirmed" ? "Payment confirmed!" : "Payment declined",
        status === "confirmed" ? "success" : "info",
      );
      await refreshBalances();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update payment", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSettlePlaceholder(ledgerEntryId: string, name: string) {
    setBusyId(ledgerEntryId);
    try {
      const { error } = await supabase.rpc("mark_placeholder_entry_settled", {
        p_ledger_entry_id: ledgerEntryId,
      });
      if (error) throw error;
      toast(`Marked ${name} as settled`, "success");
      await refreshBalances();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not mark settled", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function copyPlaceholderLink(token: string, name: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/p/${token}`);
      toast(`Copied pay link for ${name}`, "success");
    } catch {
      toast("Could not copy link", "error");
    }
  }

  return (
    <div className="space-y-5 px-4 py-5 pb-28">
      {/* Top Bar */}
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Avatar name={profile.display_name} color={profile.avatar_color} size="sm" />
          <div>
            <p className="text-[11px] font-medium text-muted">Welcome back</p>
            <h1 className="text-sm font-bold tracking-tight">
              {profile.display_name}
            </h1>
          </div>
        </div>
        <Link
          href="/join"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold transition hover:bg-surface-subtle"
        >
          <QrCode className="h-3.5 w-3.5" />
          Join QR
        </Link>
      </header>

      {/* Net Balance Hero Card */}
      <section className="rounded-3xl bg-zinc-950 p-5 text-white shadow-sm dark:border dark:border-zinc-800 dark:bg-zinc-900">
        <p className="text-xs font-medium text-zinc-400">Net Balance</p>
        <div className="mt-1 flex items-baseline justify-between gap-2">
          <span
            className={`text-3xl font-bold tracking-tight tabular-nums ${
              netTotal > 0
                ? "text-emerald-400"
                : netTotal < 0
                  ? "text-rose-400"
                  : "text-white"
            }`}
          >
            {netTotal === 0
              ? "$0.00"
              : formatCents(netTotal, { showSign: true })}
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-200">
            {netTotal > 0
              ? "Owed to you"
              : netTotal < 0
                ? "You owe overall"
                : "All settled up"}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4">
          <div className="rounded-2xl bg-white/5 px-3 py-2.5">
            <p className="text-[11px] text-zinc-400">Owed to you</p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-emerald-400">
              {formatCents(totalOwedToYou)}
            </p>
          </div>
          <div className="rounded-2xl bg-white/5 px-3 py-2.5">
            <p className="text-[11px] text-zinc-400">You owe</p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-rose-400">
              {formatCents(totalYouOwe)}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link
            href="/new"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 text-xs font-bold text-zinc-950 transition active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            Start Live Split
          </Link>
          <Link
            href="/join"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-white/10 text-xs font-semibold text-white transition hover:bg-white/15 active:scale-[0.98]"
          >
            <QrCode className="h-4 w-4" />
            Scan Table QR
          </Link>
        </div>
      </section>

      {/* Anonymous guest upgrade prompt */}
      {isAnonymous && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950 dark:text-emerald-200">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Guest session active
            </div>
            <p className="mt-0.5 text-[11px] text-emerald-900/80 dark:text-emerald-300/80">
              Link an email to keep your balances and payment handles across devices.
            </p>
          </div>
          <Link
            href="/login?upgrade=1&next=/"
            className="shrink-0 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
          >
            Save
          </Link>
        </div>
      )}

      {/* Active Live Tables Banner */}
      {liveSessions.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            Live tables right now
          </h2>
          {liveSessions.map((session) => (
            <Link
              key={session.id}
              href={`/s/${session.join_code}`}
              className="flex items-center justify-between rounded-2xl border border-emerald-300/80 bg-surface p-3.5 shadow-xs transition hover:border-emerald-500 dark:border-emerald-800/70"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Radio className="h-5 w-5 animate-pulse" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{session.title}</div>
                  <div className="text-xs text-muted">
                    Code <span className="font-mono font-semibold">{session.join_code}</span> · Tap to rejoin
                  </div>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </Link>
          ))}
        </section>
      )}

      {/* Pending Payment Confirmations */}
      {balances.pending_confirmations.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-amber-600 uppercase dark:text-amber-400">
            Confirm received payments ({balances.pending_confirmations.length})
          </h2>
          {balances.pending_confirmations.map((pc) => (
            <div
              key={pc.id}
              className="rounded-2xl border border-amber-300/80 bg-amber-50/60 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/30"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar
                    name={pc.from_display_name}
                    color={pc.from_avatar_color}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {pc.from_display_name} paid you{" "}
                      <span className="tabular-nums font-bold">
                        {formatCents(pc.amount_cents)}
                      </span>
                    </p>
                    <p className="text-xs text-muted capitalize">
                      via {pc.method} · {formatRelativeDate(pc.created_at)}
                      {pc.note ? ` · "${pc.note}"` : ""}
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busyId === pc.id}
                  onClick={() => handleConfirmSettlement(pc.id, "confirmed")}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm Received
                </button>
                <button
                  type="button"
                  disabled={busyId === pc.id}
                  onClick={() => handleConfirmSettlement(pc.id, "rejected")}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-muted hover:text-rose-600 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* You Owe */}
      {youOweList.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            You owe
          </h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {youOweList.map((c) => (
              <Link
                key={c.profile_id}
                href={`/friends/${c.profile_id}`}
                className="flex items-center justify-between gap-3 px-3.5 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={c.display_name} color={c.avatar_color} size="md" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {c.display_name}
                    </div>
                    <div className="text-xs text-muted">
                      {c.session_count} {c.session_count === 1 ? "split" : "splits"}
                      {c.outgoing_pending_count > 0 && (
                        <span className="ml-1.5 font-semibold text-amber-600 dark:text-amber-400">
                          · {formatCents(c.outgoing_pending_cents)} pending
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-base font-bold tabular-nums text-rose-600 dark:text-rose-400">
                    {formatCents(Math.abs(c.net_cents))}
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Owes You */}
      {owesYouList.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            Owes you
          </h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {owesYouList.map((c) => (
              <Link
                key={c.profile_id}
                href={`/friends/${c.profile_id}`}
                className="flex items-center justify-between gap-3 px-3.5 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={c.display_name} color={c.avatar_color} size="md" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {c.display_name}
                    </div>
                    <div className="text-xs text-muted">
                      {c.session_count} {c.session_count === 1 ? "split" : "splits"}
                      {c.incoming_pending_count > 0 && (
                        <span className="ml-1.5 font-semibold text-amber-600 dark:text-amber-400">
                          · confirm {formatCents(c.incoming_pending_cents)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCents(c.net_cents)}
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Pending-only counterparties (net 0 but pending settlement exists) */}
      {pendingOnlyList.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            Pending activity
          </h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {pendingOnlyList.map((c) => (
              <Link
                key={c.profile_id}
                href={`/friends/${c.profile_id}`}
                className="flex items-center justify-between gap-3 px-3.5 py-3"
              >
                <div className="flex items-center gap-3">
                  <Avatar name={c.display_name} color={c.avatar_color} size="sm" />
                  <span className="text-sm font-semibold">{c.display_name}</span>
                </div>
                <ChevronRight className="h-4 w-4 text-muted" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Unclaimed Offline Placeholder Diners */}
      {balances.placeholders.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            Offline guests (not signed up)
          </h2>
          <div className="space-y-2">
            {balances.placeholders.map((ph) => (
              <div
                key={ph.ledger_entry_id}
                className="rounded-2xl border border-border bg-surface p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={ph.display_name} color={ph.avatar_color} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {ph.display_name}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {ph.session_title} · {formatRelativeDate(ph.created_at)}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-base font-bold tabular-nums ${
                      ph.signed_cents > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {ph.signed_cents > 0 ? "+" : "-"}
                    {formatCents(Math.abs(ph.signed_cents))}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-border pt-2.5">
                  <button
                    type="button"
                    onClick={() => copyPlaceholderLink(ph.claim_token, ph.display_name)}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-background text-xs font-semibold"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Copy Pay Link
                  </button>
                  <button
                    type="button"
                    disabled={busyId === ph.ledger_entry_id}
                    onClick={() =>
                      handleSettlePlaceholder(ph.ledger_entry_id, ph.display_name)
                    }
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 text-xs font-semibold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark Paid
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Empty state when totally clear */}
      {activeCounterparties.length === 0 && balances.placeholders.length === 0 && (
        <div className="rounded-3xl border border-dashed border-border bg-surface p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold">You&apos;re all squared up</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Start a live split at your next table, show the QR code, and balances will automatically tally here.
          </p>
        </div>
      )}

      {/* Collapsible Settled Friends */}
      {settledCounterparties.length > 0 && (
        <section>
          <button
            type="button"
            onClick={() => setShowSettled((prev) => !prev)}
            className="flex w-full items-center justify-between py-2 text-xs font-semibold text-muted"
          >
            <span>Settled up ({settledCounterparties.length})</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${showSettled ? "rotate-180" : ""}`}
            />
          </button>
          {showSettled && (
            <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
              {settledCounterparties.map((c) => (
                <Link
                  key={c.profile_id}
                  href={`/friends/${c.profile_id}`}
                  className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar name={c.display_name} color={c.avatar_color} size="sm" />
                    <span className="font-medium">{c.display_name}</span>
                  </div>
                  <span className="text-xs font-semibold text-muted tabular-nums">
                    $0.00
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

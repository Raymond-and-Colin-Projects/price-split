"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Receipt,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  centsToInputString,
  formatCents,
  formatRelativeDate,
  parseDollarsToCents,
} from "@/lib/format";
import {
  buildCashAppUrl,
  buildVenmoUrl,
  type PaymentMethod,
} from "@/lib/payment-links";
import type { CounterpartyLedgerResponse } from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast-provider";

interface FriendLedgerClientProps {
  currentUserId: string;
  initialLedger: CounterpartyLedgerResponse;
}

const METHODS: Array<{ key: PaymentMethod; label: string }> = [
  { key: "venmo", label: "Venmo" },
  { key: "zelle", label: "Zelle" },
  { key: "cashapp", label: "Cash App" },
  { key: "cash", label: "Cash" },
  { key: "other", label: "Other" },
];

export function FriendLedgerClient({
  currentUserId,
  initialLedger,
}: FriendLedgerClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();

  const [ledger, setLedger] = useState<CounterpartyLedgerResponse>(initialLedger);
  const [settleOpen, setSettleOpen] = useState(false);
  const [amountInput, setAmountInput] = useState(
    centsToInputString(Math.abs(initialLedger.net_cents)),
  );
  const [method, setMethod] = useState<PaymentMethod>("venmo");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const { counterparty, net_cents } = ledger;
  const youOwe = net_cents < 0;
  const theyOwe = net_cents > 0;
  const absNet = Math.abs(net_cents);

  const venmo =
    youOwe && counterparty.venmo_handle
      ? buildVenmoUrl(
          counterparty.venmo_handle,
          parseDollarsToCents(amountInput) || absNet,
          `Price Split with ${counterparty.display_name}`,
        )
      : null;

  const cashapp =
    youOwe && counterparty.cashapp_handle
      ? buildCashAppUrl(
          counterparty.cashapp_handle,
          parseDollarsToCents(amountInput) || absNet,
        )
      : null;

  async function refreshLedger() {
    const { data } = await supabase.rpc("get_counterparty_ledger", {
      p_counterparty_profile_id: counterparty.id,
    });
    if (data) {
      const next = data as unknown as CounterpartyLedgerResponse;
      setLedger(next);
      setAmountInput(centsToInputString(Math.abs(next.net_cents)));
    }
    router.refresh();
  }

  async function handleRecordSettlement(e: FormEvent) {
    e.preventDefault();
    const amountCents = parseDollarsToCents(amountInput);
    if (amountCents <= 0) {
      toast("Enter a valid settlement amount", "error");
      return;
    }

    setBusy(true);
    try {
      // If you owe them: you initiate a pending payment for them to confirm.
      // If they owe you: you (creditor) record payment received -> confirmed immediately!
      const isDebtorInitiated = youOwe;
      const { error } = await supabase.from("settlements").insert({
        from_profile_id: isDebtorInitiated ? currentUserId : counterparty.id,
        to_profile_id: isDebtorInitiated ? counterparty.id : currentUserId,
        amount_cents: amountCents,
        method,
        note: note.trim() || null,
        status: isDebtorInitiated ? "pending" : "confirmed",
        initiated_by: currentUserId,
        confirmed_at: isDebtorInitiated ? null : new Date().toISOString(),
      });
      if (error) throw error;

      toast(
        isDebtorInitiated
          ? `Sent ${formatCents(amountCents)} payment for ${counterparty.display_name} to confirm`
          : `Recorded ${formatCents(amountCents)} received from ${counterparty.display_name}`,
        "success",
      );
      setSettleOpen(false);
      setNote("");
      await refreshLedger();
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Could not record settlement",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrReject(
    settlementId: string,
    status: "confirmed" | "rejected",
  ) {
    setBusy(true);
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
      await refreshLedger();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Update failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelPending(settlementId: string) {
    setBusy(true);
    try {
      const { error } = await supabase
        .from("settlements")
        .delete()
        .eq("id", settlementId);
      if (error) throw error;
      toast("Cancelled pending payment", "info");
      await refreshLedger();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not cancel", "error");
    } finally {
      setBusy(false);
    }
  }

  async function copyZelle(handle: string) {
    try {
      await navigator.clipboard.writeText(handle);
      toast("Zelle handle copied", "success");
    } catch {
      toast("Could not copy handle", "error");
    }
  }

  const incomingPending = ledger.settlements.filter(
    (s) => s.status === "pending" && s.to_profile_id === currentUserId,
  );

  // Merge entries & settlements chronologically
  const timeline = [
    ...ledger.entries.map((e) => ({
      kind: "entry" as const,
      id: e.id,
      created_at: e.created_at,
      entry: e,
    })),
    ...ledger.settlements.map((s) => ({
      kind: "settlement" as const,
      id: s.id,
      created_at: s.created_at,
      settlement: s,
    })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="space-y-5 px-4 py-5 pb-28">
      {/* Header */}
      <header className="flex items-center gap-3">
        <Link
          href="/"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-foreground"
          aria-label="Back to balances"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <Avatar
          name={counterparty.display_name}
          color={counterparty.avatar_color}
          size="md"
        />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold tracking-tight">
            {counterparty.display_name}
          </h1>
          <p className="text-xs text-muted">
            {counterparty.is_anonymous ? "Guest account" : "Registered account"}
          </p>
        </div>
      </header>

      {/* Net Balance Card */}
      <section className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
        <p className="text-xs font-semibold text-muted">Net Pairwise Balance</p>
        <div className="mt-1.5 flex items-baseline justify-between">
          <span
            className={`text-3xl font-bold tabular-nums ${
              theyOwe
                ? "text-emerald-600 dark:text-emerald-400"
                : youOwe
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-foreground"
            }`}
          >
            {formatCents(absNet)}
          </span>
          <span className="text-xs font-semibold text-muted">
            {theyOwe
              ? `${counterparty.display_name} owes you`
              : youOwe
                ? `You owe ${counterparty.display_name}`
                : "All settled up"}
          </span>
        </div>

        {absNet > 0 && (
          <button
            type="button"
            onClick={() => {
              setAmountInput(centsToInputString(absNet));
              setSettleOpen(true);
            }}
            className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white transition active:scale-[0.99] dark:bg-emerald-500 dark:text-zinc-950"
          >
            <Send className="h-4 w-4" />
            {youOwe
              ? `Settle Up (${formatCents(absNet)})`
              : `Mark Payment Received (${formatCents(absNet)})`}
          </button>
        )}
      </section>

      {/* Incoming pending confirmations */}
      {incomingPending.length > 0 && (
        <section className="space-y-2">
          {incomingPending.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/30"
            >
              <p className="text-sm font-semibold">
                {counterparty.display_name} marked{" "}
                <span className="font-bold tabular-nums">
                  {formatCents(s.amount_cents)}
                </span>{" "}
                as paid ({s.method})
              </p>
              {s.note && <p className="mt-0.5 text-xs text-muted">&ldquo;{s.note}&rdquo;</p>}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleConfirmOrReject(s.id, "confirmed")}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm Received
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleConfirmOrReject(s.id, "rejected")}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-muted"
                >
                  <X className="h-3.5 w-3.5" />
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Timeline */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
          Shared Activity ({timeline.length})
        </h2>

        {timeline.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-6 text-center text-xs text-muted">
            No shared activity yet.
          </div>
        ) : (
          <div className="space-y-2">
            {timeline.map((item) => {
              if (item.kind === "entry") {
                const e = item.entry;
                return (
                  <Link
                    key={`entry-${e.id}`}
                    href={`/s/${e.join_code}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 transition hover:bg-surface-subtle/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-foreground">
                        <Receipt className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">
                          {e.session_title}
                        </div>
                        <div className="text-xs text-muted">
                          {e.signed_cents > 0
                            ? `${counterparty.display_name} owed you`
                            : `You owed ${counterparty.display_name}`}{" "}
                          · {formatRelativeDate(e.created_at)}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-bold tabular-nums ${
                        e.signed_cents > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {formatCents(e.signed_cents, { showSign: true })}
                    </span>
                  </Link>
                );
              }

              const s = item.settlement;
              const isFromMe = s.from_profile_id === currentUserId;
              return (
                <div
                  key={`settlement-${s.id}`}
                  className="rounded-2xl border border-border bg-surface p-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          s.status === "confirmed"
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : s.status === "pending"
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {s.status === "confirmed" ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : s.status === "pending" ? (
                          <Clock className="h-4 w-4" />
                        ) : (
                          <X className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">
                          {isFromMe
                            ? `You paid ${counterparty.display_name}`
                            : `${counterparty.display_name} paid you`}
                        </div>
                        <div className="text-xs text-muted capitalize">
                          {s.method} · {s.status} · {formatRelativeDate(s.created_at)}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-bold tabular-nums">
                        {formatCents(s.amount_cents)}
                      </span>
                      {s.status === "pending" && s.initiated_by === currentUserId && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCancelPending(s.id)}
                          className="rounded-lg p-1 text-muted hover:text-rose-600"
                          aria-label="Cancel pending payment"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Settle Up Bottom Sheet */}
      {settleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
          onClick={() => setSettleOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Settle balance"
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">
                {youOwe
                  ? `Pay ${counterparty.display_name}`
                  : `Record payment from ${counterparty.display_name}`}
              </h2>
              <button
                type="button"
                onClick={() => setSettleOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-subtle text-muted"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1-tap external payment links when you owe them */}
            {youOwe && (venmo || cashapp || counterparty.zelle_handle) && (
              <div className="mt-4 rounded-2xl border border-border bg-background p-3.5">
                <p className="text-[11px] font-semibold text-muted">
                  Step 1: Send via {counterparty.display_name}&apos;s payment handle
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {venmo && (
                    <a
                      href={venmo.webUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setMethod("venmo")}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-white"
                    >
                      Open Venmo
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {cashapp && (
                    <a
                      href={cashapp}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setMethod("cashapp")}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white"
                    >
                      Cash App
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {counterparty.zelle_handle && (
                    <button
                      type="button"
                      onClick={() => {
                        setMethod("zelle");
                        copyZelle(counterparty.zelle_handle!);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Zelle: {counterparty.zelle_handle}
                    </button>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleRecordSettlement} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">
                  {youOwe ? "Step 2: Amount paid ($)" : "Amount received ($)"}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  required
                  className="h-12 w-full rounded-2xl border border-border bg-background px-4 text-right text-xl font-bold tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-muted">
                  Method
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {METHODS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setMethod(m.key)}
                      className={`h-8 rounded-xl px-3 text-xs font-semibold transition ${
                        method === m.key
                          ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                          : "border border-border bg-background text-muted"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Sent on Venmo!"
                  maxLength={240}
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
              >
                <Check className="h-4 w-4" />
                {busy
                  ? "Saving…"
                  : youOwe
                    ? "Mark as Paid (Pending Confirmation)"
                    : "Confirm Payment Received"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Check, CreditCard, Percent, Receipt, Users, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { centsToInputString, formatCents, parseDollarsToCents } from "@/lib/format";
import type { SessionParticipant, SplitSession } from "@/lib/types";
import type { SplitComputation, TipSplitMode } from "@/lib/split-engine";

interface TaxTipPayerSheetProps {
  open: boolean;
  onClose: () => void;
  session: SplitSession;
  participants: SessionParticipant[];
  computation: SplitComputation;
  isHost: boolean;
  isLive: boolean;
  onUpdateSessionCharges: (updates: {
    tax_cents: number;
    tip_cents: number;
    tip_split_mode: TipSplitMode;
    fee_cents: number;
    discount_cents: number;
  }) => Promise<void>;
  onUpdatePayers: (paidByParticipantId: Record<string, number>) => Promise<void>;
}

const TIP_PRESETS = [0, 15, 18, 20, 25];

export function TaxTipPayerSheet({
  open,
  onClose,
  session,
  participants,
  computation,
  isHost,
  isLive,
  onUpdateSessionCharges,
  onUpdatePayers,
}: TaxTipPayerSheetProps) {
  const [taxInput, setTaxInput] = useState(centsToInputString(session.tax_cents));
  const [tipInput, setTipInput] = useState(centsToInputString(session.tip_cents));
  const [feeInput, setFeeInput] = useState(centsToInputString(session.fee_cents));
  const [discountInput, setDiscountInput] = useState(
    centsToInputString(session.discount_cents),
  );
  const [tipSplitMode, setTipSplitMode] = useState<TipSplitMode>(
    session.tip_split_mode === "equal" ? "equal" : "proportional",
  );

  const initialPositivePayers = participants.filter((p) => p.paid_cents > 0);
  const [multiPayer, setMultiPayer] = useState(initialPositivePayers.length > 1);
  const [singlePayerId, setSinglePayerId] = useState<string>(
    initialPositivePayers[0]?.id ??
      participants.find((p) => p.role === "host")?.id ??
      participants[0]?.id ??
      "",
  );
  const [multiPaidInputs, setMultiPaidInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      participants.map((p) => [p.id, centsToInputString(p.paid_cents)]),
    ),
  );
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const subtotal = computation.effectiveSubtotalCents;
  const draftTax = parseDollarsToCents(taxInput);
  const draftTip = parseDollarsToCents(tipInput);
  const draftFee = parseDollarsToCents(feeInput);
  const draftDiscount = parseDollarsToCents(discountInput);
  const draftTotal = Math.max(0, subtotal + draftTax + draftTip + draftFee - draftDiscount);

  const multiPaidSum = participants.reduce(
    (sum, p) => sum + parseDollarsToCents(multiPaidInputs[p.id] ?? ""),
    0,
  );
  const multiPaidDiff = draftTotal - multiPaidSum;

  function applyTipPreset(pct: number) {
    const computed = Math.round((subtotal * pct) / 100);
    setTipInput(computed > 0 ? centsToInputString(computed) : "");
  }

  async function handleSave() {
    setSaving(true);
    try {
      await onUpdateSessionCharges({
        tax_cents: draftTax,
        tip_cents: draftTip,
        tip_split_mode: tipSplitMode,
        fee_cents: draftFee,
        discount_cents: draftDiscount,
      });

      const paidMap: Record<string, number> = {};
      if (multiPayer) {
        for (const p of participants) {
          paidMap[p.id] = parseDollarsToCents(multiPaidInputs[p.id] ?? "");
        }
      } else {
        for (const p of participants) {
          paidMap[p.id] = p.id === singlePayerId ? draftTotal : 0;
        }
      }
      await onUpdatePayers(paidMap);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const canEdit = isHost && isLive;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tax, tip, and payer settings"
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-bold">Tax, Tip &amp; Payer</h2>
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

        {/* Tip section */}
        <div className="mt-4 rounded-2xl border border-border bg-background p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <Percent className="h-3.5 w-3.5 text-emerald-600" />
              Tip
            </span>
            <span className="text-xs font-semibold tabular-nums text-muted">
              Subtotal {formatCents(subtotal)}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-5 gap-1.5">
            {TIP_PRESETS.map((pct) => {
              const target = Math.round((subtotal * pct) / 100);
              const selected = draftTip === target && (pct > 0 || draftTip === 0);
              return (
                <button
                  key={pct}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => applyTipPreset(pct)}
                  className={`h-9 rounded-xl text-xs font-semibold tabular-nums transition ${
                    selected
                      ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                      : "border border-border bg-surface text-foreground hover:bg-surface-subtle"
                  } disabled:opacity-60`}
                >
                  {pct}%
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-semibold text-muted">
                $
              </span>
              <input
                type="text"
                inputMode="decimal"
                disabled={!canEdit}
                value={tipInput}
                onChange={(e) => setTipInput(e.target.value)}
                placeholder="0.00"
                className="h-10 w-full rounded-xl border border-border bg-surface pr-3 pl-7 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
              />
            </div>
            <div className="flex rounded-xl border border-border bg-surface p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setTipSplitMode("proportional")}
                className={`rounded-lg px-2.5 py-1.5 transition ${
                  tipSplitMode === "proportional"
                    ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                    : "text-muted"
                }`}
              >
                Proportional
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setTipSplitMode("equal")}
                className={`rounded-lg px-2.5 py-1.5 transition ${
                  tipSplitMode === "equal"
                    ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                    : "text-muted"
                }`}
              >
                Equal
              </button>
            </div>
          </div>
        </div>

        {/* Tax, Fees, Discounts */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted">
              Tax ($)
            </label>
            <input
              type="text"
              inputMode="decimal"
              disabled={!canEdit}
              value={taxInput}
              onChange={(e) => setTaxInput(e.target.value)}
              placeholder="0.00"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted">
              Fees ($)
            </label>
            <input
              type="text"
              inputMode="decimal"
              disabled={!canEdit}
              value={feeInput}
              onChange={(e) => setFeeInput(e.target.value)}
              placeholder="0.00"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted">
              Discount ($)
            </label>
            <input
              type="text"
              inputMode="decimal"
              disabled={!canEdit}
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0.00"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-right text-sm font-semibold tabular-nums text-emerald-600 outline-none focus:border-zinc-950 disabled:opacity-60 dark:text-emerald-400 dark:focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Who Paid */}
        <div className="mt-4 rounded-2xl border border-border bg-background p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
              Who paid the bill?
            </span>
            {canEdit && participants.length > 1 && (
              <button
                type="button"
                onClick={() => setMultiPayer((prev) => !prev)}
                className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
              >
                <Users className="h-3 w-3" />
                {multiPayer ? "Single payer" : "Multiple payers"}
              </button>
            )}
          </div>

          {!multiPayer ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {participants.map((p) => {
                const selected = p.id === singlePayerId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setSinglePayerId(p.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? "border-zinc-950 bg-zinc-950 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                        : "border-border bg-surface text-foreground"
                    } disabled:opacity-70`}
                  >
                    <Avatar name={p.display_name} color={p.avatar_color} size="xs" />
                    <span>{p.display_name}</span>
                    {selected && <Check className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-2.5 space-y-2">
              {participants.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Avatar name={p.display_name} color={p.avatar_color} size="xs" />
                    <span className="text-xs font-semibold">{p.display_name}</span>
                  </div>
                  <div className="relative w-28">
                    <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={!canEdit}
                      value={multiPaidInputs[p.id] ?? ""}
                      onChange={(e) =>
                        setMultiPaidInputs((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      placeholder="0.00"
                      className="h-9 w-full rounded-xl border border-border bg-surface pr-2.5 pl-6 text-right text-xs font-semibold tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
                    />
                  </div>
                </div>
              ))}
              <div
                className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-semibold tabular-nums ${
                  multiPaidDiff === 0
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                <span>Total entered: {formatCents(multiPaidSum)}</span>
                <span>
                  {multiPaidDiff === 0
                    ? "Matches bill!"
                    : multiPaidDiff > 0
                      ? `${formatCents(multiPaidDiff)} left`
                      : `${formatCents(-multiPaidDiff)} over`}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between rounded-2xl bg-surface-subtle px-4 py-3">
          <span className="text-xs font-semibold text-muted">Bill Total</span>
          <span className="text-lg font-bold tabular-nums">{formatCents(draftTotal)}</span>
        </div>

        {canEdit ? (
          <button
            type="button"
            disabled={saving || (multiPayer && multiPaidDiff !== 0)}
            onClick={handleSave}
            className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-2xl bg-zinc-950 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-2xl border border-border bg-surface text-sm font-semibold"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}

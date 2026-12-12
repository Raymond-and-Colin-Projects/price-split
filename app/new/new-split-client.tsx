"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ListPlus,
  Plus,
  QrCode,
  Trash2,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  centsToInputString,
  formatCents,
  parseDollarsToCents,
} from "@/lib/format";
import type { NormalizedReceipt } from "@/lib/receipt-parser";
import { ReceiptScanner } from "@/components/receipt-scanner";
import { useToast } from "@/components/toast-provider";

type CreationTab = "scan" | "manual" | "quick";

interface DraftItem {
  id: string;
  name: string;
  quantity: string;
  priceInput: string;
}

interface NewSplitClientProps {
  isAuthenticated: boolean;
  defaultDisplayName: string;
  defaultTipBps: number;
}

export function NewSplitClient({
  isAuthenticated,
  defaultDisplayName,
  defaultTipBps,
}: NewSplitClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();

  const [authed, setAuthed] = useState(isAuthenticated);
  const [hostName, setHostName] = useState(
    defaultDisplayName !== "Guest" ? defaultDisplayName : "",
  );
  const [tab, setTab] = useState<CreationTab>("scan");

  const [title, setTitle] = useState("");
  const [items, setItems] = useState<DraftItem[]>([
    { id: "row-1", name: "", quantity: "1", priceInput: "" },
  ]);
  const [quickSubtotalInput, setQuickSubtotalInput] = useState("");
  const [taxInput, setTaxInput] = useState("");
  const [tipInput, setTipInput] = useState("");
  const [feeInput, setFeeInput] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [receiptTotalCents, setReceiptTotalCents] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const itemsSubtotalCents = items.reduce(
    (sum, item) =>
      item.name.trim() ? sum + parseDollarsToCents(item.priceInput) : sum,
    0,
  );
  const effectiveSubtotalCents =
    tab === "quick" ? parseDollarsToCents(quickSubtotalInput) : itemsSubtotalCents;
  const taxCents = parseDollarsToCents(taxInput);
  const tipCents = parseDollarsToCents(tipInput);
  const feeCents = parseDollarsToCents(feeInput);
  const discountCents = parseDollarsToCents(discountInput);
  const totalCents = Math.max(
    0,
    effectiveSubtotalCents + taxCents + tipCents + feeCents - discountCents,
  );
  const discrepancyCents =
    receiptTotalCents !== null ? totalCents - receiptTotalCents : null;

  async function ensureAuthenticated(): Promise<boolean> {
    if (authed) return true;
    const trimmed = hostName.trim() || "Host";
    const { data, error } = await supabase.auth.signInAnonymously({
      options: { data: { display_name: trimmed } },
    });
    if (error) {
      toast(error.message, "error");
      return false;
    }
    if (data.user) {
      await supabase
        .from("profiles")
        .update({ display_name: trimmed })
        .eq("id", data.user.id);
    }
    setAuthed(true);
    return true;
  }

  function handleReceiptParsed(receipt: NormalizedReceipt) {
    setTitle(receipt.merchant);
    if (receipt.items.length > 0) {
      setItems(
        receipt.items.map((it, idx) => ({
          id: `scanned-${idx}-${Date.now()}`,
          name: it.name,
          quantity: String(it.quantity),
          priceInput: centsToInputString(it.total_price_cents),
        })),
      );
    }
    setTaxInput(centsToInputString(receipt.tax_cents));
    // Pre-fill default tip if receipt didn't already include gratuity
    if (receipt.tip_cents > 0) {
      setTipInput(centsToInputString(receipt.tip_cents));
    } else if (defaultTipBps > 0 && receipt.subtotal_cents > 0) {
      setTipInput(
        centsToInputString(
          Math.round((receipt.subtotal_cents * defaultTipBps) / 10000),
        ),
      );
    }
    setFeeInput(centsToInputString(receipt.fee_cents));
    setDiscountInput(centsToInputString(receipt.discount_cents));
    setReceiptTotalCents(receipt.receipt_total_cents);
    setTab("manual");
  }

  function addRow() {
    setItems((prev) => [
      ...prev,
      { id: `row-${Date.now()}-${prev.length}`, name: "", quantity: "1", priceInput: "" },
    ]);
  }

  function updateRow(id: string, field: keyof DraftItem, value: string) {
    setItems((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function removeRow(id: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  }

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    try {
      const ok = await ensureAuthenticated();
      if (!ok) return;

      const validItems =
        tab === "quick"
          ? []
          : items
              .filter((r) => r.name.trim().length > 0)
              .map((r) => ({
                name: r.name.trim(),
                quantity: Math.max(1, Number.parseInt(r.quantity, 10) || 1),
                total_price_cents: parseDollarsToCents(r.priceInput),
              }));

      const splitMode = tab === "quick" ? "equal" : "itemized";
      const { data, error } = await supabase.rpc("create_split_session", {
        p_title: title.trim() || "Dinner Split",
        p_split_mode: splitMode,
        p_items: validItems,
        p_subtotal_cents: tab === "quick" ? parseDollarsToCents(quickSubtotalInput) : 0,
        p_tax_cents: taxCents,
        p_tip_cents: tipCents,
        p_fee_cents: feeCents,
        p_discount_cents: discountCents,
        p_receipt_total_cents: receiptTotalCents ?? undefined,
      });

      if (error) throw error;
      const result = data as { join_code?: string } | null;
      if (!result?.join_code) throw new Error("Failed to create table session");

      toast("Live table started!", "success");
      router.push(`/s/${result.join_code}?qr=1`);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Could not create split session",
        "error",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="px-4 py-5 pb-28">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Start a Live Split</h1>
          <p className="text-xs text-muted">
            Get a QR code for your table to scan and claim items live
          </p>
        </div>
        <Link
          href="/join"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold"
        >
          <QrCode className="h-3.5 w-3.5" />
          Join
        </Link>
      </div>

      {/* Zero-friction guest host name if not signed in yet */}
      {!authed && (
        <div className="mt-4 rounded-2xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="host-name"
              className="text-xs font-semibold text-foreground"
            >
              Your name (host)
            </label>
            <Link
              href="/login?next=/new"
              className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
            >
              Sign in instead
            </Link>
          </div>
          <input
            id="host-name"
            type="text"
            value={hostName}
            onChange={(e) => setHostName(e.target.value)}
            placeholder="e.g. Raymond"
            maxLength={60}
            className="mt-2 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
          />
        </div>
      )}

      {/* Creation Mode Tabs */}
      <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl bg-surface-subtle p-1">
        {(
          [
            ["scan", "Scan Receipt", Camera],
            ["manual", "Itemized", ListPlus],
            ["quick", "Quick Total", Zap],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              tab === key
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Scan Receipt View */}
      {tab === "scan" && (
        <div className="mt-4 space-y-3">
          <ReceiptScanner
            onEnsureAuth={ensureAuthenticated}
            onParsed={handleReceiptParsed}
          />
          <button
            type="button"
            onClick={() => setTab("manual")}
            className="w-full py-2 text-center text-xs font-semibold text-muted underline hover:text-foreground"
          >
            Skip scan and enter items manually
          </button>
        </div>
      )}

      {/* Form for Manual Items or Quick Total */}
      {tab !== "scan" && (
        <form onSubmit={handleCreateSession} className="mt-4 space-y-4">
          {discrepancyCents !== null && discrepancyCents !== 0 && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Math Check: calculated total ({formatCents(totalCents)}) differs from printed receipt (
                {formatCents(receiptTotalCents ?? 0)}) by{" "}
                <strong>{formatCents(Math.abs(discrepancyCents))}</strong>. Review lines below.
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="split-title"
              className="mb-1.5 block text-xs font-semibold text-muted"
            >
              Restaurant or outing name
            </label>
            <input
              id="split-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sushi Den, Friday Drinks"
              maxLength={120}
              className="h-12 w-full rounded-2xl border border-border bg-surface px-4 text-sm font-medium outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
            />
          </div>

          {tab === "manual" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted">
                  Bill Items (or add live at the table)
                </span>
                <button
                  type="button"
                  onClick={() => setTab("scan")}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                >
                  Re-scan receipt
                </button>
              </div>

              {items.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center gap-1.5 rounded-2xl border border-border bg-surface p-2"
                >
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) => updateRow(row.id, "name", e.target.value)}
                    placeholder="Dish or drink"
                    className="h-9 min-w-0 flex-1 rounded-xl bg-background px-2.5 text-sm outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={row.quantity}
                    onChange={(e) => updateRow(row.id, "quantity", e.target.value)}
                    aria-label="Quantity"
                    className="h-9 w-12 rounded-xl bg-background px-1.5 text-center text-xs font-semibold tabular-nums outline-none"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={row.priceInput}
                    onChange={(e) => updateRow(row.id, "priceInput", e.target.value)}
                    placeholder="$0.00"
                    aria-label="Price"
                    className="h-9 w-22 rounded-xl bg-background px-2.5 text-right text-sm font-semibold tabular-nums outline-none"
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      className="inline-flex h-9 w-8 items-center justify-center rounded-xl text-muted hover:text-rose-500"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={addRow}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-zinc-300 bg-surface text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add another item
              </button>
            </div>
          ) : (
            <div>
              <label
                htmlFor="quick-subtotal"
                className="mb-1.5 block text-xs font-semibold text-muted"
              >
                Bill subtotal ($)
              </label>
              <input
                id="quick-subtotal"
                type="text"
                inputMode="decimal"
                value={quickSubtotalInput}
                onChange={(e) => setQuickSubtotalInput(e.target.value)}
                placeholder="0.00"
                required
                className="h-14 w-full rounded-2xl border border-border bg-surface px-4 text-right text-2xl font-bold tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
              />
            </div>
          )}

          {/* Tax & Tip */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">
                Tax ($)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={taxInput}
                onChange={(e) => setTaxInput(e.target.value)}
                placeholder="0.00"
                className="h-11 w-full rounded-2xl border border-border bg-surface px-3.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-muted">Tip ($)</label>
                {effectiveSubtotalCents > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setTipInput(
                        centsToInputString(
                          Math.round((effectiveSubtotalCents * 18) / 100),
                        ),
                      )
                    }
                    className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                  >
                    +18%
                  </button>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={tipInput}
                onChange={(e) => setTipInput(e.target.value)}
                placeholder="0.00"
                className="h-11 w-full rounded-2xl border border-border bg-surface px-3.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-surface-subtle px-4 py-3">
            <span className="text-xs font-semibold text-muted">Estimated Bill Total</span>
            <span className="text-lg font-bold tabular-nums">
              {formatCents(totalCents)}
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
          >
            <QrCode className="h-4 w-4" />
            {submitting ? "Creating table…" : "Start Live Table & Show QR"}
            {!submitting && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      )}
    </div>
  );
}

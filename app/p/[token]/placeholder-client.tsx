"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatCents } from "@/lib/format";
import { buildCashAppUrl, buildVenmoUrl } from "@/lib/payment-links";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast-provider";
import type { PlaceholderSummary } from "@/lib/types";

interface PlaceholderClientProps {
  token: string;
  summary: PlaceholderSummary;
  isSignedIn: boolean;
}

export function PlaceholderClient({
  token,
  summary,
  isSignedIn,
}: PlaceholderClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();
  const [claiming, setClaiming] = useState(false);

  const totalOwedCents = summary.owed_entries.reduce(
    (s, e) => s + e.amount_cents,
    0,
  );

  async function handleClaim() {
    setClaiming(true);
    try {
      if (!isSignedIn) {
        const { error: anonErr } = await supabase.auth.signInAnonymously({
          options: { data: { display_name: summary.display_name } },
        });
        if (anonErr) throw anonErr;
      }

      const { data, error } = await supabase.rpc("claim_placeholder_by_token", {
        p_claim_token: token,
      });
      if (error) throw error;

      const res = data as { join_code?: string } | null;
      toast("Claimed split into your account!", "success");
      router.push(res?.join_code ? `/s/${res.join_code}` : "/");
      router.refresh();
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Could not claim this spot",
        "error",
      );
    } finally {
      setClaiming(false);
    }
  }

  async function copyZelle(handle: string) {
    try {
      await navigator.clipboard.writeText(handle);
      toast("Zelle handle copied", "success");
    } catch {
      toast("Could not copy", "error");
    }
  }

  return (
    <div className="min-h-dvh space-y-5 px-5 py-7">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold tracking-wider text-emerald-600 uppercase dark:text-emerald-400">
          Price Split Receipt
        </span>
        <Link href="/" className="text-xs font-semibold text-muted">
          Open App
        </Link>
      </div>

      {/* Hero Summary */}
      <div className="rounded-3xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <Avatar
            name={summary.display_name}
            color={summary.avatar_color}
            size="lg"
          />
          <div>
            <p className="text-xs text-muted">Split breakdown for</p>
            <h1 className="text-xl font-bold tracking-tight">
              {summary.display_name}
            </h1>
            <p className="text-xs text-muted">
              {summary.title} · Hosted by {summary.host.display_name}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between border-t border-border pt-4">
          <span className="text-xs font-semibold text-muted">
            {summary.status === "locked" ? "Amount owed" : "Split still live"}
          </span>
          <span className="text-2xl font-bold tabular-nums">
            {summary.status === "locked"
              ? formatCents(totalOwedCents)
              : "Live"}
          </span>
        </div>
      </div>

      {/* Claimed Items */}
      {summary.claimed_items.length > 0 && (
        <section>
          <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">
            Your items
          </h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {summary.claimed_items.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className="flex items-center justify-between px-3.5 py-3 text-sm"
              >
                <div className="min-w-0 pr-3">
                  <div className="truncate font-medium">{item.name}</div>
                  {item.total_shares > item.your_shares && (
                    <div className="text-[11px] text-muted tabular-nums">
                      Split {item.your_shares}/{item.total_shares} of{" "}
                      {formatCents(item.total_price_cents)}
                    </div>
                  )}
                </div>
                <span className="shrink-0 font-semibold tabular-nums">
                  {formatCents(
                    Math.round(
                      (item.total_price_cents * item.your_shares) /
                        Math.max(1, item.total_shares),
                    ),
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Payment links for each creditor owed */}
      {summary.owed_entries.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-semibold tracking-wider text-muted uppercase">
            Pay directly
          </h2>
          {summary.owed_entries.map((entry) => {
            const venmo = entry.creditor_venmo
              ? buildVenmoUrl(entry.creditor_venmo, entry.amount_cents, summary.title)
              : null;
            const cashapp = entry.creditor_cashapp
              ? buildCashAppUrl(entry.creditor_cashapp, entry.amount_cents)
              : null;
            return (
              <div
                key={entry.id}
                className="rounded-2xl border border-border bg-surface p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">
                    Pay {entry.creditor_name}
                  </span>
                  <span className="text-base font-bold tabular-nums">
                    {formatCents(entry.amount_cents)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {venmo && (
                    <a
                      href={venmo.webUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-white"
                    >
                      Venmo
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {cashapp && (
                    <a
                      href={cashapp}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white"
                    >
                      Cash App
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {entry.creditor_zelle && (
                    <button
                      type="button"
                      onClick={() => copyZelle(entry.creditor_zelle!)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Zelle: {entry.creditor_zelle}
                    </button>
                  )}
                  {!venmo && !cashapp && !entry.creditor_zelle && (
                    <p className="text-xs text-muted">
                      Ask {entry.creditor_name} for their preferred payment handle.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Claim into account CTA */}
      {!summary.is_claimed ? (
        <div className="rounded-3xl border border-emerald-200/80 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            Claim this split to track &amp; settle in-app
          </div>
          <p className="mt-1 text-xs text-emerald-900/80 dark:text-emerald-300/80">
            Claiming links this receipt to your Price Split balance so you can mark payments as sent and track future outings.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              disabled={claiming}
              onClick={handleClaim}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-xs font-semibold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
            >
              <UserCheck className="h-4 w-4" />
              {claiming
                ? "Claiming…"
                : isSignedIn
                  ? "Claim Into My Account"
                  : `Claim as ${summary.display_name}`}
            </button>
            {!isSignedIn && (
              <Link
                href={`/login?next=${encodeURIComponent(`/p/${token}`)}`}
                className="inline-flex h-10 w-full items-center justify-center rounded-2xl border border-border bg-surface text-xs font-semibold"
              >
                Sign in with an existing account first
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-3.5 text-xs font-medium text-muted">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          This spot has already been claimed by an account.
        </div>
      )}
    </div>
  );
}

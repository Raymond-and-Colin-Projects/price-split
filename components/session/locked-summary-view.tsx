"use client";

import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { formatCents } from "@/lib/format";
import { buildCashAppUrl, buildVenmoUrl } from "@/lib/payment-links";
import type { SplitComputation } from "@/lib/split-engine";
import type { Profile, SessionParticipant, SplitSession } from "@/lib/types";
import { useToast } from "@/components/toast-provider";

interface LockedSummaryViewProps {
  session: SplitSession;
  participants: SessionParticipant[];
  profilesById: Map<string, Profile>;
  computation: SplitComputation;
  myParticipantId: string | null;
  isHost: boolean;
  isAnonymousUser: boolean;
  onReopen: () => Promise<void>;
  reopening: boolean;
}

export function LockedSummaryView({
  session,
  participants,
  profilesById,
  computation,
  myParticipantId,
  isHost,
  isAnonymousUser,
  onReopen,
  reopening,
}: LockedSummaryViewProps) {
  const { toast } = useToast();
  const participantsById = new Map(participants.map((p) => [p.id, p]));
  const myBreakdown = myParticipantId ? computation.breakdowns[myParticipantId] : null;

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} copied`, "success");
    } catch {
      toast("Could not copy", "error");
    }
  }

  return (
    <div className="space-y-4 px-4 py-5 pb-28">
      {/* Status Hero */}
      <div className="rounded-3xl border border-emerald-200/80 bg-emerald-50/70 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <Lock className="h-3 w-3" />
            Finalized &amp; Posted
          </span>
          <span className="text-xs font-semibold tabular-nums text-muted">
            Bill {formatCents(computation.billTotalCents)}
          </span>
        </div>

        <h2 className="mt-3 text-xl font-bold tracking-tight">{session.title}</h2>

        {myBreakdown && (
          <div className="mt-3 flex items-baseline justify-between border-t border-emerald-200/70 pt-3 dark:border-emerald-900/50">
            <span className="text-xs font-medium text-muted">Your final share</span>
            <span className="text-2xl font-bold tabular-nums">
              {formatCents(myBreakdown.totalOwedCents)}
            </span>
          </div>
        )}
      </div>

      {/* Anonymous guest upgrade CTA */}
      {isAnonymousUser && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-surface p-4 shadow-xs dark:border-zinc-800">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              Save your balance history
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Create a free account to track who still owes you across outings.
            </p>
          </div>
          <Link
            href="/login?upgrade=1&next=/"
            className="shrink-0 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
          >
            Save
          </Link>
        </div>
      )}

      {/* Transfers / Who Owes Whom */}
      <section>
        <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
          Who owes whom
        </h3>

        {computation.transfers.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-surface p-4 text-sm font-medium">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            Everyone is already even on this bill!
          </div>
        ) : (
          <div className="space-y-2.5">
            {computation.transfers.map((transfer, idx) => {
              const debtor = participantsById.get(transfer.debtorParticipantId);
              const creditor = participantsById.get(transfer.creditorParticipantId);
              if (!debtor || !creditor) return null;

              const creditorProfile = creditor.profile_id
                ? profilesById.get(creditor.profile_id)
                : undefined;
              const isMeDebtor = debtor.id === myParticipantId;
              const isPlaceholderDebtor = debtor.role === "placeholder";
              const venmo = creditorProfile?.venmo_handle
                ? buildVenmoUrl(
                    creditorProfile.venmo_handle,
                    transfer.amountCents,
                    session.title,
                  )
                : null;
              const cashapp = creditorProfile?.cashapp_handle
                ? buildCashAppUrl(creditorProfile.cashapp_handle, transfer.amountCents)
                : null;

              return (
                <div
                  key={`${transfer.debtorParticipantId}-${transfer.creditorParticipantId}-${idx}`}
                  className="rounded-2xl border border-border bg-surface p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        name={debtor.display_name}
                        color={debtor.avatar_color}
                        size="sm"
                      />
                      <span className="truncate text-sm font-semibold">
                        {isMeDebtor ? "You" : debtor.display_name}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                      <Avatar
                        name={creditor.display_name}
                        color={creditor.avatar_color}
                        size="sm"
                      />
                      <span className="truncate text-sm font-semibold">
                        {creditor.id === myParticipantId ? "You" : creditor.display_name}
                      </span>
                    </div>
                    <span className="shrink-0 text-base font-bold tabular-nums">
                      {formatCents(transfer.amountCents)}
                    </span>
                  </div>

                  {/* Quick payment deep links when you owe this person */}
                  {isMeDebtor && (venmo || cashapp || creditorProfile?.zelle_handle) && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                      {venmo && (
                        <a
                          href={venmo.webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white"
                        >
                          Pay on Venmo
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {cashapp && (
                        <a
                          href={cashapp}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white"
                        >
                          Cash App
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {creditorProfile?.zelle_handle && (
                        <button
                          type="button"
                          onClick={() =>
                            copyText(creditorProfile.zelle_handle!, "Zelle handle")
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                        >
                          <Copy className="h-3 w-3" />
                          Zelle: {creditorProfile.zelle_handle}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Shareable payment & claim link for offline placeholder friends */}
                  {isPlaceholderDebtor && isHost && (
                    <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                      <span className="text-[11px] text-muted">
                        Offline guest — send their receipt &amp; pay link
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `${window.location.origin}/p/${debtor.claim_token}`,
                            `${debtor.display_name}'s pay link`,
                          )
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-[11px] font-semibold"
                      >
                        <Link2 className="h-3 w-3" />
                        Copy Link
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Per-person full totals */}
      <section>
        <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
          Full table breakdown
        </h3>
        <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {computation.orderedBreakdowns.map((b) => {
            const part = participantsById.get(b.participantId);
            if (!part) return null;
            return (
              <div
                key={b.participantId}
                className="flex items-center justify-between px-3.5 py-3 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar name={part.display_name} color={part.avatar_color} size="sm" />
                  <div>
                    <div className="font-semibold">
                      {part.id === myParticipantId ? "You" : part.display_name}
                    </div>
                    <div className="text-[11px] text-muted tabular-nums">
                      Sub {formatCents(b.baseSubtotalCents)} · Tax {formatCents(b.taxCents)} · Tip{" "}
                      {formatCents(b.tipCents)}
                    </div>
                  </div>
                </div>
                <span className="font-bold tabular-nums">
                  {formatCents(b.totalOwedCents)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Actions */}
      <div className="flex flex-col gap-2.5 pt-2">
        <Link
          href="/"
          className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-zinc-950 text-sm font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
        >
          Go to Balances Dashboard
        </Link>
        {isHost && (
          <button
            type="button"
            disabled={reopening}
            onClick={onReopen}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-xs font-semibold text-muted transition hover:text-foreground disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {reopening ? "Reopening…" : "Reopen & Edit Split"}
          </button>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { Check, CreditCard, Crown, Link2, Plus, Trash2, UserPlus, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { AVATAR_COLORS, formatCents } from "@/lib/format";
import type { SessionParticipant } from "@/lib/types";
import type { ParticipantBreakdown } from "@/lib/split-engine";
import { useToast } from "@/components/toast-provider";

interface ParticipantRailProps {
  participants: SessionParticipant[];
  breakdowns: Record<string, ParticipantBreakdown>;
  onlineProfileIds: Set<string>;
  myParticipantId: string | null;
  activeParticipantId: string | null;
  isHost: boolean;
  isLive: boolean;
  onSelectActiveParticipant: (participantId: string) => void;
  onAddPlaceholder: (displayName: string, avatarColor: string) => Promise<void>;
  onRemovePlaceholder: (participantId: string) => Promise<void>;
  onInspectParticipant: (participantId: string) => void;
}

export function ParticipantRail({
  participants,
  breakdowns,
  onlineProfileIds,
  myParticipantId,
  activeParticipantId,
  isHost,
  isLive,
  onSelectActiveParticipant,
  onAddPlaceholder,
  onRemovePlaceholder,
  onInspectParticipant,
}: ParticipantRailProps) {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(
    AVATAR_COLORS[participants.length % AVATAR_COLORS.length],
  );
  const [busy, setBusy] = useState(false);

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onAddPlaceholder(trimmed, color);
      setName("");
      setColor(AVATAR_COLORS[(participants.length + 1) % AVATAR_COLORS.length]);
      setAdding(false);
    } finally {
      setBusy(false);
    }
  }

  async function copyClaimLink(p: SessionParticipant) {
    const url = `${window.location.origin}/p/${p.claim_token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(`Copied claim link for ${p.display_name}`, "success");
    } catch {
      toast("Could not copy link", "error");
    }
  }

  return (
    <section aria-label="Diners at this table" className="px-4 pt-3 pb-2">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">
          At the table ({participants.length})
        </span>
        {isHost && isLive && activeParticipantId !== myParticipantId && (
          <button
            type="button"
            onClick={() => myParticipantId && onSelectActiveParticipant(myParticipantId)}
            className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
          >
            Back to claiming as You
          </button>
        )}
      </div>

      <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
        {participants.map((p) => {
          const isOnline = p.profile_id ? onlineProfileIds.has(p.profile_id) : false;
          const isMe = p.id === myParticipantId;
          const isActiveClaimer = p.id === activeParticipantId;
          const owed = breakdowns[p.id]?.totalOwedCents ?? 0;
          const isPayer = (breakdowns[p.id]?.paidCents ?? 0) > 0;

          return (
            <div
              key={p.id}
              className={`group relative flex shrink-0 items-center gap-2 rounded-2xl border px-2.5 py-1.5 transition ${
                isActiveClaimer && isHost && isLive
                  ? "border-zinc-950 bg-zinc-950 text-white shadow-sm dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-white"
                  : "border-border bg-surface text-foreground"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (isHost && isLive) {
                    onSelectActiveParticipant(p.id);
                  } else {
                    onInspectParticipant(p.id);
                  }
                }}
                className="flex items-center gap-2 text-left"
              >
                <div className="relative">
                  <Avatar name={p.display_name} color={p.avatar_color} size="sm" />
                  {p.is_ready ? (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-white dark:ring-zinc-950"
                      title="Ready"
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  ) : isOnline ? (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-950"
                      title="Online"
                    />
                  ) : null}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="max-w-[84px] truncate text-xs font-semibold">
                      {isMe ? "You" : p.display_name}
                    </span>
                    {p.role === "host" && (
                      <Crown className="h-3 w-3 shrink-0 text-amber-500" />
                    )}
                    {isPayer && (
                      <CreditCard className="h-3 w-3 shrink-0 text-emerald-500" />
                    )}
                  </div>
                  <div
                    className={`tabular-nums text-[11px] font-medium ${
                      isActiveClaimer && isHost && isLive
                        ? "text-zinc-300 dark:text-emerald-300"
                        : "text-muted"
                    }`}
                  >
                    {formatCents(owed)}
                    {p.role === "placeholder" && " · offline"}
                  </div>
                </div>
              </button>

              {p.role === "placeholder" && isHost && (
                <div className="ml-0.5 flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => copyClaimLink(p)}
                    className={`rounded-lg p-1 transition ${
                      isActiveClaimer && isLive
                        ? "text-zinc-300 hover:bg-white/10"
                        : "text-muted hover:bg-surface-subtle"
                    }`}
                    title={`Copy claim link for ${p.display_name}`}
                    aria-label={`Copy claim link for ${p.display_name}`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                  </button>
                  {isLive && (
                    <button
                      type="button"
                      onClick={() => onRemovePlaceholder(p.id)}
                      className={`rounded-lg p-1 transition ${
                        isActiveClaimer
                          ? "text-zinc-300 hover:bg-white/10"
                          : "text-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                      }`}
                      title={`Remove ${p.display_name}`}
                      aria-label={`Remove ${p.display_name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {isHost && isLive && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex h-[46px] shrink-0 items-center gap-1.5 rounded-2xl border border-dashed border-zinc-300 bg-surface px-3 text-xs font-semibold text-zinc-600 transition hover:border-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <Plus className="h-3.5 w-3.5" />
            Add diner
          </button>
        )}
      </div>

      {isHost && isLive && activeParticipantId && activeParticipantId !== myParticipantId && (
        <div className="mt-2 flex items-center justify-between rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            Tap items to assign to{" "}
            <strong>
              {participants.find((p) => p.id === activeParticipantId)?.display_name}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => myParticipantId && onSelectActiveParticipant(myParticipantId)}
            className="font-semibold underline"
          >
            Done
          </button>
        </div>
      )}

      {adding && (
        <form
          onSubmit={handleAddSubmit}
          className="mt-2.5 rounded-2xl border border-border bg-surface p-3 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <UserPlus className="h-3.5 w-3.5 text-emerald-600" />
              Add offline diner (no phone needed)
            </span>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="rounded-lg p-1 text-muted hover:bg-surface-subtle"
              aria-label="Cancel add diner"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Friend's name (e.g. Sam)"
              maxLength={60}
              autoFocus
              required
              className="h-10 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="h-10 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
            >
              {busy ? "Adding…" : "Add"}
            </button>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-5 w-5 rounded-full transition-transform ${
                  color === c ? "scale-110 ring-2 ring-zinc-900 ring-offset-1 dark:ring-white dark:ring-offset-zinc-950" : ""
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Pick color ${c}`}
              />
            ))}
          </div>
        </form>
      )}
    </section>
  );
}

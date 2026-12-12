"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Users, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AVATAR_COLORS } from "@/lib/format";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast-provider";
import type { SessionPreview } from "@/lib/types";

interface QrJoinClientProps {
  preview: SessionPreview;
  signedInUser: {
    id: string;
    displayName: string;
    avatarColor: string;
    isAnonymous: boolean;
  } | null;
}

export function QrJoinClient({ preview, signedInUser }: QrJoinClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();

  const [displayName, setDisplayName] = useState(
    signedInUser && signedInUser.displayName !== "Guest"
      ? signedInUser.displayName
      : "",
  );
  const [avatarColor, setAvatarColor] = useState<string>(
    signedInUser?.avatarColor ?? AVATAR_COLORS[1],
  );
  const [selectedPlaceholderId, setSelectedPlaceholderId] = useState<string | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (preview.status !== "live") {
      toast("This table split is already finalized", "error");
      return;
    }

    const pickedPlaceholder = preview.placeholders.find(
      (p) => p.id === selectedPlaceholderId,
    );
    const trimmedName =
      displayName.trim() || pickedPlaceholder?.display_name || "";

    if (!signedInUser && !trimmedName) {
      toast("Enter your name so the table knows who you are", "error");
      return;
    }

    setBusy(true);
    try {
      if (!signedInUser) {
        const { error: anonErr } = await supabase.auth.signInAnonymously({
          options: {
            data: { display_name: trimmedName },
          },
        });
        if (anonErr) throw anonErr;
      }

      const { error: joinErr } = await supabase.rpc("join_session_by_code", {
        p_join_code: preview.join_code,
        p_display_name: trimmedName || undefined,
        p_avatar_color: avatarColor,
        p_claim_placeholder_id: selectedPlaceholderId ?? undefined,
      });
      if (joinErr) throw joinErr;

      toast(`Joined ${preview.title}!`, "success");
      router.replace(`/s/${preview.join_code}`);
      router.refresh();
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Could not join this session",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-between px-5 py-8">
      <div>
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            Table {preview.join_code}
          </span>
          <Link href="/" className="text-xs font-semibold text-muted hover:text-foreground">
            Price Split
          </Link>
        </div>

        <div className="mt-6 rounded-3xl border border-border bg-surface p-5 shadow-xs">
          <p className="text-xs font-medium text-muted">
            {preview.host_name} invited you to split
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {preview.title}
          </h1>
          <div className="mt-3 flex items-center gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <Users className="h-3.5 w-3.5 text-emerald-600" />
              {preview.participant_count}{" "}
              {preview.participant_count === 1 ? "person" : "people"} at table
            </span>
            <span>·</span>
            <span className="capitalize">{preview.split_mode} split</span>
          </div>
        </div>

        {preview.status !== "live" ? (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            This table split has already been finalized and is closed to new guests.
          </div>
        ) : (
          <form onSubmit={handleJoin} className="mt-6 space-y-5">
            {preview.placeholders.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold text-muted">
                  Already added by the host? Claim your spot:
                </p>
                <div className="flex flex-wrap gap-2">
                  {preview.placeholders.map((ph) => {
                    const selected = selectedPlaceholderId === ph.id;
                    return (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() => {
                          if (selected) {
                            setSelectedPlaceholderId(null);
                          } else {
                            setSelectedPlaceholderId(ph.id);
                            if (!displayName.trim()) {
                              setDisplayName(ph.display_name);
                            }
                            setAvatarColor(ph.avatar_color);
                          }
                        }}
                        className={`inline-flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
                          selected
                            ? "border-zinc-950 bg-zinc-950 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                            : "border-border bg-surface text-foreground"
                        }`}
                      >
                        <Avatar name={ph.display_name} color={ph.avatar_color} size="xs" />
                        <span>I&apos;m {ph.display_name}</span>
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="guest-name"
                className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-400"
              >
                What should the table call you?
              </label>
              <input
                id="guest-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your first name (e.g. Maya)"
                maxLength={60}
                autoFocus={!signedInUser}
                required={!selectedPlaceholderId && !signedInUser}
                className="h-13 w-full rounded-2xl border border-border bg-surface px-4 text-base font-medium outline-none transition focus:border-zinc-950 dark:focus:border-emerald-500"
              />
              <div className="mt-3 flex items-center gap-2">
                <span className="text-xs text-muted">Badge color:</span>
                <div className="flex gap-1.5">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatarColor(c)}
                      className={`h-6 w-6 rounded-full transition-transform ${
                        avatarColor === c
                          ? "scale-110 ring-2 ring-zinc-900 ring-offset-2 dark:ring-white dark:ring-offset-zinc-950"
                          : ""
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
            >
              {busy
                ? "Joining table…"
                : selectedPlaceholderId
                  ? "Claim Spot & Join Table"
                  : "Join Table Now"}
              {!busy && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        )}
      </div>

      <div className="pt-8 text-center">
        {!signedInUser ? (
          <p className="text-xs text-muted">
            <Sparkles className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
            No account needed—or{" "}
            <Link
              href={`/login?next=${encodeURIComponent(`/j/${preview.join_code}`)}`}
              className="font-semibold text-foreground underline"
            >
              sign in to your account
            </Link>
          </p>
        ) : (
          <p className="text-xs text-muted">
            Joining as <strong>{signedInUser.displayName}</strong>
            {signedInUser.isAnonymous ? " (Guest session)" : ""}
          </p>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, LogOut, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AVATAR_COLORS } from "@/lib/format";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast-provider";
import type { Profile } from "@/lib/types";

interface AccountClientProps {
  profile: Profile;
  email: string | null;
  isAnonymous: boolean;
}

const TIP_OPTIONS = [1500, 1800, 2000, 2200];

export function AccountClient({
  profile,
  email,
  isAnonymous,
}: AccountClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color);
  const [venmoHandle, setVenmoHandle] = useState(profile.venmo_handle ?? "");
  const [zelleHandle, setZelleHandle] = useState(profile.zelle_handle ?? "");
  const [cashappHandle, setCashappHandle] = useState(profile.cashapp_handle ?? "");
  const [defaultTipBps, setDefaultTipBps] = useState(profile.default_tip_bps);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast("Display name cannot be empty", "error");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: trimmedName,
          avatar_color: avatarColor,
          venmo_handle: venmoHandle.trim() || null,
          zelle_handle: zelleHandle.trim() || null,
          cashapp_handle: cashappHandle.trim() || null,
          default_tip_bps: defaultTipBps,
        })
        .eq("id", profile.id);
      if (error) throw error;
      toast("Profile & payment handles saved", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save profile", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    toast("Signed out", "info");
    router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-5 px-4 py-5 pb-28">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Account</h1>
          <p className="text-xs text-muted">
            {isAnonymous
              ? "Anonymous guest session"
              : email ?? "Signed-in account"}
          </p>
        </div>
        <Avatar name={displayName || "G"} color={avatarColor} size="md" />
      </header>

      {/* Guest Upgrade Banner */}
      {isAnonymous && (
        <div className="rounded-3xl border border-emerald-300/80 bg-emerald-50/80 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-950 dark:text-emerald-200">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            Upgrade to a permanent account
          </div>
          <p className="mt-1 text-xs leading-relaxed text-emerald-900/80 dark:text-emerald-300/80">
            Right now you&apos;re using a browser-only guest session. Link an email so your balances, payment handles, and history stay safe across devices.
          </p>
          <Link
            href="/login?upgrade=1&next=/account"
            className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl bg-zinc-950 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
          >
            Link Email &amp; Keep My Balances
          </Link>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Identity */}
        <section className="space-y-3.5 rounded-3xl border border-border bg-surface p-4">
          <h2 className="text-xs font-bold tracking-wider text-muted uppercase">
            Profile
          </h2>
          <div>
            <label
              htmlFor="acc-name"
              className="mb-1 block text-xs font-semibold text-muted"
            >
              Display name
            </label>
            <input
              id="acc-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={60}
              required
              className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm font-medium outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
            />
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold text-muted">
              Avatar color
            </span>
            <div className="flex gap-2">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAvatarColor(c)}
                  className={`h-7 w-7 rounded-full transition-transform ${
                    avatarColor === c
                      ? "scale-110 ring-2 ring-zinc-950 ring-offset-2 dark:ring-white dark:ring-offset-zinc-950"
                      : ""
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold text-muted">
              Default tip suggestion
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {TIP_OPTIONS.map((bps) => (
                <button
                  key={bps}
                  type="button"
                  onClick={() => setDefaultTipBps(bps)}
                  className={`h-9 rounded-xl text-xs font-semibold tabular-nums transition ${
                    defaultTipBps === bps
                      ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                      : "border border-border bg-background text-muted"
                  }`}
                >
                  {bps / 100}%
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Payment Handles */}
        <section className="space-y-3 rounded-3xl border border-border bg-surface p-4">
          <div className="flex items-center gap-1.5">
            <Wallet className="h-4 w-4 text-emerald-600" />
            <h2 className="text-xs font-bold tracking-wider text-muted uppercase">
              Payment Handles
            </h2>
          </div>
          <p className="text-xs text-muted">
            Shown as 1-tap pay links to friends when they settle up with you.
          </p>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">
              Venmo username
            </label>
            <input
              type="text"
              value={venmoHandle}
              onChange={(e) => setVenmoHandle(e.target.value)}
              placeholder="@your-venmo"
              className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">
              Zelle (phone or email)
            </label>
            <input
              type="text"
              value={zelleHandle}
              onChange={(e) => setZelleHandle(e.target.value)}
              placeholder="name@email.com or 555-123-4567"
              className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">
              Cash App $cashtag
            </label>
            <input
              type="text"
              value={cashappHandle}
              onChange={(e) => setCashappHandle(e.target.value)}
              placeholder="$yourcashtag"
              className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
            />
          </div>
        </section>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
        >
          <Check className="h-4 w-4" />
          {saving ? "Saving…" : "Save Changes"}
        </button>
      </form>

      <div className="pt-2">
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
        {!isAnonymous && (
          <p className="mt-3 flex items-center justify-center gap-1 text-[11px] text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Account protected by Supabase Auth &amp; Postgres RLS
          </p>
        )}
      </div>
    </div>
  );
}

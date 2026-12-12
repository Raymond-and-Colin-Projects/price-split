import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Camera, QrCode, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import type { UserBalancesResponse } from "@/lib/types";
import { BalancesDashboard } from "@/components/ledger/balances-dashboard";

function LandingView() {
  return (
    <div className="flex min-h-dvh flex-col justify-between px-5 py-8 pb-28">
      <div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="text-base font-bold tracking-tight">Price Split</span>
          </div>
          <Link
            href="/login"
            className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold transition hover:bg-surface-subtle"
          >
            Sign in
          </Link>
        </div>

        <div className="mt-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            Live at-the-table splitting
          </span>
          <h1 className="mt-4 text-3xl leading-[1.12] font-bold tracking-tight">
            Split the check in seconds. Track who owes whom to the penny.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Snap the receipt, flash a QR code across the table, and let everyone tap what they ordered in real time—no app download required.
          </p>
        </div>

        <div className="mt-7 flex flex-col gap-3">
          <Link
            href="/new"
            className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white shadow-sm transition active:scale-[0.99] dark:bg-emerald-500 dark:text-zinc-950"
          >
            Start a Live Table Split
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/join"
            className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-sm font-semibold transition active:scale-[0.99]"
          >
            <QrCode className="h-4 w-4" />
            Join via QR or Code
          </Link>
        </div>

        <div className="mt-9 grid gap-3">
          {[
            {
              icon: Camera,
              title: "AI Receipt Scan",
              desc: "Snap the receipt to auto-extract items, tax, and tip with live math verification.",
            },
            {
              icon: QrCode,
              title: "Multiplayer QR Claiming",
              desc: "Tablemates scan and tap their plates live—even without creating an account.",
            },
            {
              icon: Wallet,
              title: "Running Net IOU Ledger",
              desc: "Auto-nets balances across outings with 1-tap Venmo, Zelle & Cash App links.",
            },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="flex items-start gap-3.5 rounded-2xl border border-border bg-surface p-4"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-emerald-600 dark:text-emerald-400">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-bold">{title}</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
        Exact integer-cent math · Zero rounding drift
      </p>
    </div>
  );
}

async function HomeContent() {
  const current = await getCurrentProfile();
  if (!current) {
    return <LandingView />;
  }

  const supabase = await createClient();
  const [{ data: rawBalances }, { data: liveSessions }] = await Promise.all([
    supabase.rpc("get_user_balances"),
    supabase
      .from("split_sessions")
      .select("*")
      .eq("status", "live")
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const balances: UserBalancesResponse = (rawBalances as unknown as UserBalancesResponse) ?? {
    counterparties: [],
    placeholders: [],
    pending_confirmations: [],
  };

  return (
    <BalancesDashboard
      profile={current.profile}
      isAnonymous={current.user.isAnonymous}
      initialBalances={balances}
      liveSessions={liveSessions ?? []}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-4">
          <div className="h-10 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="h-44 animate-pulse rounded-3xl bg-surface-subtle" />
          <div className="h-24 animate-pulse rounded-2xl bg-surface-subtle" />
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}

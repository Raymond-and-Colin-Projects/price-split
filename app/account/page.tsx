import { Suspense } from "react";
import Link from "next/link";
import { UserRound } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth";
import { AccountClient } from "./account-client";

async function AccountLoader() {
  const current = await getCurrentProfile();
  if (!current) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 pb-24 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-subtle text-muted">
          <UserRound className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-xl font-bold tracking-tight">
          Sign in to Price Split
        </h1>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted">
          Save your Venmo, Zelle, and Cash App handles and keep a permanent ledger of who owes whom.
        </p>
        <Link
          href="/login?next=/account"
          className="mt-6 inline-flex h-12 items-center rounded-2xl bg-zinc-950 px-6 text-sm font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
        >
          Sign In / Create Account
        </Link>
      </div>
    );
  }

  return (
    <AccountClient
      profile={current.profile}
      email={current.user.email}
      isAnonymous={current.user.isAnonymous}
    />
  );
}

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-4">
          <div className="h-12 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="h-48 animate-pulse rounded-3xl bg-surface-subtle" />
        </div>
      }
    >
      <AccountLoader />
    </Suspense>
  );
}

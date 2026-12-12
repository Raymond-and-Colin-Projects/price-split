import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import type { CounterpartyLedgerResponse } from "@/lib/types";
import { FriendLedgerClient } from "@/components/ledger/friend-ledger-client";

async function FriendLedgerLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/friends/${id}`)}`);
  }

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_counterparty_ledger", {
    p_counterparty_profile_id: id,
  });

  const ledger = data as unknown as CounterpartyLedgerResponse | null;
  if (!ledger) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <h1 className="text-lg font-bold">Ledger not found</h1>
        <p className="mt-1 text-xs text-muted">
          You don&apos;t have shared splits with this profile yet.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-10 items-center rounded-2xl bg-zinc-950 px-5 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
        >
          Back to Balances
        </Link>
      </div>
    );
  }

  return (
    <FriendLedgerClient currentUserId={user.id} initialLedger={ledger} />
  );
}

export default function FriendLedgerPage(props: PageProps<"/friends/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-4">
          <div className="h-12 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="h-36 animate-pulse rounded-3xl bg-surface-subtle" />
          <div className="h-24 animate-pulse rounded-2xl bg-surface-subtle" />
        </div>
      }
    >
      <FriendLedgerLoader paramsPromise={props.params} />
    </Suspense>
  );
}

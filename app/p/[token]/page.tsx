import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import type { PlaceholderSummary } from "@/lib/types";
import { PlaceholderClient } from "./placeholder-client";

async function PlaceholderLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ token: string }>;
}) {
  const { token } = await paramsPromise;
  const supabase = await createClient();

  const [{ data }, user] = await Promise.all([
    supabase.rpc("get_placeholder_summary", { p_claim_token: token }),
    getCurrentUser(),
  ]);

  const summary = data as unknown as PlaceholderSummary | null;
  if (!summary) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <h1 className="text-lg font-bold">Split link not found</h1>
        <p className="mt-1.5 text-xs text-muted">
          This share link may be invalid or the split was removed.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-10 items-center rounded-2xl bg-zinc-950 px-5 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
        >
          Go to Price Split
        </Link>
      </div>
    );
  }

  return (
    <PlaceholderClient
      token={token}
      summary={summary}
      isSignedIn={Boolean(user)}
    />
  );
}

export default function PlaceholderPage(props: PageProps<"/p/[token]">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted">
          Loading receipt…
        </div>
      }
    >
      <PlaceholderLoader paramsPromise={props.params} />
    </Suspense>
  );
}

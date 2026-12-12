import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import type { SessionPreview } from "@/lib/types";
import { QrJoinClient } from "./qr-join-client";

async function QrJoinLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ code: string }>;
}) {
  const { code } = await paramsPromise;
  const normalizedCode = code.trim().toUpperCase();

  const supabase = await createClient();
  const [{ data: rawPreview }, current] = await Promise.all([
    supabase.rpc("get_session_preview_by_code", {
      p_join_code: normalizedCode,
    }),
    getCurrentProfile(),
  ]);

  const preview = rawPreview as unknown as SessionPreview | null;

  if (!preview) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <h1 className="text-xl font-bold">Table not found</h1>
        <p className="mt-2 text-sm text-muted">
          We couldn&apos;t find a live split for code{" "}
          <span className="font-mono font-bold text-foreground">
            {normalizedCode}
          </span>
          . Double-check the QR code or enter a new code.
        </p>
        <div className="mt-6 flex gap-3">
          <Link
            href="/join"
            className="inline-flex h-11 items-center rounded-2xl bg-zinc-950 px-5 text-sm font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
          >
            Enter Code
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-2xl border border-border bg-surface px-5 text-sm font-semibold"
          >
            Home
          </Link>
        </div>
      </div>
    );
  }

  if (preview.already_joined) {
    redirect(`/s/${preview.join_code}`);
  }

  return (
    <QrJoinClient
      preview={preview}
      signedInUser={
        current
          ? {
              id: current.user.id,
              displayName: current.profile.display_name,
              avatarColor: current.profile.avatar_color,
              isAnonymous: current.user.isAnonymous,
            }
          : null
      }
    />
  );
}

export default function QrJoinPage(props: PageProps<"/j/[code]">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted">
          Loading table…
        </div>
      }
    >
      <QrJoinLoader paramsPromise={props.params} />
    </Suspense>
  );
}

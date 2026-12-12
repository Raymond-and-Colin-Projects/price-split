import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { SessionRoom } from "@/components/session/session-room";

async function SessionLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ code: string }>;
}) {
  const { code } = await paramsPromise;
  const normalizedCode = code.trim().toUpperCase();

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/j/${normalizedCode}`);
  }

  const supabase = await createClient();
  const { data: session } = await supabase
    .from("split_sessions")
    .select("*")
    .eq("join_code", normalizedCode)
    .maybeSingle();

  if (!session) {
    // Either not found or user hasn't joined this session yet -> send to QR join flow
    redirect(`/j/${normalizedCode}`);
  }

  const [{ data: participants }, { data: items }, { data: claims }] =
    await Promise.all([
      supabase
        .from("session_participants")
        .select("*")
        .eq("session_id", session.id)
        .order("joined_at", { ascending: true }),
      supabase
        .from("session_items")
        .select("*")
        .eq("session_id", session.id)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("item_claims")
        .select("*")
        .eq("session_id", session.id),
    ]);

  const participantList = participants ?? [];
  const profileIds = participantList
    .map((p) => p.profile_id)
    .filter((id): id is string => Boolean(id));

  const { data: profiles } =
    profileIds.length > 0
      ? await supabase.from("profiles").select("*").in("id", profileIds)
      : { data: [] };

  if (!participantList.some((p) => p.profile_id === user.id)) {
    redirect(`/j/${normalizedCode}`);
  }

  return (
    <SessionRoom
      initialSession={session}
      initialParticipants={participantList}
      initialItems={items ?? []}
      initialClaims={claims ?? []}
      initialProfiles={profiles ?? []}
      currentUserId={user.id}
      isAnonymousUser={user.isAnonymous}
    />
  );
}

export default function SessionPage(props: PageProps<"/s/[code]">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh flex-col gap-4 p-4">
          <div className="h-14 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="flex gap-2">
            <div className="h-12 w-28 animate-pulse rounded-2xl bg-surface-subtle" />
            <div className="h-12 w-28 animate-pulse rounded-2xl bg-surface-subtle" />
          </div>
          <div className="space-y-2.5">
            <div className="h-16 animate-pulse rounded-2xl bg-surface-subtle" />
            <div className="h-16 animate-pulse rounded-2xl bg-surface-subtle" />
            <div className="h-16 animate-pulse rounded-2xl bg-surface-subtle" />
          </div>
          <div className="mt-auto text-center text-xs text-muted">
            <Link href="/sessions" className="underline">
              Back to sessions
            </Link>
          </div>
        </div>
      }
    >
      <SessionLoader paramsPromise={props.params} />
    </Suspense>
  );
}

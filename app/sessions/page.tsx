import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { SessionsClient } from "./sessions-client";

async function SessionsLoader() {
  const user = await getCurrentUser();
  if (!user) {
    return <SessionsClient sessions={[]} currentUserId={null} />;
  }

  const supabase = await createClient();
  const { data: sessions } = await supabase
    .from("split_sessions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <SessionsClient sessions={sessions ?? []} currentUserId={user.id} />
  );
}

export default function SessionsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3 p-4">
          <div className="h-10 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="h-20 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="h-20 animate-pulse rounded-2xl bg-surface-subtle" />
        </div>
      }
    >
      <SessionsLoader />
    </Suspense>
  );
}

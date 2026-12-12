import { Suspense } from "react";
import { getCurrentProfile } from "@/lib/auth";
import { NewSplitClient } from "./new-split-client";

async function NewSplitLoader() {
  const current = await getCurrentProfile();
  return (
    <NewSplitClient
      isAuthenticated={Boolean(current)}
      defaultDisplayName={current?.profile.display_name ?? ""}
      defaultTipBps={current?.profile.default_tip_bps ?? 1800}
    />
  );
}

export default function NewSplitPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-4">
          <div className="h-12 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className="h-52 animate-pulse rounded-3xl bg-surface-subtle" />
        </div>
      }
    >
      <NewSplitLoader />
    </Suspense>
  );
}

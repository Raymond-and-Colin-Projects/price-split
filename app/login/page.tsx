import { Suspense } from "react";
import { LoginClient } from "./login-client";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted">
          Loading…
        </div>
      }
    >
      <LoginClient />
    </Suspense>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Mail, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AVATAR_COLORS } from "@/lib/format";
import { useToast } from "@/components/toast-provider";

type Mode = "signin" | "signup" | "guest" | "upgrade";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const initialUpgrade = searchParams.get("upgrade") === "1";
  const nextPath = safeNext(searchParams.get("next"));

  const [mode, setMode] = useState<Mode>(initialUpgrade ? "upgrade" : "signin");
  const [displayName, setDisplayName] = useState("");
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_COLORS[0]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const supabase = createClient();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setInfoMessage(null);

    try {
      if (mode === "guest") {
        const trimmedName = displayName.trim();
        if (!trimmedName) {
          toast("Enter a name to continue as guest", "error");
          return;
        }
        const { data, error } = await supabase.auth.signInAnonymously({
          options: {
            data: { display_name: trimmedName },
          },
        });
        if (error) throw error;
        if (data.user) {
          await supabase
            .from("profiles")
            .update({ display_name: trimmedName, avatar_color: avatarColor })
            .eq("id", data.user.id);
        }
        toast(`Welcome, ${trimmedName}`, "success");
        router.push(nextPath);
        router.refresh();
        return;
      }

      if (mode === "upgrade") {
        if (!email.trim()) {
          toast("Enter your email to save your account", "error");
          return;
        }
        const { error } = await supabase.auth.updateUser(
          { email: email.trim(), ...(password ? { password } : {}) },
          {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        );
        if (error) throw error;
        setInfoMessage(
          "Check your email for a confirmation link to finish upgrading your guest account. Your split history and balances will stay linked.",
        );
        toast("Confirmation email sent", "success");
        return;
      }

      if (mode === "signup") {
        if (!email.trim() || password.length < 6) {
          toast("Enter a valid email and password (6+ chars)", "error");
          return;
        }
        const trimmedName = displayName.trim() || email.split("@")[0];
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: trimmedName },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        });
        if (error) throw error;
        if (data.session) {
          await supabase
            .from("profiles")
            .update({ display_name: trimmedName, avatar_color: avatarColor })
            .eq("id", data.session.user.id);
          toast("Account created", "success");
          router.push(nextPath);
          router.refresh();
        } else {
          setInfoMessage(
            "Check your email to confirm your account, then sign right in.",
          );
          toast("Confirmation email sent", "success");
        }
        return;
      }

      // Sign in
      if (!email.trim() || !password) {
        toast("Enter your email and password", "error");
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      toast("Signed in", "success");
      router.push(nextPath);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Authentication failed";
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col px-5 py-6">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 bg-surface text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
          aria-label="Back to home"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <span className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
          Price Split
        </span>
        <div className="w-10" />
      </div>

      <div className="mt-8">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-950 text-white shadow-sm dark:bg-emerald-500 dark:text-zinc-950">
          <Sparkles className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          {mode === "upgrade"
            ? "Save your guest history"
            : mode === "signup"
              ? "Create your account"
              : mode === "guest"
                ? "Jump in as a guest"
                : "Sign in to Price Split"}
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          {mode === "upgrade"
            ? "Link an email so your balances and past table splits follow you across devices."
            : mode === "guest"
              ? "Start or join a table immediately—upgrade to a permanent account anytime."
              : "Track live table splits and net balances with friends to the exact penny."}
        </p>
      </div>

      {mode !== "upgrade" && (
        <div className="mt-6 grid grid-cols-3 rounded-2xl bg-surface-subtle p-1">
          {(
            [
              ["signin", "Sign in"],
              ["signup", "Sign up"],
              ["guest", "Guest"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setMode(key);
                setInfoMessage(null);
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition-all ${
                mode === key
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        {(mode === "guest" || mode === "signup") && (
          <div>
            <label
              htmlFor="display-name"
              className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-400"
            >
              Display name
            </label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                id="display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Raymond"
                maxLength={60}
                required={mode === "guest"}
                className="h-12 w-full rounded-2xl border border-border bg-surface pr-4 pl-10 text-sm outline-none transition focus:border-zinc-950 dark:focus:border-emerald-500"
              />
            </div>

            <div className="mt-3 flex items-center gap-2">
              <span className="text-xs text-muted">Color:</span>
              <div className="flex gap-1.5">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    className={`h-6 w-6 rounded-full transition-transform ${
                      avatarColor === c ? "scale-110 ring-2 ring-zinc-900 ring-offset-2 dark:ring-white dark:ring-offset-zinc-950" : ""
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select avatar color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {mode !== "guest" && (
          <>
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-400"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  className="h-12 w-full rounded-2xl border border-border bg-surface pr-4 pl-10 text-sm outline-none transition focus:border-zinc-950 dark:focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold text-zinc-600 dark:text-zinc-400"
              >
                Password {mode === "upgrade" ? "(optional)" : ""}
              </label>
              <input
                id="password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                minLength={mode === "upgrade" && !password ? undefined : 6}
                required={mode !== "upgrade"}
                className="h-12 w-full rounded-2xl border border-border bg-surface px-4 text-sm outline-none transition focus:border-zinc-950 dark:focus:border-emerald-500"
              />
            </div>
          </>
        )}

        {infoMessage && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{infoMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 px-5 text-sm font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950"
        >
          {busy
            ? "Please wait…"
            : mode === "upgrade"
              ? "Send Confirmation Link"
              : mode === "signup"
                ? "Create Account"
                : mode === "guest"
                  ? "Continue as Guest"
                  : "Sign In"}
          {!busy && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}

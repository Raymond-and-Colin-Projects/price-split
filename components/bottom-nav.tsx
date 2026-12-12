"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus, Receipt, User, Wallet } from "lucide-react";

const HIDE_NAV_PREFIXES = ["/s/", "/j/", "/p/", "/login"];

export function BottomNav() {
  const pathname = usePathname();

  if (HIDE_NAV_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t border-zinc-200/80 bg-white/90 backdrop-blur-xl dark:border-zinc-800/80 dark:bg-zinc-950/90 pb-safe"
    >
      <div className="grid grid-cols-4 items-center px-2 pt-2">
        <Link
          href="/"
          className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors ${
            isActive("/")
              ? "text-zinc-950 dark:text-white"
              : "text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300"
          }`}
        >
          <Wallet className="h-5 w-5" strokeWidth={isActive("/") ? 2.25 : 1.75} />
          <span>Balances</span>
        </Link>

        <Link
          href="/sessions"
          className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors ${
            isActive("/sessions") || isActive("/join")
              ? "text-zinc-950 dark:text-white"
              : "text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300"
          }`}
        >
          <Receipt
            className="h-5 w-5"
            strokeWidth={isActive("/sessions") || isActive("/join") ? 2.25 : 1.75}
          />
          <span>Sessions</span>
        </Link>

        <Link
          href="/new"
          className="flex flex-col items-center gap-1 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
        >
          <span className="flex h-9 w-12 items-center justify-center rounded-2xl bg-zinc-950 text-white shadow-sm transition-transform active:scale-95 dark:bg-emerald-500 dark:text-zinc-950">
            <Plus className="h-5 w-5" strokeWidth={2.5} />
          </span>
          <span className="sr-only">New Split</span>
        </Link>

        <Link
          href="/account"
          className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors ${
            isActive("/account")
              ? "text-zinc-950 dark:text-white"
              : "text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300"
          }`}
        >
          <User className="h-5 w-5" strokeWidth={isActive("/account") ? 2.25 : 1.75} />
          <span>Account</span>
        </Link>
      </div>
    </nav>
  );
}

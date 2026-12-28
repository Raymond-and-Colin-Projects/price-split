"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  ToastProvider as HeroUIToastProvider,
  toast as heroToast,
} from "@heroui/react";

type ToastKind = "success" | "error" | "info";

interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const toast = useCallback((message: string, kind: ToastKind = "info") => {
    if (kind === "success") {
      heroToast.success(message, { timeout: 3200 });
      return;
    }
    if (kind === "error") {
      heroToast.danger(message, { timeout: 4000 });
      return;
    }
    heroToast(message, { timeout: 3200 });
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext value={value}>
      {children}
      <HeroUIToastProvider
        placement="top"
        width={416}
        maxVisibleToasts={3}
        className="top-[max(1rem,env(safe-area-inset-top))] sm:max-w-[26rem]"
      />
    </ToastContext>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}

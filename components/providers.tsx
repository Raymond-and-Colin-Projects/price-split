"use client";

import { useCallback, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ThemeProvider, type Attribute } from "next-themes";
import { RouterProvider } from "@heroui/react";
import { ToastProvider } from "@/components/toast-provider";

declare module "@react-types/shared" {
  interface RouterConfig {
    routerOptions: NonNullable<
      Parameters<ReturnType<typeof useRouter>["push"]>[1]
    >;
  }
}

const THEME_ATTRIBUTES: Attribute[] = ["class", "data-theme"];

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();

  const navigate = useCallback(
    (
      href: string,
      routerOptions?: Parameters<ReturnType<typeof useRouter>["push"]>[1],
    ) => {
      router.push(href, routerOptions);
    },
    [router],
  );

  return (
    <ThemeProvider
      attribute={THEME_ATTRIBUTES}
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <RouterProvider navigate={navigate}>
        <ToastProvider>{children}</ToastProvider>
      </RouterProvider>
    </ThemeProvider>
  );
}

import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { BottomNav } from "@/components/bottom-nav";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Price Split — Live Table Bill Splitting & IOU Tracker",
  description:
    "Scan a QR code at the table, tap what you ordered in real time, and track who owes whom to the exact cent.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Price Split",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-dvh bg-background text-foreground">
        <Providers>
          <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background sm:border-x sm:border-border/70">
            <div className="flex-1">{children}</div>
            <Suspense fallback={null}>
              <BottomNav />
            </Suspense>
          </div>
        </Providers>
      </body>
    </html>
  );
}

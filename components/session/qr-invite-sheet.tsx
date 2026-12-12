"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Share2, X } from "lucide-react";
import { useToast } from "@/components/toast-provider";

interface QrInviteSheetProps {
  open: boolean;
  onClose: () => void;
  joinCode: string;
  title: string;
}

export function QrInviteSheet({
  open,
  onClose,
  joinCode,
  title,
}: QrInviteSheetProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = `${origin}/j/${joinCode}`;
  const formattedCode = `${joinCode.slice(0, 3)} ${joinCode.slice(3)}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      toast("Table link copied", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Could not copy link", "error");
    }
  }

  async function handleShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `Join ${title} on Price Split`,
          text: `Scan or tap to claim your items for ${title} (Code: ${joinCode})`,
          url: joinUrl,
        });
        return;
      } catch {
        // User dismissed native share sheet
      }
    }
    await handleCopy();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Invite table via QR code"
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-surface p-6 shadow-2xl sm:rounded-3xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-emerald-600 uppercase dark:text-emerald-400">
              Live Table QR
            </p>
            <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-zinc-600 transition hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800"
            aria-label="Close QR sheet"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-muted">
          Have everyone point their camera here—guests join in 1 tap with just a name.
        </p>

        {/* High-contrast white card ensures reliable scanning in dim restaurants */}
        <div className="mt-5 flex flex-col items-center rounded-3xl border border-zinc-200 bg-white p-6 shadow-inner">
          <QRCodeSVG
            value={joinUrl}
            size={216}
            level="M"
            bgColor="#ffffff"
            fgColor="#09090b"
            marginSize={2}
          />
          <div className="mt-4 rounded-xl bg-zinc-100 px-4 py-1.5 font-mono text-xl font-bold tracking-[0.22em] text-zinc-950">
            {formattedCode}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-sm font-semibold transition active:scale-[0.98]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Link
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white transition active:scale-[0.98] dark:bg-emerald-500 dark:text-zinc-950"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
        </div>
      </div>
    </div>
  );
}

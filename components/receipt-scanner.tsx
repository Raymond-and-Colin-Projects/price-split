"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, Loader2, Sparkles, Upload } from "lucide-react";
import type { NormalizedReceipt } from "@/lib/receipt-parser";
import { useToast } from "@/components/toast-provider";

interface ReceiptScannerProps {
  onEnsureAuth: () => Promise<boolean>;
  onParsed: (receipt: NormalizedReceipt) => void;
}

async function compressImage(file: File): Promise<Blob> {
  // Keep small images or non-canvas formats as-is
  if (file.size < 450 * 1024 && file.type === "image/jpeg") {
    return file;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1400;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => resolve(blob ?? file),
        "image/jpeg",
        0.82,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export function ReceiptScanner({ onEnsureAuth, onParsed }: ReceiptScannerProps) {
  const { toast } = useToast();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [scanning, setScanning] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const authed = await onEnsureAuth();
    if (!authed) return;

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setScanning(true);

    try {
      const compressed = await compressImage(file);
      const formData = new FormData();
      formData.append(
        "image",
        new File([compressed], "receipt.jpg", {
          type: compressed.type || "image/jpeg",
        }),
      );

      const res = await fetch("/api/receipts/parse", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        receipt?: NormalizedReceipt;
        error?: string;
      };

      if (!res.ok || !json.receipt) {
        throw new Error(json.error || "Could not scan receipt");
      }

      toast(
        `Scanned ${json.receipt.items.length} item(s) from ${json.receipt.merchant}`,
        "success",
      );
      onParsed(json.receipt);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Failed to scan receipt",
        "error",
      );
    } finally {
      setScanning(false);
      URL.revokeObjectURL(objectUrl);
      setPreviewUrl(null);
    }
  }

  return (
    <div className="rounded-3xl border border-border bg-surface p-5">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {scanning ? (
        <div className="flex flex-col items-center py-6 text-center">
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Receipt being scanned"
              className="mb-4 h-36 w-28 rounded-2xl border border-border object-cover opacity-80"
            />
          )}
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-semibold">Reading receipt with Gemini…</p>
          <p className="mt-1 text-xs text-muted">
            Extracting line items, quantities, tax, and tip
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold">Scan a receipt photo</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Snap the check on the table—items, tax, and tip populate automatically for everyone to tap.
          </p>

          <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-xs font-semibold text-white transition active:scale-[0.98] dark:bg-emerald-500 dark:text-zinc-950"
            >
              <Camera className="h-4 w-4" />
              Take Photo
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-background text-xs font-semibold transition active:scale-[0.98]"
            >
              <Upload className="h-4 w-4" />
              Upload Image
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

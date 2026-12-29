"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, Loader2, Sparkles, Upload } from "lucide-react";
import type { NormalizedReceipt } from "@/lib/receipt-parser";
import {
  compressReceiptWithEncoder,
  isAllowedReceiptMimeType,
  parseReceiptApiResponse,
  prepareUncompressedReceiptFallback,
  shouldSkipReceiptCompression,
  type ReceiptImagePreparationResult,
} from "@/lib/receipt-image";
import { useToast } from "@/components/toast-provider";

interface ReceiptScannerProps {
  onEnsureAuth: () => Promise<boolean>;
  onParsed: (receipt: NormalizedReceipt) => void;
}

function encodeImageToJpeg(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return Promise.resolve(null);
  }

  try {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
  } catch {
    canvas.width = 0;
    canvas.height = 0;
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          canvas.width = 0;
          canvas.height = 0;
          resolve(blob);
        },
        "image/jpeg",
        quality,
      );
    } catch {
      canvas.width = 0;
      canvas.height = 0;
      resolve(null);
    }
  });
}

async function prepareReceiptImage(
  file: File,
): Promise<ReceiptImagePreparationResult> {
  if (file.size === 0 || shouldSkipReceiptCompression(file, file.name)) {
    return prepareUncompressedReceiptFallback(file, file.name);
  }

  return new Promise((resolve) => {
    const decodeUrl = URL.createObjectURL(file);
    const img = new Image();
    let revoked = false;
    let settled = false;

    const revokeDecodeUrl = () => {
      if (revoked) return;
      revoked = true;
      URL.revokeObjectURL(decodeUrl);
    };

    const finish = (result: ReceiptImagePreparationResult) => {
      if (settled) return;
      settled = true;
      revokeDecodeUrl();
      resolve(result);
    };

    img.onload = () => {
      void compressReceiptWithEncoder({
        file,
        fileName: file.name,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        encode: (width, height, quality) =>
          encodeImageToJpeg(img, width, height, quality),
      })
        .then(finish)
        .catch(() => {
          finish(prepareUncompressedReceiptFallback(file, file.name));
        })
        .finally(revokeDecodeUrl);
    };

    img.onerror = () => {
      finish(prepareUncompressedReceiptFallback(file, file.name));
    };

    img.onabort = () => {
      finish(prepareUncompressedReceiptFallback(file, file.name));
    };

    try {
      img.src = decodeUrl;
    } catch {
      finish(prepareUncompressedReceiptFallback(file, file.name));
    }
  });
}

export function ReceiptScanner({ onEnsureAuth, onParsed }: ReceiptScannerProps) {
  const { toast } = useToast();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activePreviewUrlRef = useRef<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  function clearActivePreviewUrl() {
    if (activePreviewUrlRef.current) {
      URL.revokeObjectURL(activePreviewUrlRef.current);
      activePreviewUrlRef.current = null;
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      if (activePreviewUrlRef.current) {
        URL.revokeObjectURL(activePreviewUrlRef.current);
        activePreviewUrlRef.current = null;
      }
    };
  }, []);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || inFlightRef.current) return;

    if (file.size === 0) {
      const emptyCheck = prepareUncompressedReceiptFallback(file, file.name);
      toast(
        emptyCheck.ok
          ? "Selected receipt image is empty. Please choose another photo."
          : emptyCheck.error,
        "error",
      );
      return;
    }

    inFlightRef.current = true;
    setScanning(true);

    let controller: AbortController | null = null;

    try {
      const authed = await onEnsureAuth();
      if (!authed || !mountedRef.current) return;

      const objectUrl = URL.createObjectURL(file);
      clearActivePreviewUrl();
      activePreviewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);

      const prepared = await prepareReceiptImage(file);
      if (!mountedRef.current) return;

      if (!prepared.ok) {
        throw new Error(prepared.error);
      }

      if (!prepared.mimeType || !isAllowedReceiptMimeType(prepared.mimeType)) {
        const displayMime = prepared.mimeType.slice(0, 64);
        throw new Error(
          displayMime
            ? `Unsupported image type (${displayMime}). Please use a JPEG, PNG, WebP, or HEIC photo.`
            : "Unsupported or unknown image type. Please choose a JPEG, PNG, WebP, or HEIC photo.",
        );
      }

      const formData = new FormData();
      formData.append(
        "image",
        new File([prepared.blob], prepared.filename, {
          type: prepared.mimeType,
        }),
      );

      controller = new AbortController();
      activeAbortRef.current = controller;

      const res = await fetch("/api/receipts/parse", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      if (!mountedRef.current || controller.signal.aborted) return;

      const parsed = await parseReceiptApiResponse(res);
      if (!mountedRef.current || controller.signal.aborted) return;

      if (!parsed.ok) {
        throw new Error(parsed.error);
      }

      toast(
        `Scanned ${parsed.receipt.items.length} item(s) from ${parsed.receipt.merchant}`,
        "success",
      );
      onParsed(parsed.receipt);
    } catch (err) {
      const isAbortError =
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError") ||
        Boolean(controller?.signal.aborted);

      if (!mountedRef.current || isAbortError) {
        return;
      }

      toast(
        err instanceof Error ? err.message : "Failed to scan receipt",
        "error",
      );
    } finally {
      if (controller && activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      clearActivePreviewUrl();
      inFlightRef.current = false;
      if (mountedRef.current) {
        setScanning(false);
        setPreviewUrl(null);
      }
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
              disabled={scanning}
              onClick={() => {
                if (!inFlightRef.current) {
                  cameraInputRef.current?.click();
                }
              }}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-xs font-semibold text-white transition active:scale-[0.98] dark:bg-emerald-500 dark:text-zinc-950"
            >
              <Camera className="h-4 w-4" />
              Take Photo
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => {
                if (!inFlightRef.current) {
                  uploadInputRef.current?.click();
                }
              }}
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

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { ArrowLeft, ArrowRight, Camera, CameraOff, QrCode } from "lucide-react";
import { useToast } from "@/components/toast-provider";

function extractJoinCode(raw: string): string | null {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/\/(?:j|s)\/([A-Za-z0-9]{6})(?:[/?#]|$)/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const cleaned = trimmed.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (cleaned.length === 6) return cleaned;
  return null;
}

export function JoinClient() {
  const router = useRouter();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!scanning) return;

    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function startCamera() {
      try {
        setCameraError(null);
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const tick = () => {
          if (!active) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                const found = extractJoinCode(decoded.data);
                if (found) {
                  setScanning(false);
                  toast(`Found table ${found}!`, "success");
                  router.push(`/j/${found}`);
                  return;
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);
      } catch {
        if (active) {
          setCameraError(
            "Camera unavailable or permission denied. Type the 6-character code below instead.",
          );
          setScanning(false);
        }
      }
    }

    startCamera();

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scanning, router, toast]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const extracted = extractJoinCode(code);
    if (!extracted) {
      toast("Enter a 6-character table code or link", "error");
      return;
    }
    router.push(`/j/${extracted}`);
  }

  return (
    <div className="px-4 py-5 pb-28">
      <div className="flex items-center gap-3">
        <Link
          href="/sessions"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-foreground"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-lg font-bold tracking-tight">Join a Table</h1>
          <p className="text-xs text-muted">Scan QR code or enter the 6-character code</p>
        </div>
      </div>

      {/* Camera QR Scanner */}
      <div className="mt-5 overflow-hidden rounded-3xl border border-border bg-surface">
        {scanning ? (
          <div className="relative aspect-square w-full bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-52 w-52 rounded-3xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
            <button
              type="button"
              onClick={() => setScanning(false)}
              className="absolute right-3 bottom-3 inline-flex h-9 items-center gap-1.5 rounded-xl bg-black/70 px-3 text-xs font-semibold text-white backdrop-blur-md"
            >
              <CameraOff className="h-3.5 w-3.5" />
              Stop Camera
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center p-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-subtle text-foreground">
              <QrCode className="h-7 w-7" />
            </div>
            <p className="mt-3 text-sm font-semibold">Scan table QR code</p>
            <p className="mt-1 text-xs text-muted">
              Or simply point your phone&apos;s built-in camera app at the host&apos;s QR code.
            </p>
            <button
              type="button"
              onClick={() => setScanning(true)}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-2xl bg-zinc-950 px-5 text-sm font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
            >
              <Camera className="h-4 w-4" />
              Open Scanner
            </button>
            {cameraError && (
              <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">
                {cameraError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Manual Code Entry */}
      <form onSubmit={handleSubmit} className="mt-5 rounded-3xl border border-border bg-surface p-5">
        <label
          htmlFor="table-code"
          className="block text-xs font-semibold text-muted"
        >
          Or enter 6-character code
        </label>
        <input
          id="table-code"
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="X7K9M2"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className="mt-2 h-14 w-full rounded-2xl border border-border bg-background px-4 text-center font-mono text-2xl font-bold tracking-[0.25em] uppercase outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={code.trim().length < 6}
          className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-40 dark:bg-emerald-500 dark:text-zinc-950"
        >
          Continue to Table
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

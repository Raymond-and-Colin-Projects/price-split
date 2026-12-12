export type PaymentMethod = "venmo" | "zelle" | "cashapp" | "cash" | "other";

export interface PaymentHandles {
  venmo_handle?: string | null;
  zelle_handle?: string | null;
  cashapp_handle?: string | null;
}

function cleanHandle(raw?: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/^[@$]+/, "");
}

export function buildVenmoUrl(
  handle: string,
  amountCents: number,
  note: string,
): { appUrl: string; webUrl: string } {
  const user = cleanHandle(handle);
  const amount = (Math.max(0, amountCents) / 100).toFixed(2);
  const params = new URLSearchParams({
    txn: "pay",
    amount,
    note: note.trim() || "Price Split",
  });
  return {
    appUrl: `venmo://paycharge?recipients=${encodeURIComponent(user)}&${params.toString()}`,
    webUrl: `https://venmo.com/${encodeURIComponent(user)}?${params.toString()}`,
  };
}

export function buildCashAppUrl(handle: string, amountCents: number): string {
  const tag = cleanHandle(handle);
  const amount = (Math.max(0, amountCents) / 100).toFixed(2);
  return `https://cash.app/$${encodeURIComponent(tag)}/${amount}`;
}

export function formatZelleHandle(handle: string): string {
  return handle.trim();
}

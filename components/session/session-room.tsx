"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  Lock,
  Plus,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { computeSplit, type CustomMode, type SplitMode, type TipSplitMode } from "@/lib/split-engine";
import { centsToInputString, formatCents, parseDollarsToCents } from "@/lib/format";
import type {
  ItemClaim,
  Profile,
  SessionItem,
  SessionParticipant,
  SplitSession,
} from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast-provider";
import { QrInviteSheet } from "./qr-invite-sheet";
import { ParticipantRail } from "./participant-rail";
import { ItemRow } from "./item-row";
import { TaxTipPayerSheet } from "./tax-tip-payer-sheet";
import { PersonalBreakdownSheet } from "./personal-breakdown-sheet";
import { LockedSummaryView } from "./locked-summary-view";

interface SessionRoomProps {
  initialSession: SplitSession;
  initialParticipants: SessionParticipant[];
  initialItems: SessionItem[];
  initialClaims: ItemClaim[];
  initialProfiles: Profile[];
  currentUserId: string;
  isAnonymousUser: boolean;
}

function dedupeClaims(list: ItemClaim[]): ItemClaim[] {
  const byKey = new Map<string, ItemClaim>();
  for (const c of list) {
    byKey.set(`${c.item_id}:${c.participant_id}`, c);
  }
  return Array.from(byKey.values());
}

export function SessionRoom({
  initialSession,
  initialParticipants,
  initialItems,
  initialClaims,
  initialProfiles,
  currentUserId,
  isAnonymousUser,
}: SessionRoomProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const supabase = useMemo(() => createClient(), []);

  const [session, setSession] = useState<SplitSession>(initialSession);
  const [participants, setParticipants] = useState<SessionParticipant[]>(initialParticipants);
  const [items, setItems] = useState<SessionItem[]>(initialItems);
  const [claims, setClaims] = useState<ItemClaim[]>(() => dedupeClaims(initialClaims));
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [onlineProfileIds, setOnlineProfileIds] = useState<Set<string>>(
    () => new Set([currentUserId]),
  );

  const myParticipant = useMemo(
    () => participants.find((p) => p.profile_id === currentUserId) ?? null,
    [participants, currentUserId],
  );
  const isHost = session.host_id === currentUserId;
  const isLive = session.status === "live";

  const [activeParticipantId, setActiveParticipantId] = useState<string | null>(
    () => initialParticipants.find((p) => p.profile_id === currentUserId)?.id ?? null,
  );
  const [qrOpen, setQrOpen] = useState(() => searchParams.get("qr") === "1");
  const [chargesOpen, setChargesOpen] = useState(false);
  const [inspectParticipantId, setInspectParticipantId] = useState<string | null>(null);
  const [addingItem, setAddingItem] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState("1");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [finalizing, setFinalizing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [finalizeConfirmOpen, setFinalizeConfirmOpen] = useState(false);
  const [editingSubtotal, setEditingSubtotal] = useState(false);
  const [subtotalDraft, setSubtotalDraft] = useState(
    centsToInputString(initialSession.subtotal_cents),
  );

  // Keep activeParticipantId valid if participant list updates
  const resolvedActiveParticipantId = useMemo(() => {
    if (
      activeParticipantId &&
      participants.some((p) => p.id === activeParticipantId)
    ) {
      return activeParticipantId;
    }
    return myParticipant?.id ?? null;
  }, [activeParticipantId, participants, myParticipant]);

  const participantsById = useMemo(
    () => new Map(participants.map((p) => [p.id, p])),
    [participants],
  );
  const profilesById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles],
  );

  const computation = useMemo(
    () =>
      computeSplit(
        {
          split_mode: session.split_mode as SplitMode,
          custom_mode: session.custom_mode as CustomMode,
          subtotal_cents: session.subtotal_cents,
          tax_cents: session.tax_cents,
          tip_cents: session.tip_cents,
          tip_split_mode: session.tip_split_mode as TipSplitMode,
          fee_cents: session.fee_cents,
          discount_cents: session.discount_cents,
          receipt_total_cents: session.receipt_total_cents,
        },
        participants.map((p) => ({
          ...p,
          role: p.role as "host" | "member" | "placeholder",
        })),
        items,
        claims,
      ),
    [session, participants, items, claims],
  );

  const claimsByItemId = useMemo(() => {
    const map = new Map<string, ItemClaim[]>();
    for (const c of claims) {
      const arr = map.get(c.item_id) ?? [];
      arr.push(c);
      map.set(c.item_id, arr);
    }
    return map;
  }, [claims]);

  // Ref for scrolling to first unclaimed item
  const firstUnclaimedRef = useRef<HTMLDivElement | null>(null);

  // Realtime Postgres Changes + Presence subscription
  useEffect(() => {
    const channel = supabase.channel(`session:${session.id}`, {
      config: { presence: { key: currentUserId } },
    });

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "split_sessions",
          filter: `id=eq.${session.id}`,
        },
        (payload) => {
          if (payload.eventType === "UPDATE" && payload.new) {
            setSession(payload.new as SplitSession);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${session.id}`,
        },
        async (payload) => {
          if (payload.eventType === "INSERT" && payload.new) {
            const added = payload.new as SessionParticipant;
            setParticipants((prev) =>
              prev.some((p) => p.id === added.id) ? prev : [...prev, added],
            );
            if (added.profile_id) {
              const { data: prof } = await supabase
                .from("profiles")
                .select("*")
                .eq("id", added.profile_id)
                .maybeSingle();
              if (prof) {
                setProfiles((prev) =>
                  prev.some((p) => p.id === prof.id) ? prev : [...prev, prof],
                );
              }
            }
          } else if (payload.eventType === "UPDATE" && payload.new) {
            const updated = payload.new as SessionParticipant;
            setParticipants((prev) =>
              prev.map((p) => (p.id === updated.id ? updated : p)),
            );
          } else if (payload.eventType === "DELETE" && payload.old) {
            const removedId = (payload.old as { id?: string }).id;
            if (removedId) {
              setParticipants((prev) => prev.filter((p) => p.id !== removedId));
              setClaims((prev) =>
                prev.filter((c) => c.participant_id !== removedId),
              );
            }
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_items",
          filter: `session_id=eq.${session.id}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT" && payload.new) {
            const added = payload.new as SessionItem;
            setItems((prev) =>
              prev.some((i) => i.id === added.id)
                ? prev
                : [...prev, added].sort(
                    (a, b) =>
                      a.sort_order - b.sort_order ||
                      a.created_at.localeCompare(b.created_at),
                  ),
            );
          } else if (payload.eventType === "UPDATE" && payload.new) {
            const updated = payload.new as SessionItem;
            setItems((prev) =>
              prev.map((i) => (i.id === updated.id ? updated : i)),
            );
          } else if (payload.eventType === "DELETE" && payload.old) {
            const removedId = (payload.old as { id?: string }).id;
            if (removedId) {
              setItems((prev) => prev.filter((i) => i.id !== removedId));
              setClaims((prev) => prev.filter((c) => c.item_id !== removedId));
            }
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "item_claims",
          filter: `session_id=eq.${session.id}`,
        },
        (payload) => {
          if (
            (payload.eventType === "INSERT" || payload.eventType === "UPDATE") &&
            payload.new
          ) {
            const row = payload.new as ItemClaim;
            setClaims((prev) => dedupeClaims([...prev, row]));
          } else if (payload.eventType === "DELETE" && payload.old) {
            const oldRow = payload.old as Partial<ItemClaim>;
            setClaims((prev) =>
              prev.filter((c) => {
                if (oldRow.id && c.id === oldRow.id) return false;
                if (
                  oldRow.item_id &&
                  oldRow.participant_id &&
                  c.item_id === oldRow.item_id &&
                  c.participant_id === oldRow.participant_id
                ) {
                  return false;
                }
                return true;
              }),
            );
          }
        },
      )
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setOnlineProfileIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ online_at: new Date().toISOString() });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session.id, currentUserId, supabase]);

  async function syncSubtotalFromItems(nextItems: SessionItem[]) {
    const nextSub = nextItems.reduce((sum, it) => sum + it.total_price_cents, 0);
    setSession((prev) => ({ ...prev, subtotal_cents: nextSub }));
    await supabase
      .from("split_sessions")
      .update({ subtotal_cents: nextSub })
      .eq("id", session.id);
  }

  async function handleToggleClaim(itemId: string) {
    if (!isLive || !resolvedActiveParticipantId) return;
    const existing = claims.find(
      (c) =>
        c.item_id === itemId && c.participant_id === resolvedActiveParticipantId,
    );

    if (existing) {
      // Optimistic delete
      setClaims((prev) =>
        prev.filter(
          (c) =>
            !(
              c.item_id === itemId &&
              c.participant_id === resolvedActiveParticipantId
            ),
        ),
      );
      const { error } = await supabase
        .from("item_claims")
        .delete()
        .match({ item_id: itemId, participant_id: resolvedActiveParticipantId });
      if (error) {
        setClaims((prev) => dedupeClaims([...prev, existing]));
        toast(error.message, "error");
      }
    } else {
      const tempRow: ItemClaim = {
        id: `temp-${Date.now()}`,
        session_id: session.id,
        item_id: itemId,
        participant_id: resolvedActiveParticipantId,
        shares: 1,
        created_at: new Date().toISOString(),
      };
      setClaims((prev) => dedupeClaims([...prev, tempRow]));
      const { data, error } = await supabase
        .from("item_claims")
        .upsert(
          {
            session_id: session.id,
            item_id: itemId,
            participant_id: resolvedActiveParticipantId,
            shares: 1,
          },
          { onConflict: "item_id,participant_id" },
        )
        .select("*")
        .single();
      if (error) {
        setClaims((prev) =>
          prev.filter(
            (c) =>
              !(
                c.item_id === itemId &&
                c.participant_id === resolvedActiveParticipantId
              ),
          ),
        );
        toast(error.message, "error");
      } else if (data) {
        setClaims((prev) => dedupeClaims([...prev, data]));
      }
    }
  }

  async function handleSetShares(itemId: string, shares: number) {
    if (!isLive || !resolvedActiveParticipantId) return;
    if (shares <= 0) {
      await handleToggleClaim(itemId);
      return;
    }

    const prevClaims = claims;
    setClaims((prev) =>
      prev.map((c) =>
        c.item_id === itemId && c.participant_id === resolvedActiveParticipantId
          ? { ...c, shares }
          : c,
      ),
    );

    const { error } = await supabase
      .from("item_claims")
      .update({ shares })
      .match({ item_id: itemId, participant_id: resolvedActiveParticipantId });

    if (error) {
      setClaims(prevClaims);
      toast(error.message, "error");
    }
  }

  async function handleAddItem(e: FormEvent) {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed || !isHost || !isLive) return;
    const priceCents = parseDollarsToCents(newItemPrice);
    const qty = Math.max(1, Number.parseInt(newItemQty, 10) || 1);

    const { data, error } = await supabase
      .from("session_items")
      .insert({
        session_id: session.id,
        name: trimmed,
        quantity: qty,
        total_price_cents: priceCents,
        sort_order: items.length,
        created_by: currentUserId,
      })
      .select("*")
      .single();

    if (error) {
      toast(error.message, "error");
      return;
    }

    if (data) {
      const next = [...items, data];
      setItems(next);
      await syncSubtotalFromItems(next);
    }
    setNewItemName("");
    setNewItemQty("1");
    setNewItemPrice("");
    setAddingItem(false);
  }

  async function handleEditItem(
    itemId: string,
    updates: { name: string; quantity: number; total_price_cents: number },
  ) {
    const { data, error } = await supabase
      .from("session_items")
      .update(updates)
      .eq("id", itemId)
      .select("*")
      .single();
    if (error) {
      toast(error.message, "error");
      return;
    }
    if (data) {
      const next = items.map((i) => (i.id === itemId ? data : i));
      setItems(next);
      await syncSubtotalFromItems(next);
    }
  }

  async function handleDeleteItem(itemId: string) {
    const { error } = await supabase.from("session_items").delete().eq("id", itemId);
    if (error) {
      toast(error.message, "error");
      return;
    }
    const next = items.filter((i) => i.id !== itemId);
    setItems(next);
    setClaims((prev) => prev.filter((c) => c.item_id !== itemId));
    await syncSubtotalFromItems(next);
  }

  async function handleSplitQuantity(item: SessionItem) {
    if (item.quantity <= 1) return;
    const count = item.quantity;
    const baseUnit = Math.floor(item.total_price_cents / count);
    const rem = item.total_price_cents - baseUnit * count;

    const newRows = Array.from({ length: count }, (_, idx) => ({
      session_id: session.id,
      name: `${item.name} #${idx + 1}`,
      quantity: 1,
      total_price_cents: baseUnit + (idx < rem ? 1 : 0),
      sort_order: item.sort_order + idx,
      created_by: currentUserId,
    }));

    const { error: delErr } = await supabase
      .from("session_items")
      .delete()
      .eq("id", item.id);
    if (delErr) {
      toast(delErr.message, "error");
      return;
    }

    const { data: inserted, error: insErr } = await supabase
      .from("session_items")
      .insert(newRows)
      .select("*");
    if (insErr) {
      toast(insErr.message, "error");
      return;
    }

    const next = [...items.filter((i) => i.id !== item.id), ...(inserted ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    setItems(next);
    setClaims((prev) => prev.filter((c) => c.item_id !== item.id));
    toast(`Split into ${count} separate items`, "success");
  }

  async function handleSplitUnclaimedEvenly() {
    if (!isHost || !isLive || computation.unclaimedItemIds.length === 0) return;
    const rows = computation.unclaimedItemIds.flatMap((itemId) =>
      participants.map((p) => ({
        session_id: session.id,
        item_id: itemId,
        participant_id: p.id,
        shares: 1,
      })),
    );

    const { data, error } = await supabase
      .from("item_claims")
      .upsert(rows, { onConflict: "item_id,participant_id" })
      .select("*");

    if (error) {
      toast(error.message, "error");
      return;
    }
    if (data) {
      setClaims((prev) => dedupeClaims([...prev, ...data]));
    }
    toast("Unclaimed items split evenly across the table", "success");
  }

  async function handleAddPlaceholder(displayName: string, avatarColor: string) {
    const { data, error } = await supabase
      .from("session_participants")
      .insert({
        session_id: session.id,
        profile_id: null,
        display_name: displayName,
        avatar_color: avatarColor,
        role: "placeholder",
      })
      .select("*")
      .single();

    if (error) {
      toast(error.message, "error");
      return;
    }
    if (data) {
      setParticipants((prev) =>
        prev.some((p) => p.id === data.id) ? prev : [...prev, data],
      );
      setActiveParticipantId(data.id);
      toast(`Added ${displayName} — tap items to assign to them`, "success");
    }
  }

  async function handleRemovePlaceholder(participantId: string) {
    const { error } = await supabase
      .from("session_participants")
      .delete()
      .eq("id", participantId);
    if (error) {
      toast(error.message, "error");
      return;
    }
    setParticipants((prev) => prev.filter((p) => p.id !== participantId));
    setClaims((prev) => prev.filter((c) => c.participant_id !== participantId));
    if (activeParticipantId === participantId && myParticipant) {
      setActiveParticipantId(myParticipant.id);
    }
    toast("Removed diner", "info");
  }

  async function handleSwitchMode(nextMode: SplitMode) {
    if (!isHost || !isLive || nextMode === session.split_mode) return;
    const effectiveSub =
      session.subtotal_cents > 0
        ? session.subtotal_cents
        : items.reduce((s, i) => s + i.total_price_cents, 0);

    setSession((prev) => ({
      ...prev,
      split_mode: nextMode,
      subtotal_cents: effectiveSub,
    }));

    const { error } = await supabase
      .from("split_sessions")
      .update({ split_mode: nextMode, subtotal_cents: effectiveSub })
      .eq("id", session.id);

    if (error) {
      toast(error.message, "error");
      return;
    }

    // Seed clean equal custom defaults when entering custom mode if all zeros
    if (
      nextMode === "custom" &&
      participants.every((p) => p.custom_amount_cents === 0 && p.custom_share_bps === 0) &&
      participants.length > 0
    ) {
      const n = participants.length;
      const baseAmt = Math.floor(effectiveSub / n);
      const remAmt = effectiveSub - baseAmt * n;
      const baseBps = Math.floor(10000 / n);
      const remBps = 10000 - baseBps * n;

      await Promise.all(
        participants.map((p, idx) =>
          supabase
            .from("session_participants")
            .update({
              custom_amount_cents: baseAmt + (idx < remAmt ? 1 : 0),
              custom_share_bps: baseBps + (idx < remBps ? 1 : 0),
            })
            .eq("id", p.id),
        ),
      );
    }
  }

  async function handleSwitchCustomMode(nextCustomMode: CustomMode) {
    if (!isHost || !isLive) return;
    setSession((prev) => ({ ...prev, custom_mode: nextCustomMode }));
    await supabase
      .from("split_sessions")
      .update({ custom_mode: nextCustomMode })
      .eq("id", session.id);
  }

  async function handleToggleEqualIncluded(participant: SessionParticipant) {
    if (!isLive) return;
    if (!isHost && participant.id !== myParticipant?.id) return;
    const nextVal = !participant.is_included_equal;
    setParticipants((prev) =>
      prev.map((p) =>
        p.id === participant.id ? { ...p, is_included_equal: nextVal } : p,
      ),
    );
    const { error } = await supabase
      .from("session_participants")
      .update({ is_included_equal: nextVal })
      .eq("id", participant.id);
    if (error) toast(error.message, "error");
  }

  async function handleUpdateCustomValue(
    participantId: string,
    field: "custom_amount_cents" | "custom_share_bps",
    value: number,
  ) {
    if (!isLive) return;
    setParticipants((prev) =>
      prev.map((p) => (p.id === participantId ? { ...p, [field]: value } : p)),
    );
    const patch =
      field === "custom_amount_cents"
        ? { custom_amount_cents: value }
        : { custom_share_bps: value };
    const { error } = await supabase
      .from("session_participants")
      .update(patch)
      .eq("id", participantId);
    if (error) toast(error.message, "error");
  }

  async function handleToggleReady() {
    if (!myParticipant || !isLive) return;
    const nextVal = !myParticipant.is_ready;
    setParticipants((prev) =>
      prev.map((p) => (p.id === myParticipant.id ? { ...p, is_ready: nextVal } : p)),
    );
    const { error } = await supabase
      .from("session_participants")
      .update({ is_ready: nextVal })
      .eq("id", myParticipant.id);
    if (error) {
      toast(error.message, "error");
    } else {
      toast(nextVal ? "Marked ready!" : "Unmarked ready", "info");
    }
  }

  async function handleUpdateCharges(updates: {
    tax_cents: number;
    tip_cents: number;
    tip_split_mode: TipSplitMode;
    fee_cents: number;
    discount_cents: number;
  }) {
    setSession((prev) => ({ ...prev, ...updates }));
    const { error } = await supabase
      .from("split_sessions")
      .update(updates)
      .eq("id", session.id);
    if (error) {
      toast(error.message, "error");
    }
  }

  async function handleUpdatePayers(paidByParticipantId: Record<string, number>) {
    setParticipants((prev) =>
      prev.map((p) => ({
        ...p,
        paid_cents: paidByParticipantId[p.id] ?? p.paid_cents,
      })),
    );
    await Promise.all(
      Object.entries(paidByParticipantId).map(([pid, paid]) =>
        supabase
          .from("session_participants")
          .update({ paid_cents: paid })
          .eq("id", pid),
      ),
    );
    toast("Updated tax, tip & payer", "success");
  }

  async function handleSaveSubtotal() {
    const nextSub = parseDollarsToCents(subtotalDraft);
    setSession((prev) => ({ ...prev, subtotal_cents: nextSub }));
    setEditingSubtotal(false);
    await supabase
      .from("split_sessions")
      .update({ subtotal_cents: nextSub })
      .eq("id", session.id);
  }

  async function handleFinalize(splitUnclaimedEvenly: boolean) {
    setFinalizing(true);
    try {
      const { error } = await supabase.rpc("finalize_session", {
        p_session_id: session.id,
        p_split_unclaimed_evenly: splitUnclaimedEvenly,
      });
      if (error) throw error;
      setFinalizeConfirmOpen(false);
      toast("Split finalized and posted to balances!", "success");
      // Refetch latest state in case Realtime lags
      const [{ data: s }, { data: c }, { data: p }] = await Promise.all([
        supabase.from("split_sessions").select("*").eq("id", session.id).single(),
        supabase.from("item_claims").select("*").eq("session_id", session.id),
        supabase
          .from("session_participants")
          .select("*")
          .eq("session_id", session.id)
          .order("joined_at"),
      ]);
      if (s) setSession(s);
      if (c) setClaims(dedupeClaims(c));
      if (p) setParticipants(p);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not finalize split", "error");
    } finally {
      setFinalizing(false);
    }
  }

  async function handleReopen() {
    setReopening(true);
    try {
      const { error } = await supabase.rpc("reopen_session", {
        p_session_id: session.id,
      });
      if (error) throw error;
      setSession((prev) => ({ ...prev, status: "live", locked_at: null }));
      toast("Session reopened for editing", "info");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not reopen", "error");
    } finally {
      setReopening(false);
    }
  }

  const myBreakdown = myParticipant ? computation.breakdowns[myParticipant.id] : null;
  const inspectedParticipant = inspectParticipantId
    ? participantsById.get(inspectParticipantId) ?? null
    : null;
  const inspectedBreakdown = inspectParticipantId
    ? computation.breakdowns[inspectParticipantId] ?? null
    : null;

  const readyCount = participants.filter((p) => p.is_ready).length;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/sessions"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-surface-subtle"
              aria-label="Back to sessions"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-sm font-bold tracking-tight">
                  {session.title}
                </h1>
                {isLive ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    LIVE
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    <Lock className="h-2.5 w-2.5" />
                    LOCKED
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium tabular-nums text-muted">
                Code <span className="font-mono font-bold">{session.join_code}</span> · Total{" "}
                <span className="font-semibold text-foreground">
                  {formatCents(computation.billTotalCents)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isLive && (
              <button
                type="button"
                onClick={() => setChargesOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold transition hover:bg-surface-subtle"
                aria-label="Tax, tip, and payer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden xs:inline">Tax/Tip</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-950 px-3 text-xs font-semibold text-white transition active:scale-95 dark:bg-emerald-500 dark:text-zinc-950"
            >
              <QrCode className="h-3.5 w-3.5" />
              QR
            </button>
          </div>
        </div>
      </header>

      {/* Locked State Summary vs Live Interactive Table */}
      {session.status === "locked" ? (
        <LockedSummaryView
          session={session}
          participants={participants}
          profilesById={profilesById}
          computation={computation}
          myParticipantId={myParticipant?.id ?? null}
          isHost={isHost}
          isAnonymousUser={isAnonymousUser}
          onReopen={handleReopen}
          reopening={reopening}
        />
      ) : (
        <main className="flex-1 pb-32">
          {/* Live Participant Presence Rail */}
          <ParticipantRail
            participants={participants}
            breakdowns={computation.breakdowns}
            onlineProfileIds={onlineProfileIds}
            myParticipantId={myParticipant?.id ?? null}
            activeParticipantId={resolvedActiveParticipantId}
            isHost={isHost}
            isLive={isLive}
            onSelectActiveParticipant={setActiveParticipantId}
            onAddPlaceholder={handleAddPlaceholder}
            onRemovePlaceholder={handleRemovePlaceholder}
            onInspectParticipant={setInspectParticipantId}
          />

          {/* Mode Switcher */}
          <div className="px-4 pt-1">
            <div className="grid grid-cols-3 rounded-2xl bg-surface-subtle p-1">
              {(
                [
                  ["itemized", "Itemized"],
                  ["equal", "Equal"],
                  ["custom", "Custom"],
                ] as const
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleSwitchMode(modeKey)}
                  className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                    session.split_mode === modeKey
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-muted hover:text-foreground disabled:opacity-60"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Receipt Math Check Discrepancy Banner */}
          {computation.discrepancyCents !== null && computation.discrepancyCents !== 0 && (
            <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Math Check: bill is{" "}
                  {computation.discrepancyCents > 0
                    ? `${formatCents(computation.discrepancyCents)} over`
                    : `${formatCents(-computation.discrepancyCents)} under`}{" "}
                  printed receipt ({formatCents(session.receipt_total_cents ?? 0)})
                </p>
                <p className="mt-0.5 opacity-80">
                  Check items, tax, fees, or tip before finalizing.
                </p>
              </div>
            </div>
          )}

          {/* ITEMIZED MODE */}
          {session.split_mode === "itemized" && (
            <section className="space-y-2.5 px-4 pt-3">
              {/* Unclaimed progress pill */}
              {computation.unclaimedItemIds.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                  <button
                    type="button"
                    onClick={() =>
                      firstUnclaimedRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      })
                    }
                    className="font-semibold text-amber-900 tabular-nums dark:text-amber-200"
                  >
                    {computation.unclaimedItemIds.length} unclaimed ·{" "}
                    {formatCents(computation.unclaimedCents)} left
                  </button>
                  {isHost && (
                    <button
                      type="button"
                      onClick={handleSplitUnclaimedEvenly}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition active:scale-95"
                    >
                      <Sparkles className="h-3 w-3" />
                      Split evenly
                    </button>
                  )}
                </div>
              )}

              {items.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border bg-surface p-6 text-center">
                  <p className="text-sm font-semibold">No items added yet</p>
                  <p className="mt-1 text-xs text-muted">
                    {isHost
                      ? "Add dishes and drinks below so everyone can tap what they ordered."
                      : "Waiting for the host to add receipt items…"}
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const isFirstUnclaimed =
                    computation.unclaimedItemIds[0] === item.id;
                  return (
                    <div
                      key={item.id}
                      ref={isFirstUnclaimed ? firstUnclaimedRef : undefined}
                    >
                      <ItemRow
                        item={item}
                        claims={claimsByItemId.get(item.id) ?? []}
                        participantsById={participantsById}
                        activeParticipantId={resolvedActiveParticipantId}
                        isHost={isHost}
                        isLive={isLive}
                        onToggleClaim={handleToggleClaim}
                        onSetShares={handleSetShares}
                        onEditItem={handleEditItem}
                        onDeleteItem={handleDeleteItem}
                        onSplitQuantity={handleSplitQuantity}
                      />
                    </div>
                  );
                })
              )}

              {/* Host Add Item Form */}
              {isHost && isLive && (
                addingItem ? (
                  <form
                    onSubmit={handleAddItem}
                    className="rounded-2xl border border-zinc-950/30 bg-surface p-3.5 shadow-sm dark:border-emerald-500/40"
                  >
                    <div className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={newItemName}
                        onChange={(e) => setNewItemName(e.target.value)}
                        placeholder="Item name (e.g. Spicy Ramen)"
                        maxLength={140}
                        autoFocus
                        required
                        className="col-span-6 h-10 rounded-xl border border-border bg-background px-2.5 text-sm outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
                      />
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={newItemQty}
                        onChange={(e) => setNewItemQty(e.target.value)}
                        aria-label="Quantity"
                        className="col-span-2 h-10 rounded-xl border border-border bg-background px-2 text-center text-sm tabular-nums outline-none"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={newItemPrice}
                        onChange={(e) => setNewItemPrice(e.target.value)}
                        placeholder="$0.00"
                        required
                        className="col-span-4 h-10 rounded-xl border border-border bg-background px-2.5 text-right text-sm tabular-nums outline-none focus:border-zinc-950 dark:focus:border-emerald-500"
                      />
                    </div>
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAddingItem(false)}
                        className="h-9 rounded-xl px-3 text-xs font-semibold text-muted"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
                      >
                        Add Item
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingItem(true)}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 bg-surface text-xs font-semibold text-zinc-700 transition hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-300"
                  >
                    <Plus className="h-4 w-4" />
                    Add item
                  </button>
                )
              )}
            </section>
          )}

          {/* EQUAL MODE */}
          {session.split_mode === "equal" && (
            <section className="space-y-3 px-4 pt-4">
              <div className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted">
                    Bill Subtotal
                  </span>
                  {isHost && !editingSubtotal && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubtotalDraft(
                          centsToInputString(computation.effectiveSubtotalCents),
                        );
                        setEditingSubtotal(true);
                      }}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      Edit
                    </button>
                  )}
                </div>
                {editingSubtotal ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={subtotalDraft}
                      onChange={(e) => setSubtotalDraft(e.target.value)}
                      autoFocus
                      className="h-10 flex-1 rounded-xl border border-border bg-background px-3 text-right text-base font-bold tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveSubtotal}
                      className="h-10 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="mt-1 text-2xl font-bold tabular-nums">
                    {formatCents(computation.effectiveSubtotalCents)}
                  </div>
                )}
              </div>

              <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
                {participants.map((p) => {
                  const share = computation.breakdowns[p.id]?.totalOwedCents ?? 0;
                  const canToggle = isHost || p.id === myParticipant?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={!canToggle}
                      onClick={() => handleToggleEqualIncluded(p)}
                      className="flex w-full items-center justify-between px-3.5 py-3 text-left transition hover:bg-surface-subtle/50 disabled:cursor-default"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                            p.is_included_equal
                              ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                              : "border-zinc-300 dark:border-zinc-700"
                          }`}
                        >
                          {p.is_included_equal && (
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          )}
                        </span>
                        <Avatar name={p.display_name} color={p.avatar_color} size="sm" />
                        <span className="text-sm font-semibold">
                          {p.id === myParticipant?.id ? "You" : p.display_name}
                        </span>
                      </div>
                      <span className="text-sm font-bold tabular-nums">
                        {formatCents(share)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* CUSTOM MODE */}
          {session.split_mode === "custom" && (
            <section className="space-y-3 px-4 pt-4">
              <div className="flex items-center justify-between rounded-2xl border border-border bg-surface p-3.5">
                <div>
                  <span className="text-[11px] font-semibold text-muted">
                    Subtotal to allocate
                  </span>
                  <div className="text-lg font-bold tabular-nums">
                    {formatCents(computation.effectiveSubtotalCents)}
                  </div>
                </div>
                {isHost && (
                  <div className="flex rounded-xl border border-border bg-background p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSwitchCustomMode("amount")}
                      className={`rounded-lg px-3 py-1.5 ${
                        session.custom_mode === "amount"
                          ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                          : "text-muted"
                      }`}
                    >
                      $ Exact
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchCustomMode("percent")}
                      className={`rounded-lg px-3 py-1.5 ${
                        session.custom_mode === "percent"
                          ? "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                          : "text-muted"
                      }`}
                    >
                      % Share
                    </button>
                  </div>
                )}
              </div>

              <div
                className={`flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-semibold tabular-nums ${
                  (session.custom_mode === "amount" &&
                    computation.customRemainingCents === 0) ||
                  (session.custom_mode === "percent" &&
                    computation.customRemainingBps === 0)
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                <span>Remaining to allocate</span>
                <span>
                  {session.custom_mode === "amount"
                    ? formatCents(computation.customRemainingCents)
                    : `${(computation.customRemainingBps / 100).toFixed(1)}%`}
                </span>
              </div>

              <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
                {participants.map((p) => {
                  const canEditRow = isHost || p.id === myParticipant?.id;
                  const shareTotal = computation.breakdowns[p.id]?.totalOwedCents ?? 0;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={p.display_name} color={p.avatar_color} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            {p.id === myParticipant?.id ? "You" : p.display_name}
                          </div>
                          <div className="text-[11px] text-muted tabular-nums">
                            With tax/tip: {formatCents(shareTotal)}
                          </div>
                        </div>
                      </div>
                      {session.custom_mode === "amount" ? (
                        <div className="relative w-28 shrink-0">
                          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted">
                            $
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={!canEditRow}
                            defaultValue={centsToInputString(p.custom_amount_cents)}
                            onBlur={(e) =>
                              handleUpdateCustomValue(
                                p.id,
                                "custom_amount_cents",
                                parseDollarsToCents(e.target.value),
                              )
                            }
                            placeholder="0.00"
                            className="h-9 w-full rounded-xl border border-border bg-background pr-2.5 pl-6 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
                          />
                        </div>
                      ) : (
                        <div className="relative w-24 shrink-0">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            disabled={!canEditRow}
                            defaultValue={(p.custom_share_bps / 100).toString()}
                            onBlur={(e) => {
                              const pct = Math.max(
                                0,
                                Math.min(100, Number.parseFloat(e.target.value) || 0),
                              );
                              handleUpdateCustomValue(
                                p.id,
                                "custom_share_bps",
                                Math.round(pct * 100),
                              );
                            }}
                            className="h-9 w-full rounded-xl border border-border bg-background pr-6 pl-2.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-zinc-950 disabled:opacity-60 dark:focus:border-emerald-500"
                          />
                          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted">
                            %
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Compact Bill Charges Summary Card (tap to open Tax/Tip/Payer sheet) */}
          <div className="px-4 pt-4">
            <button
              type="button"
              onClick={() => setChargesOpen(true)}
              className="flex w-full items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 text-left transition hover:bg-surface-subtle/50"
            >
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-foreground">
                  Tax, Tip &amp; Payer
                </div>
                <div className="text-muted tabular-nums">
                  Tax {formatCents(computation.taxCents)} · Tip{" "}
                  {formatCents(computation.tipCents)}
                  {computation.feeCents > 0
                    ? ` · Fee ${formatCents(computation.feeCents)}`
                    : ""}
                  {computation.discountCents > 0
                    ? ` · Disc -${formatCents(computation.discountCents)}`
                    : ""}
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <span>{isHost ? "Edit" : "View"}</span>
                <ChevronRight className="h-4 w-4" />
              </div>
            </button>
          </div>
        </main>
      )}

      {/* Sticky Bottom Action Bar (Live Mode) */}
      {isLive && (
        <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t border-border bg-surface/95 px-4 pt-3 backdrop-blur-xl pb-safe">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                myParticipant && setInspectParticipantId(myParticipant.id)
              }
              className="min-w-0 text-left"
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-muted">
                <span>Your live share</span>
                <ChevronRight className="h-3 w-3" />
              </div>
              <div className="text-xl font-bold tabular-nums">
                {formatCents(myBreakdown?.totalOwedCents ?? 0)}
              </div>
              <div className="text-[10px] text-muted tabular-nums">
                <Users className="mr-1 inline h-3 w-3" />
                {readyCount}/{participants.length} ready
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-2">
              {!isHost && myParticipant && (
                <button
                  type="button"
                  onClick={handleToggleReady}
                  className={`inline-flex h-12 items-center gap-2 rounded-2xl px-5 text-sm font-semibold transition active:scale-[0.98] ${
                    myParticipant.is_ready
                      ? "border border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : "bg-zinc-950 text-white dark:bg-emerald-500 dark:text-zinc-950"
                  }`}
                >
                  <Check className="h-4 w-4" />
                  {myParticipant.is_ready ? "Ready!" : "I'm Ready"}
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  disabled={finalizing}
                  onClick={() => {
                    if (
                      session.split_mode === "itemized" &&
                      computation.unclaimedItemIds.length > 0
                    ) {
                      setFinalizeConfirmOpen(true);
                    } else {
                      handleFinalize(false);
                    }
                  }}
                  className="inline-flex h-12 items-center gap-2 rounded-2xl bg-zinc-950 px-5 text-sm font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
                >
                  <Lock className="h-4 w-4" />
                  {finalizing ? "Finalizing…" : "Finalize Split"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unclaimed Items Finalize Confirmation Sheet */}
      {finalizeConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
          onClick={() => setFinalizeConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold">
              {computation.unclaimedItemIds.length} item(s) still unclaimed
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              There is{" "}
              <strong className="text-foreground">
                {formatCents(computation.unclaimedCents)}
              </strong>{" "}
              unclaimed on the bill. Would you like to split the remaining unclaimed items evenly across all{" "}
              {participants.length} diners and finalize?
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={finalizing}
                onClick={() => handleFinalize(true)}
                className="h-12 w-full rounded-2xl bg-zinc-950 text-sm font-semibold text-white dark:bg-emerald-500 dark:text-zinc-950"
              >
                {finalizing ? "Finalizing…" : "Split Remaining Evenly & Finalize"}
              </button>
              <button
                type="button"
                onClick={() => setFinalizeConfirmOpen(false)}
                className="h-11 w-full rounded-2xl border border-border bg-surface text-xs font-semibold text-muted"
              >
                Go Back &amp; Assign Manually
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sheets */}
      <QrInviteSheet
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        joinCode={session.join_code}
        title={session.title}
      />
      <TaxTipPayerSheet
        open={chargesOpen}
        onClose={() => setChargesOpen(false)}
        session={session}
        participants={participants}
        computation={computation}
        isHost={isHost}
        isLive={isLive}
        onUpdateSessionCharges={handleUpdateCharges}
        onUpdatePayers={handleUpdatePayers}
      />
      <PersonalBreakdownSheet
        participant={inspectedParticipant}
        breakdown={inspectedBreakdown}
        onClose={() => setInspectParticipantId(null)}
      />
    </div>
  );
}

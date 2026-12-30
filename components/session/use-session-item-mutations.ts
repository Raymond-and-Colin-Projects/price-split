"use client";

import type { Dispatch, SetStateAction } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type {
  ItemClaim,
  SessionItem,
  SessionParticipant,
  SplitSession,
} from "@/lib/types";
import {
  buildSplitQuantityRows,
  calculateItemsSubtotalCents,
  dedupeClaims,
} from "./session-room-helpers";

interface UseSessionItemMutationsParams {
  supabase: SupabaseClient<Database>;
  sessionId: string;
  currentUserId: string;
  isHost: boolean;
  isLive: boolean;
  resolvedActiveParticipantId: string | null;
  items: SessionItem[];
  claims: ItemClaim[];
  participants: SessionParticipant[];
  unclaimedItemIds: string[];
  setSession: Dispatch<SetStateAction<SplitSession>>;
  setItems: Dispatch<SetStateAction<SessionItem[]>>;
  setClaims: Dispatch<SetStateAction<ItemClaim[]>>;
  toast: (message: string, variant?: "info" | "success" | "error") => void;
}

export function useSessionItemMutations({
  supabase,
  sessionId,
  currentUserId,
  isHost,
  isLive,
  resolvedActiveParticipantId,
  items,
  claims,
  participants,
  unclaimedItemIds,
  setSession,
  setItems,
  setClaims,
  toast,
}: UseSessionItemMutationsParams) {
  async function syncSubtotalFromItems(nextItems: SessionItem[]) {
    const nextSub = calculateItemsSubtotalCents(nextItems);
    setSession((prev) => ({ ...prev, subtotal_cents: nextSub }));
    await supabase
      .from("split_sessions")
      .update({ subtotal_cents: nextSub })
      .eq("id", sessionId);
  }

  async function handleToggleClaim(itemId: string) {
    if (!isLive || !resolvedActiveParticipantId) return;
    const existing = claims.find(
      (c) =>
        c.item_id === itemId &&
        c.participant_id === resolvedActiveParticipantId,
    );

    if (existing) {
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
        session_id: sessionId,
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
            session_id: sessionId,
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

  async function handleAddItem(input: {
    name: string;
    quantity: number;
    totalPriceCents: number;
  }): Promise<boolean> {
    const trimmed = input.name.trim();
    if (!trimmed || !isHost || !isLive) return false;

    const { data, error } = await supabase
      .from("session_items")
      .insert({
        session_id: sessionId,
        name: trimmed,
        quantity: input.quantity,
        total_price_cents: input.totalPriceCents,
        sort_order: items.length,
        created_by: currentUserId,
      })
      .select("*")
      .single();

    if (error) {
      toast(error.message, "error");
      return false;
    }

    if (data) {
      const next = [...items, data];
      setItems(next);
      await syncSubtotalFromItems(next);
    }
    return true;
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
    const { error } = await supabase
      .from("session_items")
      .delete()
      .eq("id", itemId);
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
    const newRows = buildSplitQuantityRows(item, sessionId, currentUserId);
    if (newRows.length === 0) return;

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

    const next = [
      ...items.filter((i) => i.id !== item.id),
      ...(inserted ?? []),
    ].sort((a, b) => a.sort_order - b.sort_order);
    setItems(next);
    setClaims((prev) => prev.filter((c) => c.item_id !== item.id));
    toast(`Split into ${newRows.length} separate items`, "success");
  }

  async function handleSplitUnclaimedEvenly() {
    if (!isHost || !isLive || unclaimedItemIds.length === 0) return;
    const rows = unclaimedItemIds.flatMap((itemId) =>
      participants.map((p) => ({
        session_id: sessionId,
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

  return {
    handleToggleClaim,
    handleSetShares,
    handleAddItem,
    handleEditItem,
    handleDeleteItem,
    handleSplitQuantity,
    handleSplitUnclaimedEvenly,
  };
}

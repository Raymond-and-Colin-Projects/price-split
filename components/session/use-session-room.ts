"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  computeSplit,
  type CustomMode,
  type SplitMode,
  type TipSplitMode,
} from "@/lib/split-engine";
import type {
  ItemClaim,
  Profile,
  SessionItem,
  SessionParticipant,
  SplitSession,
} from "@/lib/types";
import { useToast } from "@/components/toast-provider";
import {
  buildEqualCustomSeedAllocations,
  calculateItemsSubtotalCents,
  dedupeClaims,
  groupClaimsByItemId,
  resolveActiveParticipantId,
  shouldSeedCustomDefaults,
} from "./session-room-helpers";
import { useSessionItemMutations } from "./use-session-item-mutations";
import { useSessionRealtime } from "./use-session-realtime";

export interface UseSessionRoomParams {
  initialSession: SplitSession;
  initialParticipants: SessionParticipant[];
  initialItems: SessionItem[];
  initialClaims: ItemClaim[];
  initialProfiles: Profile[];
  currentUserId: string;
}

export function useSessionRoom({
  initialSession,
  initialParticipants,
  initialItems,
  initialClaims,
  initialProfiles,
  currentUserId,
}: UseSessionRoomParams) {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = useMemo(() => createClient(), []);

  const [session, setSession] = useState<SplitSession>(initialSession);
  const [participants, setParticipants] =
    useState<SessionParticipant[]>(initialParticipants);
  const [items, setItems] = useState<SessionItem[]>(initialItems);
  const [claims, setClaims] = useState<ItemClaim[]>(() =>
    dedupeClaims(initialClaims),
  );
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [onlineProfileIds, setOnlineProfileIds] = useState<Set<string>>(
    () => new Set([currentUserId]),
  );
  const [activeParticipantId, setActiveParticipantId] = useState<string | null>(
    () =>
      initialParticipants.find((p) => p.profile_id === currentUserId)?.id ??
      null,
  );
  const [finalizing, setFinalizing] = useState(false);
  const [reopening, setReopening] = useState(false);

  const myParticipant = useMemo(
    () => participants.find((p) => p.profile_id === currentUserId) ?? null,
    [participants, currentUserId],
  );
  const isHost = session.host_id === currentUserId;
  const isLive = session.status === "live";

  const resolvedActiveParticipantId = useMemo(
    () =>
      resolveActiveParticipantId(
        activeParticipantId,
        participants,
        myParticipant?.id ?? null,
      ),
    [activeParticipantId, participants, myParticipant],
  );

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

  const claimsByItemId = useMemo(() => groupClaimsByItemId(claims), [claims]);

  useSessionRealtime({
    supabase,
    sessionId: session.id,
    currentUserId,
    setSession,
    setParticipants,
    setItems,
    setClaims,
    setProfiles,
    setOnlineProfileIds,
  });

  const itemMutations = useSessionItemMutations({
    supabase,
    sessionId: session.id,
    currentUserId,
    isHost,
    isLive,
    resolvedActiveParticipantId,
    items,
    claims,
    participants,
    unclaimedItemIds: computation.unclaimedItemIds,
    setSession,
    setItems,
    setClaims,
    toast,
  });

  async function handleAddPlaceholder(
    displayName: string,
    avatarColor: string,
  ) {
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
        : calculateItemsSubtotalCents(items);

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

    if (nextMode === "custom" && shouldSeedCustomDefaults(participants)) {
      const allocations = buildEqualCustomSeedAllocations(
        effectiveSub,
        participants,
      );
      await Promise.all(
        allocations.map((allocation) =>
          supabase
            .from("session_participants")
            .update({
              custom_amount_cents: allocation.custom_amount_cents,
              custom_share_bps: allocation.custom_share_bps,
            })
            .eq("id", allocation.id),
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
      prev.map((p) =>
        p.id === myParticipant.id ? { ...p, is_ready: nextVal } : p,
      ),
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

  async function handleUpdatePayers(
    paidByParticipantId: Record<string, number>,
  ) {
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

  async function handleSaveSubtotal(nextSubtotalCents: number) {
    setSession((prev) => ({ ...prev, subtotal_cents: nextSubtotalCents }));
    await supabase
      .from("split_sessions")
      .update({ subtotal_cents: nextSubtotalCents })
      .eq("id", session.id);
  }

  async function handleFinalize(
    splitUnclaimedEvenly: boolean,
    onLocked?: () => void,
  ) {
    setFinalizing(true);
    try {
      const { error } = await supabase.rpc("finalize_session", {
        p_session_id: session.id,
        p_split_unclaimed_evenly: splitUnclaimedEvenly,
      });
      if (error) throw error;
      onLocked?.();
      toast("Split finalized and posted to balances!", "success");
      const [{ data: s }, { data: c }, { data: p }] = await Promise.all([
        supabase
          .from("split_sessions")
          .select("*")
          .eq("id", session.id)
          .single(),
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
      toast(
        err instanceof Error ? err.message : "Could not finalize split",
        "error",
      );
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

  const myBreakdown = myParticipant
    ? computation.breakdowns[myParticipant.id]
    : null;
  const readyCount = participants.filter((p) => p.is_ready).length;

  return {
    session,
    participants,
    items,
    onlineProfileIds,
    myParticipant,
    myBreakdown,
    isHost,
    isLive,
    resolvedActiveParticipantId,
    setActiveParticipantId,
    participantsById,
    profilesById,
    computation,
    claimsByItemId,
    readyCount,
    finalizing,
    reopening,
    ...itemMutations,
    handleAddPlaceholder,
    handleRemovePlaceholder,
    handleSwitchMode,
    handleSwitchCustomMode,
    handleToggleEqualIncluded,
    handleUpdateCustomValue,
    handleToggleReady,
    handleUpdateCharges,
    handleUpdatePayers,
    handleSaveSubtotal,
    handleFinalize,
    handleReopen,
  };
}

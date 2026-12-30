"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type {
  ItemClaim,
  Profile,
  SessionItem,
  SessionParticipant,
  SplitSession,
} from "@/lib/types";
import {
  dedupeClaims,
  removeClaimByOldRow,
  upsertSortedSessionItem,
} from "./session-room-helpers";

interface UseSessionRealtimeParams {
  supabase: SupabaseClient<Database>;
  sessionId: string;
  currentUserId: string;
  setSession: Dispatch<SetStateAction<SplitSession>>;
  setParticipants: Dispatch<SetStateAction<SessionParticipant[]>>;
  setItems: Dispatch<SetStateAction<SessionItem[]>>;
  setClaims: Dispatch<SetStateAction<ItemClaim[]>>;
  setProfiles: Dispatch<SetStateAction<Profile[]>>;
  setOnlineProfileIds: Dispatch<SetStateAction<Set<string>>>;
}

export function useSessionRealtime({
  supabase,
  sessionId,
  currentUserId,
  setSession,
  setParticipants,
  setItems,
  setClaims,
  setProfiles,
  setOnlineProfileIds,
}: UseSessionRealtimeParams) {
  useEffect(() => {
    const channel = supabase.channel(`session:${sessionId}`, {
      config: { presence: { key: currentUserId } },
    });

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "split_sessions",
          filter: `id=eq.${sessionId}`,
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
          filter: `session_id=eq.${sessionId}`,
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
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT" && payload.new) {
            const added = payload.new as SessionItem;
            setItems((prev) => upsertSortedSessionItem(prev, added));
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
          filter: `session_id=eq.${sessionId}`,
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
            setClaims((prev) => removeClaimByOldRow(prev, oldRow));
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
  }, [
    sessionId,
    currentUserId,
    supabase,
    setSession,
    setParticipants,
    setItems,
    setClaims,
    setProfiles,
    setOnlineProfileIds,
  ]);
}

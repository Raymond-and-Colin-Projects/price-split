import type { Tables } from "./supabase/database.types";

export type Profile = Tables<"profiles">;
export type SplitSession = Tables<"split_sessions">;
export type SessionParticipant = Tables<"session_participants">;
export type SessionItem = Tables<"session_items">;
export type ItemClaim = Tables<"item_claims">;
export type LedgerEntry = Tables<"ledger_entries">;
export type Settlement = Tables<"settlements">;

export interface CounterpartyBalance {
  profile_id: string;
  display_name: string;
  avatar_color: string;
  is_anonymous: boolean;
  venmo_handle: string | null;
  zelle_handle: string | null;
  cashapp_handle: string | null;
  net_cents: number; // positive = they owe you, negative = you owe them
  session_count: number;
  last_activity_at: string;
  incoming_pending_count: number;
  outgoing_pending_count: number;
  incoming_pending_cents: number;
  outgoing_pending_cents: number;
}

export interface PlaceholderBalance {
  ledger_entry_id: string;
  session_id: string;
  join_code: string;
  session_title: string;
  participant_id: string;
  display_name: string;
  avatar_color: string;
  claim_token: string;
  signed_cents: number; // positive = they owe you, negative = you owe them
  created_at: string;
}

export interface PendingConfirmation {
  id: string;
  from_profile_id: string;
  from_display_name: string;
  from_avatar_color: string;
  amount_cents: number;
  method: "venmo" | "zelle" | "cashapp" | "cash" | "other";
  note: string | null;
  created_at: string;
}

export interface UserBalancesResponse {
  counterparties: CounterpartyBalance[];
  placeholders: PlaceholderBalance[];
  pending_confirmations: PendingConfirmation[];
}

export interface CounterpartyLedgerEntry {
  id: string;
  session_id: string;
  join_code: string;
  session_title: string;
  signed_cents: number;
  created_at: string;
}

export interface CounterpartyLedgerResponse {
  counterparty: {
    id: string;
    display_name: string;
    avatar_color: string;
    is_anonymous: boolean;
    venmo_handle: string | null;
    zelle_handle: string | null;
    cashapp_handle: string | null;
  };
  net_cents: number;
  entries: CounterpartyLedgerEntry[];
  settlements: Settlement[];
}

export interface SessionPreview {
  session_id: string;
  join_code: string;
  title: string;
  status: "draft" | "live" | "locked" | "cancelled";
  split_mode: "itemized" | "equal" | "custom";
  host_name: string;
  participant_count: number;
  already_joined: boolean;
  placeholders: Array<{
    id: string;
    display_name: string;
    avatar_color: string;
  }>;
}

export interface PlaceholderSummary {
  participant_id: string;
  display_name: string;
  avatar_color: string;
  is_claimed: boolean;
  session_id: string;
  join_code: string;
  title: string;
  status: "draft" | "live" | "locked" | "cancelled";
  created_at: string;
  host: {
    display_name: string;
    venmo_handle: string | null;
    zelle_handle: string | null;
    cashapp_handle: string | null;
  };
  claimed_items: Array<{
    name: string;
    total_price_cents: number;
    your_shares: number;
    total_shares: number;
  }>;
  owed_entries: Array<{
    id: string;
    amount_cents: number;
    creditor_name: string;
    creditor_venmo: string | null;
    creditor_zelle: string | null;
    creditor_cashapp: string | null;
  }>;
}

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      item_claims: {
        Row: {
          created_at: string
          id: string
          item_id: string
          participant_id: string
          session_id: string
          shares: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          participant_id: string
          session_id: string
          shares?: number
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          participant_id?: string
          session_id?: string
          shares?: number
        }
        Relationships: [
          {
            foreignKeyName: "item_claims_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "session_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_claims_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_claims_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "split_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_entries: {
        Row: {
          amount_cents: number
          created_at: string
          creditor_participant_id: string
          creditor_profile_id: string | null
          debtor_participant_id: string
          debtor_profile_id: string | null
          id: string
          is_voided: boolean
          session_id: string
          settled_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          creditor_participant_id: string
          creditor_profile_id?: string | null
          debtor_participant_id: string
          debtor_profile_id?: string | null
          id?: string
          is_voided?: boolean
          session_id: string
          settled_at?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          creditor_participant_id?: string
          creditor_profile_id?: string | null
          debtor_participant_id?: string
          debtor_profile_id?: string | null
          id?: string
          is_voided?: boolean
          session_id?: string
          settled_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_creditor_participant_id_fkey"
            columns: ["creditor_participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_creditor_profile_id_fkey"
            columns: ["creditor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_debtor_participant_id_fkey"
            columns: ["debtor_participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_debtor_profile_id_fkey"
            columns: ["debtor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "split_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_color: string
          cashapp_handle: string | null
          created_at: string
          default_tip_bps: number
          display_name: string
          id: string
          is_anonymous: boolean
          updated_at: string
          venmo_handle: string | null
          zelle_handle: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_color?: string
          cashapp_handle?: string | null
          created_at?: string
          default_tip_bps?: number
          display_name?: string
          id: string
          is_anonymous?: boolean
          updated_at?: string
          venmo_handle?: string | null
          zelle_handle?: string | null
        }
        Update: {
          avatar_color?: string
          cashapp_handle?: string | null
          created_at?: string
          default_tip_bps?: number
          display_name?: string
          id?: string
          is_anonymous?: boolean
          updated_at?: string
          venmo_handle?: string | null
          zelle_handle?: string | null
        }
        Relationships: []
      }
      session_items: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          quantity: number
          session_id: string
          sort_order: number
          total_price_cents: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          quantity?: number
          session_id: string
          sort_order?: number
          total_price_cents: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          quantity?: number
          session_id?: string
          sort_order?: number
          total_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "session_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "split_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_participants: {
        Row: {
          avatar_color: string
          claim_token: string
          custom_amount_cents: number
          custom_share_bps: number
          display_name: string
          id: string
          is_included_equal: boolean
          is_ready: boolean
          joined_at: string
          paid_cents: number
          profile_id: string | null
          role: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_color?: string
          claim_token?: string
          custom_amount_cents?: number
          custom_share_bps?: number
          display_name: string
          id?: string
          is_included_equal?: boolean
          is_ready?: boolean
          joined_at?: string
          paid_cents?: number
          profile_id?: string | null
          role?: string
          session_id: string
        }
        Update: {
          avatar_color?: string
          claim_token?: string
          custom_amount_cents?: number
          custom_share_bps?: number
          display_name?: string
          id?: string
          is_included_equal?: boolean
          is_ready?: boolean
          joined_at?: string
          paid_cents?: number
          profile_id?: string | null
          role?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_participants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "split_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      settlements: {
        Row: {
          amount_cents: number
          confirmed_at: string | null
          created_at: string
          from_profile_id: string
          id: string
          initiated_by: string
          method: string
          note: string | null
          status: string
          to_profile_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          confirmed_at?: string | null
          created_at?: string
          from_profile_id: string
          id?: string
          initiated_by: string
          method?: string
          note?: string | null
          status?: string
          to_profile_id: string
        }
        Update: {
          amount_cents?: number
          confirmed_at?: string | null
          created_at?: string
          from_profile_id?: string
          id?: string
          initiated_by?: string
          method?: string
          note?: string | null
          status?: string
          to_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlements_from_profile_id_fkey"
            columns: ["from_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_initiated_by_fkey"
            columns: ["initiated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_to_profile_id_fkey"
            columns: ["to_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      split_sessions: {
        Row: {
          created_at: string
          currency: string
          custom_mode: string
          discount_cents: number
          fee_cents: number
          host_id: string
          id: string
          join_code: string
          locked_at: string | null
          receipt_total_cents: number | null
          split_mode: string
          status: string
          subtotal_cents: number
          tax_cents: number
          tip_cents: number
          tip_split_mode: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          custom_mode?: string
          discount_cents?: number
          fee_cents?: number
          host_id: string
          id?: string
          join_code: string
          locked_at?: string | null
          receipt_total_cents?: number | null
          split_mode?: string
          status?: string
          subtotal_cents?: number
          tax_cents?: number
          tip_cents?: number
          tip_split_mode?: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          custom_mode?: string
          discount_cents?: number
          fee_cents?: number
          host_id?: string
          id?: string
          join_code?: string
          locked_at?: string | null
          receipt_total_cents?: number | null
          split_mode?: string
          status?: string
          subtotal_cents?: number
          tax_cents?: number
          tip_cents?: number
          tip_split_mode?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "split_sessions_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_placeholder_by_token: {
        Args: { p_claim_token: string }
        Returns: Json
      }
      create_split_session: {
        Args: {
          p_discount_cents?: number
          p_fee_cents?: number
          p_items?: Json
          p_receipt_total_cents?: number
          p_split_mode?: string
          p_subtotal_cents?: number
          p_tax_cents?: number
          p_tip_cents?: number
          p_title?: string
        }
        Returns: Json
      }
      finalize_session: {
        Args: { p_session_id: string; p_split_unclaimed_evenly?: boolean }
        Returns: Json
      }
      get_counterparty_ledger: {
        Args: { p_counterparty_profile_id: string }
        Returns: Json
      }
      get_placeholder_summary: {
        Args: { p_claim_token: string }
        Returns: Json
      }
      get_session_preview_by_code: {
        Args: { p_join_code: string }
        Returns: Json
      }
      get_user_balances: { Args: Record<PropertyKey, never>; Returns: Json }
      join_session_by_code: {
        Args: {
          p_avatar_color?: string
          p_claim_placeholder_id?: string
          p_display_name?: string
          p_join_code: string
        }
        Returns: Json
      }
      mark_placeholder_entry_settled: {
        Args: { p_ledger_entry_id: string }
        Returns: Json
      }
      reopen_session: { Args: { p_session_id: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

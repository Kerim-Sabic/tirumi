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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      analytics_events: {
        Row: {
          created_at: string
          event: string
          id: number
          occurred_at: string
          props: Json
          venue_id: string | null
          visit_id: string
        }
        Insert: {
          created_at?: string
          event: string
          id?: number
          occurred_at?: string
          props?: Json
          venue_id?: string | null
          visit_id: string
        }
        Update: {
          created_at?: string
          event?: string
          id?: number
          occurred_at?: string
          props?: Json
          venue_id?: string | null
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analytics_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_label: string | null
          actor_user_id: string | null
          after_state: Json | null
          before_state: Json | null
          correlation_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          reason: string | null
          venue_id: string | null
        }
        Insert: {
          action: string
          actor_label?: string | null
          actor_user_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          reason?: string | null
          venue_id?: string | null
        }
        Update: {
          action?: string
          actor_label?: string | null
          actor_user_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          reason?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_requests: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          created_at: string
          id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          table_session_id: string
          venue_id: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          table_session_id: string
          venue_id?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          table_session_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_requests_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "bill_requests_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_requests_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount_minor: number
          at: string
          by_user: string | null
          id: string
          idempotency_key: string
          kind: string
          reason: string
          shift_id: string
          venue_id: string
        }
        Insert: {
          amount_minor: number
          at?: string
          by_user?: string | null
          id?: string
          idempotency_key: string
          kind: string
          reason: string
          shift_id: string
          venue_id?: string
        }
        Update: {
          amount_minor?: number
          at?: string
          by_user?: string | null
          id?: string
          idempotency_key?: string
          kind?: string
          reason?: string
          shift_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          course: number | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          image_url: string | null
          name: string
          name_ar: string | null
          name_bs: string | null
          sort_order: number
          venue_id: string
        }
        Insert: {
          course?: number | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          image_url?: string | null
          name: string
          name_ar?: string | null
          name_bs?: string | null
          sort_order?: number
          venue_id?: string
        }
        Update: {
          course?: number | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          image_url?: string | null
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      check_adjustments: {
        Row: {
          amount_minor: number
          approved_by: string | null
          check_id: string
          created_at: string
          created_by: string | null
          id: string
          idempotency_key: string
          kind: string
          order_item_id: string | null
          reason: string
          source_ref: string | null
          value: number
          venue_id: string
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount_minor: number
          approved_by?: string | null
          check_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key: string
          kind: string
          order_item_id?: string | null
          reason: string
          source_ref?: string | null
          value: number
          venue_id?: string
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_minor?: number
          approved_by?: string | null
          check_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string
          kind?: string
          order_item_id?: string | null
          reason?: string
          source_ref?: string | null
          value?: number
          venue_id?: string
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "check_adjustments_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "check_adjustments_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "check_adjustments_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_item_id"]
          },
          {
            foreignKeyName: "check_adjustments_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "check_adjustments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_deliveries: {
        Row: {
          attempts: number
          connector_id: string
          created_at: string
          delivered_at: string | null
          event_id: string
          id: string
          last_error: string | null
          last_http_status: number | null
          lease_until: string | null
          next_attempt_at: string
          status: string
          venue_id: string
        }
        Insert: {
          attempts?: number
          connector_id: string
          created_at?: string
          delivered_at?: string | null
          event_id: string
          id?: string
          last_error?: string | null
          last_http_status?: number | null
          lease_until?: string | null
          next_attempt_at?: string
          status?: string
          venue_id?: string
        }
        Update: {
          attempts?: number
          connector_id?: string
          created_at?: string
          delivered_at?: string | null
          event_id?: string
          id?: string
          last_error?: string | null
          last_http_status?: number | null
          lease_until?: string | null
          next_attempt_at?: string
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connector_deliveries_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: false
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connector_deliveries_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_item_map: {
        Row: {
          available: boolean | null
          connector_id: string
          external_id: string
          gtin: string | null
          menu_item_id: string | null
          name: string
          price_minor: number | null
          synced_at: string
          venue_id: string
        }
        Insert: {
          available?: boolean | null
          connector_id: string
          external_id: string
          gtin?: string | null
          menu_item_id?: string | null
          name: string
          price_minor?: number | null
          synced_at?: string
          venue_id?: string
        }
        Update: {
          available?: boolean | null
          connector_id?: string
          external_id?: string
          gtin?: string | null
          menu_item_id?: string | null
          name?: string
          price_minor?: number | null
          synced_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connector_item_map_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: false
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connector_item_map_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connector_item_map_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      connectors: {
        Row: {
          adapter: string
          agent_id: string | null
          config: Json
          created_at: string
          created_by: string | null
          enabled: boolean
          event_types: string[]
          id: string
          kind: string
          last_seen_at: string | null
          name: string
          secret_ref: string | null
          token_hash: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          adapter: string
          agent_id?: string | null
          config?: Json
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          event_types?: string[]
          id?: string
          kind: string
          last_seen_at?: string | null
          name: string
          secret_ref?: string | null
          token_hash?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          adapter?: string
          agent_id?: string | null
          config?: Json
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          event_types?: string[]
          id?: string
          kind?: string
          last_seen_at?: string | null
          name?: string
          secret_ref?: string | null
          token_hash?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connectors_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connectors_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      course_fires: {
        Row: {
          check_id: string
          course: number
          fired_at: string
          fired_by: string | null
          how: string
          venue_id: string
        }
        Insert: {
          check_id: string
          course: number
          fired_at?: string
          fired_by?: string | null
          how: string
          venue_id?: string
        }
        Update: {
          check_id?: string
          course?: number
          fired_at?: string
          fired_by?: string | null
          how?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_fires_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "course_fires_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_fires_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      course_settings: {
        Row: {
          auto_fire: string
          auto_fire_minutes: number
          default_course: number
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          auto_fire?: string
          auto_fire_minutes?: number
          default_course?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          auto_fire?: string
          auto_fire_minutes?: number
          default_course?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_campaigns: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          holdout_pct: number
          id: string
          name: string
          queued_at: string | null
          scheduled_at: string | null
          segment: Json
          status: string
          template_id: string | null
          type: string
          venue_id: string
        }
        Insert: {
          channel: string
          created_at?: string
          created_by?: string | null
          holdout_pct?: number
          id?: string
          name: string
          queued_at?: string | null
          scheduled_at?: string | null
          segment?: Json
          status?: string
          template_id?: string | null
          type: string
          venue_id?: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          holdout_pct?: number
          id?: string
          name?: string
          queued_at?: string | null
          scheduled_at?: string | null
          segment?: Json
          status?: string
          template_id?: string | null
          type?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "crm_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_campaigns_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_consent_events: {
        Row: {
          action: string
          age_confirmed: boolean
          channel: string
          guest_id: string
          id: string
          identifier_hash: string | null
          method: string
          occurred_at: string
          purpose: string
          session_id: string | null
          source_screen: string
          text_id: string
          venue_id: string
        }
        Insert: {
          action: string
          age_confirmed?: boolean
          channel: string
          guest_id: string
          id?: string
          identifier_hash?: string | null
          method: string
          occurred_at?: string
          purpose: string
          session_id?: string | null
          source_screen: string
          text_id: string
          venue_id?: string
        }
        Update: {
          action?: string
          age_confirmed?: boolean
          channel?: string
          guest_id?: string
          id?: string
          identifier_hash?: string | null
          method?: string
          occurred_at?: string
          purpose?: string
          session_id?: string | null
          source_screen?: string
          text_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_consent_events_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_consent_events_text_id_fkey"
            columns: ["text_id"]
            isOneToOne: false
            referencedRelation: "crm_consent_texts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_consent_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_consent_text_reviews: {
        Row: {
          recorded_at: string
          reference: string
          reviewed_by: string
          reviewed_on: string
          text_id: string
        }
        Insert: {
          recorded_at?: string
          reference: string
          reviewed_by: string
          reviewed_on: string
          text_id: string
        }
        Update: {
          recorded_at?: string
          reference?: string
          reviewed_by?: string
          reviewed_on?: string
          text_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_consent_text_reviews_text_id_fkey"
            columns: ["text_id"]
            isOneToOne: true
            referencedRelation: "crm_consent_texts"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_consent_texts: {
        Row: {
          body: string
          channel: string
          id: string
          language: string
          legal_review_pending: boolean
          published_at: string
          purpose: string
          venue_id: string | null
          version: number
        }
        Insert: {
          body: string
          channel: string
          id?: string
          language: string
          legal_review_pending?: boolean
          published_at?: string
          purpose: string
          venue_id?: string | null
          version: number
        }
        Update: {
          body?: string
          channel?: string
          id?: string
          language?: string
          legal_review_pending?: boolean
          published_at?: string
          purpose?: string
          venue_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_consent_texts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_data_requests: {
        Row: {
          channel: string
          done_at: string | null
          due_at: string
          guest_id: string | null
          handled_by: string | null
          id: string
          note: string | null
          received_at: string
          type: string
          venue_id: string
        }
        Insert: {
          channel?: string
          done_at?: string | null
          due_at?: string
          guest_id?: string | null
          handled_by?: string | null
          id?: string
          note?: string | null
          received_at?: string
          type: string
          venue_id?: string
        }
        Update: {
          channel?: string
          done_at?: string | null
          due_at?: string
          guest_id?: string | null
          handled_by?: string | null
          id?: string
          note?: string | null
          received_at?: string
          type?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_data_requests_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_data_requests_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_feedback_alerts: {
        Row: {
          check_id: string | null
          created_at: string
          id: string
          rating: number
          seen_at: string | null
          seen_by: string | null
          venue_id: string
        }
        Insert: {
          check_id?: string | null
          created_at?: string
          id?: string
          rating: number
          seen_at?: string | null
          seen_by?: string | null
          venue_id?: string
        }
        Update: {
          check_id?: string | null
          created_at?: string
          id?: string
          rating?: number
          seen_at?: string | null
          seen_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_feedback_alerts_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "crm_feedback_alerts_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_feedback_alerts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_guest_identifiers: {
        Row: {
          created_at: string
          guest_id: string
          id: string
          type: string
          value: string
          venue_id: string
          verification_method: string | null
          verified_at: string | null
        }
        Insert: {
          created_at?: string
          guest_id: string
          id?: string
          type: string
          value: string
          venue_id?: string
          verification_method?: string | null
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          guest_id?: string
          id?: string
          type?: string
          value?: string
          venue_id?: string
          verification_method?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_guest_identifiers_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_guest_identifiers_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_guests: {
        Row: {
          anonymised_at: string | null
          birthday_md: string | null
          created_at: string
          first_name: string | null
          first_seen_source: string
          holdout: boolean
          id: string
          language: string
          status: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          anonymised_at?: string | null
          birthday_md?: string | null
          created_at?: string
          first_name?: string | null
          first_seen_source?: string
          holdout?: boolean
          id?: string
          language?: string
          status?: string
          updated_at?: string
          venue_id?: string
        }
        Update: {
          anonymised_at?: string | null
          birthday_md?: string | null
          created_at?: string
          first_name?: string | null
          first_seen_source?: string
          holdout?: boolean
          id?: string
          language?: string
          status?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_guests_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_message_sends: {
        Row: {
          blocked_reason: string | null
          body: string | null
          campaign_id: string | null
          channel: string
          claimed_at: string | null
          created_at: string
          currency: string | null
          delivered_at: string | null
          failed_reason: string | null
          first_marketing: boolean
          guest_id: string | null
          id: string
          price_minor: number | null
          provider_message_id: string | null
          purpose: string
          sandbox: boolean
          sent_at: string | null
          status: string
          template: string
          venue_id: string
        }
        Insert: {
          blocked_reason?: string | null
          body?: string | null
          campaign_id?: string | null
          channel: string
          claimed_at?: string | null
          created_at?: string
          currency?: string | null
          delivered_at?: string | null
          failed_reason?: string | null
          first_marketing?: boolean
          guest_id?: string | null
          id?: string
          price_minor?: number | null
          provider_message_id?: string | null
          purpose: string
          sandbox?: boolean
          sent_at?: string | null
          status?: string
          template: string
          venue_id?: string
        }
        Update: {
          blocked_reason?: string | null
          body?: string | null
          campaign_id?: string | null
          channel?: string
          claimed_at?: string | null
          created_at?: string
          currency?: string | null
          delivered_at?: string | null
          failed_reason?: string | null
          first_marketing?: boolean
          guest_id?: string | null
          id?: string
          price_minor?: number | null
          provider_message_id?: string | null
          purpose?: string
          sandbox?: boolean
          sent_at?: string | null
          status?: string
          template?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_message_sends_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_message_sends_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_message_sends_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_settings: {
        Row: {
          holdout_pct: number
          low_rating_alert_at: number
          marketing_cap_days: number
          phone_country_code: string
          privacy_contact: string | null
          public_url: string | null
          quiet_from: string
          quiet_to: string
          updated_at: string
          updated_by: string | null
          venue_id: string
          whatsapp_number: string | null
          winback_min_days: number
        }
        Insert: {
          holdout_pct?: number
          low_rating_alert_at?: number
          marketing_cap_days?: number
          phone_country_code?: string
          privacy_contact?: string | null
          public_url?: string | null
          quiet_from?: string
          quiet_to?: string
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
          whatsapp_number?: string | null
          winback_min_days?: number
        }
        Update: {
          holdout_pct?: number
          low_rating_alert_at?: number
          marketing_cap_days?: number
          phone_country_code?: string
          privacy_contact?: string | null
          public_url?: string | null
          quiet_from?: string
          quiet_to?: string
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
          whatsapp_number?: string | null
          winback_min_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_suppressions: {
        Row: {
          at: string
          channel: string
          identifier_hash: string
          reason: string
          venue_id: string
        }
        Insert: {
          at?: string
          channel: string
          identifier_hash: string
          reason: string
          venue_id?: string
        }
        Update: {
          at?: string
          channel?: string
          identifier_hash?: string
          reason?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_suppressions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_templates: {
        Row: {
          body_ar: string | null
          body_bs: string
          body_en: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          provider_template: string | null
          purpose: string
          venue_id: string
        }
        Insert: {
          body_ar?: string | null
          body_bs: string
          body_en?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          provider_template?: string | null
          purpose?: string
          venue_id?: string
        }
        Update: {
          body_ar?: string | null
          body_bs?: string
          body_en?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          provider_template?: string | null
          purpose?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_templates_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_verifications: {
        Row: {
          channel: string
          code: string
          created_at: string
          device_hash: string | null
          expires_at: string
          guest_id: string
          id: string
          session_id: string | null
          used_at: string | null
          venue_id: string
        }
        Insert: {
          channel?: string
          code: string
          created_at?: string
          device_hash?: string | null
          expires_at: string
          guest_id: string
          id?: string
          session_id?: string | null
          used_at?: string | null
          venue_id?: string
        }
        Update: {
          channel?: string
          code?: string
          created_at?: string
          device_hash?: string | null
          expires_at?: string
          guest_id?: string
          id?: string
          session_id?: string | null
          used_at?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_verifications_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_verifications_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_visits: {
        Row: {
          check_id: string
          first_paid_at: string
          guest_id: string
          id: string
          qualifying: boolean
          stamp_status: string
          total_minor: number
          venue_id: string
        }
        Insert: {
          check_id: string
          first_paid_at: string
          guest_id: string
          id?: string
          qualifying?: boolean
          stamp_status?: string
          total_minor?: number
          venue_id?: string
        }
        Update: {
          check_id?: string
          first_paid_at?: string
          guest_id?: string
          id?: string
          qualifying?: boolean
          stamp_status?: string
          total_minor?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_visits_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: true
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "crm_visits_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: true
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_visits_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_visits_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_worker_state: {
        Row: {
          id: boolean
          last_event_id: number
          last_retention_day: string | null
          updated_at: string
        }
        Insert: {
          id?: boolean
          last_event_id?: number
          last_retention_day?: string | null
          updated_at?: string
        }
        Update: {
          id?: boolean
          last_event_id?: number
          last_retention_day?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      daily_menu_entries: {
        Row: {
          daily_menu_id: string
          menu_item_id: string
          price_override_minor: number | null
          sort_order: number
          venue_id: string
        }
        Insert: {
          daily_menu_id: string
          menu_item_id: string
          price_override_minor?: number | null
          sort_order?: number
          venue_id?: string
        }
        Update: {
          daily_menu_id?: string
          menu_item_id?: string
          price_override_minor?: number | null
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_menu_entries_daily_menu_id_fkey"
            columns: ["daily_menu_id"]
            isOneToOne: false
            referencedRelation: "daily_menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_menu_entries_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_menu_entries_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_menus: {
        Row: {
          created_at: string
          day: string
          id: string
          note: string | null
          note_ar: string | null
          note_bs: string | null
          published: boolean
          published_at: string | null
          title: string
          title_ar: string | null
          title_bs: string | null
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          created_at?: string
          day: string
          id?: string
          note?: string | null
          note_ar?: string | null
          note_bs?: string | null
          published?: boolean
          published_at?: string | null
          title?: string
          title_ar?: string | null
          title_bs?: string | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          note?: string | null
          note_ar?: string | null
          note_bs?: string | null
          published?: boolean
          published_at?: string | null
          title?: string
          title_ar?: string | null
          title_bs?: string | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_menus_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_code_uses: {
        Row: {
          adjustment_id: string
          at: string
          check_id: string
          code_id: string
          guest_id: string | null
          id: string
          venue_id: string
        }
        Insert: {
          adjustment_id: string
          at?: string
          check_id: string
          code_id: string
          guest_id?: string | null
          id?: string
          venue_id?: string
        }
        Update: {
          adjustment_id?: string
          at?: string
          check_id?: string
          code_id?: string
          guest_id?: string | null
          id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discount_code_uses_adjustment_id_fkey"
            columns: ["adjustment_id"]
            isOneToOne: false
            referencedRelation: "check_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_code_uses_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "discount_code_uses_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_code_uses_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "discount_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_code_uses_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_code_uses_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_codes: {
        Row: {
          campaign_id: string | null
          code: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          kind: string
          max_uses: number | null
          min_order_minor: number
          note: string | null
          per_guest_limit: number | null
          starts_at: string | null
          value: number
          venue_id: string
        }
        Insert: {
          campaign_id?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          kind: string
          max_uses?: number | null
          min_order_minor?: number
          note?: string | null
          per_guest_limit?: number | null
          starts_at?: string | null
          value: number
          venue_id?: string
        }
        Update: {
          campaign_id?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          max_uses?: number | null
          min_order_minor?: number
          note?: string | null
          per_guest_limit?: number | null
          starts_at?: string | null
          value?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discount_codes_campaign_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_codes_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_events: {
        Row: {
          aggregate_id: string
          aggregate_type: string
          attempts: number
          event_id: string
          id: number
          idempotency_key: string | null
          last_error: string | null
          occurred_at: string
          payload: Json
          published_at: string | null
          type: string
          venue_id: string
          version: number
        }
        Insert: {
          aggregate_id: string
          aggregate_type: string
          attempts?: number
          event_id?: string
          id?: never
          idempotency_key?: string | null
          last_error?: string | null
          occurred_at?: string
          payload: Json
          published_at?: string | null
          type: string
          venue_id: string
          version?: number
        }
        Update: {
          aggregate_id?: string
          aggregate_type?: string
          attempts?: number
          event_id?: string
          id?: never
          idempotency_key?: string | null
          last_error?: string | null
          occurred_at?: string
          payload?: Json
          published_at?: string | null
          type?: string
          venue_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "domain_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      experiments: {
        Row: {
          auto: boolean
          created_at: string
          ended_at: string | null
          holdout_pct: number
          id: string
          name: string
          notes: string | null
          policy_version: string
          started_at: string
          venue_id: string
        }
        Insert: {
          auto?: boolean
          created_at?: string
          ended_at?: string | null
          holdout_pct: number
          id?: string
          name: string
          notes?: string | null
          policy_version: string
          started_at?: string
          venue_id?: string
        }
        Update: {
          auto?: boolean
          created_at?: string
          ended_at?: string | null
          holdout_pct?: number
          id?: string
          name?: string
          notes?: string | null
          policy_version?: string
          started_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "experiments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      external_intake_secret: {
        Row: {
          id: boolean
          secret: string
        }
        Insert: {
          id?: boolean
          secret?: string
        }
        Update: {
          id?: boolean
          secret?: string
        }
        Relationships: []
      }
      external_item_map: {
        Row: {
          channel: string
          created_at: string
          external_id: string
          mapped_by: string | null
          menu_item_id: string
          venue_id: string
        }
        Insert: {
          channel: string
          created_at?: string
          external_id: string
          mapped_by?: string | null
          menu_item_id: string
          venue_id?: string
        }
        Update: {
          channel?: string
          created_at?: string
          external_id?: string
          mapped_by?: string | null
          menu_item_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_item_map_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_item_map_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      external_orders: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          attention_detail: Json | null
          attention_reason: string | null
          attention_since: string | null
          channel: string
          check_id: string | null
          created_at: string
          currency: string
          delivery_address: string | null
          display_code: string | null
          external_order_id: string
          fee_minor: number
          fire_at: string | null
          guest_name: string | null
          guest_phone: string | null
          handed_over_at: string | null
          handed_over_by: string | null
          id: string
          items_minor: number
          lines: Json
          merchant_discount_minor: number
          order_id: string | null
          order_type: string
          owed_minor: number
          own_delivery: boolean
          payload: Json | null
          pickup_eta: string | null
          platform_discount_minor: number
          platform_status: string | null
          platform_version: string | null
          ready_at: string | null
          received_at: string
          state: string
          tip_minor: number
          updated_at: string
          venue_id: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          attention_detail?: Json | null
          attention_reason?: string | null
          attention_since?: string | null
          channel: string
          check_id?: string | null
          created_at?: string
          currency?: string
          delivery_address?: string | null
          display_code?: string | null
          external_order_id: string
          fee_minor?: number
          fire_at?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          handed_over_at?: string | null
          handed_over_by?: string | null
          id?: string
          items_minor?: number
          lines?: Json
          merchant_discount_minor?: number
          order_id?: string | null
          order_type?: string
          owed_minor?: number
          own_delivery?: boolean
          payload?: Json | null
          pickup_eta?: string | null
          platform_discount_minor?: number
          platform_status?: string | null
          platform_version?: string | null
          ready_at?: string | null
          received_at?: string
          state?: string
          tip_minor?: number
          updated_at?: string
          venue_id?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          attention_detail?: Json | null
          attention_reason?: string | null
          attention_since?: string | null
          channel?: string
          check_id?: string | null
          created_at?: string
          currency?: string
          delivery_address?: string | null
          display_code?: string | null
          external_order_id?: string
          fee_minor?: number
          fire_at?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          handed_over_at?: string | null
          handed_over_by?: string | null
          id?: string
          items_minor?: number
          lines?: Json
          merchant_discount_minor?: number
          order_id?: string | null
          order_type?: string
          owed_minor?: number
          own_delivery?: boolean
          payload?: Json | null
          pickup_eta?: string | null
          platform_discount_minor?: number
          platform_status?: string | null
          platform_version?: string | null
          ready_at?: string | null
          received_at?: string
          state?: string
          tip_minor?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_orders_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "external_orders_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "external_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_orders_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_article_counters: {
        Row: {
          last_code: number
          venue_id: string
        }
        Insert: {
          last_code: number
          venue_id: string
        }
        Update: {
          last_code?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_article_counters_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_articles: {
        Row: {
          code: number
          created_at: string
          menu_item_id: string | null
          name: string
          tax_label: string | null
          tax_rate_bp: number
          unit: string | null
          unit_price_minor: number
          variant_key: string
          venue_id: string
        }
        Insert: {
          code: number
          created_at?: string
          menu_item_id?: string | null
          name: string
          tax_label?: string | null
          tax_rate_bp: number
          unit?: string | null
          unit_price_minor: number
          variant_key?: string
          venue_id?: string
        }
        Update: {
          code?: number
          created_at?: string
          menu_item_id?: string | null
          name?: string
          tax_label?: string | null
          tax_rate_bp?: number
          unit?: string | null
          unit_price_minor?: number
          variant_key?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_articles_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_articles_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_commands: {
        Row: {
          attempts: number
          category: string | null
          command: Json
          completed_at: string | null
          connector_id: string | null
          dispatched_at: string | null
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          requested_at: string
          requested_by: string | null
          result: Json | null
          status: string
          venue_id: string
        }
        Insert: {
          attempts?: number
          category?: string | null
          command: Json
          completed_at?: string | null
          connector_id?: string | null
          dispatched_at?: string | null
          error?: string | null
          id?: string
          idempotency_key: string
          kind: string
          lease_until?: string | null
          requested_at?: string
          requested_by?: string | null
          result?: Json | null
          status?: string
          venue_id?: string
        }
        Update: {
          attempts?: number
          category?: string | null
          command?: Json
          completed_at?: string | null
          connector_id?: string | null
          dispatched_at?: string | null
          error?: string | null
          id?: string
          idempotency_key?: string
          kind?: string
          lease_until?: string | null
          requested_at?: string
          requested_by?: string | null
          result?: Json | null
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_commands_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: false
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_commands_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_counters: {
        Row: {
          connector_id: string
          last_no: number
          venue_id: string
          year: number
        }
        Insert: {
          connector_id: string
          last_no?: number
          venue_id?: string
          year: number
        }
        Update: {
          connector_id?: string
          last_no?: number
          venue_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_counters_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: false
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_counters_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_device_state: {
        Row: {
          blocked: boolean
          category: string | null
          connector_id: string
          last_info: Json | null
          last_info_at: string | null
          last_ok_at: string | null
          reason: string | null
          since: string | null
          updated_at: string
          venue_id: string
          z_marker: string | null
        }
        Insert: {
          blocked?: boolean
          category?: string | null
          connector_id: string
          last_info?: Json | null
          last_info_at?: string | null
          last_ok_at?: string | null
          reason?: string | null
          since?: string | null
          updated_at?: string
          venue_id?: string
          z_marker?: string | null
        }
        Update: {
          blocked?: boolean
          category?: string | null
          connector_id?: string
          last_info?: Json | null
          last_info_at?: string | null
          last_ok_at?: string | null
          reason?: string | null
          since?: string | null
          updated_at?: string
          venue_id?: string
          z_marker?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_device_state_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: true
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_device_state_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_document_payments: {
        Row: {
          active: boolean
          document_id: string
          payment_id: string
          venue_id: string
        }
        Insert: {
          active?: boolean
          document_id: string
          payment_id: string
          venue_id?: string
        }
        Update: {
          active?: boolean
          document_id?: string
          payment_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_document_payments_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "fiscal_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_document_payments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_document_payments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_documents: {
        Row: {
          adapter: string
          attempts: number
          check_id: string | null
          completed_at: string | null
          connector_id: string | null
          created_by: string | null
          dispatched_at: string | null
          environment: string
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          next_check_at: string | null
          order_id: string | null
          payment_id: string | null
          receipt_number: string | null
          receipt_payload: Json | null
          request: Json
          requested_at: string
          resolved_by: string | null
          response: Json | null
          retryable: boolean | null
          sequence_no: number | null
          status: string
          status_checks: number
          venue_id: string
        }
        Insert: {
          adapter: string
          attempts?: number
          check_id?: string | null
          completed_at?: string | null
          connector_id?: string | null
          created_by?: string | null
          dispatched_at?: string | null
          environment?: string
          error?: string | null
          id?: string
          idempotency_key: string
          kind?: string
          lease_until?: string | null
          next_attempt_at?: string
          next_check_at?: string | null
          order_id?: string | null
          payment_id?: string | null
          receipt_number?: string | null
          receipt_payload?: Json | null
          request?: Json
          requested_at?: string
          resolved_by?: string | null
          response?: Json | null
          retryable?: boolean | null
          sequence_no?: number | null
          status?: string
          status_checks?: number
          venue_id?: string
        }
        Update: {
          adapter?: string
          attempts?: number
          check_id?: string | null
          completed_at?: string | null
          connector_id?: string | null
          created_by?: string | null
          dispatched_at?: string | null
          environment?: string
          error?: string | null
          id?: string
          idempotency_key?: string
          kind?: string
          lease_until?: string | null
          next_attempt_at?: string
          next_check_at?: string | null
          order_id?: string | null
          payment_id?: string | null
          receipt_number?: string | null
          receipt_payload?: Json | null
          request?: Json
          requested_at?: string
          resolved_by?: string | null
          response?: Json | null
          retryable?: boolean | null
          sequence_no?: number | null
          status?: string
          status_checks?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_documents_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "fiscal_documents_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_documents_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: false
            referencedRelation: "connectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "fiscal_documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_documents_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_documents_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      floor_plan_items: {
        Row: {
          created_at: string
          h: number
          id: string
          kind: string
          label: string | null
          section_id: string
          sort_order: number
          venue_id: string
          w: number
          x: number
          y: number
        }
        Insert: {
          created_at?: string
          h: number
          id?: string
          kind: string
          label?: string | null
          section_id: string
          sort_order?: number
          venue_id?: string
          w: number
          x: number
          y: number
        }
        Update: {
          created_at?: string
          h?: number
          id?: string
          kind?: string
          label?: string | null
          section_id?: string
          sort_order?: number
          venue_id?: string
          w?: number
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "floor_plan_items_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "floor_plan_items_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipt_lines: {
        Row: {
          gross_minor: number
          id: string
          ingredient_id: string
          net_minor: number
          quantity: number
          quantity_base: number
          receipt_id: string
          sort_order: number
          unit: string
          unit_cost_minor: number
          vat_minor: number
          vat_rate_bp: number
          venue_id: string
        }
        Insert: {
          gross_minor: number
          id?: string
          ingredient_id: string
          net_minor: number
          quantity: number
          quantity_base: number
          receipt_id: string
          sort_order?: number
          unit: string
          unit_cost_minor: number
          vat_minor: number
          vat_rate_bp?: number
          venue_id?: string
        }
        Update: {
          gross_minor?: number
          id?: string
          ingredient_id?: string
          net_minor?: number
          quantity?: number
          quantity_base?: number
          receipt_id?: string
          sort_order?: number
          unit?: string
          unit_cost_minor?: number
          vat_minor?: number
          vat_rate_bp?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipt_lines_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_lines_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_lines_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipts: {
        Row: {
          cost_basis: string | null
          created_at: string
          created_by: string | null
          currency: string
          document_date: string
          document_number: string | null
          gross_minor: number
          id: string
          kind: string
          net_minor: number
          note: string | null
          posted_at: string | null
          posted_by: string | null
          reason: string | null
          reversal_of: string | null
          reversed_by: string | null
          status: string
          supplier_id: string | null
          updated_at: string
          vat_minor: number
          venue_id: string
        }
        Insert: {
          cost_basis?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          document_date: string
          document_number?: string | null
          gross_minor?: number
          id?: string
          kind?: string
          net_minor?: number
          note?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reason?: string | null
          reversal_of?: string | null
          reversed_by?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
          vat_minor?: number
          venue_id?: string
        }
        Update: {
          cost_basis?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          document_date?: string
          document_number?: string | null
          gross_minor?: number
          id?: string
          kind?: string
          net_minor?: number
          note?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reason?: string | null
          reversal_of?: string | null
          reversed_by?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
          vat_minor?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipts_reversal_of_fkey"
            columns: ["reversal_of"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipts_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "inventory_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_profiles: {
        Row: {
          client_id: string
          computed_at: string
          first_seen: string
          last_seen: string
          net_spend: number
          orders: number
          visits: number
        }
        Insert: {
          client_id: string
          computed_at?: string
          first_seen: string
          last_seen: string
          net_spend?: number
          orders?: number
          visits?: number
        }
        Update: {
          client_id?: string
          computed_at?: string
          first_seen?: string
          last_seen?: string
          net_spend?: number
          orders?: number
          visits?: number
        }
        Relationships: []
      }
      idempotency_keys: {
        Row: {
          created_at: string
          finished_at: string | null
          key: string
          request_hash: string
          response: Json | null
          scope: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          finished_at?: string | null
          key: string
          request_hash: string
          response?: Json | null
          scope: string
          venue_id: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          key?: string
          request_hash?: string
          response?: Json | null
          scope?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "idempotency_keys_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      ingredient_takes: {
        Row: {
          count_period: number
          ingredient_id: string
          order_item_id: string
          quantity_base: number
          restored_base: number
          taken_at: string
          venue_id: string
        }
        Insert: {
          count_period: number
          ingredient_id: string
          order_item_id: string
          quantity_base: number
          restored_base?: number
          taken_at?: string
          venue_id?: string
        }
        Update: {
          count_period?: number
          ingredient_id?: string
          order_item_id?: string
          quantity_base?: number
          restored_base?: number
          taken_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingredient_takes_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredient_takes_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_item_id"]
          },
          {
            foreignKeyName: "ingredient_takes_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredient_takes_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      ingredients: {
        Row: {
          avg_cost_base: number
          count_period: number
          created_at: string
          id: string
          is_active: boolean
          location_id: string | null
          low_threshold_base: number | null
          name: string
          on_hand_base: number
          shelf_order: number
          supplier_id: string | null
          unit: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          avg_cost_base?: number
          count_period?: number
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          low_threshold_base?: number | null
          name: string
          on_hand_base?: number
          shelf_order?: number
          supplier_id?: string | null
          unit: string
          updated_at?: string
          venue_id?: string
        }
        Update: {
          avg_cost_base?: number
          count_period?: number
          created_at?: string
          id?: string
          is_active?: boolean
          location_id?: string | null
          low_threshold_base?: number | null
          name?: string
          on_hand_base?: number
          shelf_order?: number
          supplier_id?: string | null
          unit?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingredients_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredients_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "inventory_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredients_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_closures: {
        Row: {
          closed_at: string
          ingredient_id: string
          menu_item_id: string
          venue_id: string
        }
        Insert: {
          closed_at?: string
          ingredient_id: string
          menu_item_id: string
          venue_id?: string
        }
        Update: {
          closed_at?: string
          ingredient_id?: string
          menu_item_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_closures_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_closures_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: true
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_closures_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_locations: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          venue_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_locations_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_settings: {
        Row: {
          cost_basis: string
          sold_out_on_ingredient: boolean
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          cost_basis?: string
          sold_out_on_ingredient?: boolean
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          cost_basis?: string
          sold_out_on_ingredient?: boolean
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_suppliers: {
        Row: {
          contact: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          note: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          contact?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          note?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          contact?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          note?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_suppliers_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      item_section_share: {
        Row: {
          computed_at: string
          daypart: string | null
          item_id: string
          share: number
          subcategory_id: string
        }
        Insert: {
          computed_at?: string
          daypart?: string | null
          item_id: string
          share: number
          subcategory_id: string
        }
        Update: {
          computed_at?: string
          daypart?: string | null
          item_id?: string
          share?: number
          subcategory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_section_share_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_section_share_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_programs: {
        Row: {
          daily_cap: number
          head_start: number
          is_active: boolean
          min_order_minor: number
          reward_amount_minor: number
          reward_item_id: string | null
          reward_kind: string
          reward_label: string | null
          reward_label_ar: string | null
          reward_label_bs: string | null
          reward_valid_days: number
          stamps_required: number
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          daily_cap?: number
          head_start?: number
          is_active?: boolean
          min_order_minor?: number
          reward_amount_minor?: number
          reward_item_id?: string | null
          reward_kind?: string
          reward_label?: string | null
          reward_label_ar?: string | null
          reward_label_bs?: string | null
          reward_valid_days?: number
          stamps_required?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          daily_cap?: number
          head_start?: number
          is_active?: boolean
          min_order_minor?: number
          reward_amount_minor?: number
          reward_item_id?: string | null
          reward_kind?: string
          reward_label?: string | null
          reward_label_ar?: string | null
          reward_label_bs?: string | null
          reward_valid_days?: number
          stamps_required?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_programs_reward_item_id_fkey"
            columns: ["reward_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_programs_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_rewards: {
        Row: {
          adjustment_id: string | null
          code: string | null
          code_expires_at: string | null
          expires_at: string
          guest_id: string
          id: string
          issued_at: string
          redeemed_at: string | null
          redeemed_by: string | null
          redeemed_check_id: string | null
          venue_id: string
        }
        Insert: {
          adjustment_id?: string | null
          code?: string | null
          code_expires_at?: string | null
          expires_at: string
          guest_id: string
          id?: string
          issued_at?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_check_id?: string | null
          venue_id?: string
        }
        Update: {
          adjustment_id?: string | null
          code?: string | null
          code_expires_at?: string | null
          expires_at?: string
          guest_id?: string
          id?: string
          issued_at?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_check_id?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_rewards_adjustment_id_fkey"
            columns: ["adjustment_id"]
            isOneToOne: false
            referencedRelation: "check_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_rewards_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_rewards_redeemed_check_id_fkey"
            columns: ["redeemed_check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "loyalty_rewards_redeemed_check_id_fkey"
            columns: ["redeemed_check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_rewards_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_stamp_events: {
        Row: {
          at: string
          business_day: string
          by_staff: string | null
          check_id: string | null
          guest_id: string
          id: string
          kind: string
          payment_id: string | null
          reason: string | null
          reward_id: string | null
          stamps: number
          venue_id: string
        }
        Insert: {
          at?: string
          business_day?: string
          by_staff?: string | null
          check_id?: string | null
          guest_id: string
          id?: string
          kind: string
          payment_id?: string | null
          reason?: string | null
          reward_id?: string | null
          stamps: number
          venue_id?: string
        }
        Update: {
          at?: string
          business_day?: string
          by_staff?: string | null
          check_id?: string | null
          guest_id?: string
          id?: string
          kind?: string
          payment_id?: string | null
          reason?: string | null
          reward_id?: string | null
          stamps?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_stamp_events_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "loyalty_stamp_events_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_stamp_events_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_stamp_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_stamp_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_runs: {
        Row: {
          job: string
          last_result: Json
          last_run_at: string
        }
        Insert: {
          job: string
          last_result?: Json
          last_run_at?: string
        }
        Update: {
          job?: string
          last_result?: Json
          last_run_at?: string
        }
        Relationships: []
      }
      menu_combo_options: {
        Row: {
          item_id: string
          slot_id: string
          sort_order: number
          surcharge: number
          venue_id: string
        }
        Insert: {
          item_id: string
          slot_id: string
          sort_order?: number
          surcharge?: number
          venue_id?: string
        }
        Update: {
          item_id?: string
          slot_id?: string
          sort_order?: number
          surcharge?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_combo_options_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_combo_options_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "menu_combo_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_combo_options_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_combo_slots: {
        Row: {
          combo_item_id: string
          created_at: string
          id: string
          label: string
          label_ar: string | null
          label_bs: string | null
          sort_order: number
          venue_id: string
        }
        Insert: {
          combo_item_id: string
          created_at?: string
          id?: string
          label: string
          label_ar?: string | null
          label_bs?: string | null
          sort_order?: number
          venue_id?: string
        }
        Update: {
          combo_item_id?: string
          created_at?: string
          id?: string
          label?: string
          label_ar?: string | null
          label_bs?: string | null
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_combo_slots_combo_item_id_fkey"
            columns: ["combo_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_combo_slots_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_dayparts: {
        Row: {
          created_at: string
          days_of_week: number[] | null
          ends_at: string
          id: string
          is_active: boolean
          name: string
          name_ar: string | null
          name_bs: string | null
          priority: number
          starts_at: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          days_of_week?: number[] | null
          ends_at: string
          id?: string
          is_active?: boolean
          name: string
          name_ar?: string | null
          name_bs?: string | null
          priority?: number
          starts_at: string
          updated_at?: string
          venue_id?: string
        }
        Update: {
          created_at?: string
          days_of_week?: number[] | null
          ends_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          priority?: number
          starts_at?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_dayparts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_affinity: {
        Row: {
          a_orders: number
          computed_at: string
          confidence: number
          eb_mean: number | null
          eb05: number | null
          item_a: string
          item_b: string
          lift: number
          pair_orders: number
          w_expected: number | null
          w_pair: number | null
        }
        Insert: {
          a_orders?: number
          computed_at?: string
          confidence?: number
          eb_mean?: number | null
          eb05?: number | null
          item_a: string
          item_b: string
          lift?: number
          pair_orders?: number
          w_expected?: number | null
          w_pair?: number | null
        }
        Update: {
          a_orders?: number
          computed_at?: string
          confidence?: number
          eb_mean?: number | null
          eb05?: number | null
          item_a?: string
          item_b?: string
          lift?: number
          pair_orders?: number
          w_expected?: number | null
          w_pair?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_affinity_item_a_fkey"
            columns: ["item_a"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_affinity_item_b_fkey"
            columns: ["item_b"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_availability_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: number
          is_available: boolean
          menu_item_id: string
          venue_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: number
          is_available: boolean
          menu_item_id: string
          venue_id?: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: number
          is_available?: boolean
          menu_item_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_availability_log_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_availability_log_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_dayparts: {
        Row: {
          daypart_id: string
          menu_item_id: string
          venue_id: string
        }
        Insert: {
          daypart_id: string
          menu_item_id: string
          venue_id?: string
        }
        Update: {
          daypart_id?: string
          menu_item_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_dayparts_daypart_id_fkey"
            columns: ["daypart_id"]
            isOneToOne: false
            referencedRelation: "menu_dayparts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_dayparts_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_dayparts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_modifier_groups: {
        Row: {
          group_id: string
          menu_item_id: string
          sort_order: number
          venue_id: string
        }
        Insert: {
          group_id: string
          menu_item_id: string
          sort_order?: number
          venue_id?: string
        }
        Update: {
          group_id?: string
          menu_item_id?: string
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_modifier_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_modifier_groups_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_modifier_groups_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_prep_stats: {
        Row: {
          computed_at: string
          median_minutes: number | null
          menu_item_id: string
          p80_minutes: number | null
          samples: number
        }
        Insert: {
          computed_at?: string
          median_minutes?: number | null
          menu_item_id: string
          p80_minutes?: number | null
          samples?: number
        }
        Update: {
          computed_at?: string
          median_minutes?: number | null
          menu_item_id?: string
          p80_minutes?: number | null
          samples?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_prep_stats_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: true
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_recommendations: {
        Row: {
          created_at: string
          enabled: boolean
          end_time: string | null
          id: string
          language: string | null
          priority: number
          recommendation_type: string
          recommended_item_id: string
          source_item_id: string | null
          source_subcategory_id: string | null
          start_time: string | null
          venue_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          end_time?: string | null
          id?: string
          language?: string | null
          priority?: number
          recommendation_type?: string
          recommended_item_id: string
          source_item_id?: string | null
          source_subcategory_id?: string | null
          start_time?: string | null
          venue_id?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          end_time?: string | null
          id?: string
          language?: string | null
          priority?: number
          recommendation_type?: string
          recommended_item_id?: string
          source_item_id?: string | null
          source_subcategory_id?: string | null
          start_time?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_recommendations_recommended_item_id_fkey"
            columns: ["recommended_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_recommendations_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_recommendations_source_subcategory_id_fkey"
            columns: ["source_subcategory_id"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_recommendations_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_stock: {
        Row: {
          closed_by_stock: boolean
          count_period: number
          last_reset_at: string | null
          last_reset_day: string | null
          low_threshold: number | null
          menu_item_id: string
          remaining: number | null
          reset_policy: string
          reset_to: number | null
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          closed_by_stock?: boolean
          count_period?: number
          last_reset_at?: string | null
          last_reset_day?: string | null
          low_threshold?: number | null
          menu_item_id: string
          remaining?: number | null
          reset_policy?: string
          reset_to?: number | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          closed_by_stock?: boolean
          count_period?: number
          last_reset_at?: string | null
          last_reset_day?: string | null
          low_threshold?: number | null
          menu_item_id?: string
          remaining?: number | null
          reset_policy?: string
          reset_to?: number | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_stock_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: true
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_stock_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_stock_takes: {
        Row: {
          count_period: number
          menu_item_id: string
          order_item_id: string
          quantity: number
          restored: number
          taken_at: string
          venue_id: string
        }
        Insert: {
          count_period: number
          menu_item_id: string
          order_item_id: string
          quantity: number
          restored?: number
          taken_at?: string
          venue_id?: string
        }
        Update: {
          count_period?: number
          menu_item_id?: string
          order_item_id?: string
          quantity?: number
          restored?: number
          taken_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_stock_takes_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_stock_takes_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "net_sales"
            referencedColumns: ["order_item_id"]
          },
          {
            foreignKeyName: "menu_item_stock_takes_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_stock_takes_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          allergens: string[]
          available_before_delete: boolean | null
          available_from: string | null
          available_to: string | null
          course: number | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          description_ar: string | null
          description_bs: string | null
          dietary_tags: string[]
          featured_note: string | null
          featured_note_ar: string | null
          featured_note_bs: string | null
          featured_rank: number | null
          food_cost: number | null
          food_cost_source: string
          id: string
          image_url: string | null
          is_available: boolean
          margin_score: number
          meal_role: Database["public"]["Enums"]["meal_role"] | null
          merchandising_tags: string[]
          name: string
          name_ar: string | null
          name_bs: string | null
          new_until: string | null
          portion_note: string | null
          prep_minutes: number | null
          price: number
          sale_ends_at: string | null
          sale_kind: string | null
          sale_label: string | null
          sale_starts_at: string | null
          sale_value: number | null
          sort_order: number
          station: string
          subcategory_id: string
          tax_label: string | null
          tax_rate_bp: number | null
          unavailable_until: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          allergens?: string[]
          available_before_delete?: boolean | null
          available_from?: string | null
          available_to?: string | null
          course?: number | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          description_ar?: string | null
          description_bs?: string | null
          dietary_tags?: string[]
          featured_note?: string | null
          featured_note_ar?: string | null
          featured_note_bs?: string | null
          featured_rank?: number | null
          food_cost?: number | null
          food_cost_source?: string
          id?: string
          image_url?: string | null
          is_available?: boolean
          margin_score?: number
          meal_role?: Database["public"]["Enums"]["meal_role"] | null
          merchandising_tags?: string[]
          name: string
          name_ar?: string | null
          name_bs?: string | null
          new_until?: string | null
          portion_note?: string | null
          prep_minutes?: number | null
          price: number
          sale_ends_at?: string | null
          sale_kind?: string | null
          sale_label?: string | null
          sale_starts_at?: string | null
          sale_value?: number | null
          sort_order?: number
          station?: string
          subcategory_id: string
          tax_label?: string | null
          tax_rate_bp?: number | null
          unavailable_until?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          allergens?: string[]
          available_before_delete?: boolean | null
          available_from?: string | null
          available_to?: string | null
          course?: number | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          description_ar?: string | null
          description_bs?: string | null
          dietary_tags?: string[]
          featured_note?: string | null
          featured_note_ar?: string | null
          featured_note_bs?: string | null
          featured_rank?: number | null
          food_cost?: number | null
          food_cost_source?: string
          id?: string
          image_url?: string | null
          is_available?: boolean
          margin_score?: number
          meal_role?: Database["public"]["Enums"]["meal_role"] | null
          merchandising_tags?: string[]
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          new_until?: string | null
          portion_note?: string | null
          prep_minutes?: number | null
          price?: number
          sale_ends_at?: string | null
          sale_kind?: string | null
          sale_label?: string | null
          sale_starts_at?: string | null
          sale_value?: number | null
          sort_order?: number
          station?: string
          subcategory_id?: string
          tax_label?: string | null
          tax_rate_bp?: number | null
          unavailable_until?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_machine_translations: {
        Row: {
          field: string
          produced_at: string
          row_id: string
          source_table: string
          value: string
        }
        Insert: {
          field: string
          produced_at?: string
          row_id: string
          source_table: string
          value: string
        }
        Update: {
          field?: string
          produced_at?: string
          row_id?: string
          source_table?: string
          value?: string
        }
        Relationships: []
      }
      menu_time_signals: {
        Row: {
          changed_at: string
          venue_id: string
        }
        Insert: {
          changed_at?: string
          venue_id?: string
        }
        Update: {
          changed_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_time_signals_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_groups: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          max_select: number
          min_select: number
          name: string
          name_ar: string | null
          name_bs: string | null
          sort_order: number
          updated_at: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          max_select?: number
          min_select?: number
          name: string
          name_ar?: string | null
          name_bs?: string | null
          sort_order?: number
          updated_at?: string
          venue_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          max_select?: number
          min_select?: number
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          sort_order?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_groups_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_options: {
        Row: {
          created_at: string
          group_id: string
          id: string
          is_available: boolean
          is_default: boolean
          is_removal: boolean
          kitchen_label: string | null
          max_quantity: number
          name: string
          name_ar: string | null
          name_bs: string | null
          price_delta_minor: number
          sort_order: number
          venue_id: string
        }
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          is_available?: boolean
          is_default?: boolean
          is_removal?: boolean
          kitchen_label?: string | null
          max_quantity?: number
          name: string
          name_ar?: string | null
          name_bs?: string | null
          price_delta_minor?: number
          sort_order?: number
          venue_id?: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          is_available?: boolean
          is_default?: boolean
          is_removal?: boolean
          kitchen_label?: string | null
          max_quantity?: number
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          price_delta_minor?: number
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_options_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "modifier_options_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_state: {
        Row: {
          live_at: string | null
          marks: Json
          test_cleared_at: string | null
          test_seen_at: string | null
          test_started_at: string | null
          test_table_id: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          live_at?: string | null
          marks?: Json
          test_cleared_at?: string | null
          test_seen_at?: string | null
          test_started_at?: string | null
          test_table_id?: string | null
          updated_at?: string
          venue_id: string
        }
        Update: {
          live_at?: string | null
          marks?: Json
          test_cleared_at?: string | null
          test_seen_at?: string | null
          test_started_at?: string | null
          test_table_id?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_state_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      order_code_counters: {
        Row: {
          day: string
          last_value: number
          venue_id: string
        }
        Insert: {
          day: string
          last_value?: number
          venue_id?: string
        }
        Update: {
          day?: string
          last_value?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_code_counters_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          added_by: string | null
          added_via: string
          bumped_by: string | null
          client_line_id: string | null
          components: Json | null
          course: number | null
          course_fired_at: string | null
          course_held: boolean | null
          course_printed_at: string | null
          created_at: string
          guest_label: string | null
          id: string
          menu_item_id: string
          modifiers: Json
          notes: string | null
          order_id: string
          quantity: number
          ready_at: string | null
          regular_unit_price: number | null
          served_at: string | null
          started_at: string | null
          station: string
          status: Database["public"]["Enums"]["order_item_status"]
          unit_price: number
          unit_price_minor: number | null
          venue_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          voided_quantity: number
        }
        Insert: {
          added_by?: string | null
          added_via?: string
          bumped_by?: string | null
          client_line_id?: string | null
          components?: Json | null
          course?: number | null
          course_fired_at?: string | null
          course_held?: boolean | null
          course_printed_at?: string | null
          created_at?: string
          guest_label?: string | null
          id?: string
          menu_item_id: string
          modifiers?: Json
          notes?: string | null
          order_id: string
          quantity?: number
          ready_at?: string | null
          regular_unit_price?: number | null
          served_at?: string | null
          started_at?: string | null
          station?: string
          status?: Database["public"]["Enums"]["order_item_status"]
          unit_price: number
          unit_price_minor?: number | null
          venue_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          voided_quantity?: number
        }
        Update: {
          added_by?: string | null
          added_via?: string
          bumped_by?: string | null
          client_line_id?: string | null
          components?: Json | null
          course?: number | null
          course_fired_at?: string | null
          course_held?: boolean | null
          course_printed_at?: string | null
          created_at?: string
          guest_label?: string | null
          id?: string
          menu_item_id?: string
          modifiers?: Json
          notes?: string | null
          order_id?: string
          quantity?: number
          ready_at?: string | null
          regular_unit_price?: number | null
          served_at?: string | null
          started_at?: string | null
          station?: string
          status?: Database["public"]["Enums"]["order_item_status"]
          unit_price?: number
          unit_price_minor?: number | null
          venue_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          voided_quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      order_refunds: {
        Row: {
          amount: number
          completed_at: string | null
          completed_by: string | null
          created_at: string
          failure_reason: string | null
          id: string
          method: string
          order_id: string
          payment_transaction_id: string | null
          provider_reference: string | null
          reason: string
          requested_by: string | null
          status: string
          venue_id: string
        }
        Insert: {
          amount: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          failure_reason?: string | null
          id?: string
          method: string
          order_id: string
          payment_transaction_id?: string | null
          provider_reference?: string | null
          reason: string
          requested_by?: string | null
          status?: string
          venue_id?: string
        }
        Update: {
          amount?: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          failure_reason?: string | null
          id?: string
          method?: string
          order_id?: string
          payment_transaction_id?: string | null
          provider_reference?: string | null
          reason?: string
          requested_by?: string | null
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_refunds_payment_transaction_id_fkey"
            columns: ["payment_transaction_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_refunds_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      order_ticket_events: {
        Row: {
          attempts: number
          batch_id: string | null
          claimed_at: string | null
          claimed_by_device: string | null
          created_at: string
          destination: string | null
          exported_at: string | null
          failed_at: string | null
          failed_device: string | null
          failure_kind: string | null
          fallback_used: boolean
          format: string
          hold_until: string | null
          id: string
          last_error: string | null
          next_attempt_at: string | null
          order_id: string
          original_printed_at: string | null
          payload: Json
          print_verified: boolean | null
          printed_at: string | null
          reprint_requested_at: string | null
          retry_count: number
          route_printer_id: string | null
          status: string
          ticket_type: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          attempts?: number
          batch_id?: string | null
          claimed_at?: string | null
          claimed_by_device?: string | null
          created_at?: string
          destination?: string | null
          exported_at?: string | null
          failed_at?: string | null
          failed_device?: string | null
          failure_kind?: string | null
          fallback_used?: boolean
          format?: string
          hold_until?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string | null
          order_id: string
          original_printed_at?: string | null
          payload?: Json
          print_verified?: boolean | null
          printed_at?: string | null
          reprint_requested_at?: string | null
          retry_count?: number
          route_printer_id?: string | null
          status?: string
          ticket_type?: string
          updated_at?: string
          venue_id?: string
        }
        Update: {
          attempts?: number
          batch_id?: string | null
          claimed_at?: string | null
          claimed_by_device?: string | null
          created_at?: string
          destination?: string | null
          exported_at?: string | null
          failed_at?: string | null
          failed_device?: string | null
          failure_kind?: string | null
          fallback_used?: boolean
          format?: string
          hold_until?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string | null
          order_id?: string
          original_printed_at?: string | null
          payload?: Json
          print_verified?: boolean | null
          printed_at?: string | null
          reprint_requested_at?: string | null
          retry_count?: number
          route_printer_id?: string | null
          status?: string
          ticket_type?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_ticket_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_ticket_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_ticket_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_ticket_events_route_printer_id_fkey"
            columns: ["route_printer_id"]
            isOneToOne: false
            referencedRelation: "printers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_ticket_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          assigned_waiter_id: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_order_id: string | null
          confirmed_at: string | null
          created_at: string
          fiscal_provider_reference: string | null
          fiscal_receipt_number: string | null
          fiscalization_error: string | null
          fiscalization_status: string
          fiscalized: boolean
          fiscalized_at: string | null
          fiscalized_by: string | null
          guest_name: string | null
          held_at: string | null
          held_reason: string | null
          id: string
          notes: string | null
          order_code: string | null
          paid_at: string | null
          paid_by: string | null
          payment_method: string | null
          payment_note: string | null
          payment_status: string
          preparing_at: string | null
          ready_at: string | null
          reco_holdout: boolean | null
          refunded_amount: number
          released_to_kitchen_at: string | null
          served_at: string | null
          settled_by_payment: string | null
          status: Database["public"]["Enums"]["order_status"]
          table_session_id: string
          tip_amount: number
          total: number
          total_minor: number | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          assigned_waiter_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_order_id?: string | null
          confirmed_at?: string | null
          created_at?: string
          fiscal_provider_reference?: string | null
          fiscal_receipt_number?: string | null
          fiscalization_error?: string | null
          fiscalization_status?: string
          fiscalized?: boolean
          fiscalized_at?: string | null
          fiscalized_by?: string | null
          guest_name?: string | null
          held_at?: string | null
          held_reason?: string | null
          id?: string
          notes?: string | null
          order_code?: string | null
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_status?: string
          preparing_at?: string | null
          ready_at?: string | null
          reco_holdout?: boolean | null
          refunded_amount?: number
          released_to_kitchen_at?: string | null
          served_at?: string | null
          settled_by_payment?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          table_session_id: string
          tip_amount?: number
          total?: number
          total_minor?: number | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          assigned_waiter_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_order_id?: string | null
          confirmed_at?: string | null
          created_at?: string
          fiscal_provider_reference?: string | null
          fiscal_receipt_number?: string | null
          fiscalization_error?: string | null
          fiscalization_status?: string
          fiscalized?: boolean
          fiscalized_at?: string | null
          fiscalized_by?: string | null
          guest_name?: string | null
          held_at?: string | null
          held_reason?: string | null
          id?: string
          notes?: string | null
          order_code?: string | null
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_status?: string
          preparing_at?: string | null
          ready_at?: string | null
          reco_holdout?: boolean | null
          refunded_amount?: number
          released_to_kitchen_at?: string | null
          served_at?: string | null
          settled_by_payment?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          table_session_id?: string
          tip_amount?: number
          total?: number
          total_minor?: number | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_assigned_waiter_id_fkey"
            columns: ["assigned_waiter_id"]
            isOneToOne: false
            referencedRelation: "waiters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_settled_by_payment_fkey"
            columns: ["settled_by_payment"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "orders_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_allocations: {
        Row: {
          amount_minor: number
          order_item_id: string
          payment_id: string
          quantity: number
          venue_id: string
        }
        Insert: {
          amount_minor: number
          order_item_id: string
          payment_id: string
          quantity: number
          venue_id?: string
        }
        Update: {
          amount_minor?: number
          order_item_id?: string
          payment_id?: string
          quantity?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_item_id"]
          },
          {
            foreignKeyName: "payment_allocations_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_callback_events: {
        Row: {
          amount_minor: number | null
          created_at: string
          currency: string | null
          detail: string | null
          event_hash: string
          id: string
          monri_order_number: string | null
          normalized_status: string | null
          order_id: string | null
          outcome: string
          payment_transaction_id: string | null
          provider: string
          raw_payload: Json
          venue_id: string | null
        }
        Insert: {
          amount_minor?: number | null
          created_at?: string
          currency?: string | null
          detail?: string | null
          event_hash: string
          id?: string
          monri_order_number?: string | null
          normalized_status?: string | null
          order_id?: string | null
          outcome: string
          payment_transaction_id?: string | null
          provider?: string
          raw_payload?: Json
          venue_id?: string | null
        }
        Update: {
          amount_minor?: number | null
          created_at?: string
          currency?: string | null
          detail?: string | null
          event_hash?: string
          id?: string
          monri_order_number?: string | null
          normalized_status?: string | null
          order_id?: string | null
          outcome?: string
          payment_transaction_id?: string | null
          provider?: string
          raw_payload?: Json
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_callback_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_callback_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_callback_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_callback_events_payment_transaction_id_fkey"
            columns: ["payment_transaction_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_callback_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_transactions: {
        Row: {
          amount_minor: number
          approved_at: string | null
          created_at: string
          currency: string
          failure_reason: string | null
          id: string
          monri_order_number: string
          monri_payment_id: string | null
          order_id: string
          provider: string
          provider_payload: Json
          refunded_minor: number
          status: string
          transaction_type: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          amount_minor: number
          approved_at?: string | null
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          monri_order_number: string
          monri_payment_id?: string | null
          order_id: string
          provider?: string
          provider_payload?: Json
          refunded_minor?: number
          status?: string
          transaction_type?: string
          updated_at?: string
          venue_id?: string
        }
        Update: {
          amount_minor?: number
          approved_at?: string | null
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          monri_order_number?: string
          monri_payment_id?: string | null
          order_id?: string
          provider?: string
          provider_payload?: Json
          refunded_minor?: number
          status?: string
          transaction_type?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_transactions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_minor: number
          check_id: string
          created_at: string
          currency: string
          external_ref: string | null
          fiscal_receipt_number: string | null
          id: string
          idempotency_key: string
          kind: string
          method: string
          reason: string | null
          recorded_by: string | null
          refund_of: string | null
          shift_id: string | null
          status: string
          tip_minor: number
          venue_id: string
          waiter_id: string | null
        }
        Insert: {
          amount_minor: number
          check_id: string
          created_at?: string
          currency: string
          external_ref?: string | null
          fiscal_receipt_number?: string | null
          id?: string
          idempotency_key: string
          kind: string
          method: string
          reason?: string | null
          recorded_by?: string | null
          refund_of?: string | null
          shift_id?: string | null
          status?: string
          tip_minor?: number
          venue_id?: string
          waiter_id?: string | null
        }
        Update: {
          amount_minor?: number
          check_id?: string
          created_at?: string
          currency?: string
          external_ref?: string | null
          fiscal_receipt_number?: string | null
          id?: string
          idempotency_key?: string
          kind?: string
          method?: string
          reason?: string | null
          recorded_by?: string | null
          refund_of?: string | null
          shift_id?: string | null
          status?: string
          tip_minor?: number
          venue_id?: string
          waiter_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "payments_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_refund_of_fkey"
            columns: ["refund_of"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_waiter_id_fkey"
            columns: ["waiter_id"]
            isOneToOne: false
            referencedRelation: "waiters"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_hours: {
        Row: {
          closes_at: string
          day_of_week: number
          id: string
          opens_at: string
          venue_id: string
        }
        Insert: {
          closes_at: string
          day_of_week: number
          id?: string
          opens_at: string
          venue_id?: string
        }
        Update: {
          closes_at?: string
          day_of_week?: number
          id?: string
          opens_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_hours_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_orders: {
        Row: {
          asap: boolean
          check_id: string
          client_order_id: string
          collected_at: string | null
          collected_by: string | null
          created_at: string
          fire_at: string
          guest_name: string | null
          guest_phone: string | null
          id: string
          item_count: number
          order_id: string
          pickup_at: string
          ready_at: string | null
          slot_end: string
          slot_start: string
          status_token: string
          venue_id: string
        }
        Insert: {
          asap?: boolean
          check_id: string
          client_order_id: string
          collected_at?: string | null
          collected_by?: string | null
          created_at?: string
          fire_at: string
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          item_count?: number
          order_id: string
          pickup_at: string
          ready_at?: string | null
          slot_end: string
          slot_start: string
          status_token?: string
          venue_id?: string
        }
        Update: {
          asap?: boolean
          check_id?: string
          client_order_id?: string
          collected_at?: string | null
          collected_by?: string | null
          created_at?: string
          fire_at?: string
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          item_count?: number
          order_id?: string
          pickup_at?: string
          ready_at?: string | null
          slot_end?: string
          slot_start?: string
          status_token?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_orders_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "pickup_orders_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "pickup_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_orders_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_settings: {
        Row: {
          lead_minutes: number
          max_days_ahead: number
          max_items_per_slot: number | null
          max_orders_per_slot: number | null
          paused_until: string | null
          prep_minutes: number
          require_phone: boolean
          slot_minutes: number
          table_id: string | null
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          lead_minutes?: number
          max_days_ahead?: number
          max_items_per_slot?: number | null
          max_orders_per_slot?: number | null
          paused_until?: string | null
          prep_minutes?: number
          require_phone?: boolean
          slot_minutes?: number
          table_id?: string | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          lead_minutes?: number
          max_days_ahead?: number
          max_items_per_slot?: number | null
          max_orders_per_slot?: number | null
          paused_until?: string | null
          prep_minutes?: number
          require_phone?: boolean
          slot_minutes?: number
          table_id?: string | null
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_settings_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      pickup_signals: {
        Row: {
          changed_at: string
          pickup_id: string
          venue_id: string
        }
        Insert: {
          changed_at?: string
          pickup_id: string
          venue_id?: string
        }
        Update: {
          changed_at?: string
          pickup_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_signals_pickup_id_fkey"
            columns: ["pickup_id"]
            isOneToOne: true
            referencedRelation: "pickup_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_signals_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      print_failures: {
        Row: {
          created_at: string
          handled_at: string | null
          handled_by: string | null
          id: string
          is_pickup: boolean
          kind: string
          order_code: string | null
          order_id: string
          pickup_asap: boolean
          pickup_at: string | null
          pickup_name: string | null
          printer_name: string | null
          reason: string | null
          reprint_requested_at: string | null
          resolved_at: string | null
          resolved_how: string | null
          station: string
          status: string
          table_number: number | null
          ticket_id: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          is_pickup?: boolean
          kind: string
          order_code?: string | null
          order_id: string
          pickup_asap?: boolean
          pickup_at?: string | null
          pickup_name?: string | null
          printer_name?: string | null
          reason?: string | null
          reprint_requested_at?: string | null
          resolved_at?: string | null
          resolved_how?: string | null
          station: string
          status?: string
          table_number?: number | null
          ticket_id: string
          venue_id?: string
        }
        Update: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          is_pickup?: boolean
          kind?: string
          order_code?: string | null
          order_id?: string
          pickup_asap?: boolean
          pickup_at?: string | null
          pickup_name?: string | null
          printer_name?: string | null
          reason?: string | null
          reprint_requested_at?: string | null
          resolved_at?: string | null
          resolved_how?: string | null
          station?: string
          status?: string
          table_number?: number | null
          ticket_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_failures_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "order_ticket_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_failures_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      print_station_settings: {
        Row: {
          ack_timeout_seconds: number
          batch_window_seconds: number
          fallback_printer_id: string | null
          max_retries: number
          station: string
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          ack_timeout_seconds?: number
          batch_window_seconds?: number
          fallback_printer_id?: string | null
          max_retries?: number
          station: string
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          ack_timeout_seconds?: number
          batch_window_seconds?: number
          fallback_printer_id?: string | null
          max_retries?: number
          station?: string
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_station_settings_fallback_printer_id_fkey"
            columns: ["fallback_printer_id"]
            isOneToOne: false
            referencedRelation: "printers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_station_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      printers: {
        Row: {
          created_at: string
          device_mac: string | null
          enabled: boolean
          id: string
          last_error: string | null
          last_seen_at: string | null
          last_status: string | null
          last_test_printed_at: string | null
          name: string
          paper_width: number
          plain_text: boolean
          poll_token: string
          protocol: string | null
          station: string
          test_requested_at: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          device_mac?: string | null
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_seen_at?: string | null
          last_status?: string | null
          last_test_printed_at?: string | null
          name: string
          paper_width?: number
          plain_text?: boolean
          poll_token?: string
          protocol?: string | null
          station?: string
          test_requested_at?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          created_at?: string
          device_mac?: string | null
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_seen_at?: string | null
          last_status?: string | null
          last_test_printed_at?: string | null
          name?: string
          paper_width?: number
          plain_text?: boolean
          poll_token?: string
          protocol?: string | null
          station?: string
          test_requested_at?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "printers_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      ratings: {
        Row: {
          created_at: string
          id: string
          rating: number
          table_session_id: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          rating: number
          table_session_id: string
          venue_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          rating?: number
          table_session_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ratings_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "ratings_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_lines: {
        Row: {
          created_at: string
          id: string
          ingredient_id: string
          menu_item_id: string | null
          option_id: string | null
          quantity: number
          quantity_base: number
          replaces_ingredient_id: string | null
          sort_order: number
          unit: string
          venue_id: string
          waste_pct: number
        }
        Insert: {
          created_at?: string
          id?: string
          ingredient_id: string
          menu_item_id?: string | null
          option_id?: string | null
          quantity: number
          quantity_base: number
          replaces_ingredient_id?: string | null
          sort_order?: number
          unit: string
          venue_id?: string
          waste_pct?: number
        }
        Update: {
          created_at?: string
          id?: string
          ingredient_id?: string
          menu_item_id?: string | null
          option_id?: string | null
          quantity?: number
          quantity_base?: number
          replaces_ingredient_id?: string | null
          sort_order?: number
          unit?: string
          venue_id?: string
          waste_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "recipe_lines_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_lines_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_lines_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "modifier_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_lines_replaces_ingredient_id_fkey"
            columns: ["replaces_ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_lines_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          menu_item_id: string
          note: string | null
          portions: number
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          menu_item_id: string
          note?: string | null
          portions?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          menu_item_id?: string
          note?: string | null
          portions?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: true
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      reco_clash: {
        Row: {
          candidate_kind: string
          context_kind: string
          note: string | null
          venue_id: string | null
        }
        Insert: {
          candidate_kind: string
          context_kind: string
          note?: string | null
          venue_id?: string | null
        }
        Update: {
          candidate_kind?: string
          context_kind?: string
          note?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reco_clash_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      reco_fit: {
        Row: {
          candidate_kind: string
          context_kind: string
          note: string | null
          venue_id: string | null
        }
        Insert: {
          candidate_kind: string
          context_kind: string
          note?: string | null
          venue_id?: string | null
        }
        Update: {
          candidate_kind?: string
          context_kind?: string
          note?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reco_fit_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      reco_learned_visits: {
        Row: {
          item_id: string
          learned_at: string
          visit_id: string
        }
        Insert: {
          item_id: string
          learned_at?: string
          visit_id: string
        }
        Update: {
          item_id?: string
          learned_at?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reco_learned_visits_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      reco_learning: {
        Row: {
          ctx_key: string
          ctx_level: string
          item_id: string | null
          last_at: string
          tables: number
          venue_id: string
          w: number
          w_at: string
        }
        Insert: {
          ctx_key: string
          ctx_level: string
          item_id?: string | null
          last_at?: string
          tables?: number
          venue_id?: string
          w?: number
          w_at?: string
        }
        Update: {
          ctx_key?: string
          ctx_level?: string
          item_id?: string | null
          last_at?: string
          tables?: number
          venue_id?: string
          w?: number
          w_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reco_learning_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reco_learning_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      recommendation_decisions: {
        Row: {
          action_probability: number
          arm: string | null
          candidates: Json
          cart_value: number | null
          chosen_item_id: string | null
          created_at: string
          experiment_id: string | null
          id: string
          language: string | null
          placement: string
          policy_version: string
          recommendation_type: string | null
          session_id: string | null
          source_item_id: string | null
          suggested_quantity: number | null
        }
        Insert: {
          action_probability?: number
          arm?: string | null
          candidates?: Json
          cart_value?: number | null
          chosen_item_id?: string | null
          created_at?: string
          experiment_id?: string | null
          id?: string
          language?: string | null
          placement: string
          policy_version: string
          recommendation_type?: string | null
          session_id?: string | null
          source_item_id?: string | null
          suggested_quantity?: number | null
        }
        Update: {
          action_probability?: number
          arm?: string | null
          candidates?: Json
          cart_value?: number | null
          chosen_item_id?: string | null
          created_at?: string
          experiment_id?: string | null
          id?: string
          language?: string | null
          placement?: string
          policy_version?: string
          recommendation_type?: string | null
          session_id?: string | null
          source_item_id?: string | null
          suggested_quantity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "recommendation_decisions_chosen_item_id_fkey"
            columns: ["chosen_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recommendation_decisions_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recommendation_decisions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "recommendation_decisions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recommendation_decisions_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      recommendation_impressions: {
        Row: {
          decision_id: string
          seen_at: string
        }
        Insert: {
          decision_id: string
          seen_at?: string
        }
        Update: {
          decision_id?: string
          seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recommendation_impressions_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: true
            referencedRelation: "recommendation_decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_alert_phones: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          keys: Json
          last_seen_at: string
          user_id: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          keys: Json
          last_seen_at?: string
          user_id: string
          venue_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          keys?: Json
          last_seen_at?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_alert_phones_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_messages: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          kind: string
          reservation_id: string
          status: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          kind: string
          reservation_id: string
          status?: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          kind?: string
          reservation_id?: string
          status?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_messages_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_messages_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      reservations: {
        Row: {
          cancelled_by: string | null
          code: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          guest_name: string
          guest_phone: string
          id: string
          locale: string
          note: string | null
          party_size: number
          reminded_at: string | null
          reply: string | null
          reserved_for: string
          status: string
          token: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          cancelled_by?: string | null
          code: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          guest_name: string
          guest_phone: string
          id?: string
          locale?: string
          note?: string | null
          party_size: number
          reminded_at?: string | null
          reply?: string | null
          reserved_for: string
          status?: string
          token: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          cancelled_by?: string | null
          code?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          guest_name?: string
          guest_phone?: string
          id?: string
          locale?: string
          note?: string | null
          party_size?: number
          reminded_at?: string | null
          reply?: string | null
          reserved_for?: string
          status?: string
          token?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_settings: {
        Row: {
          after_meal_prompt_minutes: number
          currency: string
          day_ends_at: string | null
          default_cost_pct: Json
          default_tax_rate_bp: number
          fiscal_jurisdiction: string
          hold_auto_admitted: boolean | null
          hold_burst_sessions: number | null
          hold_first_order_items: number | null
          hold_first_order_km: number | null
          hold_second_session: boolean | null
          hold_unpaid_km: number | null
          id: number
          kitchen_capacity_minutes: number
          kitchen_delay_minutes: number
          kitchen_undo_seconds: number
          last_order_time: string | null
          menu_only: boolean
          online_card_enabled: boolean
          ordering_enabled: boolean
          ordering_paused_message: string | null
          pay_at_table_enabled: boolean
          print_auto: boolean
          print_copies: number
          print_enabled: boolean
          print_footer: string
          print_header: string
          print_paper_width: number
          print_show_prices: boolean
          reco_alcohol_from: string
          reco_auto_holdout_pct: number
          reco_exploration: number
          reco_holdout_pct: number
          reco_learner: string
          reco_min_acceptance: number
          reco_retire_after_impressions: number
          reco_sampling_enabled: boolean
          reco_weight_curated: number
          reco_weight_learned: number
          reco_weight_margin: number
          reco_weight_observed: number
          recommendations_enabled: boolean
          require_fiscal_number: boolean
          reservations_close: string
          reservations_days_ahead: number
          reservations_enabled: boolean
          reservations_lead_minutes: number
          reservations_max_party: number
          reservations_note: string | null
          reservations_open: string
          reservations_phone: string | null
          reservations_whatsapp_admin: string | null
          reservations_whatsapp_guest: boolean
          reservations_whatsapp_received: boolean
          service_close: string | null
          service_open: string | null
          session_idle_timeout_minutes: number
          social_proof_min_sessions: number
          stale_order_hours: number
          updated_at: string
          venue_id: string
          venue_qr_rotated_at: string
          venue_qr_token: string
        }
        Insert: {
          after_meal_prompt_minutes?: number
          currency?: string
          day_ends_at?: string | null
          default_cost_pct?: Json
          default_tax_rate_bp?: number
          fiscal_jurisdiction?: string
          hold_auto_admitted?: boolean | null
          hold_burst_sessions?: number | null
          hold_first_order_items?: number | null
          hold_first_order_km?: number | null
          hold_second_session?: boolean | null
          hold_unpaid_km?: number | null
          id?: number
          kitchen_capacity_minutes?: number
          kitchen_delay_minutes?: number
          kitchen_undo_seconds?: number
          last_order_time?: string | null
          menu_only?: boolean
          online_card_enabled?: boolean
          ordering_enabled?: boolean
          ordering_paused_message?: string | null
          pay_at_table_enabled?: boolean
          print_auto?: boolean
          print_copies?: number
          print_enabled?: boolean
          print_footer?: string
          print_header?: string
          print_paper_width?: number
          print_show_prices?: boolean
          reco_alcohol_from?: string
          reco_auto_holdout_pct?: number
          reco_exploration?: number
          reco_holdout_pct?: number
          reco_learner?: string
          reco_min_acceptance?: number
          reco_retire_after_impressions?: number
          reco_sampling_enabled?: boolean
          reco_weight_curated?: number
          reco_weight_learned?: number
          reco_weight_margin?: number
          reco_weight_observed?: number
          recommendations_enabled?: boolean
          require_fiscal_number?: boolean
          reservations_close?: string
          reservations_days_ahead?: number
          reservations_enabled?: boolean
          reservations_lead_minutes?: number
          reservations_max_party?: number
          reservations_note?: string | null
          reservations_open?: string
          reservations_phone?: string | null
          reservations_whatsapp_admin?: string | null
          reservations_whatsapp_guest?: boolean
          reservations_whatsapp_received?: boolean
          service_close?: string | null
          service_open?: string | null
          session_idle_timeout_minutes?: number
          social_proof_min_sessions?: number
          stale_order_hours?: number
          updated_at?: string
          venue_id?: string
          venue_qr_rotated_at?: string
          venue_qr_token?: string
        }
        Update: {
          after_meal_prompt_minutes?: number
          currency?: string
          day_ends_at?: string | null
          default_cost_pct?: Json
          default_tax_rate_bp?: number
          fiscal_jurisdiction?: string
          hold_auto_admitted?: boolean | null
          hold_burst_sessions?: number | null
          hold_first_order_items?: number | null
          hold_first_order_km?: number | null
          hold_second_session?: boolean | null
          hold_unpaid_km?: number | null
          id?: number
          kitchen_capacity_minutes?: number
          kitchen_delay_minutes?: number
          kitchen_undo_seconds?: number
          last_order_time?: string | null
          menu_only?: boolean
          online_card_enabled?: boolean
          ordering_enabled?: boolean
          ordering_paused_message?: string | null
          pay_at_table_enabled?: boolean
          print_auto?: boolean
          print_copies?: number
          print_enabled?: boolean
          print_footer?: string
          print_header?: string
          print_paper_width?: number
          print_show_prices?: boolean
          reco_alcohol_from?: string
          reco_auto_holdout_pct?: number
          reco_exploration?: number
          reco_holdout_pct?: number
          reco_learner?: string
          reco_min_acceptance?: number
          reco_retire_after_impressions?: number
          reco_sampling_enabled?: boolean
          reco_weight_curated?: number
          reco_weight_learned?: number
          reco_weight_margin?: number
          reco_weight_observed?: number
          recommendations_enabled?: boolean
          require_fiscal_number?: boolean
          reservations_close?: string
          reservations_days_ahead?: number
          reservations_enabled?: boolean
          reservations_lead_minutes?: number
          reservations_max_party?: number
          reservations_note?: string | null
          reservations_open?: string
          reservations_phone?: string | null
          reservations_whatsapp_admin?: string | null
          reservations_whatsapp_guest?: boolean
          reservations_whatsapp_received?: boolean
          service_close?: string | null
          service_open?: string | null
          session_idle_timeout_minutes?: number
          social_proof_min_sessions?: number
          stale_order_hours?: number
          updated_at?: string
          venue_id?: string
          venue_qr_rotated_at?: string
          venue_qr_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      section_assignments: {
        Row: {
          created_at: string
          id: string
          section_id: string
          shift_date: string
          venue_id: string
          waiter_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          section_id: string
          shift_date?: string
          venue_id?: string
          waiter_id: string
        }
        Update: {
          created_at?: string
          id?: string
          section_id?: string
          shift_date?: string
          venue_id?: string
          waiter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "section_assignments_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "section_assignments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "section_assignments_waiter_id_fkey"
            columns: ["waiter_id"]
            isOneToOne: false
            referencedRelation: "waiters"
            referencedColumns: ["id"]
          },
        ]
      }
      sections: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          plan_cols: number
          plan_rows: number
          sort_order: number
          venue_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          plan_cols?: number
          plan_rows?: number
          sort_order?: number
          venue_id?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          plan_cols?: number
          plan_rows?: number
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sections_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      server_ratings: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          rating: number
          table_session_id: string
          venue_id: string
          waiter_id: string | null
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          table_session_id: string
          venue_id?: string
          waiter_id?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          table_session_id?: string
          venue_id?: string
          waiter_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "server_ratings_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "server_ratings_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "server_ratings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "server_ratings_waiter_id_fkey"
            columns: ["waiter_id"]
            isOneToOne: false
            referencedRelation: "waiters"
            referencedColumns: ["id"]
          },
        ]
      }
      session_cart_holds: {
        Row: {
          check_id: string
          client_tag: string
          created_at: string
          kind: string
          order_code: string | null
          order_id: string | null
          placed_by: string | null
          venue_id: string
        }
        Insert: {
          check_id: string
          client_tag: string
          created_at?: string
          kind: string
          order_code?: string | null
          order_id?: string | null
          placed_by?: string | null
          venue_id?: string
        }
        Update: {
          check_id?: string
          client_tag?: string
          created_at?: string
          kind?: string
          order_code?: string | null
          order_id?: string | null
          placed_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_cart_holds_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "session_cart_holds_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_cart_holds_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      session_cart_lines: {
        Row: {
          added_by_client: string | null
          added_by_staff: string | null
          check_id: string
          client_line_id: string
          client_tag: string | null
          created_at: string
          guest_label: string | null
          id: string
          line: Json
          updated_at: string
          venue_id: string
        }
        Insert: {
          added_by_client?: string | null
          added_by_staff?: string | null
          check_id: string
          client_line_id: string
          client_tag?: string | null
          created_at?: string
          guest_label?: string | null
          id?: string
          line: Json
          updated_at?: string
          venue_id?: string
        }
        Update: {
          added_by_client?: string | null
          added_by_staff?: string | null
          check_id?: string
          client_line_id?: string
          client_tag?: string | null
          created_at?: string
          guest_label?: string | null
          id?: string
          line?: Json
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_cart_lines_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "session_cart_lines_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_cart_lines_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      session_cart_state: {
        Row: {
          check_id: string
          last_order_code: string | null
          last_order_id: string | null
          last_placed_at: string | null
          last_placed_by: string | null
          rev: number
          updated_at: string
          venue_id: string
        }
        Insert: {
          check_id: string
          last_order_code?: string | null
          last_order_id?: string | null
          last_placed_at?: string | null
          last_placed_by?: string | null
          rev?: number
          updated_at?: string
          venue_id?: string
        }
        Update: {
          check_id?: string
          last_order_code?: string | null
          last_order_id?: string | null
          last_placed_at?: string | null
          last_placed_by?: string | null
          rev?: number
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_cart_state_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: true
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "session_cart_state_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: true
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_cart_state_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      session_experiment_assignment: {
        Row: {
          arm: string
          assigned_at: string
          experiment_id: string
          session_id: string
        }
        Insert: {
          arm: string
          assigned_at?: string
          experiment_id: string
          session_id: string
        }
        Update: {
          arm?: string
          assigned_at?: string
          experiment_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_experiment_assignment_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_experiment_assignment_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "session_experiment_assignment_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_item_affinity: {
        Row: {
          a_sessions: number
          computed_at: string
          confidence: number
          confidence_low: number
          eb_mean: number | null
          eb05: number | null
          item_a: string
          item_b: string
          lift: number
          pair_sessions: number
          w_expected: number | null
          w_pair: number | null
        }
        Insert: {
          a_sessions: number
          computed_at?: string
          confidence: number
          confidence_low: number
          eb_mean?: number | null
          eb05?: number | null
          item_a: string
          item_b: string
          lift: number
          pair_sessions: number
          w_expected?: number | null
          w_pair?: number | null
        }
        Update: {
          a_sessions?: number
          computed_at?: string
          confidence?: number
          confidence_low?: number
          eb_mean?: number | null
          eb05?: number | null
          item_a?: string
          item_b?: string
          lift?: number
          pair_sessions?: number
          w_expected?: number | null
          w_pair?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "session_item_affinity_item_a_fkey"
            columns: ["item_a"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_item_affinity_item_b_fkey"
            columns: ["item_b"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      session_join_requests: {
        Row: {
          client_id: string
          created_at: string
          guest_name: string
          id: string
          resolved_at: string | null
          resolved_by_name: string | null
          status: string
          table_session_id: string
          venue_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          guest_name: string
          id?: string
          resolved_at?: string | null
          resolved_by_name?: string | null
          status?: string
          table_session_id: string
          venue_id?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          guest_name?: string
          id?: string
          resolved_at?: string | null
          resolved_by_name?: string | null
          status?: string
          table_session_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_join_requests_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "session_join_requests_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_join_requests_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_closes: {
        Row: {
          acknowledged_issues: boolean
          closed_at: string
          closed_by: string | null
          counted_cash: number | null
          counted_terminal: number | null
          created_at: string
          day: string
          expected_cash: number
          expected_online: number
          expected_terminal: number
          id: string
          notes: string | null
          snapshot: Json
          terminal_batch_reference: string | null
          venue_id: string
        }
        Insert: {
          acknowledged_issues?: boolean
          closed_at?: string
          closed_by?: string | null
          counted_cash?: number | null
          counted_terminal?: number | null
          created_at?: string
          day: string
          expected_cash?: number
          expected_online?: number
          expected_terminal?: number
          id?: string
          notes?: string | null
          snapshot?: Json
          terminal_batch_reference?: string | null
          venue_id?: string
        }
        Update: {
          acknowledged_issues?: boolean
          closed_at?: string
          closed_by?: string | null
          counted_cash?: number | null
          counted_terminal?: number | null
          created_at?: string
          day?: string
          expected_cash?: number
          expected_online?: number
          expected_terminal?: number
          id?: string
          notes?: string | null
          snapshot?: Json
          terminal_batch_reference?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_closes_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          close_note: string | null
          closed_at: string | null
          closed_by: string | null
          counted_cash_minor: number | null
          difference_minor: number | null
          expected_cash_minor: number | null
          id: string
          idempotency_key: string
          opened_at: string
          opened_by: string | null
          opening_float_minor: number
          register_name: string
          status: string
          venue_id: string
        }
        Insert: {
          close_note?: string | null
          closed_at?: string | null
          closed_by?: string | null
          counted_cash_minor?: number | null
          difference_minor?: number | null
          expected_cash_minor?: number | null
          id?: string
          idempotency_key: string
          opened_at?: string
          opened_by?: string | null
          opening_float_minor?: number
          register_name?: string
          status?: string
          venue_id?: string
        }
        Update: {
          close_note?: string | null
          closed_at?: string | null
          closed_by?: string | null
          counted_cash_minor?: number | null
          difference_minor?: number | null
          expected_cash_minor?: number | null
          id?: string
          idempotency_key?: string
          opened_at?: string
          opened_by?: string | null
          opening_float_minor?: number
          register_name?: string
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_permissions: {
        Row: {
          granted_at: string
          granted_by: string | null
          permission: string
          user_id: string
          venue_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          permission: string
          user_id: string
          venue_id?: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          permission?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_permissions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_push_sent: {
        Row: {
          sent_at: string
          source: string
          source_id: string
        }
        Insert: {
          sent_at?: string
          source: string
          source_id: string
        }
        Update: {
          sent_at?: string
          source?: string
          source_id?: string
        }
        Relationships: []
      }
      staff_push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          keys: Json
          last_seen_at: string
          user_id: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          keys: Json
          last_seen_at?: string
          user_id: string
          venue_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          keys?: Json
          last_seen_at?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_push_subscriptions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_count_lines: {
        Row: {
          count_id: string
          counted_base: number | null
          difference_base: number | null
          difference_minor: number | null
          expected_base: number | null
          ingredient_id: string
          sort_order: number
          unit_cost_base: number | null
          venue_id: string
        }
        Insert: {
          count_id: string
          counted_base?: number | null
          difference_base?: number | null
          difference_minor?: number | null
          expected_base?: number | null
          ingredient_id: string
          sort_order?: number
          unit_cost_base?: number | null
          venue_id?: string
        }
        Update: {
          count_id?: string
          counted_base?: number | null
          difference_base?: number | null
          difference_minor?: number | null
          expected_base?: number | null
          ingredient_id?: string
          sort_order?: number
          unit_cost_base?: number | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_count_lines_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "stock_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_lines_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_lines_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_counts: {
        Row: {
          business_day: string
          cancelled_at: string | null
          id: string
          lines_counted: number | null
          location_id: string | null
          name: string | null
          posted_at: string | null
          posted_by: string | null
          shortage_minor: number | null
          started_at: string
          started_by: string | null
          status: string
          surplus_minor: number | null
          uncounted: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          business_day?: string
          cancelled_at?: string | null
          id?: string
          lines_counted?: number | null
          location_id?: string | null
          name?: string | null
          posted_at?: string | null
          posted_by?: string | null
          shortage_minor?: number | null
          started_at?: string
          started_by?: string | null
          status?: string
          surplus_minor?: number | null
          uncounted?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          business_day?: string
          cancelled_at?: string | null
          id?: string
          lines_counted?: number | null
          location_id?: string | null
          name?: string | null
          posted_at?: string | null
          posted_by?: string | null
          shortage_minor?: number | null
          started_at?: string
          started_by?: string | null
          status?: string
          surplus_minor?: number | null
          uncounted?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_counts_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_counts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          balance_base: number
          created_at: string
          created_by: string | null
          id: number
          ingredient_id: string
          kind: string
          note: string | null
          order_item_id: string | null
          person_label: string | null
          quantity_base: number
          reason_code: string | null
          ref_id: string | null
          ref_type: string | null
          unit_cost_base: number
          value_minor: number
          venue_id: string
        }
        Insert: {
          balance_base: number
          created_at?: string
          created_by?: string | null
          id?: never
          ingredient_id: string
          kind: string
          note?: string | null
          order_item_id?: string | null
          person_label?: string | null
          quantity_base: number
          reason_code?: string | null
          ref_id?: string | null
          ref_type?: string | null
          unit_cost_base?: number
          value_minor?: number
          venue_id?: string
        }
        Update: {
          balance_base?: number
          created_at?: string
          created_by?: string | null
          id?: never
          ingredient_id?: string
          kind?: string
          note?: string | null
          order_item_id?: string | null
          person_label?: string | null
          quantity_base?: number
          reason_code?: string | null
          ref_id?: string | null
          ref_type?: string | null
          unit_cost_base?: number
          value_minor?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_write_off_lines: {
        Row: {
          id: string
          ingredient_id: string
          quantity: number
          quantity_base: number
          sort_order: number
          unit: string
          value_minor: number
          venue_id: string
          write_off_id: string
        }
        Insert: {
          id?: string
          ingredient_id: string
          quantity: number
          quantity_base: number
          sort_order?: number
          unit: string
          value_minor: number
          venue_id?: string
          write_off_id: string
        }
        Update: {
          id?: string
          ingredient_id?: string
          quantity?: number
          quantity_base?: number
          sort_order?: number
          unit?: string
          value_minor?: number
          venue_id?: string
          write_off_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_write_off_lines_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_write_off_lines_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_write_off_lines_write_off_id_fkey"
            columns: ["write_off_id"]
            isOneToOne: false
            referencedRelation: "stock_write_offs"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_write_offs: {
        Row: {
          business_day: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          person_label: string | null
          reason_code: string
          total_minor: number
          venue_id: string
        }
        Insert: {
          business_day?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          person_label?: string | null
          reason_code: string
          total_minor?: number
          venue_id?: string
        }
        Update: {
          business_day?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          person_label?: string | null
          reason_code?: string
          total_minor?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_write_offs_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      subcategories: {
        Row: {
          category_id: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          name: string
          name_ar: string | null
          name_bs: string | null
          sort_order: number
          venue_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          name: string
          name_ar?: string | null
          name_bs?: string | null
          sort_order?: number
          venue_id?: string
        }
        Update: {
          category_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subcategories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcategories_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      subcategory_affinity: {
        Row: {
          a_orders: number
          computed_at: string
          eb_mean: number
          eb05: number
          pair_orders: number
          sub_a: string
          sub_b: string
          w_expected: number
          w_pair: number
        }
        Insert: {
          a_orders: number
          computed_at?: string
          eb_mean: number
          eb05: number
          pair_orders: number
          sub_a: string
          sub_b: string
          w_expected: number
          w_pair: number
        }
        Update: {
          a_orders?: number
          computed_at?: string
          eb_mean?: number
          eb05?: number
          pair_orders?: number
          sub_a?: string
          sub_b?: string
          w_expected?: number
          w_pair?: number
        }
        Relationships: [
          {
            foreignKeyName: "subcategory_affinity_sub_a_fkey"
            columns: ["sub_a"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcategory_affinity_sub_b_fkey"
            columns: ["sub_b"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_context_stats: {
        Row: {
          accepted: number
          context: string
          placement: string
          recommended_item_id: string
          scope: string
          shown: number
          source_item_id: string | null
          updated_at: string
        }
        Insert: {
          accepted?: number
          context: string
          placement: string
          recommended_item_id: string
          scope: string
          shown?: number
          source_item_id?: string | null
          updated_at?: string
        }
        Update: {
          accepted?: number
          context?: string
          placement?: string
          recommended_item_id?: string
          scope?: string
          shown?: number
          source_item_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suggestion_context_stats_recommended_item_id_fkey"
            columns: ["recommended_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_conversions: {
        Row: {
          created_at: string
          decision_id: string | null
          id: string
          line_total: number
          order_id: string
          placement: string
          quantity: number
          recommended_item_id: string
          source_item_id: string | null
        }
        Insert: {
          created_at?: string
          decision_id?: string | null
          id?: string
          line_total?: number
          order_id: string
          placement: string
          quantity?: number
          recommended_item_id: string
          source_item_id?: string | null
        }
        Update: {
          created_at?: string
          decision_id?: string | null
          id?: string
          line_total?: number
          order_id?: string
          placement?: string
          quantity?: number
          recommended_item_id?: string
          source_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suggestion_conversions_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "recommendation_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_conversions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "completed_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_conversions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "net_sales"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "suggestion_conversions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_conversions_recommended_item_id_fkey"
            columns: ["recommended_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_conversions_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_priors: {
        Row: {
          alpha0: number
          beta0: number
          item_accepted: number
          item_shown: number
          placement: string
          recommended_item_id: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          alpha0: number
          beta0: number
          item_accepted?: number
          item_shown?: number
          placement: string
          recommended_item_id?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          alpha0?: number
          beta0?: number
          item_accepted?: number
          item_shown?: number
          placement?: string
          recommended_item_id?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suggestion_priors_recommended_item_id_fkey"
            columns: ["recommended_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_priors_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_stats: {
        Row: {
          accepted: number
          attributed_orders: number
          attributed_revenue: number
          daypart: string | null
          dismissed: number
          placement: string
          recommended_item_id: string
          shown: number
          shown_ledger: number
          source_item_id: string | null
          updated_at: string
        }
        Insert: {
          accepted?: number
          attributed_orders?: number
          attributed_revenue?: number
          daypart?: string | null
          dismissed?: number
          placement: string
          recommended_item_id: string
          shown?: number
          shown_ledger?: number
          source_item_id?: string | null
          updated_at?: string
        }
        Update: {
          accepted?: number
          attributed_orders?: number
          attributed_revenue?: number
          daypart?: string | null
          dismissed?: number
          placement?: string
          recommended_item_id?: string
          shown?: number
          shown_ledger?: number
          source_item_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suggestion_stats_recommended_item_id_fkey"
            columns: ["recommended_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestion_stats_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      table_sessions: {
        Row: {
          assigned_waiter_id: string | null
          auto_admitted_at: string | null
          blocked_at: string | null
          closed_at: string | null
          covers: number | null
          crm_guest_id: string | null
          first_order_at: string | null
          guest_name: string | null
          host_client_id: string | null
          id: string
          is_active: boolean
          last_heartbeat_at: string
          last_served_at: string | null
          opened_at: string
          opened_via: string
          staff_seen_at: string | null
          table_id: string
          token: string
          venue_id: string
        }
        Insert: {
          assigned_waiter_id?: string | null
          auto_admitted_at?: string | null
          blocked_at?: string | null
          closed_at?: string | null
          covers?: number | null
          crm_guest_id?: string | null
          first_order_at?: string | null
          guest_name?: string | null
          host_client_id?: string | null
          id?: string
          is_active?: boolean
          last_heartbeat_at?: string
          last_served_at?: string | null
          opened_at?: string
          opened_via?: string
          staff_seen_at?: string | null
          table_id: string
          token?: string
          venue_id?: string
        }
        Update: {
          assigned_waiter_id?: string | null
          auto_admitted_at?: string | null
          blocked_at?: string | null
          closed_at?: string | null
          covers?: number | null
          crm_guest_id?: string | null
          first_order_at?: string | null
          guest_name?: string | null
          host_client_id?: string | null
          id?: string
          is_active?: boolean
          last_heartbeat_at?: string
          last_served_at?: string | null
          opened_at?: string
          opened_via?: string
          staff_seen_at?: string | null
          table_id?: string
          token?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_sessions_assigned_waiter_id_fkey"
            columns: ["assigned_waiter_id"]
            isOneToOne: false
            referencedRelation: "waiters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "table_sessions_crm_guest_fkey"
            columns: ["crm_guest_id"]
            isOneToOne: false
            referencedRelation: "crm_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "table_sessions_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "table_sessions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      tables: {
        Row: {
          created_at: string
          id: string
          is_takeaway: boolean
          plan_h: number | null
          plan_shape: string | null
          plan_w: number | null
          plan_x: number | null
          plan_y: number | null
          qr_token: string
          seats: number | null
          section_id: string | null
          status: Database["public"]["Enums"]["table_status"]
          table_number: number
          venue_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_takeaway?: boolean
          plan_h?: number | null
          plan_shape?: string | null
          plan_w?: number | null
          plan_x?: number | null
          plan_y?: number | null
          qr_token?: string
          seats?: number | null
          section_id?: string | null
          status?: Database["public"]["Enums"]["table_status"]
          table_number: number
          venue_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_takeaway?: boolean
          plan_h?: number | null
          plan_shape?: string | null
          plan_w?: number | null
          plan_x?: number | null
          plan_y?: number | null
          qr_token?: string
          seats?: number | null
          section_id?: string | null
          status?: Database["public"]["Enums"]["table_status"]
          table_number?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tables_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tables_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
          venue_id: string | null
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
          venue_id?: string | null
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_courses: {
        Row: {
          course: number
          fire_at_once: boolean
          name: string
          name_ar: string | null
          name_bs: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          course: number
          fire_at_once?: boolean
          name: string
          name_ar?: string | null
          name_bs?: string | null
          updated_at?: string
          venue_id?: string
        }
        Update: {
          course?: number
          fire_at_once?: boolean
          name?: string
          name_ar?: string | null
          name_bs?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_courses_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_features: {
        Row: {
          config: Json
          enabled: boolean
          feature: string
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          config?: Json
          enabled?: boolean
          feature: string
          updated_at?: string
          updated_by?: string | null
          venue_id: string
        }
        Update: {
          config?: Json
          enabled?: boolean
          feature?: string
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_features_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          created_at: string
          id: string
          is_live: boolean
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_live?: boolean
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          is_live?: boolean
          name?: string
          slug?: string
        }
        Relationships: []
      }
      waiter_calls: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          created_at: string
          id: string
          reason: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          table_session_id: string
          venue_id: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          id?: string
          reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          table_session_id: string
          venue_id?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          id?: string
          reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          table_session_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiter_calls_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "waiter_calls_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiter_calls_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      waiters: {
        Row: {
          created_at: string
          display_name: string
          has_pin: boolean | null
          id: string
          is_active: boolean
          pin_hash: string | null
          pin_set_at: string | null
          user_id: string
          username: string | null
          venue_id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          has_pin?: boolean | null
          id?: string
          is_active?: boolean
          pin_hash?: string | null
          pin_set_at?: string | null
          user_id: string
          username?: string | null
          venue_id?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          has_pin?: boolean | null
          id?: string
          is_active?: boolean
          pin_hash?: string | null
          pin_set_at?: string | null
          user_id?: string
          username?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiters_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_entries: {
        Row: {
          called_at: string | null
          client_id: string | null
          device_hash: string | null
          ended_at: string | null
          id: string
          joined_at: string
          name: string
          note: string | null
          party_size: number
          quote_source: string
          quoted_at: string | null
          quoted_minutes: number | null
          sort_key: number
          source: string
          status: string
          table_number: number | null
          token_hash: string
          venue_id: string
        }
        Insert: {
          called_at?: string | null
          client_id?: string | null
          device_hash?: string | null
          ended_at?: string | null
          id?: string
          joined_at?: string
          name: string
          note?: string | null
          party_size: number
          quote_source?: string
          quoted_at?: string | null
          quoted_minutes?: number | null
          sort_key?: number
          source: string
          status?: string
          table_number?: number | null
          token_hash: string
          venue_id?: string
        }
        Update: {
          called_at?: string | null
          client_id?: string | null
          device_hash?: string | null
          ended_at?: string | null
          id?: string
          joined_at?: string
          name?: string
          note?: string | null
          party_size?: number
          quote_source?: string
          quoted_at?: string | null
          quoted_minutes?: number | null
          sort_key?: number
          source?: string
          status?: string
          table_number?: number | null
          token_hash?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_entries_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_settings: {
        Row: {
          call_timeout_minutes: number
          max_party_size: number
          minutes_per_party: number
          only_when_open: boolean
          paused: boolean
          queue_cap: number
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        Insert: {
          call_timeout_minutes?: number
          max_party_size?: number
          minutes_per_party?: number
          only_when_open?: boolean
          paused?: boolean
          queue_cap?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Update: {
          call_timeout_minutes?: number
          max_party_size?: number
          minutes_per_party?: number
          only_when_open?: boolean
          paused?: boolean
          queue_cap?: number
          updated_at?: string
          updated_by?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_settings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_signals: {
        Row: {
          changed_at: string
          venue_id: string
        }
        Insert: {
          changed_at?: string
          venue_id: string
        }
        Update: {
          changed_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_signals_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      z_reports: {
        Row: {
          business_day: string
          created_at: string
          created_by: string | null
          id: string
          shift_ids: string[]
          totals: Json
          venue_id: string
          z_number: number
        }
        Insert: {
          business_day: string
          created_at?: string
          created_by?: string | null
          id?: string
          shift_ids?: string[]
          totals: Json
          venue_id?: string
          z_number: number
        }
        Update: {
          business_day?: string
          created_at?: string
          created_by?: string | null
          id?: string
          shift_ids?: string[]
          totals?: Json
          venue_id?: string
          z_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "z_reports_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      completed_orders: {
        Row: {
          assigned_waiter_id: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          confirmed_at: string | null
          created_at: string | null
          fiscal_provider_reference: string | null
          fiscal_receipt_number: string | null
          fiscalization_error: string | null
          fiscalization_status: string | null
          fiscalized: boolean | null
          fiscalized_at: string | null
          fiscalized_by: string | null
          guest_name: string | null
          id: string | null
          notes: string | null
          order_code: string | null
          paid_at: string | null
          paid_by: string | null
          payment_method: string | null
          payment_note: string | null
          payment_status: string | null
          preparing_at: string | null
          ready_at: string | null
          refunded_amount: number | null
          released_to_kitchen_at: string | null
          served_at: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          table_session_id: string | null
          tip_amount: number | null
          total: number | null
          updated_at: string | null
        }
        Insert: {
          assigned_waiter_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          confirmed_at?: string | null
          created_at?: string | null
          fiscal_provider_reference?: string | null
          fiscal_receipt_number?: string | null
          fiscalization_error?: string | null
          fiscalization_status?: string | null
          fiscalized?: boolean | null
          fiscalized_at?: string | null
          fiscalized_by?: string | null
          guest_name?: string | null
          id?: string | null
          notes?: string | null
          order_code?: string | null
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_status?: string | null
          preparing_at?: string | null
          ready_at?: string | null
          refunded_amount?: number | null
          released_to_kitchen_at?: string | null
          served_at?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          table_session_id?: string | null
          tip_amount?: number | null
          total?: number | null
          updated_at?: string | null
        }
        Update: {
          assigned_waiter_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          confirmed_at?: string | null
          created_at?: string | null
          fiscal_provider_reference?: string | null
          fiscal_receipt_number?: string | null
          fiscalization_error?: string | null
          fiscalization_status?: string | null
          fiscalized?: boolean | null
          fiscalized_at?: string | null
          fiscalized_by?: string | null
          guest_name?: string | null
          id?: string | null
          notes?: string | null
          order_code?: string | null
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_status?: string | null
          preparing_at?: string | null
          ready_at?: string | null
          refunded_amount?: number | null
          released_to_kitchen_at?: string | null
          served_at?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          table_session_id?: string | null
          tip_amount?: number | null
          total?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_assigned_waiter_id_fkey"
            columns: ["assigned_waiter_id"]
            isOneToOne: false
            referencedRelation: "waiters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "orders_table_session_id_fkey"
            columns: ["table_session_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      net_sales: {
        Row: {
          check_id: string | null
          created_at: string | null
          line_total_minor: number | null
          menu_item_id: string | null
          order_id: string | null
          order_item_id: string | null
          quantity: number | null
          unit_price_minor: number | null
          venue_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_table_session_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "session_outcomes"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "orders_table_session_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      session_outcomes: {
        Row: {
          avg_minutes_to_served: number | null
          avg_rating: number | null
          closed_at: string | null
          covers: number | null
          first_order_at: string | null
          last_order_at: string | null
          net_sales: number | null
          opened_at: string | null
          orders: number | null
          refunded: number | null
          session_id: string | null
          table_id: string | null
          tips: number | null
        }
        Relationships: [
          {
            foreignKeyName: "table_sessions_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      a_emit_event: {
        Args: {
          _aggregate_id: string
          _aggregate_type: string
          _key: string
          _payload: Json
          _type: string
        }
        Returns: undefined
      }
      a_venue_currency: { Args: { _venue: string }; Returns: string }
      acceptance_for_ranking: {
        Args: {
          _daypart: string
          _item_id: string
          _placement: string
          _seed: string
          _source_item_id: string
        }
        Returns: number
      }
      acceptance_retired: {
        Args: {
          _accepted: number
          _alpha0: number
          _beta0: number
          _min_acceptance: number
          _shown: number
        }
        Returns: boolean
      }
      acceptance_upper95: {
        Args: {
          _accepted: number
          _alpha0: number
          _beta0: number
          _shown: number
        }
        Returns: number
      }
      accounting_export: {
        Args: { _format?: string; _from: string; _to: string }
        Returns: string
      }
      admin_cancel_stock_count: {
        Args: { _count_id: string; _idempotency_key: string }
        Returns: Json
      }
      admin_connectors_overview: { Args: never; Returns: Json }
      admin_consumption_report: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      admin_crm_alerts: { Args: never; Returns: Json }
      admin_crm_campaign_report: {
        Args: { _campaign_id: string }
        Returns: Json
      }
      admin_crm_campaigns: { Args: never; Returns: Json }
      admin_crm_close_data_request: {
        Args: { _idempotency_key: string; _request_id: string }
        Returns: Json
      }
      admin_crm_codes: { Args: never; Returns: Json }
      admin_crm_consent_texts: { Args: never; Returns: Json }
      admin_crm_data_requests: { Args: never; Returns: Json }
      admin_crm_erase_guest: {
        Args: { _guest_id: string; _idempotency_key: string; _reason: string }
        Returns: Json
      }
      admin_crm_export_guest: {
        Args: { _guest_id: string; _idempotency_key: string }
        Returns: Json
      }
      admin_crm_guest: { Args: { _guest_id: string }; Returns: Json }
      admin_crm_guests: {
        Args: {
          _limit?: number
          _offset?: number
          _search?: string
          _segment?: Json
        }
        Returns: Json
      }
      admin_crm_log_data_request: {
        Args: {
          _guest_id: string
          _idempotency_key: string
          _note: string
          _type: string
        }
        Returns: Json
      }
      admin_crm_loyalty: { Args: never; Returns: Json }
      admin_crm_manual_stamp: {
        Args: {
          _guest_id: string
          _idempotency_key: string
          _reason: string
          _stamps: number
        }
        Returns: Json
      }
      admin_crm_mark_alert_seen: { Args: { _alert_id: string }; Returns: Json }
      admin_crm_misuse: { Args: { _days?: number }; Returns: Json }
      admin_crm_overview: { Args: never; Returns: Json }
      admin_crm_publish_consent_text: {
        Args: {
          _body: string
          _channel: string
          _idempotency_key: string
          _language: string
          _purpose: string
        }
        Returns: Json
      }
      admin_crm_queue_campaign: {
        Args: { _campaign_id: string; _idempotency_key: string }
        Returns: Json
      }
      admin_crm_save_campaign: {
        Args: { _campaign: Json; _idempotency_key: string }
        Returns: Json
      }
      admin_crm_save_code: {
        Args: { _code: Json; _idempotency_key: string }
        Returns: Json
      }
      admin_crm_save_loyalty: {
        Args: { _idempotency_key: string; _program: Json }
        Returns: Json
      }
      admin_crm_save_settings: {
        Args: { _idempotency_key: string; _settings: Json }
        Returns: Json
      }
      admin_crm_segment_preview: {
        Args: { _channel?: string; _segment: Json }
        Returns: Json
      }
      admin_crm_set_campaign_status: {
        Args: {
          _campaign_id: string
          _idempotency_key: string
          _status: string
        }
        Returns: Json
      }
      admin_crm_settings: { Args: never; Returns: Json }
      admin_delete_daypart: {
        Args: { _daypart_id: string; _idempotency_key: string }
        Returns: Json
      }
      admin_delete_goods_receipt: {
        Args: { _idempotency_key: string; _receipt_id: string }
        Returns: Json
      }
      admin_delete_menu_entry: {
        Args: { _id: string; _kind: string }
        Returns: Json
      }
      admin_food_cost_report: { Args: { _days?: number }; Returns: Json }
      admin_get_courses: { Args: never; Returns: Json }
      admin_get_features: { Args: never; Returns: Json }
      admin_get_onboarding: { Args: never; Returns: Json }
      admin_get_pickup: { Args: never; Returns: Json }
      admin_get_waitlist: { Args: never; Returns: Json }
      admin_go_live: { Args: { _idempotency_key?: string }; Returns: Json }
      admin_import_menu: {
        Args: { _idempotency_key?: string; _mode?: string; _payload: Json }
        Returns: Json
      }
      admin_inventory_export: {
        Args: { _count_id?: string; _from: string; _kind: string; _to: string }
        Returns: string
      }
      admin_inventory_overview: { Args: never; Returns: Json }
      admin_onboarding_mark: {
        Args: { _done?: boolean; _idempotency_key?: string; _step: string }
        Returns: Json
      }
      admin_onboarding_test_finish: {
        Args: { _idempotency_key?: string }
        Returns: Json
      }
      admin_onboarding_test_seen: {
        Args: { _idempotency_key?: string }
        Returns: Json
      }
      admin_onboarding_test_start: {
        Args: { _idempotency_key?: string }
        Returns: Json
      }
      admin_post_goods_receipt: {
        Args: { _idempotency_key: string; _receipt_id: string }
        Returns: Json
      }
      admin_post_stock_count: {
        Args: {
          _count_id: string
          _idempotency_key: string
          _uncounted: string
        }
        Returns: Json
      }
      admin_publish_daily_menu: {
        Args: { _idempotency_key: string; _menu: Json }
        Returns: Json
      }
      admin_recipes_overview: { Args: never; Returns: Json }
      admin_resolve_fiscal_document: {
        Args: {
          _document_id: string
          _idempotency_key: string
          _outcome: string
          _reason: string
          _receipt_number: string
        }
        Returns: Json
      }
      admin_restore_menu_entry: {
        Args: { _id: string; _kind: string }
        Returns: Json
      }
      admin_retry_delivery: {
        Args: { _delivery_id: string; _idempotency_key: string }
        Returns: Json
      }
      admin_reverse_goods_receipt: {
        Args: { _idempotency_key: string; _reason: string; _receipt_id: string }
        Returns: Json
      }
      admin_save_combo: {
        Args: { _combo_item_id: string; _slots: Json }
        Returns: Json
      }
      admin_save_connector: {
        Args: { _connector: Json; _idempotency_key: string }
        Returns: Json
      }
      admin_save_count_lines: {
        Args: { _count_id: string; _idempotency_key: string; _lines: Json }
        Returns: Json
      }
      admin_save_courses: {
        Args: {
          _auto_fire: string
          _auto_fire_minutes: number
          _courses: Json
          _default_course: number
          _idempotency_key: string
        }
        Returns: Json
      }
      admin_save_daily_menu: {
        Args: { _idempotency_key: string; _menu: Json }
        Returns: Json
      }
      admin_save_daypart: {
        Args: { _daypart: Json; _idempotency_key: string }
        Returns: Json
      }
      admin_save_floor_plan: {
        Args: { _idempotency_key: string; _plan: Json; _section_id: string }
        Returns: Json
      }
      admin_save_goods_receipt: {
        Args: { _idempotency_key: string; _receipt: Json }
        Returns: Json
      }
      admin_save_ingredient: {
        Args: { _idempotency_key: string; _ingredient: Json }
        Returns: Json
      }
      admin_save_inventory_location: {
        Args: { _idempotency_key: string; _location: Json }
        Returns: Json
      }
      admin_save_inventory_settings: {
        Args: { _idempotency_key: string; _settings: Json }
        Returns: Json
      }
      admin_save_modifier_group: {
        Args: { _group: Json; _idempotency_key?: string }
        Returns: Json
      }
      admin_save_option_recipe: {
        Args: { _idempotency_key: string; _option: Json }
        Returns: Json
      }
      admin_save_pickup: {
        Args: { _hours: Json; _idempotency_key: string; _settings: Json }
        Returns: Json
      }
      admin_save_recipe: {
        Args: { _idempotency_key: string; _recipe: Json }
        Returns: Json
      }
      admin_save_supplier: {
        Args: { _idempotency_key: string; _supplier: Json }
        Returns: Json
      }
      admin_save_waitlist: {
        Args: { _idempotency_key: string; _settings: Json }
        Returns: Json
      }
      admin_set_course: {
        Args: { _course: number; _id: string; _target: string }
        Returns: Json
      }
      admin_set_feature: {
        Args: { _enabled: boolean; _feature: string; _idempotency_key: string }
        Returns: Json
      }
      admin_set_item_modifier_groups: {
        Args: {
          _group_ids: string[]
          _idempotency_key?: string
          _menu_item_id: string
        }
        Returns: Json
      }
      admin_set_stock: {
        Args: {
          _idempotency_key: string
          _low_threshold: number
          _menu_item_id: string
          _remaining: number
          _reset_policy: string
          _reset_to: number
        }
        Returns: Json
      }
      admin_set_waiter_pin: {
        Args: { _pin: string; _waiter_id: string }
        Returns: undefined
      }
      admin_start_stock_count: {
        Args: { _idempotency_key: string; _location_id: string; _name: string }
        Returns: Json
      }
      admin_stock_card: {
        Args: { _ingredient_id: string; _limit?: number }
        Returns: Json
      }
      admin_stock_count: { Args: { _count_id: string }; Returns: Json }
      admin_stock_report: {
        Args: { _include_inactive?: boolean; _location_id?: string }
        Returns: Json
      }
      admin_write_off: {
        Args: { _idempotency_key: string; _write_off: Json }
        Returns: Json
      }
      after_meal_moment: { Args: { _session_id: string }; Returns: boolean }
      analytics_event_allowed: { Args: { _event: string }; Returns: boolean }
      analytics_item_days: {
        Args: { _from: string; _to: string }
        Returns: {
          basis: string
          day: string
          item_id: string
          visits: number
        }[]
      }
      analytics_timestamptz: { Args: { _value: string }; Returns: string }
      analytics_trading_days: {
        Args: { _from: string; _to: string }
        Returns: {
          day: string
          orders: number
          visits: number
        }[]
      }
      analytics_uuid: { Args: { _value: string }; Returns: string }
      analytics_window_start: { Args: { _days: number }; Returns: string }
      ancova_interval: {
        Args: {
          _cov_a: number
          _cov_b: number
          _mean_x_a: number
          _mean_x_b: number
          _mean_y_a: number
          _mean_y_b: number
          _n_a: number
          _n_b: number
          _var_x_a: number
          _var_x_b: number
          _var_y_a: number
          _var_y_b: number
        }
        Returns: Json
      }
      another_round: {
        Args: {
          _check_id: string
          _from_order_id?: string
          _session_token?: string
        }
        Returns: Json
      }
      app_impact_summary: { Args: { _days?: number }; Returns: Json }
      apply_adjustment: {
        Args: {
          _check_id: string
          _idempotency_key?: string
          _kind: string
          _order_item_id: string
          _reason: string
          _source_ref?: string
          _value: number
        }
        Returns: Json
      }
      assert_guest_session: {
        Args: { _session_id: string; _session_token: string }
        Returns: {
          assigned_waiter_id: string | null
          auto_admitted_at: string | null
          blocked_at: string | null
          closed_at: string | null
          covers: number | null
          crm_guest_id: string | null
          first_order_at: string | null
          guest_name: string | null
          host_client_id: string | null
          id: string
          is_active: boolean
          last_heartbeat_at: string
          last_served_at: string | null
          opened_at: string
          opened_via: string
          staff_seen_at: string | null
          table_id: string
          token: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "table_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assign_session_to_experiment: {
        Args: { _session_id: string }
        Returns: string
      }
      b_cart_input: {
        Args: {
          _row: Database["public"]["Tables"]["session_cart_lines"]["Row"]
        }
        Returns: Json
      }
      b_cart_placed: {
        Args: {
          _by: string
          _check_id: string
          _client_line_ids: string[]
          _except_tag?: string
          _order: Database["public"]["Tables"]["orders"]["Row"]
        }
        Returns: number
      }
      b_cart_view: {
        Args: { _check_id: string; _client_id?: string }
        Returns: Json
      }
      b_client_tag: { Args: { _key: string }; Returns: string }
      b_feature_on: {
        Args: { _feature: string; _venue: string }
        Returns: boolean
      }
      b_join_snapshot: {
        Args: {
          _client_id: string
          _session: Database["public"]["Tables"]["table_sessions"]["Row"]
        }
        Returns: Json
      }
      b_order_lines: { Args: { _order_id: string }; Returns: Json }
      bandit_readiness: { Args: never; Returns: Json }
      basket_weight: {
        Args: { _at: string; _half_life_days?: number; _now?: string }
        Returns: number
      }
      business_day: { Args: { _at?: string }; Returns: string }
      business_day_range: {
        Args: { _day: string }
        Returns: {
          ends_at: string
          starts_at: string
        }[]
      }
      can_admin: { Args: { _venue: string }; Returns: boolean }
      can_manage_menu_image: { Args: { _name: string }; Returns: boolean }
      can_staff: { Args: { _venue: string }; Returns: boolean }
      cancel_order: {
        Args: { _order_id: string; _reason: string }
        Returns: Json
      }
      cart_diet: { Args: { _cart_item_ids: string[] }; Returns: string }
      cart_has_drink: { Args: { _cart_item_ids: string[] }; Returns: boolean }
      check_view: { Args: { _check_id: string }; Returns: Json }
      claim_ticket_print: {
        Args: { _device_id: string; _order_id: string; _ticket_type?: string }
        Returns: boolean
      }
      close_day: {
        Args: { _day?: string; _idempotency_key?: string }
        Returns: Json
      }
      close_settled_sessions: {
        Args: { _idle_only: boolean; _reason: string; _venue: string }
        Returns: Json
      }
      close_shift: {
        Args: {
          _acknowledge_issues?: boolean
          _counted_cash?: number
          _counted_terminal?: number
          _day?: string
          _notes?: string
          _terminal_batch_reference?: string
          _venue?: string
        }
        Returns: Json
      }
      close_shift_v2: {
        Args: {
          _counted_cash_minor: number
          _idempotency_key?: string
          _note?: string
          _shift_id: string
        }
        Returns: Json
      }
      close_stale_orders: { Args: { _hours?: number }; Returns: Json }
      close_stale_sessions: { Args: never; Returns: number }
      close_tables_overnight: { Args: never; Returns: Json }
      cloud_print_candidates: {
        Args: { _types: string[] }
        Returns: {
          attempts: number
          batch_id: string | null
          claimed_at: string | null
          claimed_by_device: string | null
          created_at: string
          destination: string | null
          exported_at: string | null
          failed_at: string | null
          failed_device: string | null
          failure_kind: string | null
          fallback_used: boolean
          format: string
          hold_until: string | null
          id: string
          last_error: string | null
          next_attempt_at: string | null
          order_id: string
          original_printed_at: string | null
          payload: Json
          print_verified: boolean | null
          printed_at: string | null
          reprint_requested_at: string | null
          retry_count: number
          route_printer_id: string | null
          status: string
          ticket_type: string
          updated_at: string
          venue_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "order_ticket_events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cloud_print_claim: {
        Args: { _ticket_id?: string; _token: string }
        Returns: Json
      }
      cloud_print_report: {
        Args: {
          _error?: string
          _ok: boolean
          _ticket_id: string
          _token: string
        }
        Returns: string
      }
      cloud_printer_checkin: {
        Args: {
          _mac?: string
          _protocol?: string
          _status?: string
          _token: string
        }
        Returns: Json
      }
      cloud_printer_test_done: {
        Args: { _error?: string; _ok: boolean; _token: string }
        Returns: undefined
      }
      connector_agent_ack: {
        Args: { _delivery_ids: string[]; _token: string }
        Returns: Json
      }
      connector_agent_command_result: {
        Args: { _command_id: string; _result: Json; _token: string }
        Returns: Json
      }
      connector_agent_fiscal_result: {
        Args: {
          _document_id: string
          _mode?: string
          _result: Json
          _token: string
        }
        Returns: Json
      }
      connector_agent_hello: { Args: { _token: string }; Returns: Json }
      connector_agent_pull: {
        Args: { _limit?: number; _token: string }
        Returns: Json
      }
      connector_backoff: { Args: { _attempts: number }; Returns: string }
      connector_by_token: {
        Args: { _kinds: string[]; _token: string }
        Returns: {
          adapter: string
          agent_id: string | null
          config: Json
          created_at: string
          created_by: string | null
          enabled: boolean
          event_types: string[]
          id: string
          kind: string
          last_seen_at: string | null
          name: string
          secret_ref: string | null
          token_hash: string | null
          updated_at: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "connectors"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      connector_check_json: {
        Args: {
          _session: Database["public"]["Tables"]["table_sessions"]["Row"]
        }
        Returns: Json
      }
      connector_config_has_secret: { Args: { _config: Json }; Returns: boolean }
      connector_delivery_refuse: {
        Args: { _delivery_id: string; _error: string }
        Returns: Json
      }
      connector_delivery_result: {
        Args: {
          _delivery_id: string
          _error?: string
          _http_status?: number
          _ok: boolean
        }
        Returns: Json
      }
      connector_dispatch_claim: {
        Args: { _lease_seconds?: number; _limit?: number }
        Returns: Json
      }
      connector_enter_api: {
        Args: { _token: string }
        Returns: {
          adapter: string
          agent_id: string | null
          config: Json
          created_at: string
          created_by: string | null
          enabled: boolean
          event_types: string[]
          id: string
          kind: string
          last_seen_at: string | null
          name: string
          secret_ref: string | null
          token_hash: string | null
          updated_at: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "connectors"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      connector_envelope: { Args: { _event_id: string }; Returns: Json }
      connector_event_types: { Args: never; Returns: string[] }
      connector_fiscal_confirmed: {
        Args: {
          _connector_token: string
          _idempotency_key: string
          _payment_id: string
          _receipt_number: string
        }
        Returns: Json
      }
      connector_get_check: {
        Args: { _check_ref: string; _connector_token: string }
        Returns: Json
      }
      connector_max_attempts: { Args: never; Returns: number }
      connector_menu_sync: {
        Args: {
          _connector_token: string
          _idempotency_key: string
          _items: Json
        }
        Returns: Json
      }
      connector_new_token: { Args: never; Returns: string }
      connector_open_check: {
        Args: {
          _connector_token: string
          _covers?: number
          _idempotency_key?: string
          _table_number: number
        }
        Returns: Json
      }
      connector_post_order: {
        Args: {
          _check_ref: string
          _connector_token: string
          _idempotency_key: string
          _items: Json
        }
        Returns: Json
      }
      connector_read_secret: { Args: { _secret_ref: string }; Returns: string }
      connector_resolve_check: {
        Args: {
          _check_ref: string
          _covers?: number
          _open: boolean
          _venue: string
        }
        Returns: {
          assigned_waiter_id: string | null
          auto_admitted_at: string | null
          blocked_at: string | null
          closed_at: string | null
          covers: number | null
          crm_guest_id: string | null
          first_order_at: string | null
          guest_name: string | null
          host_client_id: string | null
          id: string
          is_active: boolean
          last_heartbeat_at: string
          last_served_at: string | null
          opened_at: string
          opened_via: string
          staff_seen_at: string | null
          table_id: string
          token: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "table_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      connector_store_secret: {
        Args: { _name: string; _secret: string }
        Returns: string
      }
      connector_token_hash: { Args: { _token: string }; Returns: string }
      course_at_once: {
        Args: { _course: number; _venue: string }
        Returns: boolean
      }
      course_auto_check: { Args: { _check_id: string }; Returns: Json }
      course_auto_fire_due: { Args: { _venue?: string }; Returns: number }
      course_fire: {
        Args: {
          _check_id: string
          _course: number
          _how: string
          _key?: string
        }
        Returns: Json
      }
      course_for_item: {
        Args: { _menu_item_id: string; _station: string; _venue: string }
        Returns: number
      }
      course_line_live: {
        Args: { _quantity: number; _voided: number }
        Returns: boolean
      }
      course_name: {
        Args: { _course: number; _venue: string }
        Returns: string
      }
      course_next_held: { Args: { _check_id: string }; Returns: number }
      course_print_kitchen: { Args: { _order_id: string }; Returns: string }
      course_settings_of: {
        Args: { _venue: string }
        Returns: {
          auto_fire: string
          auto_fire_minutes: number
          default_course: number
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "course_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      course_settle_order: { Args: { _order_id: string }; Returns: undefined }
      course_ticket_block: {
        Args: { _lines: string[]; _order_id: string }
        Returns: Json
      }
      course_unprinted_lines: { Args: { _order_id: string }; Returns: string[] }
      courses_of: {
        Args: { _venue: string }
        Returns: {
          course: number
          fire_at_once: boolean
          name: string
          name_ar: string
          name_bs: string
        }[]
      }
      covers_summary: { Args: { _day?: string }; Returns: Json }
      crm_apply: {
        Args: {
          _check: string
          _key: string
          _kind: string
          _line: string
          _reason: string
          _source: string
          _value: number
        }
        Returns: Json
      }
      crm_apply_code: {
        Args: {
          _code: string
          _key: string
          _session: Database["public"]["Tables"]["table_sessions"]["Row"]
        }
        Returns: Json
      }
      crm_builtin_text: {
        Args: { _language: string; _template: string }
        Returns: string
      }
      crm_campaign_body: {
        Args: { _campaign: string; _language: string }
        Returns: string
      }
      crm_campaign_json: {
        Args: { _k: Database["public"]["Tables"]["crm_campaigns"]["Row"] }
        Returns: Json
      }
      crm_channel_texts_reviewed: {
        Args: { _channel: string; _venue: string }
        Returns: boolean
      }
      crm_channels: { Args: { _venue: string }; Returns: Json }
      crm_check_guest: { Args: { _check_id: string }; Returns: Json }
      crm_check_text: {
        Args: {
          _channel: string
          _purpose: string
          _text_id: string
          _venue: string
        }
        Returns: {
          body: string
          channel: string
          id: string
          language: string
          legal_review_pending: boolean
          published_at: string
          purpose: string
          venue_id: string | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "crm_consent_texts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      crm_claim_sends: { Args: { _limit?: number }; Returns: Json }
      crm_consent_map: { Args: { _guest: string }; Returns: Json }
      crm_consent_now: {
        Args: { _channel: string; _guest: string; _purpose: string }
        Returns: boolean
      }
      crm_contact_of: {
        Args: { _channel: string; _guest: string }
        Returns: {
          value: string
          verified: boolean
        }
      }
      crm_currency: { Args: { _venue: string }; Returns: string }
      crm_current_text: {
        Args: {
          _channel: string
          _language: string
          _purpose: string
          _venue: string
        }
        Returns: {
          body: string
          channel: string
          id: string
          language: string
          legal_review_pending: boolean
          published_at: string
          purpose: string
          venue_id: string | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "crm_consent_texts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      crm_delivery_status: {
        Args: { _error?: string; _provider_message_id: string; _status: string }
        Returns: Json
      }
      crm_enter_staff: { Args: { _permission: string }; Returns: string }
      crm_erase: {
        Args: {
          _actor: string
          _channel?: string
          _guest: string
          _reason?: string
        }
        Returns: Json
      }
      crm_export_json: { Args: { _guest: string }; Returns: Json }
      crm_footer: {
        Args: {
          _channel: string
          _first: boolean
          _language: string
          _link: string
          _purpose: string
        }
        Returns: string
      }
      crm_grant_consent: {
        Args: {
          _age_confirmed?: boolean
          _channel: string
          _email?: string
          _guest_token?: string
          _purpose: string
          _session_id: string
          _text_id: string
          _token: string
        }
        Returns: Json
      }
      crm_guest_delete: { Args: { _guest_token: string }; Returns: Json }
      crm_guest_export: { Args: { _guest_token: string }; Returns: Json }
      crm_guest_grant: {
        Args: {
          _age_confirmed?: boolean
          _channel: string
          _email?: string
          _guest_token: string
          _purpose: string
          _text_id: string
        }
        Returns: Json
      }
      crm_guest_page: {
        Args: { _guest_token: string; _language?: string }
        Returns: Json
      }
      crm_guest_page_json: {
        Args: { _guest: string; _language: string; _venue: string }
        Returns: Json
      }
      crm_guest_redeem_code: {
        Args: {
          _code: string
          _idempotency_key: string
          _session_id: string
          _token: string
        }
        Returns: Json
      }
      crm_guest_row: {
        Args: { _guest: string; _unmasked: boolean }
        Returns: Json
      }
      crm_guest_state: {
        Args: {
          _guest_token?: string
          _language?: string
          _session_id: string
          _token: string
        }
        Returns: Json
      }
      crm_guest_stats: {
        Args: { _venue: string }
        Returns: {
          created_at: string
          first_visit_at: string
          guest_id: string
          holdout: boolean
          language: string
          last_visit_at: string
          total_minor: number
          visits: number
        }[]
      }
      crm_guest_update: {
        Args: { _guest_token: string; _language?: string; _patch: Json }
        Returns: Json
      }
      crm_holdout_for: {
        Args: { _guest: string; _venue: string }
        Returns: boolean
      }
      crm_identifier_hash: {
        Args: { _value: string; _venue: string }
        Returns: string
      }
      crm_inbound_stop: {
        Args: { _business_number?: string; _from_phone: string }
        Returns: Json
      }
      crm_is_quiet: { Args: { _at?: string; _venue: string }; Returns: boolean }
      crm_issue_rewards: {
        Args: { _guest: string; _venue: string }
        Returns: number
      }
      crm_join: {
        Args: {
          _client_id?: string
          _first_name?: string
          _language?: string
          _phone: string
          _session_id: string
          _token: string
        }
        Returns: Json
      }
      crm_link_check: {
        Args: { _guest: string; _session: string }
        Returns: boolean
      }
      crm_log_request: {
        Args: {
          _channel: string
          _done: boolean
          _guest: string
          _note?: string
          _type: string
          _venue: string
        }
        Returns: string
      }
      crm_loyalty_json: {
        Args: { _language: string; _venue: string }
        Returns: Json
      }
      crm_mark_text_reviewed: {
        Args: {
          _reference: string
          _reviewed_by: string
          _reviewed_on?: string
          _text_id: string
        }
        Returns: Json
      }
      crm_mask_email: { Args: { _email: string }; Returns: string }
      crm_mask_phone: { Args: { _cc?: string; _e164: string }; Returns: string }
      crm_new_code: { Args: { _venue: string }; Returns: string }
      crm_new_token: { Args: never; Returns: string }
      crm_normalise_phone: {
        Args: { _cc?: string; _raw: string }
        Returns: string
      }
      crm_on_payment: { Args: { _event: Json }; Returns: string }
      crm_process_events: { Args: { _limit?: number }; Returns: number }
      crm_process_recent: { Args: { _venue: string }; Returns: number }
      crm_queue_send: {
        Args: {
          _body: string
          _campaign: string
          _channel: string
          _guest: string
          _purpose: string
          _template: string
        }
        Returns: string
      }
      crm_record_consent: {
        Args: {
          _action: string
          _age: boolean
          _channel: string
          _guest: string
          _method: string
          _purpose: string
          _session: string
          _source: string
          _text_id: string
          _venue: string
        }
        Returns: boolean
      }
      crm_redeem_code: {
        Args: { _check_id: string; _code: string; _idempotency_key: string }
        Returns: Json
      }
      crm_redeem_reward: {
        Args: { _check_id: string; _code: string; _idempotency_key: string }
        Returns: Json
      }
      crm_render: { Args: { _guest: string; _text: string }; Returns: string }
      crm_request_json: {
        Args: { _d: Database["public"]["Tables"]["crm_data_requests"]["Row"] }
        Returns: Json
      }
      crm_retention_run: { Args: never; Returns: Json }
      crm_reward_code: {
        Args: { _guest_token: string; _reward_id: string }
        Returns: Json
      }
      crm_rewards_json: { Args: { _guest: string }; Returns: Json }
      crm_run_automations: { Args: never; Returns: Json }
      crm_segment_guests: {
        Args: { _segment: Json; _venue: string }
        Returns: string[]
      }
      crm_send_gate: {
        Args: {
          _campaign_type?: string
          _channel: string
          _guest: string
          _purpose: string
          _template: string
        }
        Returns: string
      }
      crm_send_result: {
        Args: {
          _currency?: string
          _error?: string
          _price_minor?: number
          _provider_message_id?: string
          _sandbox?: boolean
          _send_id: string
          _status: string
        }
        Returns: Json
      }
      crm_set_email: {
        Args: { _email: string; _guest: string; _venue: string }
        Returns: string
      }
      crm_settings_of: {
        Args: { _venue: string }
        Returns: {
          holdout_pct: number
          low_rating_alert_at: number
          marketing_cap_days: number
          phone_country_code: string
          privacy_contact: string | null
          public_url: string | null
          quiet_from: string
          quiet_to: string
          updated_at: string
          updated_by: string | null
          venue_id: string
          whatsapp_number: string | null
          winback_min_days: number
        }
        SetofOptions: {
          from: "*"
          to: "crm_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      crm_sha256: { Args: { _text: string }; Returns: string }
      crm_stamp_balance: { Args: { _guest: string }; Returns: number }
      crm_text_json: {
        Args: {
          _t: Database["public"]["Tables"]["crm_consent_texts"]["Row"]
          _venue: string
        }
        Returns: Json
      }
      crm_text_reviewed: {
        Args: { _t: Database["public"]["Tables"]["crm_consent_texts"]["Row"] }
        Returns: boolean
      }
      crm_token_guest: {
        Args: { _guest_token: string }
        Returns: {
          device_id: string
          guest_id: string
          status: string
          venue_id: string
          verified: boolean
        }
      }
      crm_venue_name: { Args: { _venue: string }; Returns: string }
      crm_verification_for: {
        Args: {
          _device_hash: string
          _guest: string
          _language: string
          _session: string
          _venue: string
        }
        Returns: Json
      }
      crm_verify_email: {
        Args: { _code: string; _guest_token: string }
        Returns: Json
      }
      crm_verify_whatsapp: {
        Args: { _business_number?: string; _from_phone: string; _text: string }
        Returns: Json
      }
      crm_wa_link: {
        Args: { _code: string; _language: string; _venue: string }
        Returns: string
      }
      crm_withdraw: {
        Args: {
          _channel: string
          _guest_token: string
          _purpose: string
          _via?: string
        }
        Returns: Json
      }
      crm_write: { Args: { _mode: string }; Returns: undefined }
      current_venue: { Args: never; Returns: string }
      daily_anomalies: { Args: never; Returns: Json }
      daily_menu_price_override: {
        Args: { _at?: string; _menu_item_id: string }
        Returns: number
      }
      day_reconciliation: { Args: { _day?: string }; Returns: Json }
      daypart_acceptance: {
        Args: {
          _daypart: string
          _item_id: string
          _placement: string
          _source_item_id: string
        }
        Returns: number
      }
      daypart_current_end: {
        Args: {
          _at?: string
          _dp: Database["public"]["Tables"]["menu_dayparts"]["Row"]
        }
        Returns: string
      }
      daypart_is_on: {
        Args: {
          _at?: string
          _dp: Database["public"]["Tables"]["menu_dayparts"]["Row"]
        }
        Returns: boolean
      }
      daypart_next_start: {
        Args: {
          _at?: string
          _dp: Database["public"]["Tables"]["menu_dayparts"]["Row"]
        }
        Returns: string
      }
      daypart_occurrences: {
        Args: {
          _ahead?: number
          _at: string
          _back?: number
          _dp: Database["public"]["Tables"]["menu_dayparts"]["Row"]
        }
        Returns: {
          ends_at: string
          starts_at: string
        }[]
      }
      daypart_of: { Args: { _at?: string }; Returns: string }
      decision_performance: {
        Args: { _days?: number }
        Returns: {
          acceptance_pct: number
          accepted: number
          decisions: number
          placement: string
          policy_version: string
          revenue: number
          seen: number
          with_suggestion: number
        }[]
      }
      default_cost_share: {
        Args: { _role: Database["public"]["Enums"]["meal_role"] }
        Returns: number
      }
      default_venue: { Args: never; Returns: string }
      eb_lower05: {
        Args: { _alpha?: number; _beta?: number; _e: number; _n: number }
        Returns: number
      }
      eb_posterior_mean: {
        Args: { _alpha?: number; _beta?: number; _e: number; _n: number }
        Returns: number
      }
      emit_event: {
        Args: {
          _aggregate_id: string
          _aggregate_type: string
          _idempotency_key?: string
          _payload: Json
          _type: string
        }
        Returns: string
      }
      enqueue_order_ticket: {
        Args: { _order_id: string; _ticket_type?: string }
        Returns: string
      }
      enqueue_station_tickets: { Args: { _order_id: string }; Returns: string }
      experiment_power: {
        Args: { _experiment_id: string; _mde_pct?: number }
        Returns: Json
      }
      experiment_srm: { Args: { _experiment_id: string }; Returns: Json }
      external_intake_enter: { Args: never; Returns: undefined }
      external_intake_leave: { Args: never; Returns: undefined }
      external_intake_on: { Args: never; Returns: boolean }
      external_intake_token: { Args: never; Returns: string }
      external_line_item: {
        Args: { _channel: string; _line: Json; _venue: string }
        Returns: string
      }
      external_minor: { Args: { _v: string }; Returns: number }
      external_order_ingest: {
        Args: { _order: Json; _venue: string }
        Returns: Json
      }
      external_order_release_due: { Args: { _venue: string }; Returns: number }
      external_order_to_kitchen: { Args: { _id: string }; Returns: Json }
      external_order_try_kitchen: { Args: { _id: string }; Returns: Json }
      external_order_view: { Args: { _id: string }; Returns: Json }
      external_staff_venue: { Args: never; Returns: string }
      external_version_newer: {
        Args: { _new: string; _old: string }
        Returns: boolean
      }
      feature_admin_venue: { Args: never; Returns: string }
      feature_effective: {
        Args: { _feature: string; _venue: string }
        Returns: boolean
      }
      feature_enabled: {
        Args: { _feature: string; _venue: string }
        Returns: boolean
      }
      feature_is_locked: { Args: { _feature: string }; Returns: boolean }
      feature_switch_state: {
        Args: { _feature: string; _venue: string }
        Returns: Json
      }
      feature_switches: {
        Args: never
        Returns: {
          default_on: boolean
          feature: string
          sort_order: number
        }[]
      }
      fiscal_active_connector: {
        Args: { _venue: string }
        Returns: {
          adapter: string
          agent_id: string | null
          config: Json
          created_at: string
          created_by: string | null
          enabled: boolean
          event_types: string[]
          id: string
          kind: string
          last_seen_at: string | null
          name: string
          secret_ref: string | null
          token_hash: string | null
          updated_at: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "connectors"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fiscal_adapter_allowed: {
        Args: { _adapter: string; _jurisdiction: string }
        Returns: boolean
      }
      fiscal_adapter_flag: { Args: { _adapter: string }; Returns: string }
      fiscal_adapter_needs_agent: {
        Args: { _adapter: string }
        Returns: boolean
      }
      fiscal_article_code: {
        Args: {
          _menu_item: string
          _modifiers: Json
          _name: string
          _tax_label: string
          _tax_rate_bp: number
          _unit?: string
          _unit_price_minor: number
          _venue: string
        }
        Returns: number
      }
      fiscal_auto_request: {
        Args: { _event: Database["public"]["Tables"]["domain_events"]["Row"] }
        Returns: undefined
      }
      fiscal_blocked_reason: { Args: { _connector: string }; Returns: string }
      fiscal_blocking_category: {
        Args: { _category: string }
        Returns: boolean
      }
      fiscal_build_check_request: {
        Args: { _check_id: string; _with_codes?: boolean }
        Returns: Json
      }
      fiscal_build_request: {
        Args: { _kind: string; _payment_id: string; _with_codes?: boolean }
        Returns: Json
      }
      fiscal_claim_commands: {
        Args: { _agent: string; _lease_seconds: number; _limit: number }
        Returns: Json
      }
      fiscal_claim_jobs: {
        Args: { _agent: string; _lease_seconds: number; _limit: number }
        Returns: Json
      }
      fiscal_command_permission: {
        Args: { _command: Json; _kind: string }
        Returns: string
      }
      fiscal_command_problem: { Args: { _command: Json }; Returns: string }
      fiscal_command_request: {
        Args: { _command: Json; _idempotency_key: string }
        Returns: Json
      }
      fiscal_device_status: { Args: never; Returns: Json }
      fiscal_emit: {
        Args: {
          _doc: Database["public"]["Tables"]["fiscal_documents"]["Row"]
          _type: string
        }
        Returns: undefined
      }
      fiscal_issued_document: {
        Args: { _payment_id: string }
        Returns: {
          adapter: string
          attempts: number
          check_id: string | null
          completed_at: string | null
          connector_id: string | null
          created_by: string | null
          dispatched_at: string | null
          environment: string
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          next_check_at: string | null
          order_id: string | null
          payment_id: string | null
          receipt_number: string | null
          receipt_payload: Json | null
          request: Json
          requested_at: string
          resolved_by: string | null
          response: Json | null
          retryable: boolean | null
          sequence_no: number | null
          status: string
          status_checks: number
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fiscal_line_name: {
        Args: { _modifiers: Json; _name: string }
        Returns: string
      }
      fiscal_mark_unknown: {
        Args: { _doc_id: string; _error: string }
        Returns: {
          adapter: string
          attempts: number
          check_id: string | null
          completed_at: string | null
          connector_id: string | null
          created_by: string | null
          dispatched_at: string | null
          environment: string
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          next_check_at: string | null
          order_id: string | null
          payment_id: string | null
          receipt_number: string | null
          receipt_payload: Json | null
          request: Json
          requested_at: string
          resolved_by: string | null
          response: Json | null
          retryable: boolean | null
          sequence_no: number | null
          status: string
          status_checks: number
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fiscal_record_command_result: {
        Args: { _command_id: string; _result: Json }
        Returns: Json
      }
      fiscal_record_manual: {
        Args: {
          _idempotency_key: string
          _payment_id: string
          _receipt_number: string
        }
        Returns: Json
      }
      fiscal_record_result: {
        Args: { _fiscal_document_id: string; _mode?: string; _result: Json }
        Returns: Json
      }
      fiscal_request_check: {
        Args: { _check_id: string; _idempotency_key: string }
        Returns: Json
      }
      fiscal_request_check_internal: {
        Args: {
          _check_id: string
          _connector: Database["public"]["Tables"]["connectors"]["Row"]
          _key: string
        }
        Returns: {
          adapter: string
          attempts: number
          check_id: string | null
          completed_at: string | null
          connector_id: string | null
          created_by: string | null
          dispatched_at: string | null
          environment: string
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          next_check_at: string | null
          order_id: string | null
          payment_id: string | null
          receipt_number: string | null
          receipt_payload: Json | null
          request: Json
          requested_at: string
          resolved_by: string | null
          response: Json | null
          retryable: boolean | null
          sequence_no: number | null
          status: string
          status_checks: number
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fiscal_request_internal: {
        Args: {
          _connector: Database["public"]["Tables"]["connectors"]["Row"]
          _key: string
          _kind: string
          _payment_id: string
        }
        Returns: {
          adapter: string
          attempts: number
          check_id: string | null
          completed_at: string | null
          connector_id: string | null
          created_by: string | null
          dispatched_at: string | null
          environment: string
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          next_check_at: string | null
          order_id: string | null
          payment_id: string | null
          receipt_number: string | null
          receipt_payload: Json | null
          request: Json
          requested_at: string
          resolved_by: string | null
          response: Json | null
          retryable: boolean | null
          sequence_no: number | null
          status: string
          status_checks: number
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fiscal_request_refund: {
        Args: { _idempotency_key: string; _payment_id: string }
        Returns: Json
      }
      fiscal_retry_payment: {
        Args: { _idempotency_key: string; _payment_id: string }
        Returns: Json
      }
      fiscal_stamp_payment: {
        Args: { _doc: Database["public"]["Tables"]["fiscal_documents"]["Row"] }
        Returns: undefined
      }
      fiscal_state_block: {
        Args: { _category: string; _connector: string; _reason: string }
        Returns: undefined
      }
      fiscal_state_clear: { Args: { _connector: string }; Returns: undefined }
      fiscal_variant_key: { Args: { _modifiers: Json }; Returns: string }
      fiscal_venue_jurisdiction: { Args: { _venue: string }; Returns: string }
      fiscal_write_manual: {
        Args: {
          _connector_id: string
          _key: string
          _order_id: string
          _payment_id: string
          _receipt_number: string
          _venue: string
        }
        Returns: {
          adapter: string
          attempts: number
          check_id: string | null
          completed_at: string | null
          connector_id: string | null
          created_by: string | null
          dispatched_at: string | null
          environment: string
          error: string | null
          id: string
          idempotency_key: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          next_check_at: string | null
          order_id: string | null
          payment_id: string | null
          receipt_number: string | null
          receipt_payload: Json | null
          request: Json
          requested_at: string
          resolved_by: string | null
          response: Json | null
          retryable: boolean | null
          sequence_no: number | null
          status: string
          status_checks: number
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      floor_admin_venue: { Args: never; Returns: string }
      floor_plan_of: { Args: { _section: string }; Returns: Json }
      food_cost_coverage: { Args: never; Returns: Json }
      from_minor: { Args: { _minor: number }; Returns: number }
      funnel_summary: { Args: { _from?: string; _to?: string }; Returns: Json }
      get_popular_items: {
        Args: { _days?: number; _limit?: number }
        Returns: {
          menu_item_id: string
          qty: number
        }[]
      }
      get_waiter_id: { Args: { _user_id: string }; Returns: string }
      guest_auto_approve_join_request: {
        Args: {
          _client_id: string
          _qr_token: string
          _request_id: string
          _session_id: string
          _table_number: number
        }
        Returns: Json
      }
      guest_call_waiter: {
        Args: { _reason?: string; _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_cancel_reservation: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      guest_cart_get: {
        Args: {
          _ack_order?: string
          _client_id?: string
          _client_tag?: string
          _session_id: string
          _session_token: string
        }
        Returns: Json
      }
      guest_cart_place: {
        Args: {
          _client_id?: string
          _client_order_id: string
          _client_tag?: string
          _guest_name?: string
          _payment_method?: string
          _session_id: string
          _session_token: string
        }
        Returns: Json
      }
      guest_cart_remove_line: {
        Args: {
          _client_id?: string
          _client_line_id: string
          _client_tag?: string
          _session_id: string
          _session_token: string
        }
        Returns: Json
      }
      guest_cart_upsert_line: {
        Args: {
          _client_id?: string
          _client_tag?: string
          _line: Json
          _session_id: string
          _session_token: string
        }
        Returns: Json
      }
      guest_check_venue_token: { Args: { _token: string }; Returns: Json }
      guest_course_status: {
        Args: { _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_forget_me: { Args: { _client_id: string }; Returns: Json }
      guest_get_combos: { Args: never; Returns: Json }
      guest_get_join_request: {
        Args: { _client_id: string; _request_id: string; _session_id: string }
        Returns: Json
      }
      guest_get_menu_time: { Args: never; Returns: Json }
      guest_get_modifiers: { Args: { _item_ids: string[] }; Returns: Json }
      guest_get_order_payment: {
        Args: { _order_id: string; _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_get_pickup: { Args: never; Returns: Json }
      guest_get_recommendations: {
        Args: {
          _cart_item_ids?: string[]
          _cart_quantities?: number[]
          _exclude_allergens?: string[]
          _exclude_item_ids?: string[]
          _language?: string
          _limit?: number
          _placement?: string
          _require_tags?: string[]
          _session_id: string
          _session_token: string
        }
        Returns: {
          decision_id: string
          dietary_tags: string[]
          id: string
          image_url: string
          name: string
          name_ar: string
          name_bs: string
          price: number
          reason: string
          recommendation_type: string
          source_item_id: string
          suggested_quantity: number
        }[]
      }
      guest_get_service_status: { Args: never; Returns: Json }
      guest_get_substitutes: {
        Args: { _item_id: string; _limit?: number }
        Returns: {
          dietary_tags: string[]
          id: string
          image_url: string
          match_reason: string
          name: string
          name_ar: string
          name_bs: string
          price: number
        }[]
      }
      guest_get_tab: {
        Args: { _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_get_waiter_for_review: {
        Args: { _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_get_waitlist: { Args: never; Returns: Json }
      guest_in_reco_holdout: { Args: { _session_id: string }; Returns: boolean }
      guest_inspect_table: {
        Args: { _client_id: string; _qr_token: string; _table_number: number }
        Returns: Json
      }
      guest_join_waitlist: {
        Args: {
          _device: string
          _name: string
          _party_size: number
          _token: string
        }
        Returns: Json
      }
      guest_leave_session: {
        Args: { _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_leave_waitlist: { Args: { _token: string }; Returns: Json }
      guest_list_pending_join_requests: {
        Args: {
          _client_id: string
          _session_id: string
          _session_token: string
        }
        Returns: {
          client_id: string
          created_at: string
          guest_name: string
          id: string
          status: string
        }[]
      }
      guest_mark_suggestion_seen: {
        Args: {
          _decision_id: string
          _session_id: string
          _session_token: string
        }
        Returns: undefined
      }
      guest_order_eta: {
        Args: { _order_id: string; _session_token: string }
        Returns: Json
      }
      guest_pickup_status: { Args: { _token: string }; Returns: Json }
      guest_place_order: {
        Args: {
          _client_order_id?: string
          _guest_name: string
          _items: Json
          _payment_method: string
          _session_id: string
          _session_token: string
          _tip?: number
        }
        Returns: Json
      }
      guest_place_pickup_order: {
        Args: {
          _client_order_id: string
          _guest_name: string
          _items: Json
          _phone: string
          _pickup_at: string
        }
        Returns: Json
      }
      guest_request_bill: {
        Args: { _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_request_join: {
        Args: {
          _client_id: string
          _guest_name: string
          _qr_token: string
          _table_number: number
        }
        Returns: Json
      }
      guest_request_reservation: {
        Args: {
          _day: string
          _locale?: string
          _name: string
          _note?: string
          _party: number
          _phone: string
          _time: string
          _trap?: string
          _venue: string
        }
        Returns: Json
      }
      guest_reservation: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      guest_reservation_options: { Args: { _venue: string }; Returns: Json }
      guest_resolve_join_request: {
        Args: {
          _request_id: string
          _resolved_by_name: string
          _session_id: string
          _session_token: string
          _status: string
        }
        Returns: Json
      }
      guest_resume_session: {
        Args: { _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_search_menu: {
        Args: { _limit?: number; _query: string }
        Returns: {
          category_name: string
          description: string
          description_ar: string
          description_bs: string
          dietary_tags: string[]
          id: string
          image_url: string
          is_available: boolean
          merchandising_tags: string[]
          name: string
          name_ar: string
          name_bs: string
          price: number
          subcategory_id: string
        }[]
      }
      guest_start_table_session: {
        Args: {
          _client_id: string
          _guest_name: string
          _qr_token: string
          _table_number: number
        }
        Returns: Json
      }
      guest_submit_server_rating: {
        Args: {
          _comment?: string
          _rating: number
          _session_id: string
          _session_token: string
          _waiter_id: string
        }
        Returns: Json
      }
      guest_submit_visit_rating: {
        Args: { _rating: number; _session_id: string; _session_token: string }
        Returns: Json
      }
      guest_switch_to_pay_at_table: {
        Args: {
          _method?: string
          _order_id: string
          _session_id: string
          _session_token: string
        }
        Returns: Json
      }
      guest_table_venue: {
        Args: { _qr_token: string; _table_number: number }
        Returns: Json
      }
      guest_waitlist_status: { Args: { _token: string }; Returns: Json }
      has_permission: {
        Args: { _permission: string; _venue: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hash_uniforms: {
        Args: { _seed: string }
        Returns: {
          u1: number
          u2: number
        }[]
      }
      idem_begin: {
        Args: { _key: string; _request: Json; _scope: string }
        Returns: Json
      }
      idem_finish: {
        Args: { _key: string; _response: Json; _scope: string }
        Returns: Json
      }
      idem_purge: { Args: { _older_than?: string }; Returns: number }
      in_service_hours: {
        Args: { _at: string; _close: string; _open: string }
        Returns: boolean
      }
      inv_admin_venue: { Args: never; Returns: string }
      inv_after_stock_change: {
        Args: { _ingredients: string[] }
        Returns: undefined
      }
      inv_close_dishes_for: {
        Args: { _ingredients: string[] }
        Returns: number
      }
      inv_cost_in_unit: {
        Args: { _cost_base: number; _unit: string }
        Returns: number
      }
      inv_count_json: { Args: { _count_id: string }; Returns: Json }
      inv_csv_money: { Args: { _minor: number }; Returns: string }
      inv_csv_num: { Args: { _value: number }; Returns: string }
      inv_csv_text: { Args: { _value: string }; Returns: string }
      inv_default_options: { Args: { _menu_item_id: string }; Returns: Json }
      inv_dishes_using: { Args: { _ingredients: string[] }; Returns: string[] }
      inv_in_unit: { Args: { _base: number; _unit: string }; Returns: number }
      inv_ingredient_used_in: { Args: { _ingredient: string }; Returns: string }
      inv_line_usage: {
        Args: { _menu_item_id: string; _options: Json }
        Returns: {
          ingredient_id: string
          qty_base: number
        }[]
      }
      inv_move: {
        Args: {
          _delta: number
          _ingredient: string
          _kind: string
          _note: string
          _order_item: string
          _person: string
          _reason_code: string
          _ref_id: string
          _ref_type: string
          _unit_cost: number
        }
        Returns: number
      }
      inv_option_recipe_json: { Args: { _option_id: string }; Returns: Json }
      inv_parse_lines: {
        Args: { _allow_replace: boolean; _lines: Json; _venue: string }
        Returns: {
          ingredient_id: string
          quantity: number
          quantity_base: number
          replaces_ingredient_id: string
          sort_order: number
          unit: string
          waste_pct: number
        }[]
      }
      inv_receipt_json: { Args: { _receipt_id: string }; Returns: Json }
      inv_recipe_cost_minor: {
        Args: { _menu_item_id: string }
        Returns: number
      }
      inv_recipe_json: { Args: { _menu_item_id: string }; Returns: Json }
      inv_recompute_food_cost: {
        Args: { _menu_item_id: string }
        Returns: number
      }
      inv_recompute_for_ingredients: {
        Args: { _ingredients: string[] }
        Returns: number
      }
      inv_reopen_dishes: {
        Args: { _all?: boolean; _ingredients: string[]; _venue?: string }
        Returns: number
      }
      inv_restore_line: {
        Args: { _order_item_id: string; _quantity: number }
        Returns: number
      }
      inv_round_minor: { Args: { _minor: number }; Returns: number }
      inv_settings_of: {
        Args: { _venue: string }
        Returns: {
          cost_basis: string
          sold_out_on_ingredient: boolean
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "inventory_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      inv_to_base: {
        Args: { _ingredient_unit: string; _quantity: number; _unit: string }
        Returns: number
      }
      inv_unit_base: { Args: { _unit: string }; Returns: string }
      inv_unit_factor: { Args: { _unit: string }; Returns: number }
      inv_with_waste: {
        Args: { _quantity_base: number; _waste_pct: number }
        Returns: number
      }
      is_owner_or_scheduler: { Args: never; Returns: boolean }
      is_staff_member: { Args: never; Returns: boolean }
      is_super_admin: { Args: never; Returns: boolean }
      is_trusted_caller: { Args: never; Returns: boolean }
      item_prep_estimate: {
        Args: { _item_id: string }
        Returns: {
          minutes: number
          source: string
        }[]
      }
      item_trends: {
        Args: { _prior_days?: number; _recent_days?: number }
        Returns: {
          cost_estimated: boolean
          days0: number
          days1: number
          e0: number
          e1: number
          is_available: boolean
          item_id: string
          k0: number
          k1: number
          name: string
          price: number
          unit_cm: number
          units1: number
        }[]
      }
      kds_all_day: {
        Args: { _station?: string }
        Returns: {
          menu_item_id: string
          name: string
          oldest_at: string
          open_ids: string[]
          pending_ids: string[]
          qty_pending: number
          qty_preparing: number
          qty_ready: number
          station: string
        }[]
      }
      kitchen_load: {
        Args: never
        Returns: {
          backlog_minutes: number
          load_factor: number
          open_items: number
          station: string
        }[]
      }
      legal_retention_days: { Args: never; Returns: number }
      legal_retention_sweep: { Args: { _now?: string }; Returns: Json }
      looked_at_not_ordered: {
        Args: { _days?: number; _limit?: number }
        Returns: {
          adds: number
          item_id: string
          name: string
          order_rate: number
          orders: number
          views: number
        }[]
      }
      management_insights: {
        Args: { _days?: number; _min_km?: number }
        Returns: {
          action: string
          confidence: string
          est_km_per_week: number
          evidence: number
          evidence_label: string
          headline: string
          item_id: string
          kind: string
          link: string
          related_item_id: string
          why: string
        }[]
      }
      mark_session_seen: { Args: { _session_id: string }; Returns: undefined }
      maybe_enable_sampling: { Args: never; Returns: Json }
      maybe_refresh_menu_intelligence: {
        Args: { _max_age_minutes?: number }
        Returns: Json
      }
      menu_deleted_asked: { Args: never; Returns: boolean }
      menu_engineering: {
        Args: { _days?: number }
        Returns: {
          availability_basis: string
          available_days: number
          category_name: string
          class_avg_cm: number
          class_items: number
          class_lines: number
          class_units: number
          class_units_per_week: number
          cost_estimated: boolean
          is_available: boolean
          item_id: string
          lines: number
          menu_class: string
          menu_mix: number
          mix_high: number
          mix_low: number
          name: string
          popularity: string
          popularity_threshold: number
          price: number
          profitability: string
          quadrant: string
          revenue: number
          trading_days: number
          unit_cm: number
          unit_cost: number
          units: number
          units_per_week: number
        }[]
      }
      menu_item_daypart_ok: {
        Args: { _at?: string; _menu_item_id: string }
        Returns: boolean
      }
      menu_item_next_start: {
        Args: { _at?: string; _menu_item_id: string }
        Returns: string
      }
      menu_item_orderable: {
        Args: {
          _at?: string
          _item: Database["public"]["Tables"]["menu_items"]["Row"]
        }
        Returns: boolean
      }
      menu_item_performance: {
        Args: { _days?: number }
        Returns: {
          abandon_rate: number
          add_rate: number
          adds: number
          category_name: string
          created_at: string
          is_available: boolean
          item_id: string
          margin_score: number
          name: string
          order_rate: number
          orders: number
          price: number
          removes: number
          revenue: number
          subcategory_name: string
          units: number
          views: number
        }[]
      }
      menu_item_sale_price: {
        Args: {
          _at?: string
          _item: Database["public"]["Tables"]["menu_items"]["Row"]
        }
        Returns: number
      }
      menu_item_service_end: {
        Args: { _at?: string; _menu_item_id: string }
        Returns: string
      }
      menu_item_unit_price: {
        Args: {
          _at?: string
          _item: Database["public"]["Tables"]["menu_items"]["Row"]
        }
        Returns: number
      }
      menu_pairings: {
        Args: { _limit?: number }
        Returns: {
          already_curated: boolean
          confidence: number
          item_a: string
          item_b: string
          lift: number
          name_a: string
          name_b: string
          pair_orders: number
        }[]
      }
      menu_time_admin_venue: { Args: never; Returns: string }
      menu_time_audit: {
        Args: {
          _action: string
          _after: Json
          _before: Json
          _correlation_id?: string
          _entity_id: string
          _entity_type: string
          _venue: string
        }
        Returns: undefined
      }
      menu_time_close_if_empty: {
        Args: { _idempotency_key?: string; _menu_item_id: string }
        Returns: boolean
      }
      menu_time_daily_menu_json: {
        Args: { _daily_menu_id: string; _staff: boolean }
        Returns: Json
      }
      menu_time_daypart_json: { Args: { _daypart_id: string }; Returns: Json }
      menu_time_dish_for_staff: {
        Args: { _admin: boolean; _menu_item_id: string }
        Returns: {
          allergens: string[]
          available_before_delete: boolean | null
          available_from: string | null
          available_to: string | null
          course: number | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          description_ar: string | null
          description_bs: string | null
          dietary_tags: string[]
          featured_note: string | null
          featured_note_ar: string | null
          featured_note_bs: string | null
          featured_rank: number | null
          food_cost: number | null
          food_cost_source: string
          id: string
          image_url: string | null
          is_available: boolean
          margin_score: number
          meal_role: Database["public"]["Enums"]["meal_role"] | null
          merchandising_tags: string[]
          name: string
          name_ar: string | null
          name_bs: string | null
          new_until: string | null
          portion_note: string | null
          prep_minutes: number | null
          price: number
          sale_ends_at: string | null
          sale_kind: string | null
          sale_label: string | null
          sale_starts_at: string | null
          sale_value: number | null
          sort_order: number
          station: string
          subcategory_id: string
          tax_label: string | null
          tax_rate_bp: number | null
          unavailable_until: string | null
          updated_at: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      menu_time_emit: {
        Args: {
          _aggregate_id: string
          _aggregate_type: string
          _idempotency_key?: string
          _payload: Json
          _type: string
          _venue: string
        }
        Returns: undefined
      }
      menu_time_emit_flips: {
        Args: {
          _before: Json
          _idempotency_key: string
          _reason: string
          _venue: string
        }
        Returns: undefined
      }
      menu_time_item_state: {
        Args: {
          _item: Database["public"]["Tables"]["menu_items"]["Row"]
          _staff?: boolean
        }
        Returns: Json
      }
      menu_time_now: { Args: never; Returns: string }
      menu_time_orderable_map: { Args: { _ids: string[] }; Returns: Json }
      menu_time_reopen_if_stocked: {
        Args: { _idempotency_key?: string; _menu_item_id: string }
        Returns: boolean
      }
      menu_time_set_available: {
        Args: { _available: boolean; _menu_item_id: string }
        Returns: boolean
      }
      menu_time_signal: { Args: { _venue: string }; Returns: undefined }
      menu_time_stock_band: {
        Args: { _low_threshold: number; _remaining: number }
        Returns: number
      }
      menu_time_stock_json: { Args: { _menu_item_id: string }; Returns: Json }
      menu_unit_margins: {
        Args: never
        Returns: {
          cost_estimated: boolean
          item_id: string
          price: number
          unit_cm: number
          unit_cost: number
        }[]
      }
      menu_venue: { Args: never; Returns: string }
      merge_checks: {
        Args: {
          _from_check: string
          _idempotency_key: string
          _to_check: string
        }
        Returns: Json
      }
      monri_apply_callback: {
        Args: {
          _amount_minor: number
          _currency: string
          _event_hash: string
          _monri_order_number: string
          _monri_payment_id: string
          _normalized_status: string
          _raw: Json
        }
        Returns: Json
      }
      monri_record_attempt_response: {
        Args: {
          _monri_payment_id: string
          _ok: boolean
          _payload: Json
          _payment_transaction_id: string
        }
        Returns: undefined
      }
      monri_register_attempt: {
        Args: {
          _currency?: string
          _order_id: string
          _session_id: string
          _session_token: string
          _transaction_type?: string
        }
        Returns: Json
      }
      move_cash: {
        Args: {
          _amount_minor: number
          _idempotency_key: string
          _kind: string
          _reason: string
          _shift_id: string
        }
        Returns: Json
      }
      next_order_code: { Args: { _venue?: string }; Returns: string }
      offline_alert: {
        Args: {
          _action: string
          _alert_id: string
          _idempotency_key: string
          _kind: string
        }
        Returns: Json
      }
      offline_bump_items: {
        Args: {
          _idempotency_key: string
          _item_ids: string[]
          _status: Database["public"]["Enums"]["order_item_status"]
        }
        Returns: Json
      }
      offline_order_rank: {
        Args: { _s: Database["public"]["Enums"]["order_status"] }
        Returns: number
      }
      offline_set_order_status: {
        Args: {
          _idempotency_key: string
          _order_id: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: Json
      }
      on_daily_menu: {
        Args: { _at?: string; _menu_item_id: string }
        Returns: boolean
      }
      onboarding_admin_venue: { Args: never; Returns: string }
      onboarding_norm: { Args: { _s: string }; Returns: string }
      onboarding_state_row: {
        Args: { _venue: string }
        Returns: {
          live_at: string | null
          marks: Json
          test_cleared_at: string | null
          test_seen_at: string | null
          test_started_at: string | null
          test_table_id: string | null
          updated_at: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "onboarding_state"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      onboarding_test_order: { Args: { _venue: string }; Returns: Json }
      online_card_payments_enabled: { Args: never; Returns: boolean }
      open_shift: {
        Args: {
          _idempotency_key?: string
          _opening_float_minor?: number
          _register_name?: string
        }
        Returns: Json
      }
      order_hold_reason: {
        Args: { _item_count: number; _items_total: number; _session_id: string }
        Returns: string
      }
      order_item_status_rank: {
        Args: { _s: Database["public"]["Enums"]["order_item_status"] }
        Returns: number
      }
      order_open_since: {
        Args: { _created_at: string; _order_id: string }
        Returns: string
      }
      order_revert_allowed: {
        Args: {
          _from: Database["public"]["Enums"]["order_status"]
          _to: Database["public"]["Enums"]["order_status"]
        }
        Returns: boolean
      }
      order_status_rank: {
        Args: { _s: Database["public"]["Enums"]["order_status"] }
        Returns: number
      }
      order_transition_allowed: {
        Args: {
          _from: Database["public"]["Enums"]["order_status"]
          _to: Database["public"]["Enums"]["order_status"]
        }
        Returns: boolean
      }
      orders_needing_attention: {
        Args: { _hours?: number }
        Returns: {
          hours_open: number
          id: string
          order_code: string
          payment_status: string
          problem: string
          status: Database["public"]["Enums"]["order_status"]
          table_number: number
          total: number
        }[]
      }
      owner_overview: { Args: { _day?: string }; Returns: Json }
      pair_strength: { Args: { _eb05: number }; Returns: number }
      payment_status_rank: { Args: { _status: string }; Returns: number }
      pickup_admin_venue: { Args: never; Returns: string }
      pickup_guest_view: { Args: { _pickup_id: string }; Returns: Json }
      pickup_lines: { Args: { _order_id: string }; Returns: Json }
      pickup_release_due: { Args: { _venue: string }; Returns: number }
      pickup_settings_of: {
        Args: { _venue: string }
        Returns: {
          lead_minutes: number
          max_days_ahead: number
          max_items_per_slot: number | null
          max_orders_per_slot: number | null
          paused_until: string | null
          prep_minutes: number
          require_phone: boolean
          slot_minutes: number
          table_id: string | null
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "pickup_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pickup_signal: { Args: { _pickup_id: string }; Returns: undefined }
      pickup_slot_grid: {
        Args: { _now: string; _venue: string }
        Returns: {
          is_full: boolean
          items: number
          open: boolean
          orders: number
          slot_end: string
          slot_start: string
        }[]
      }
      pickup_slot_grid_day: {
        Args: { _day: string; _now: string; _venue: string }
        Returns: {
          is_full: boolean
          items: number
          open: boolean
          orders: number
          slot_end: string
          slot_start: string
        }[]
      }
      pickup_staff_order: {
        Args: { _pickup_id: string }
        Returns: {
          asap: boolean
          check_id: string
          client_order_id: string
          collected_at: string | null
          collected_by: string | null
          created_at: string
          fire_at: string
          guest_name: string | null
          guest_phone: string | null
          id: string
          item_count: number
          order_id: string
          pickup_at: string
          ready_at: string | null
          slot_end: string
          slot_start: string
          status_token: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "pickup_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pickup_staff_venue: { Args: never; Returns: string }
      pickup_staff_view: { Args: { _pickup_id: string }; Returns: Json }
      pickup_status_of: {
        Args: {
          _collected_at: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: string
      }
      pickup_table: { Args: { _venue: string }; Returns: string }
      pickup_tz: { Args: never; Returns: string }
      popular_items_for_daypart: {
        Args: { _daypart: string; _days?: number; _limit?: number }
        Returns: {
          menu_item_id: string
          qty: number
          relative: number
          share: number
        }[]
      }
      prep_confidence_threshold: { Args: never; Returns: number }
      prep_history: { Args: { _day?: string }; Returns: Json }
      price_line_modifiers: {
        Args: {
          _item: Database["public"]["Tables"]["menu_items"]["Row"]
          _modifiers: Json
        }
        Returns: Json
      }
      price_order_lines: {
        Args: { _at?: string; _items: Json }
        Returns: {
          components: Json
          line_no: number
          menu_item_id: string
          modifiers: Json
          notes: string
          quantity: number
          regular_unit_price: number
          unit_price: number
        }[]
      }
      print_ack_timeout: {
        Args: { _type: string; _venue: string }
        Returns: number
      }
      print_checkin: {
        Args: {
          _mac?: string
          _protocol?: string
          _status?: string
          _token: string
        }
        Returns: Json
      }
      print_claim: {
        Args: { _ticket_id?: string; _token: string }
        Returns: Json
      }
      print_failure_handle: {
        Args: { _failure_id: string; _idempotency_key: string }
        Returns: Json
      }
      print_handle_failure: { Args: { _ticket_id: string }; Returns: string }
      print_next_ticket: {
        Args: { _only_ticket?: string; _printer_id: string }
        Returns: string
      }
      print_payload_int: {
        Args: { _key: string; _payload: Json }
        Returns: number
      }
      print_printer_back: { Args: { _printer_id: string }; Returns: number }
      print_printer_online: {
        Args: { p: Database["public"]["Tables"]["printers"]["Row"] }
        Returns: boolean
      }
      print_report: {
        Args: {
          _error?: string
          _ok: boolean
          _ticket_id: string
          _token: string
        }
        Returns: string
      }
      print_reprint: {
        Args: { _idempotency_key: string; _ticket_id: string }
        Returns: Json
      }
      print_save_station: {
        Args: { _idempotency_key: string; _settings: Json; _station: string }
        Returns: Json
      }
      print_state: { Args: never; Returns: Json }
      print_station_cfg: {
        Args: { _station: string; _venue: string }
        Returns: {
          ack_timeout_seconds: number
          batch_window_seconds: number
          fallback_printer_id: string | null
          max_retries: number
          station: string
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "print_station_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      print_sweep: { Args: { _venue?: string }; Returns: Json }
      print_sweep_venue: { Args: { _venue: string }; Returns: Json }
      printer_health: {
        Args: never
        Returns: {
          enabled: boolean
          id: string
          last_error: string
          last_seen_at: string
          last_status: string
          name: string
          online: boolean
          protocol: string
          station: string
          waiting: number
        }[]
      }
      printer_ticket_types: { Args: { _station: string }; Returns: string[] }
      prune_analytics_events: { Args: { _days?: number }; Returns: number }
      prune_recommendation_decisions: {
        Args: { _days?: number }
        Returns: number
      }
      public_get_daily_menu: {
        Args: { _day?: string; _venue?: string }
        Returns: Json
      }
      rank_recommendations: {
        Args: {
          _cart_item_ids?: string[]
          _cart_quantities?: number[]
          _exclude_allergens?: string[]
          _language?: string
          _limit?: number
          _placement?: string
          _session_id?: string
        }
        Returns: {
          dietary_tags: string[]
          id: string
          image_url: string
          name: string
          name_ar: string
          name_bs: string
          price: number
          reason: string
          recommendation_type: string
          source_item_id: string
          suggested_quantity: number
        }[]
      }
      rebuild_reco_learning: { Args: { _days?: number }; Returns: Json }
      reclassify_meal_roles: { Args: never; Returns: Json }
      reco_decayed: {
        Args: { _at: string; _w: number; _w_at: string }
        Returns: number
      }
      reco_funnel: {
        Args: { _days?: number }
        Returns: {
          decisions: number
          km_per_1000_seen: number
          paid: number
          paid_km: number
          placement: string
          seen: number
          tapped: number
          week_start: string
          with_suggestion: number
        }[]
      }
      reco_holdout_comparison: { Args: { _days?: number }; Returns: Json }
      reco_keep_measuring: { Args: never; Returns: Json }
      reco_kind: {
        Args: {
          _name: string
          _role: Database["public"]["Enums"]["meal_role"]
          _section: string
          _station?: string
        }
        Returns: string
      }
      reco_kind_family: { Args: { _kind: string }; Returns: string }
      reco_kind_group: { Args: { _kind: string }; Returns: string }
      reco_learn_visit: { Args: { _visit: string }; Returns: number }
      reco_learned_pairs: {
        Args: { _at?: string; _context: string[] }
        Returns: {
          attach: number
          item_id: string
          level: string
          lift: number
          source_item_id: string
          strength: number
          tables: number
        }[]
      }
      reco_learner_for: { Args: { _venue: string }; Returns: string }
      reco_learning_keys: {
        Args: { _items: string[] }
        Returns: {
          ctx_key: string
          ctx_level: string
          item_id: string
        }[]
      }
      reco_now: { Args: never; Returns: string }
      reco_policy_version: { Args: never; Returns: string }
      reco_policy_version_for: { Args: { _venue: string }; Returns: string }
      reco_posterior_v4: {
        Args: {
          _daypart: string
          _item_id: string
          _lang: string
          _placement: string
          _seed: string
          _source_item_id: string
        }
        Returns: {
          alpha: number
          beta: number
          mean: number
          sd: number
          z: number
        }[]
      }
      reco_profit_check: { Args: { _days?: number }; Returns: Json }
      reco_rank_scored: {
        Args: {
          _cart_item_ids?: string[]
          _cart_quantities?: number[]
          _exclude_allergens?: string[]
          _language?: string
          _limit?: number
          _placement?: string
          _session_id?: string
        }
        Returns: {
          curated_score: number
          dietary_tags: string[]
          evidence: number
          explore: number
          explore_room: number
          grp: string
          id: string
          image_url: string
          kind: string
          learned_score: number
          name: string
          name_ar: string
          name_bs: string
          observed_score: number
          ord: number
          p_accept: number
          price: number
          reason: string
          recommendation_type: string
          score: number
          source_item_id: string
          suggested_quantity: number
        }[]
      }
      reco_rank_scored_v3: {
        Args: {
          _cart_item_ids?: string[]
          _cart_quantities?: number[]
          _exclude_allergens?: string[]
          _language?: string
          _limit?: number
          _placement?: string
          _session_id?: string
        }
        Returns: {
          curated_score: number
          dietary_tags: string[]
          evidence: number
          explore: number
          explore_room: number
          grp: string
          id: string
          image_url: string
          kind: string
          learned_score: number
          name: string
          name_ar: string
          name_bs: string
          observed_score: number
          ord: number
          p_accept: number
          price: number
          reason: string
          recommendation_type: string
          score: number
          source_item_id: string
          suggested_quantity: number
        }[]
      }
      reco_rank_scored_v4: {
        Args: {
          _cart_item_ids?: string[]
          _cart_quantities?: number[]
          _exclude_allergens?: string[]
          _language?: string
          _limit?: number
          _placement?: string
          _session_id?: string
        }
        Returns: {
          base_accept: number
          cm_factor: number
          coef_cur: number
          coef_val: number
          curated_score: number
          dietary_tags: string[]
          evidence: number
          explore: number
          explore_room: number
          grp: string
          id: string
          image_url: string
          kind: string
          learned_score: number
          name: string
          name_ar: string
          name_bs: string
          observed_score: number
          ord: number
          p_accept: number
          p_k: number
          p_mean: number
          p_sd: number
          price: number
          reason: string
          recommendation_type: string
          score: number
          score_fixed: number
          source_item_id: string
          suggested_quantity: number
        }[]
      }
      reco_role_fits: {
        Args: {
          _at?: string
          _candidate_role: Database["public"]["Enums"]["meal_role"]
          _cart: string[]
          _is_curated: boolean
          _no_alcohol?: boolean
          _placement: string
          _rtype: string
          _session_id: string
        }
        Returns: boolean
      }
      reco_vetoed: {
        Args: {
          _at: string
          _curated: boolean
          _kind: string
          _placement?: string
          _role: Database["public"]["Enums"]["meal_role"]
        }
        Returns: boolean
      }
      recommendation_engine_health: { Args: never; Returns: Json }
      record_analytics_events: {
        Args: { _events: Json; _visit_id: string }
        Returns: number
      }
      record_order_refund: {
        Args: {
          _amount: number
          _mark_completed?: boolean
          _method: string
          _order_id: string
          _provider_reference?: string
          _reason: string
        }
        Returns: Json
      }
      record_payment: {
        Args: {
          _allocations?: Json
          _amount_minor: number
          _check_id: string
          _external_ref?: string
          _fiscal_receipt_number?: string
          _idempotency_key?: string
          _method: string
          _tip_minor?: number
        }
        Returns: Json
      }
      record_refund: {
        Args: {
          _allocations: Json
          _amount_minor: number
          _idempotency_key: string
          _payment_id: string
          _reason: string
        }
        Returns: Json
      }
      record_table_payment: {
        Args: { _method: string; _note?: string; _order_id: string }
        Returns: Json
      }
      refresh_guest_profiles: { Args: never; Returns: number }
      refresh_menu_affinity: {
        Args: { _days?: number; _min_pair_orders?: number }
        Returns: number
      }
      refresh_menu_intelligence: { Args: never; Returns: Json }
      refresh_prep_stats: { Args: { _days?: number }; Returns: number }
      refresh_session_affinity: {
        Args: { _days?: number; _min_pair_sessions?: number }
        Returns: number
      }
      refresh_suggestion_context_stats: {
        Args: { _days?: number }
        Returns: number
      }
      refresh_suggestion_priors: { Args: never; Returns: number }
      refresh_suggestion_stats: { Args: { _days?: number }; Returns: number }
      release_order_to_kitchen: {
        Args: { _order_id: string }
        Returns: boolean
      }
      repeat_blocked: {
        Args: { _item_id: string; _session_id: string }
        Returns: boolean
      }
      report_ticket_print: {
        Args: {
          _error?: string
          _ok: boolean
          _order_id: string
          _ticket_type?: string
          _verified?: boolean
        }
        Returns: undefined
      }
      reports_accountant: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      reports_channels: { Args: { _from: string; _to: string }; Returns: Json }
      reports_check_range: {
        Args: { _from: string; _max?: number; _to: string }
        Returns: undefined
      }
      reports_delivery: { Args: { _from: string; _to: string }; Returns: Json }
      reports_exceptions: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      reports_heat: { Args: { _weeks?: number }; Returns: Json }
      reports_log_export: {
        Args: {
          _format: string
          _from: string
          _idempotency_key?: string
          _kind: string
          _to: string
        }
        Returns: Json
      }
      reports_minor: { Args: { _amount: number }; Returns: number }
      reports_person: {
        Args: { _user: string; _venue: string }
        Returns: string
      }
      reports_sales: { Args: { _from: string; _to: string }; Returns: Json }
      reports_tables: { Args: { _from: string; _to: string }; Returns: Json }
      reports_tips: { Args: { _from: string; _to: string }; Returns: Json }
      reports_venue: { Args: never; Returns: string }
      requeue_stale_ticket_prints: {
        Args: { _older_than_seconds?: number }
        Returns: number
      }
      requeue_ticket_print: {
        Args: { _order_id: string; _ticket_type?: string }
        Returns: Json
      }
      reservation_alerts_subscribe: {
        Args: { _endpoint: string; _keys: Json; _venue: string }
        Returns: Json
      }
      reservation_messages_url: { Args: never; Returns: string }
      reservation_phone: { Args: { _raw: string }; Returns: string }
      reservations_sweep: { Args: never; Returns: Json }
      resolve_table_for_token: {
        Args: { _table_number: number; _token: string }
        Returns: {
          created_at: string
          id: string
          is_takeaway: boolean
          plan_h: number | null
          plan_shape: string | null
          plan_w: number | null
          plan_x: number | null
          plan_y: number | null
          qr_token: string
          seats: number | null
          section_id: string | null
          status: Database["public"]["Enums"]["table_status"]
          table_number: number
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tables"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      returning_guest_stats: { Args: { _days?: number }; Returns: Json }
      role_is_drink: {
        Args: { _role: Database["public"]["Enums"]["meal_role"] }
        Returns: boolean
      }
      role_repeat_minutes: {
        Args: { _role: Database["public"]["Enums"]["meal_role"] }
        Returns: number
      }
      rotate_table_qr_token: { Args: { _table_id: string }; Returns: string }
      rotate_venue_qr_token: { Args: never; Returns: string }
      run_daily_maintenance: { Args: never; Returns: Json }
      run_scheduled_courses: { Args: never; Returns: number }
      run_scheduled_crm: { Args: never; Returns: Json }
      run_scheduled_external_release: { Args: never; Returns: number }
      run_scheduled_learning_refresh: { Args: never; Returns: Json }
      run_scheduled_legal_retention: { Args: never; Returns: Json }
      run_scheduled_maintenance: { Args: never; Returns: Json }
      run_scheduled_pickup_release: { Args: never; Returns: number }
      run_scheduled_print: { Args: never; Returns: Json }
      run_scheduled_reco_measuring: { Args: never; Returns: Json }
      run_scheduled_reservation_sweep: { Args: never; Returns: Json }
      run_scheduled_table_close: { Args: never; Returns: Json }
      run_scheduled_waitlist_purge: { Args: never; Returns: number }
      sales_analytics: { Args: { _from?: string; _to?: string }; Returns: Json }
      sales_change_terms: {
        Args: {
          _cmp_covered: number
          _cmp_covers: number
          _cmp_net: number
          _cmp_units: number
          _cmp_visits: number
          _covered: number
          _covers: number
          _net: number
          _scale: number
          _units: number
          _use_covers: boolean
          _visits: number
        }
        Returns: Json
      }
      sales_components: {
        Args: { _from: string; _to: string }
        Returns: {
          covered_visits: number
          covers: number
          daypart: string
          net: number
          units: number
          visits: number
        }[]
      }
      sales_decomposition: {
        Args: {
          _cmp_from?: string
          _cmp_to?: string
          _from?: string
          _to?: string
        }
        Returns: Json
      }
      sample_acceptance:
        | {
            Args: { _accepted: number; _seed: string; _shown: number }
            Returns: number
          }
        | {
            Args: {
              _accepted: number
              _alpha0: number
              _beta0: number
              _seed: string
              _shown: number
            }
            Returns: number
          }
      session_context: {
        Args: { _session_id: string }
        Returns: {
          avg_line_price: number
          covers: number
          has_served_main: boolean
          line_count: number
          minutes_since_served: number
          ordered_item_ids: string[]
          running_total: number
          served_item_ids: string[]
        }[]
      }
      session_idle_timeout: { Args: never; Returns: number }
      session_outstanding: {
        Args: { _session_id: string }
        Returns: {
          outstanding: number
          unpaid_orders: number
        }[]
      }
      set_order_fiscalization: {
        Args: {
          _error?: string
          _order_id: string
          _provider_reference?: string
          _receipt_number?: string
          _status: string
        }
        Returns: Json
      }
      set_reco_auto_holdout: { Args: { _pct: number }; Returns: Json }
      shift_close_for: {
        Args: { _day?: string; _venue?: string }
        Returns: Json
      }
      smoothed_acceptance:
        | { Args: { _accepted: number; _shown: number }; Returns: number }
        | {
            Args: {
              _accepted: number
              _alpha0: number
              _beta0: number
              _shown: number
            }
            Returns: number
          }
      sold_out_impact: {
        Args: { _days?: number }
        Returns: {
          avg_daily_revenue_when_available: number
          estimated_lost_revenue: number
          item_id: string
          last_sold_day: string
          name: string
          revenue: number
          selling_days: number
          views: number
        }[]
      }
      staff_ack_bill_request: { Args: { _request_id: string }; Returns: Json }
      staff_ack_waiter_call: { Args: { _call_id: string }; Returns: Json }
      staff_adjust_stock: {
        Args: {
          _delta: number
          _idempotency_key: string
          _menu_item_id: string
        }
        Returns: Json
      }
      staff_block_session: {
        Args: { _reason?: string; _session_id: string }
        Returns: Json
      }
      staff_bump_order_item: {
        Args: {
          _item_id: string
          _status: Database["public"]["Enums"]["order_item_status"]
        }
        Returns: Json
      }
      staff_bump_order_items: {
        Args: {
          _item_ids: string[]
          _status: Database["public"]["Enums"]["order_item_status"]
        }
        Returns: Json
      }
      staff_cart_view: { Args: { _check_id: string }; Returns: Json }
      staff_check_courses: { Args: { _check_id: string }; Returns: Json }
      staff_close_all_tables: { Args: never; Returns: Json }
      staff_close_session: { Args: { _session_id: string }; Returns: Json }
      staff_courses: { Args: { _with_items?: boolean }; Returns: Json }
      staff_courses_tick: { Args: never; Returns: number }
      staff_decide_reservation: {
        Args: { _decision: string; _id: string; _reply?: string }
        Returns: Json
      }
      staff_delivery_ack: {
        Args: { _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_delivery_board: { Args: never; Returns: Json }
      staff_delivery_handover: {
        Args: { _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_delivery_retry: {
        Args: { _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_external_map_item: {
        Args: {
          _channel: string
          _external_id: string
          _idempotency_key: string
          _menu_item_id: string
        }
        Returns: Json
      }
      staff_fire_course: {
        Args: {
          _check_id: string
          _course?: number
          _idempotency_key: string
          _source?: string
        }
        Returns: Json
      }
      staff_mark_session_seen: { Args: { _session_id: string }; Returns: Json }
      staff_open_check: {
        Args: { _covers?: number; _idempotency_key?: string; _table_id: string }
        Returns: Json
      }
      staff_open_tables: { Args: never; Returns: Json }
      staff_pause_pickup: {
        Args: { _idempotency_key: string; _minutes: number }
        Returns: Json
      }
      staff_performance: {
        Args: { _from?: string; _to?: string }
        Returns: Json
      }
      staff_pickup_board: { Args: never; Returns: Json }
      staff_pickup_cancel: {
        Args: { _idempotency_key: string; _pickup_id: string; _reason: string }
        Returns: Json
      }
      staff_pickup_collect: {
        Args: { _idempotency_key: string; _pickup_id: string }
        Returns: Json
      }
      staff_pickup_ready: {
        Args: { _idempotency_key: string; _pickup_id: string }
        Returns: Json
      }
      staff_place_order: {
        Args: {
          _check_id: string
          _guest_label?: string
          _idempotency_key: string
          _items: Json
        }
        Returns: Json
      }
      staff_place_order_courses: {
        Args: {
          _check_id: string
          _guest_label?: string
          _idempotency_key: string
          _items: Json
        }
        Returns: Json
      }
      staff_push_claim: {
        Args: { _id: string; _source: string }
        Returns: boolean
      }
      staff_push_endpoint_ok: { Args: { _endpoint: string }; Returns: boolean }
      staff_push_shift: { Args: { _venue: string }; Returns: Json }
      staff_push_subscribe: {
        Args: { _endpoint: string; _keys: Json; _venue: string }
        Returns: Json
      }
      staff_push_url: { Args: never; Returns: string }
      staff_quick_keys: { Args: { _limit?: number }; Returns: Json }
      staff_release_held_order: { Args: { _order_id: string }; Returns: Json }
      staff_resolve_bill_request: {
        Args: { _close_session?: boolean; _request_id: string }
        Returns: Json
      }
      staff_resolve_waiter_call: { Args: { _call_id: string }; Returns: Json }
      staff_revert_order_status: {
        Args: {
          _order_id: string
          _reason?: string
          _to: Database["public"]["Enums"]["order_status"]
        }
        Returns: Json
      }
      staff_set_covers: {
        Args: { _covers: number; _session_id: string }
        Returns: Json
      }
      staff_set_item_availability: {
        Args: {
          _idempotency_key: string
          _menu_item_id: string
          _until: string
        }
        Returns: Json
      }
      staff_take_table: { Args: { _session_id: string }; Returns: Json }
      staff_update_order_status: {
        Args: {
          _order_id: string
          _status: Database["public"]["Enums"]["order_status"]
        }
        Returns: Json
      }
      staff_waitlist_add: {
        Args: {
          _idempotency_key: string
          _name: string
          _note: string
          _party_size: number
          _quote_minutes: number
        }
        Returns: Json
      }
      staff_waitlist_board: { Args: never; Returns: Json }
      staff_waitlist_call: {
        Args: { _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_waitlist_move: {
        Args: { _direction: string; _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_waitlist_no_show: {
        Args: { _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_waitlist_quote: {
        Args: { _id: string; _idempotency_key: string; _minutes: number }
        Returns: Json
      }
      staff_waitlist_remove: {
        Args: { _id: string; _idempotency_key: string }
        Returns: Json
      }
      staff_waitlist_seat: {
        Args: { _id: string; _idempotency_key: string; _table_number: number }
        Returns: Json
      }
      start_experiment: {
        Args: { _holdout_pct?: number; _name: string; _policy_version: string }
        Returns: Json
      }
      station_timings: { Args: { _days?: number }; Returns: Json }
      stock_daily_reset: { Args: never; Returns: Json }
      stock_restore: {
        Args: { _order_item_id: string; _quantity: number }
        Returns: Json
      }
      stop_experiment: { Args: { _notes?: string }; Returns: Json }
      suggestion_evidence: {
        Args: { _recommended_item_id: string; _source_item_id: string }
        Returns: Json
      }
      suggestion_impact: { Args: { _days?: number }; Returns: Json }
      suggestion_impact_by_placement: {
        Args: { _days?: number }
        Returns: {
          acceptance_pct: number
          accepted: number
          attributed_revenue: number
          placement: string
          revenue_per_impression: number
          shown: number
        }[]
      }
      suggestion_performance: {
        Args: { _limit?: number }
        Returns: {
          acceptance_rate: number
          accepted: number
          attributed_revenue: number
          dismissed: number
          placement: string
          recommended_item_id: string
          recommended_name: string
          revenue_per_impression: number
          shown: number
          smoothed_rate: number
          source_item_id: string
          source_name: string
          status: string
        }[]
      }
      suggestion_prior: {
        Args: { _item_id: string; _placement: string }
        Returns: {
          alpha0: number
          beta0: number
          item_shown: number
        }[]
      }
      till_check_totals: {
        Args: { _check_id: string }
        Returns: {
          adjustments_minor: number
          due_minor: number
          gross_minor: number
          paid_minor: number
        }
      }
      till_currency: { Args: { _venue: string }; Returns: string }
      till_enter_check: {
        Args: { _check_id: string; _permission: string }
        Returns: {
          assigned_waiter_id: string | null
          auto_admitted_at: string | null
          blocked_at: string | null
          closed_at: string | null
          covers: number | null
          crm_guest_id: string | null
          first_order_at: string | null
          guest_name: string | null
          host_client_id: string | null
          id: string
          is_active: boolean
          last_heartbeat_at: string
          last_served_at: string | null
          opened_at: string
          opened_via: string
          staff_seen_at: string | null
          table_id: string
          token: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "table_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      till_lines: {
        Args: { _check_id: string }
        Returns: {
          allocated_qty: number
          eligible: boolean
          menu_item_id: string
          net_minor: number
          net_qty: number
          order_id: string
          order_item_id: string
          quantity: number
          tax_rate_bp: number
          unit_minor: number
          voided: number
        }[]
      }
      till_open_checks: { Args: never; Returns: Json }
      till_open_shift: {
        Args: { _register?: string; _venue: string }
        Returns: string
      }
      till_payment_view: { Args: { _payment_id: string }; Returns: Json }
      till_require_reason: { Args: { _reason: string }; Returns: string }
      till_sync_orders: {
        Args: { _check_id: string; _method?: string; _payment_id?: string }
        Returns: number
      }
      till_totals: {
        Args: { _from: string; _shift_id?: string; _to: string; _venue: string }
        Returns: Json
      }
      to_minor: { Args: { _amount: number }; Returns: number }
      touch_session: { Args: { _id: string; _token: string }; Returns: boolean }
      transfer_lines: {
        Args: {
          _from_check: string
          _idempotency_key: string
          _order_item_ids: string[]
          _to_check: string
        }
        Returns: Json
      }
      two_proportion_interval: {
        Args: { _n_a: number; _n_b: number; _x_a: number; _x_b: number }
        Returns: Json
      }
      use_venue: { Args: { _venue: string }; Returns: string }
      venue_menu_item_ids: { Args: { _venue: string }; Returns: string[] }
      verify_waiter_pin: {
        Args: { _pin: string; _waiter_id: string }
        Returns: boolean
      }
      void_adjustment: {
        Args: {
          _adjustment_id: string
          _idempotency_key: string
          _reason: string
        }
        Returns: Json
      }
      void_order_line: {
        Args: {
          _idempotency_key: string
          _order_item_id: string
          _quantity: number
          _reason: string
        }
        Returns: Json
      }
      void_payment: {
        Args: { _idempotency_key: string; _payment_id: string; _reason: string }
        Returns: Json
      }
      waitlist_admin_venue: { Args: never; Returns: string }
      waitlist_ahead: {
        Args: { _e: Database["public"]["Tables"]["waitlist_entries"]["Row"] }
        Returns: number
      }
      waitlist_by_token: {
        Args: { _token: string }
        Returns: {
          called_at: string | null
          client_id: string | null
          device_hash: string | null
          ended_at: string | null
          id: string
          joined_at: string
          name: string
          note: string | null
          party_size: number
          quote_source: string
          quoted_at: string | null
          quoted_minutes: number | null
          sort_key: number
          source: string
          status: string
          table_number: number | null
          token_hash: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "waitlist_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      waitlist_clean_name: { Args: { _name: string }; Returns: string }
      waitlist_estimate: {
        Args: { _ahead: number; _pace: Json }
        Returns: number
      }
      waitlist_guest_view: { Args: { _id: string }; Returns: Json }
      waitlist_hash: { Args: { _text: string }; Returns: string }
      waitlist_is_open: {
        Args: {
          _now: string
          _set: Database["public"]["Tables"]["waitlist_settings"]["Row"]
        }
        Returns: boolean
      }
      waitlist_pace: {
        Args: {
          _now: string
          _set: Database["public"]["Tables"]["waitlist_settings"]["Row"]
          _venue: string
        }
        Returns: Json
      }
      waitlist_purge: { Args: never; Returns: number }
      waitlist_settings_of: {
        Args: { _venue: string }
        Returns: {
          call_timeout_minutes: number
          max_party_size: number
          minutes_per_party: number
          only_when_open: boolean
          paused: boolean
          queue_cap: number
          updated_at: string
          updated_by: string | null
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "waitlist_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      waitlist_signal: { Args: { _venue: string }; Returns: undefined }
      waitlist_staff_entry: {
        Args: { _from: string[]; _id: string; _venue: string }
        Returns: {
          called_at: string | null
          client_id: string | null
          device_hash: string | null
          ended_at: string | null
          id: string
          joined_at: string
          name: string
          note: string | null
          party_size: number
          quote_source: string
          quoted_at: string | null
          quoted_minutes: number | null
          sort_key: number
          source: string
          status: string
          table_number: number | null
          token_hash: string
          venue_id: string
        }
        SetofOptions: {
          from: "*"
          to: "waitlist_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      waitlist_staff_row: {
        Args: {
          _ahead: number
          _e: Database["public"]["Tables"]["waitlist_entries"]["Row"]
          _now: string
          _pace: Json
          _set: Database["public"]["Tables"]["waitlist_settings"]["Row"]
        }
        Returns: Json
      }
      waitlist_staff_venue: { Args: never; Returns: string }
      waitlist_staff_venue_on: { Args: never; Returns: string }
      waitlist_told_minutes: {
        Args: {
          _ahead: number
          _e: Database["public"]["Tables"]["waitlist_entries"]["Row"]
          _now: string
          _pace: Json
        }
        Returns: number
      }
      welch_interval: {
        Args: {
          _mean_a: number
          _mean_b: number
          _n_a: number
          _n_b: number
          _var_a: number
          _var_b: number
        }
        Returns: Json
      }
      wilson_interval: {
        Args: { _n: number; _p: number; _z?: number }
        Returns: {
          high: number
          low: number
        }[]
      }
      wilson_lower: {
        Args: { _successes: number; _trials: number; _z?: number }
        Returns: number
      }
      write_audit: {
        Args: {
          _action: string
          _actor_label?: string
          _after?: Json
          _before?: Json
          _correlation_id?: string
          _entity_id: string
          _entity_type: string
          _reason?: string
        }
        Returns: string
      }
      x_report: { Args: { _shift_id: string }; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "staff"
      meal_role:
        | "starter"
        | "main"
        | "side"
        | "dessert"
        | "hot_drink"
        | "cold_drink"
        | "alcohol"
      order_item_status: "pending" | "preparing" | "ready" | "served"
      order_status:
        | "awaiting_payment"
        | "payment_failed"
        | "pending"
        | "confirmed"
        | "preparing"
        | "ready"
        | "served"
        | "cancelled"
      table_status: "available" | "occupied" | "reserved"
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
    Enums: {
      app_role: ["admin", "staff"],
      meal_role: [
        "starter",
        "main",
        "side",
        "dessert",
        "hot_drink",
        "cold_drink",
        "alcohol",
      ],
      order_item_status: ["pending", "preparing", "ready", "served"],
      order_status: [
        "awaiting_payment",
        "payment_failed",
        "pending",
        "confirmed",
        "preparing",
        "ready",
        "served",
        "cancelled",
      ],
      table_status: ["available", "occupied", "reserved"],
    },
  },
} as const

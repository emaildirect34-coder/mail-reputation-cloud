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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      agent_smtp_scans: {
        Row: {
          observed_through: string
          reported_at: string
          server_id: string
        }
        ComputedFields: never
        Insert: {
          observed_through: string
          reported_at: string
          server_id: string
        }
        Update: {
          observed_through?: string
          reported_at?: string
          server_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_smtp_scans_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: true
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: never
          summary?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: never
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      autopilot_observations: {
        Row: {
          bounced: boolean
          campaign_id: string
          complained: boolean
          deferred: boolean
          delivered: boolean
          first_seen: string
          last_seen: string
          message_id: string
          provider: string
          server_id: string
          source_ipv4: string | null
        }
        ComputedFields: never
        Insert: {
          bounced?: boolean
          campaign_id: string
          complained?: boolean
          deferred?: boolean
          delivered?: boolean
          first_seen: string
          last_seen: string
          message_id: string
          provider: string
          server_id: string
          source_ipv4?: string | null
        }
        Update: {
          bounced?: boolean
          campaign_id?: string
          complained?: boolean
          deferred?: boolean
          delivered?: boolean
          first_seen?: string
          last_seen?: string
          message_id?: string
          provider?: string
          server_id?: string
          source_ipv4?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "autopilot_observations_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autopilot_observations_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autopilot_observations_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      autopilot_states: {
        Row: {
          bounced: number
          campaign_id: string
          complained: number
          decision: string
          deferred: number
          delivered: number
          provider: string
          reason: string
          sample_size: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bounced: number
          campaign_id: string
          complained: number
          decision: string
          deferred: number
          delivered: number
          provider: string
          reason: string
          sample_size: number
          updated_at?: string
        }
        Update: {
          bounced?: number
          campaign_id?: string
          complained?: number
          decision?: string
          deferred?: number
          delivered?: number
          provider?: string
          reason?: string
          sample_size?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "autopilot_states_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      caddy_probe_state: {
        Row: {
          checked_at: string
          failed_checks: number
          incident_since: string | null
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          checked_at: string
          failed_checks: number
          incident_since?: string | null
          singleton?: boolean
        }
        Update: {
          checked_at?: string
          failed_checks?: number
          incident_since?: string | null
          singleton?: boolean
        }
        Relationships: []
      }
      campaign_claim_reservations: {
        Row: {
          id: number
          messages: number
          reserved_at: string
          server_id: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          messages: number
          reserved_at: string
          server_id: string
        }
        Update: {
          id?: never
          messages?: number
          reserved_at?: string
          server_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_claim_reservations_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_delivery_waves: {
        Row: {
          allowed_wave: number
          campaign_id: string
          next_check_at: string
          provider: string
        }
        ComputedFields: never
        Insert: {
          allowed_wave?: number
          campaign_id: string
          next_check_at?: string
          provider: string
        }
        Update: {
          allowed_wave?: number
          campaign_id?: string
          next_check_at?: string
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_delivery_waves_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_duplicate_leases: {
        Row: {
          expires_at: string
          key: string
          token: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          key: string
          token: string
        }
        Update: {
          expires_at?: string
          key?: string
          token?: string
        }
        Relationships: []
      }
      campaign_editorial_workflow: {
        Row: {
          brief: string
          campaign_id: string
          due_on: string | null
          owner: string
          state: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          brief?: string
          campaign_id: string
          due_on?: string | null
          owner?: string
          state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          brief?: string
          campaign_id?: string
          due_on?: string | null
          owner?: string
          state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_editorial_workflow_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_exclusions: {
        Row: {
          campaign_id: string
          contact_id: string | null
          created_at: string
          email_md5: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          contact_id?: string | null
          created_at?: string
          email_md5: string
          reason: string
        }
        Update: {
          campaign_id?: string
          contact_id?: string | null
          created_at?: string
          email_md5?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_exclusions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_exclusions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_followup_tasks: {
        Row: {
          campaign_id: string
          completed_at: string | null
          created_at: string
          id: string
          note: string
          status: string
          task_key: string
          title: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          note?: string
          status?: string
          task_key: string
          title: string
        }
        Update: {
          campaign_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          note?: string
          status?: string
          task_key?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_followup_tasks_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_frequency_policy: {
        Row: {
          hours: number
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          hours?: number
          singleton?: boolean
        }
        Update: {
          hours?: number
          singleton?: boolean
        }
        Relationships: []
      }
      campaign_messages: {
        Row: {
          available_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_revision: string | null
          clicked_at: string | null
          contact_id: string | null
          created_at: string
          delivery_state: string
          delivery_wave: number | null
          email: string
          error: string | null
          expired_at: string | null
          first_name: string | null
          id: string
          injection_uncertain_at: string | null
          opened_at: string | null
          permit_granted_at: string | null
          retry_of: string | null
          send_time_zone: string | null
          sent_at: string | null
          server_id: string
          status: string
          unsub_token: string
          variant: number | null
          verified_click_id: string | null
        }
        ComputedFields: never
        Insert: {
          available_at?: string | null
          campaign_id: string
          claimed_at?: string | null
          claimed_revision?: string | null
          clicked_at?: string | null
          contact_id?: string | null
          created_at?: string
          delivery_state?: string
          delivery_wave?: number | null
          email: string
          error?: string | null
          expired_at?: string | null
          first_name?: string | null
          id?: string
          injection_uncertain_at?: string | null
          opened_at?: string | null
          permit_granted_at?: string | null
          retry_of?: string | null
          send_time_zone?: string | null
          sent_at?: string | null
          server_id: string
          status?: string
          unsub_token?: string
          variant?: number | null
          verified_click_id?: string | null
        }
        Update: {
          available_at?: string | null
          campaign_id?: string
          claimed_at?: string | null
          claimed_revision?: string | null
          clicked_at?: string | null
          contact_id?: string | null
          created_at?: string
          delivery_state?: string
          delivery_wave?: number | null
          email?: string
          error?: string | null
          expired_at?: string | null
          first_name?: string | null
          id?: string
          injection_uncertain_at?: string | null
          opened_at?: string | null
          permit_granted_at?: string | null
          retry_of?: string | null
          send_time_zone?: string | null
          sent_at?: string | null
          server_id?: string
          status?: string
          unsub_token?: string
          variant?: number | null
          verified_click_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_messages_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_messages_retry_of_fkey"
            columns: ["retry_of"]
            isOneToOne: true
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_messages_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_no_send_days: {
        Row: {
          day: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          day: string
          reason: string
        }
        Update: {
          day?: string
          reason?: string
        }
        Relationships: []
      }
      campaign_notes: {
        Row: {
          campaign_id: string
          category: string
          created_at: string
          created_by: string
          id: string
          note: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          category: string
          created_at?: string
          created_by: string
          id?: string
          note: string
        }
        Update: {
          campaign_id?: string
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_notes_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_placement_monitors: {
        Row: {
          campaign_id: string
          completed_at: string | null
          expires_at: string
          observed_at: string | null
          placement_id: string
          seeds: NonNullable<Json>
          server_id: string
          test_campaign_id: string
          unsubscribe_https_verified_at: string | null
          unsubscribe_verified: boolean
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          completed_at?: string | null
          expires_at: string
          observed_at?: string | null
          placement_id: string
          seeds: NonNullable<Json>
          server_id: string
          test_campaign_id: string
          unsubscribe_https_verified_at?: string | null
          unsubscribe_verified?: boolean
        }
        Update: {
          campaign_id?: string
          completed_at?: string | null
          expires_at?: string
          observed_at?: string | null
          placement_id?: string
          seeds?: NonNullable<Json>
          server_id?: string
          test_campaign_id?: string
          unsubscribe_https_verified_at?: string | null
          unsubscribe_verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "campaign_placement_monitors_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_placement_monitors_test_campaign_id_fkey"
            columns: ["test_campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_placement_releases: {
        Row: {
          campaign_id: string
          provider: string
          released_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          provider: string
          released_at?: string
        }
        Update: {
          campaign_id?: string
          provider?: string
          released_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_placement_releases_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_unsubscribe_probes: {
        Row: {
          campaign_id: string
          expires_at: string
          id: string
          queued_message_id: string
          test_campaign_id: string
          token_message_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          expires_at: string
          id: string
          queued_message_id: string
          test_campaign_id: string
          token_message_id: string
        }
        Update: {
          campaign_id?: string
          expires_at?: string
          id?: string
          queued_message_id?: string
          test_campaign_id?: string
          token_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_unsubscribe_probes_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_unsubscribe_probes_queued_message_id_fkey"
            columns: ["queued_message_id"]
            isOneToOne: false
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_unsubscribe_probes_test_campaign_id_fkey"
            columns: ["test_campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_unsubscribe_probes_token_message_id_fkey"
            columns: ["token_message_id"]
            isOneToOne: false
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_unsubscribe_reasons: {
        Row: {
          campaign_id: string
          created_at: string
          reason: string
          recipient_hash: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          reason: string
          recipient_hash: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          reason?: string
          recipient_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_unsubscribe_reasons_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_versions: {
        Row: {
          campaign_id: string
          created_at: string
          snapshot: NonNullable<Json>
          source: string
          version: number
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          snapshot: NonNullable<Json>
          source: string
          version: number
        }
        Update: {
          campaign_id?: string
          created_at?: string
          snapshot?: NonNullable<Json>
          source?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_versions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          ab_decide_at: string | null
          ab_decision_state: string | null
          ab_metric: string | null
          ab_min_sample: number
          ab_variants: Json | null
          ab_winner: number | null
          amp_html: string | null
          approval_changes: string[]
          approval_required: boolean
          approved_at: string | null
          approved_revision: string | null
          auto_pause_reason: string | null
          created_at: string
          created_by: string | null
          fatigue_protection: boolean
          from_email: string
          from_name: string
          history_digest_source: string | null
          html: string
          id: string
          list_id: string | null
          name: string
          placement_probe_of: string | null
          placement_probe_token: string | null
          purchase_thank_you: boolean
          reply_to: string | null
          requires_placement: boolean
          review_revision: string | null
          scheduled_at: string | null
          send_expires_at: string | null
          send_priority: number
          send_window_end: number | null
          send_window_start: number | null
          sender_profile_id: string | null
          server_ids: string[]
          sponsor_brand_id: string | null
          sponsor_monitor_tracking_url: string | null
          sponsor_offer_id: string | null
          status: string
          subject: string
          suppressed: number
          target_countries: string[]
          topic: string | null
          total: number
          vmta_pool_id: string | null
          weekly_digest: boolean
          campaign_sender_quota_domain: string | null
          campaign_version_snapshot: Json | null
          campaign_version_snapshot_before_deadline: Json | null
        }
        ComputedFields:
          | "campaign_sender_quota_domain"
          | "campaign_version_snapshot"
          | "campaign_version_snapshot_before_deadline"
        Insert: {
          ab_decide_at?: string | null
          ab_decision_state?: string | null
          ab_metric?: string | null
          ab_min_sample?: number
          ab_variants?: Json | null
          ab_winner?: number | null
          amp_html?: string | null
          approval_changes?: string[]
          approval_required?: boolean
          approved_at?: string | null
          approved_revision?: string | null
          auto_pause_reason?: string | null
          created_at?: string
          created_by?: string | null
          fatigue_protection?: boolean
          from_email: string
          from_name: string
          history_digest_source?: string | null
          html: string
          id?: string
          list_id?: string | null
          name: string
          placement_probe_of?: string | null
          placement_probe_token?: string | null
          purchase_thank_you?: boolean
          reply_to?: string | null
          requires_placement?: boolean
          review_revision?: string | null
          scheduled_at?: string | null
          send_expires_at?: string | null
          send_priority?: number
          send_window_end?: number | null
          send_window_start?: number | null
          sender_profile_id?: string | null
          server_ids?: string[]
          sponsor_brand_id?: string | null
          sponsor_monitor_tracking_url?: string | null
          sponsor_offer_id?: string | null
          status?: string
          subject: string
          suppressed?: number
          target_countries?: string[]
          topic?: string | null
          total?: number
          vmta_pool_id?: string | null
          weekly_digest?: boolean
        }
        Update: {
          ab_decide_at?: string | null
          ab_decision_state?: string | null
          ab_metric?: string | null
          ab_min_sample?: number
          ab_variants?: Json | null
          ab_winner?: number | null
          amp_html?: string | null
          approval_changes?: string[]
          approval_required?: boolean
          approved_at?: string | null
          approved_revision?: string | null
          auto_pause_reason?: string | null
          created_at?: string
          created_by?: string | null
          fatigue_protection?: boolean
          from_email?: string
          from_name?: string
          history_digest_source?: string | null
          html?: string
          id?: string
          list_id?: string | null
          name?: string
          placement_probe_of?: string | null
          placement_probe_token?: string | null
          purchase_thank_you?: boolean
          reply_to?: string | null
          requires_placement?: boolean
          review_revision?: string | null
          scheduled_at?: string | null
          send_expires_at?: string | null
          send_priority?: number
          send_window_end?: number | null
          send_window_start?: number | null
          sender_profile_id?: string | null
          server_ids?: string[]
          sponsor_brand_id?: string | null
          sponsor_monitor_tracking_url?: string | null
          sponsor_offer_id?: string | null
          status?: string
          subject?: string
          suppressed?: number
          target_countries?: string[]
          topic?: string | null
          total?: number
          vmta_pool_id?: string | null
          weekly_digest?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_placement_probe_of_fkey"
            columns: ["placement_probe_of"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_sender_profile_id_fkey"
            columns: ["sender_profile_id"]
            isOneToOne: false
            referencedRelation: "sender_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_sponsor_brand_id_fkey"
            columns: ["sponsor_brand_id"]
            isOneToOne: false
            referencedRelation: "sponsor_brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_sponsor_offer_id_fkey"
            columns: ["sponsor_offer_id"]
            isOneToOne: false
            referencedRelation: "sponsor_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_vmta_pool_id_fkey"
            columns: ["vmta_pool_id"]
            isOneToOne: false
            referencedRelation: "vmta_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_lists: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          quarantine_reason: string | null
          quarantined_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          quarantine_reason?: string | null
          quarantined_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          quarantine_reason?: string | null
          quarantined_at?: string | null
        }
        Relationships: []
      }
      contact_segments: {
        Row: {
          id: string
          list_id: string
          name: string
          preference: string
          provider: string | null
          revision: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          list_id: string
          name: string
          preference: string
          provider?: string | null
          revision?: string
        }
        Update: {
          id?: string
          list_id?: string
          name?: string
          preference?: string
          provider?: string | null
          revision?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_segments_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          country_code: string | null
          country_seen_at: string | null
          created_at: string
          email: string
          email_md5: string | null
          first_name: string | null
          id: string
          list_id: string
          status: string
          time_zone: string | null
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          country_seen_at?: string | null
          created_at?: string
          email: string
          email_md5?: never
          first_name?: string | null
          id?: string
          list_id: string
          status?: string
          time_zone?: string | null
        }
        Update: {
          country_code?: string | null
          country_seen_at?: string | null
          created_at?: string
          email?: string
          email_md5?: never
          first_name?: string | null
          id?: string
          list_id?: string
          status?: string
          time_zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_reports: {
        Row: {
          generated_at: string
          notification_state: string
          report: NonNullable<Json>
          report_date: string
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          notification_state?: string
          report: NonNullable<Json>
          report_date: string
        }
        Update: {
          generated_at?: string
          notification_state?: string
          report?: NonNullable<Json>
          report_date?: string
        }
        Relationships: []
      }
      delivery_alerts: {
        Row: {
          campaign_id: string
          campaign_name: string
          created_at: string
          id: string
          isp: string
          rate: number
          rule: string
          sample_size: number
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          campaign_name: string
          created_at?: string
          id?: string
          isp: string
          rate: number
          rule: string
          sample_size: number
        }
        Update: {
          campaign_id?: string
          campaign_name?: string
          created_at?: string
          id?: string
          isp?: string
          rate?: number
          rule?: string
          sample_size?: number
        }
        Relationships: [
          {
            foreignKeyName: "delivery_alerts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_connections: {
        Row: {
          created_at: string
          from_email: string
          group_id: string | null
          host: string | null
          id: string
          name: string
          port: number | null
          provider: string
          secret: string
          status: string
          tls_mode: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_email: string
          group_id?: string | null
          host?: string | null
          id?: string
          name: string
          port?: number | null
          provider: string
          secret: string
          status?: string
          tls_mode?: string
          username?: string | null
        }
        Update: {
          created_at?: string
          from_email?: string
          group_id?: string | null
          host?: string | null
          id?: string
          name?: string
          port?: number | null
          provider?: string
          secret?: string
          status?: string
          tls_mode?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_connections_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "smtp_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_events: {
        Row: {
          campaign_id: string
          campaign_name: string
          detail: string
          event_key: string
          event_type: string
          id: string
          isp: string
          message_id: string
          occurred_at: string
          received_at: string
          recipient: string
          server_id: string
          smtp_code: number | null
          source_ipv4: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          campaign_name: string
          detail?: string
          event_key: string
          event_type: string
          id?: string
          isp: string
          message_id: string
          occurred_at: string
          received_at?: string
          recipient: string
          server_id: string
          smtp_code?: number | null
          source_ipv4?: string | null
        }
        Update: {
          campaign_id?: string
          campaign_name?: string
          detail?: string
          event_key?: string
          event_type?: string
          id?: string
          isp?: string
          message_id?: string
          occurred_at?: string
          received_at?: string
          recipient?: string
          server_id?: string
          smtp_code?: number | null
          source_ipv4?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_events_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_events_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_provider_holds: {
        Row: {
          occurred_at: string
          provider: string
          reason: string
          sender_domain: string
          until_at: string | null
        }
        ComputedFields: never
        Insert: {
          occurred_at: string
          provider: string
          reason: string
          sender_domain: string
          until_at?: string | null
        }
        Update: {
          occurred_at?: string
          provider?: string
          reason?: string
          sender_domain?: string
          until_at?: string | null
        }
        Relationships: []
      }
      dmarc_reports: {
        Row: {
          created_at: string
          date_begin: string | null
          date_end: string | null
          domain: string
          id: string
          org_name: string
          passed: number
          policy: string | null
          records: NonNullable<Json>
          report_id: string
          total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_begin?: string | null
          date_end?: string | null
          domain: string
          id?: string
          org_name: string
          passed?: number
          policy?: string | null
          records?: NonNullable<Json>
          report_id: string
          total?: number
        }
        Update: {
          created_at?: string
          date_begin?: string | null
          date_end?: string | null
          domain?: string
          id?: string
          org_name?: string
          passed?: number
          policy?: string | null
          records?: NonNullable<Json>
          report_id?: string
          total?: number
        }
        Relationships: []
      }
      dns_config_revisions: {
        Row: {
          account_id: string | null
          created_at: string
          created_by: string | null
          domain_id: string
          id: string
          managed_records: NonNullable<Json>
          reason: string
          records: NonNullable<Json>
          zone_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          domain_id: string
          id?: string
          managed_records: NonNullable<Json>
          reason: string
          records: NonNullable<Json>
          zone_id: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          domain_id?: string
          id?: string
          managed_records?: NonNullable<Json>
          reason?: string
          records?: NonNullable<Json>
          zone_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dns_config_revisions_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "sending_domains"
            referencedColumns: ["id"]
          },
        ]
      }
      email_content_blocks: {
        Row: {
          created_at: string
          html: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          html: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          html?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      email_template_versions: {
        Row: {
          created_at: string
          snapshot: NonNullable<Json>
          template_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          snapshot: NonNullable<Json>
          template_id: string
          version: number
        }
        Update: {
          created_at?: string
          snapshot?: NonNullable<Json>
          template_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "email_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          created_at: string
          html: string
          id: string
          name: string
          subject: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          html?: string
          id?: string
          name: string
          subject?: string
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          html?: string
          id?: string
          name?: string
          subject?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      finance_entries: {
        Row: {
          account_id: string
          amount_cents: number
          campaign_id: string | null
          category: string
          created_at: string
          created_by: string
          currency: string
          description: string
          due_on: string | null
          external_id: string
          id: string
          kind: string
          occurred_on: string
          offer_id: string | null
          postback_message_id: string | null
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_cents: number
          campaign_id?: string | null
          category?: string
          created_at?: string
          created_by: string
          currency?: string
          description?: string
          due_on?: string | null
          external_id: string
          id?: string
          kind: string
          occurred_on: string
          offer_id?: string | null
          postback_message_id?: string | null
          source?: string
          status?: string
        }
        Update: {
          account_id?: string
          amount_cents?: number
          campaign_id?: string | null
          category?: string
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          due_on?: string | null
          external_id?: string
          id?: string
          kind?: string
          occurred_on?: string
          offer_id?: string | null
          postback_message_id?: string | null
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_entries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "sponsor_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_entries_postback_message_id_fkey"
            columns: ["postback_message_id"]
            isOneToOne: false
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      incident_notifications: {
        Row: {
          channel: string
          claimed_at: string
          event_key: string
          sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          claimed_at?: string
          event_key: string
          sent_at?: string | null
        }
        Update: {
          channel?: string
          claimed_at?: string
          event_key?: string
          sent_at?: string | null
        }
        Relationships: []
      }
      infrastructure_invoice_payments: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          invoice_id: string
          paid_on: string
          payment_reference: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by?: string | null
          currency: string
          id?: string
          invoice_id: string
          paid_on: string
          payment_reference: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          invoice_id?: string
          paid_on?: string
          payment_reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "infrastructure_invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "infrastructure_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      infrastructure_invoices: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          description: string
          due_on: string | null
          id: string
          imported_by: string | null
          invoice_number: string
          issued_on: string
          paid_on: string | null
          payment_reference: string | null
          settled_amount_cents: number | null
          status: string
          vendor: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency: string
          description?: string
          due_on?: string | null
          id?: string
          imported_by?: string | null
          invoice_number: string
          issued_on: string
          paid_on?: string | null
          payment_reference?: string | null
          settled_amount_cents?: number | null
          status?: string
          vendor: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          description?: string
          due_on?: string | null
          id?: string
          imported_by?: string | null
          invoice_number?: string
          issued_on?: string
          paid_on?: string | null
          payment_reference?: string | null
          settled_amount_cents?: number | null
          status?: string
          vendor?: string
        }
        Relationships: []
      }
      managed_servers: {
        Row: {
          account_id: string | null
          created_at: string
          created_by: string | null
          external_id: string | null
          id: string
          ipv4: string | null
          label: string
          maintenance_since: string | null
          monthly_price: number | null
          plan: string | null
          provider: string
          region: string | null
          status: string
          synced_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          external_id?: string | null
          id?: string
          ipv4?: string | null
          label: string
          maintenance_since?: string | null
          monthly_price?: number | null
          plan?: string | null
          provider: string
          region?: string | null
          status?: string
          synced_at?: string | null
        }
        Update: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          external_id?: string | null
          id?: string
          ipv4?: string | null
          label?: string
          maintenance_since?: string | null
          monthly_price?: number | null
          plan?: string | null
          provider?: string
          region?: string | null
          status?: string
          synced_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "managed_servers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      mta_profiles: {
        Row: {
          id: string
          limits: NonNullable<Json>
          name: string
          server_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          limits?: NonNullable<Json>
          name?: string
          server_id?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          limits?: NonNullable<Json>
          name?: string
          server_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mta_profiles_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_job_runs: {
        Row: {
          created_at: string
          duration_ms: number | null
          finished_at: string | null
          id: string
          job: string
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          finished_at?: string | null
          id?: string
          job: string
          started_at?: string
          status: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          finished_at?: string | null
          id?: string
          job?: string
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      operations_incidents: {
        Row: {
          affected_campaigns: NonNullable<Json>
          affected_messages: number | null
          assigned_to: string | null
          detail: string
          id: string
          kind: string
          last_observed_at: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          server_id: string | null
          signal_cleared_at: string | null
          signal_key: string
          started_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          affected_campaigns?: NonNullable<Json>
          affected_messages?: number | null
          assigned_to?: string | null
          detail: string
          id?: string
          kind: string
          last_observed_at: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          server_id?: string | null
          signal_cleared_at?: string | null
          signal_key: string
          started_at: string
          title: string
        }
        Update: {
          affected_campaigns?: NonNullable<Json>
          affected_messages?: number | null
          assigned_to?: string | null
          detail?: string
          id?: string
          kind?: string
          last_observed_at?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          server_id?: string | null
          signal_cleared_at?: string | null
          signal_key?: string
          started_at?: string
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          company: string | null
          created_at: string
          full_name: string | null
          id: string
          plan: string
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          plan?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          plan?: string
        }
        Relationships: []
      }
      provider_accounts: {
        Row: {
          auth_type: string
          checked_at: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          info: NonNullable<Json>
          label: string
          provider: string
          secret: string
          status: string
        }
        ComputedFields: never
        Insert: {
          auth_type?: string
          checked_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          info?: NonNullable<Json>
          label: string
          provider: string
          secret: string
          status?: string
        }
        Update: {
          auth_type?: string
          checked_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          info?: NonNullable<Json>
          label?: string
          provider?: string
          secret?: string
          status?: string
        }
        Relationships: []
      }
      recipient_digest_preferences: {
        Row: {
          email_md5: string
        }
        ComputedFields: never
        Insert: {
          email_md5: string
        }
        Update: {
          email_md5?: string
        }
        Relationships: []
      }
      recipient_mailbox_holds: {
        Row: {
          email_md5: string
          until_at: string
        }
        ComputedFields: never
        Insert: {
          email_md5: string
          until_at: string
        }
        Update: {
          email_md5?: string
          until_at?: string
        }
        Relationships: []
      }
      recipient_snoozes: {
        Row: {
          email_md5: string
          until_at: string
        }
        ComputedFields: never
        Insert: {
          email_md5: string
          until_at: string
        }
        Update: {
          email_md5?: string
          until_at?: string
        }
        Relationships: []
      }
      recipient_sponsor_blocks: {
        Row: {
          blocked_at: string
          brand_id: string
          recipient_md5: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string
          brand_id: string
          recipient_md5: string
        }
        Update: {
          blocked_at?: string
          brand_id?: string
          recipient_md5?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipient_sponsor_blocks_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "sponsor_brands"
            referencedColumns: ["id"]
          },
        ]
      }
      recipient_topic_preferences: {
        Row: {
          email_md5: string
          topics: string[]
        }
        ComputedFields: never
        Insert: {
          email_md5: string
          topics: string[]
        }
        Update: {
          email_md5?: string
          topics?: string[]
        }
        Relationships: []
      }
      recipient_weekly_preferences: {
        Row: {
          email_md5: string
        }
        ComputedFields: never
        Insert: {
          email_md5: string
        }
        Update: {
          email_md5?: string
        }
        Relationships: []
      }
      seed_placement_runs: {
        Row: {
          checked_at: string | null
          completed_at: string | null
          expires_at: string
          id: string
          placement_id: string
          seeds: NonNullable<Json>
          started_at: string
          started_by: string | null
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          completed_at?: string | null
          expires_at: string
          id?: string
          placement_id: string
          seeds: NonNullable<Json>
          started_at?: string
          started_by?: string | null
          status: string
          token: string
        }
        Update: {
          checked_at?: string | null
          completed_at?: string | null
          expires_at?: string
          id?: string
          placement_id?: string
          seeds?: NonNullable<Json>
          started_at?: string
          started_by?: string | null
          status?: string
          token?: string
        }
        Relationships: []
      }
      sender_domain_daily_usage: {
        Row: {
          domain: string
          used: number
          utc_day: string
        }
        ComputedFields: never
        Insert: {
          domain: string
          used: number
          utc_day: string
        }
        Update: {
          domain?: string
          used?: number
          utc_day?: string
        }
        Relationships: []
      }
      sender_domain_quotas: {
        Row: {
          daily_limit: number
          domain: string
        }
        ComputedFields: never
        Insert: {
          daily_limit: number
          domain: string
        }
        Update: {
          daily_limit?: number
          domain?: string
        }
        Relationships: []
      }
      sender_profile_challenges: {
        Row: {
          attempts_left: number
          campaign_id: string
          code_hash: string
          delivery_code: string
          email: string
          expires_at: string
          issued_at: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          attempts_left: number
          campaign_id: string
          code_hash: string
          delivery_code: string
          email: string
          expires_at: string
          issued_at: string
          profile_id: string
        }
        Update: {
          attempts_left?: number
          campaign_id?: string
          code_hash?: string
          delivery_code?: string
          email?: string
          expires_at?: string
          issued_at?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sender_profile_challenges_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sender_profile_challenges_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "sender_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sender_profile_replies: {
        Row: {
          handled_at: string | null
          id: string
          message_id: string
          profile_id: string
          received_at: string
          source_hash: string
        }
        ComputedFields: never
        Insert: {
          handled_at?: string | null
          id?: string
          message_id: string
          profile_id: string
          received_at: string
          source_hash: string
        }
        Update: {
          handled_at?: string | null
          id?: string
          message_id?: string
          profile_id?: string
          received_at?: string
          source_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "sender_profile_replies_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sender_profile_replies_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "sender_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sender_profiles: {
        Row: {
          created_at: string
          enabled: boolean
          from_email: string
          from_name: string
          from_verified_at: string | null
          id: string
          label: string
          reply_to: string | null
          reply_verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          from_email: string
          from_name: string
          from_verified_at?: string | null
          id?: string
          label: string
          reply_to?: string | null
          reply_verified_at?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          from_email?: string
          from_name?: string
          from_verified_at?: string | null
          id?: string
          label?: string
          reply_to?: string | null
          reply_verified_at?: string | null
        }
        Relationships: []
      }
      sender_reply_channels: {
        Row: {
          profile_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          profile_id: string
          token_hash: string
        }
        Update: {
          profile_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "sender_reply_channels_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "sender_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sending_domains: {
        Row: {
          account_id: string | null
          checked_at: string | null
          checks: NonNullable<Json>
          created_at: string
          created_by: string | null
          dkim_priv_a: string
          dkim_priv_b: string
          dkim_pub_a: string
          dkim_pub_b: string
          domain: string
          id: string
          ip: string | null
          selector_a: string
          selector_b: string
          synced_at: string | null
          tracking_host: string | null
          zone_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          checked_at?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          dkim_priv_a: string
          dkim_priv_b: string
          dkim_pub_a: string
          dkim_pub_b: string
          domain: string
          id?: string
          ip?: string | null
          selector_a: string
          selector_b: string
          synced_at?: string | null
          tracking_host?: string | null
          zone_id?: string | null
        }
        Update: {
          account_id?: string | null
          checked_at?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          dkim_priv_a?: string
          dkim_priv_b?: string
          dkim_pub_a?: string
          dkim_pub_b?: string
          domain?: string
          id?: string
          ip?: string | null
          selector_a?: string
          selector_b?: string
          synced_at?: string | null
          tracking_host?: string | null
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sending_domains_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      server_agents: {
        Row: {
          agent_version: string | null
          applied_hash: string | null
          config_hash: string | null
          created_at: string
          kumo_version: string | null
          last_error: string | null
          last_seen: string | null
          metrics: NonNullable<Json>
          server_id: string
          status: string
          token_hash: string
          vmta_config_hash: string | null
          vmta_inventory_revision: string
        }
        ComputedFields: never
        Insert: {
          agent_version?: string | null
          applied_hash?: string | null
          config_hash?: string | null
          created_at?: string
          kumo_version?: string | null
          last_error?: string | null
          last_seen?: string | null
          metrics?: NonNullable<Json>
          server_id: string
          status?: string
          token_hash: string
          vmta_config_hash?: string | null
          vmta_inventory_revision?: string
        }
        Update: {
          agent_version?: string | null
          applied_hash?: string | null
          config_hash?: string | null
          created_at?: string
          kumo_version?: string | null
          last_error?: string | null
          last_seen?: string | null
          metrics?: NonNullable<Json>
          server_id?: string
          status?: string
          token_hash?: string
          vmta_config_hash?: string | null
          vmta_inventory_revision?: string
        }
        Relationships: [
          {
            foreignKeyName: "server_agents_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: true
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      server_campaign_capacity: {
        Row: {
          per_minute: number
          server_id: string
        }
        ComputedFields: never
        Insert: {
          per_minute: number
          server_id: string
        }
        Update: {
          per_minute?: number
          server_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "server_campaign_capacity_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: true
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      server_config_revisions: {
        Row: {
          config_hash: string
          first_seen_at: string
          server_id: string
        }
        ComputedFields: never
        Insert: {
          config_hash: string
          first_seen_at?: string
          server_id: string
        }
        Update: {
          config_hash?: string
          first_seen_at?: string
          server_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "server_config_revisions_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      server_domain_bindings: {
        Row: {
          created_at: string
          domain_id: string
          id: string
          installed_at: string | null
          last_error: string | null
          server_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain_id: string
          id?: string
          installed_at?: string | null
          last_error?: string | null
          server_id: string
          status?: string
        }
        Update: {
          created_at?: string
          domain_id?: string
          id?: string
          installed_at?: string | null
          last_error?: string | null
          server_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "server_domain_bindings_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "sending_domains"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "server_domain_bindings_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      server_ips: {
        Row: {
          active: boolean
          address: string
          checked_at: string | null
          family: number
          id: string
          pool_id: string | null
          quarantine_reason: string | null
          quarantined_at: string | null
          rdns: string | null
          server_id: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address: string
          checked_at?: string | null
          family: number
          id?: string
          pool_id?: string | null
          quarantine_reason?: string | null
          quarantined_at?: string | null
          rdns?: string | null
          server_id: string
          synced_at?: string
        }
        Update: {
          active?: boolean
          address?: string
          checked_at?: string | null
          family?: number
          id?: string
          pool_id?: string | null
          quarantine_reason?: string | null
          quarantined_at?: string | null
          rdns?: string | null
          server_id?: string
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "server_ips_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "vmta_pools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "server_ips_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      server_operations: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          kind: string
          lease_token: string | null
          result: Json | null
          server_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          kind: string
          lease_token?: string | null
          result?: Json | null
          server_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          kind?: string
          lease_token?: string | null
          result?: Json | null
          server_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "server_operations_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      smtp_groups: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          name: string
          server_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          server_id?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          server_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "smtp_groups_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_accounts: {
        Row: {
          affiliate_number: string
          auto_activate_imports: boolean
          campaign_api_url: string
          created_at: string
          created_by: string
          currency: string
          description: string
          home_url: string
          id: string
          last_error: string | null
          link_template: string
          login_url: string
          name: string
          network_id: string
          provider: string
          reporting_api_url: string
          status: string
          synced_at: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_number?: string
          auto_activate_imports?: boolean
          campaign_api_url?: string
          created_at?: string
          created_by: string
          currency?: string
          description?: string
          home_url?: string
          id?: string
          last_error?: string | null
          link_template?: string
          login_url?: string
          name: string
          network_id?: string
          provider?: string
          reporting_api_url?: string
          status?: string
          synced_at?: string | null
        }
        Update: {
          affiliate_number?: string
          auto_activate_imports?: boolean
          campaign_api_url?: string
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          home_url?: string
          id?: string
          last_error?: string | null
          link_template?: string
          login_url?: string
          name?: string
          network_id?: string
          provider?: string
          reporting_api_url?: string
          status?: string
          synced_at?: string | null
        }
        Relationships: []
      }
      sponsor_brands: {
        Row: {
          id: string
          name: string
          name_key: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          name_key?: never
        }
        Update: {
          id?: string
          name?: string
          name_key?: never
        }
        Relationships: []
      }
      sponsor_conversion_reports: {
        Row: {
          campaign_id: string
          date_from: string
          date_to: string
          imported_at: string
          imported_by: string
          transaction_ids: string[]
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          date_from: string
          date_to: string
          imported_at?: string
          imported_by: string
          transaction_ids: string[]
        }
        Update: {
          campaign_id?: string
          date_from?: string
          date_to?: string
          imported_at?: string
          imported_by?: string
          transaction_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_conversion_reports_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_credentials: {
        Row: {
          account_id: string
          api_key: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          api_key: string
        }
        Update: {
          account_id?: string
          api_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_credentials_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_daily_stats: {
        Row: {
          account_id: string
          cake_offer_id: string
          clicks: number
          conversions: number
          currency: string
          offer_name: string
          report_date: string
          revenue_cents: number
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          cake_offer_id: string
          clicks: number
          conversions: number
          currency: string
          offer_name: string
          report_date: string
          revenue_cents: number
          synced_at?: string
        }
        Update: {
          account_id?: string
          cake_offer_id?: string
          clicks?: number
          conversions?: number
          currency?: string
          offer_name?: string
          report_date?: string
          revenue_cents?: number
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_daily_stats_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_link_monitor: {
        Row: {
          active_until: string
          alert_since: string | null
          baseline: NonNullable<Json>
          campaign_id: string
          checked_at: string | null
          lease_id: string | null
          next_check_at: string
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          active_until: string
          alert_since?: string | null
          baseline?: NonNullable<Json>
          campaign_id: string
          checked_at?: string | null
          lease_id?: string | null
          next_check_at?: string
          result?: Json | null
        }
        Update: {
          active_until?: string
          alert_since?: string | null
          baseline?: NonNullable<Json>
          campaign_id?: string
          checked_at?: string | null
          lease_id?: string | null
          next_check_at?: string
          result?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_link_monitor_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_offer_daily_targets: {
        Row: {
          daily_limit: number
          offer_id: string
        }
        ComputedFields: never
        Insert: {
          daily_limit: number
          offer_id: string
        }
        Update: {
          daily_limit?: number
          offer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_offer_daily_targets_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: true
            referencedRelation: "sponsor_offers"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_offers: {
        Row: {
          account_id: string
          approved_from_lines: string[]
          approved_subjects: string[]
          brand_id: string | null
          cake_campaign_id: string | null
          category: string
          created_at: string
          creative_import_status: string
          currency: string
          daily_cap: number | null
          delivery_paused: boolean
          email_allowed: boolean
          external_id: string | null
          geo: string[]
          html: string
          id: string
          model: string
          monthly_cap: number | null
          name: string
          network_approved: boolean
          payout: number
          rules: string
          status: string
          subject: string
          synced_at: string | null
          tracking_url: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          approved_from_lines?: string[]
          approved_subjects?: string[]
          brand_id?: string | null
          cake_campaign_id?: string | null
          category?: string
          created_at?: string
          creative_import_status?: string
          currency?: string
          daily_cap?: number | null
          delivery_paused?: boolean
          email_allowed?: boolean
          external_id?: string | null
          geo?: string[]
          html?: string
          id?: string
          model?: string
          monthly_cap?: number | null
          name: string
          network_approved?: boolean
          payout?: number
          rules?: string
          status?: string
          subject?: string
          synced_at?: string | null
          tracking_url?: string
        }
        Update: {
          account_id?: string
          approved_from_lines?: string[]
          approved_subjects?: string[]
          brand_id?: string | null
          cake_campaign_id?: string | null
          category?: string
          created_at?: string
          creative_import_status?: string
          currency?: string
          daily_cap?: number | null
          delivery_paused?: boolean
          email_allowed?: boolean
          external_id?: string | null
          geo?: string[]
          html?: string
          id?: string
          model?: string
          monthly_cap?: number | null
          name?: string
          network_approved?: boolean
          payout?: number
          rules?: string
          status?: string
          subject?: string
          synced_at?: string | null
          tracking_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_offers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsor_offers_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "sponsor_brands"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_postback_diagnostics: {
        Row: {
          account_id: string
          checked_at: string | null
          detail: string | null
          expected_event: string
          expires_at: string
          succeeded: boolean | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          checked_at?: string | null
          detail?: string | null
          expected_event: string
          expires_at: string
          succeeded?: boolean | null
          token_hash: string
        }
        Update: {
          account_id?: string
          checked_at?: string | null
          detail?: string | null
          expected_event?: string
          expires_at?: string
          succeeded?: boolean | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_postback_diagnostics_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_postback_rejections: {
        Row: {
          account_id: string
          attempts: number
          bucket: string
          last_seen: string
          reason: string
          reference_hash: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          attempts?: number
          bucket: string
          last_seen?: string
          reason: string
          reference_hash: string
        }
        Update: {
          account_id?: string
          attempts?: number
          bucket?: string
          last_seen?: string
          reason?: string
          reference_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_postback_rejections_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_postbacks: {
        Row: {
          account_id: string
          created_at: string
          hits: number
          last_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          hits?: number
          last_at?: string | null
          token_hash: string
        }
        Update: {
          account_id?: string
          created_at?: string
          hits?: number
          last_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_postbacks_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "sponsor_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_purchase_reviews: {
        Row: {
          comment: string
          finance_id: string
          rating: number
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          comment: string
          finance_id: string
          rating: number
          submitted_at?: string
        }
        Update: {
          comment?: string
          finance_id?: string
          rating?: number
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_purchase_reviews_finance_id_fkey"
            columns: ["finance_id"]
            isOneToOne: true
            referencedRelation: "sponsor_purchases"
            referencedColumns: ["finance_id"]
          },
        ]
      }
      sponsor_purchase_settings: {
        Row: {
          consent_list_id: string | null
          event_key: string
          offer_id: string
          review_url: string | null
          thank_you_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          consent_list_id?: string | null
          event_key: string
          offer_id: string
          review_url?: string | null
          thank_you_enabled?: boolean
        }
        Update: {
          consent_list_id?: string | null
          event_key?: string
          offer_id?: string
          review_url?: string | null
          thank_you_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_purchase_settings_consent_list_id_fkey"
            columns: ["consent_list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsor_purchase_settings_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: true
            referencedRelation: "sponsor_offers"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsor_purchases: {
        Row: {
          approved_at: string | null
          consent_at: string | null
          consent_list_id: string | null
          consent_statement: string | null
          consent_topics: string[] | null
          consent_weekly: boolean | null
          feedback_hash: string | null
          finance_id: string
          offer_id: string
          recipient_md5: string
          source_message_id: string
          status: string
          thank_you_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          consent_at?: string | null
          consent_list_id?: string | null
          consent_statement?: string | null
          consent_topics?: string[] | null
          consent_weekly?: boolean | null
          feedback_hash?: string | null
          finance_id: string
          offer_id: string
          recipient_md5: string
          source_message_id: string
          status: string
          thank_you_message_id?: string | null
        }
        Update: {
          approved_at?: string | null
          consent_at?: string | null
          consent_list_id?: string | null
          consent_statement?: string | null
          consent_topics?: string[] | null
          consent_weekly?: boolean | null
          feedback_hash?: string | null
          finance_id?: string
          offer_id?: string
          recipient_md5?: string
          source_message_id?: string
          status?: string
          thank_you_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sponsor_purchases_consent_list_id_fkey"
            columns: ["consent_list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsor_purchases_finance_id_fkey"
            columns: ["finance_id"]
            isOneToOne: true
            referencedRelation: "finance_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsor_purchases_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "sponsor_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsor_purchases_source_message_id_fkey"
            columns: ["source_message_id"]
            isOneToOne: false
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsor_purchases_thank_you_message_id_fkey"
            columns: ["thank_you_message_id"]
            isOneToOne: true
            referencedRelation: "campaign_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      ssh_install_jobs: {
        Row: {
          actor_id: string
          completed_at: string | null
          created_at: string
          encrypted_payload: Json | null
          expires_at: string
          id: string
          lease_expires_at: string | null
          lease_token: string | null
          pending_token_hash: string | null
          relay_id: string
          result_code: string | null
          server_id: string
          stage: string
          status: string
          target_ip: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          completed_at?: string | null
          created_at?: string
          encrypted_payload?: Json | null
          expires_at?: string
          id?: string
          lease_expires_at?: string | null
          lease_token?: string | null
          pending_token_hash?: string | null
          relay_id: string
          result_code?: string | null
          server_id: string
          stage?: string
          status?: string
          target_ip: string
        }
        Update: {
          actor_id?: string
          completed_at?: string | null
          created_at?: string
          encrypted_payload?: Json | null
          expires_at?: string
          id?: string
          lease_expires_at?: string | null
          lease_token?: string | null
          pending_token_hash?: string | null
          relay_id?: string
          result_code?: string | null
          server_id?: string
          stage?: string
          status?: string
          target_ip?: string
        }
        Relationships: [
          {
            foreignKeyName: "ssh_install_jobs_relay_id_fkey"
            columns: ["relay_id"]
            isOneToOne: false
            referencedRelation: "ssh_relays"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ssh_install_jobs_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      ssh_relays: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          last_seen: string | null
          name: string
          public_key: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          last_seen?: string | null
          name: string
          public_key: string
          token_hash: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          last_seen?: string | null
          name?: string
          public_key?: string
          token_hash?: string
        }
        Relationships: []
      }
      subscription_confirmations: {
        Row: {
          confirmed_at: string
          email_md5: string
          list_id: string
          proof_payload: string | null
          proof_signature: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          email_md5: string
          list_id: string
          proof_payload?: string | null
          proof_signature?: string | null
          token_hash: string
        }
        Update: {
          confirmed_at?: string
          email_md5?: string
          list_id?: string
          proof_payload?: string | null
          proof_signature?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_confirmations_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressions: {
        Row: {
          created_at: string
          email_md5: string
          reason: string
          source: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_md5: string
          reason?: string
          source?: string | null
        }
        Update: {
          created_at?: string
          email_md5?: string
          reason?: string
          source?: string | null
        }
        Relationships: []
      }
      tls_certificate_checks: {
        Row: {
          certificate_host: string
          certificate_status: string
          checked_at: string
          domain_id: string
          expires_on: string | null
          id: string
          last_alerted_at: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_host: string
          certificate_status: string
          checked_at?: string
          domain_id: string
          expires_on?: string | null
          id?: string
          last_alerted_at?: string | null
        }
        Update: {
          certificate_host?: string
          certificate_status?: string
          checked_at?: string
          domain_id?: string
          expires_on?: string | null
          id?: string
          last_alerted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tls_certificate_checks_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "sending_domains"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vmta_pools: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          purpose: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          purpose?: string
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          purpose?: string
          status?: string
        }
        Relationships: []
      }
      vps_probes: {
        Row: {
          completed_at: string | null
          created_at: string
          expires_at: string
          id: string
          lease_token: string | null
          result: Json | null
          server_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          lease_token?: string | null
          result?: Json | null
          server_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          lease_token?: string | null
          result?: Json | null
          server_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "vps_probes_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "managed_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      warmup_plans: {
        Row: {
          autonomous: boolean
          created_at: string
          created_by: string | null
          current_day: number
          daily_limits: number[]
          evaluated_at: string
          health_reason: string
          id: string
          ip_id: string
          isp: string
          status: string
        }
        ComputedFields: never
        Insert: {
          autonomous?: boolean
          created_at?: string
          created_by?: string | null
          current_day?: number
          daily_limits: number[]
          evaluated_at?: string
          health_reason?: string
          id?: string
          ip_id: string
          isp: string
          status?: string
        }
        Update: {
          autonomous?: boolean
          created_at?: string
          created_by?: string | null
          current_day?: number
          daily_limits?: number[]
          evaluated_at?: string
          health_reason?: string
          id?: string
          ip_id?: string
          isp?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "warmup_plans_ip_id_fkey"
            columns: ["ip_id"]
            isOneToOne: false
            referencedRelation: "server_ips"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_delivery_attempts: {
        Row: {
          created_at: string
          duration_ms: number
          endpoint_id: string | null
          error: string | null
          event: string
          id: string
          ok: boolean
          status_code: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms: number
          endpoint_id?: string | null
          error?: string | null
          event: string
          id?: string
          ok: boolean
          status_code?: number | null
        }
        Update: {
          created_at?: string
          duration_ms?: number
          endpoint_id?: string | null
          error?: string | null
          event?: string
          id?: string
          ok?: boolean
          status_code?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_delivery_attempts_endpoint_id_fkey"
            columns: ["endpoint_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_endpoints: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          events: string[]
          fail_count: number
          id: string
          last_duration_ms: number | null
          last_error: string | null
          last_sent_at: string | null
          last_status: number | null
          secret: string
          sent_count: number
          url: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          events?: string[]
          fail_count?: number
          id?: string
          last_duration_ms?: number | null
          last_error?: string | null
          last_sent_at?: string | null
          last_status?: number | null
          secret: string
          sent_count?: number
          url: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          events?: string[]
          fail_count?: number
          id?: string
          last_duration_ms?: number | null
          last_error?: string | null
          last_sent_at?: string | null
          last_status?: number | null
          secret?: string
          sent_count?: number
          url?: string
        }
        Relationships: []
      }
      webhook_retry_deliveries: {
        Row: {
          attempt_count: number
          created_at: string
          endpoint_id: string
          event: string
          id: string
          last_error: string | null
          last_status: number | null
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          created_at?: string
          endpoint_id: string
          event: string
          id?: string
          last_error?: string | null
          last_status?: number | null
          lease_until?: string | null
          next_attempt_at?: string
          payload: NonNullable<Json>
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempt_count?: number
          created_at?: string
          endpoint_id?: string
          event?: string
          id?: string
          last_error?: string | null
          last_status?: number | null
          lease_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_retry_deliveries_endpoint_id_fkey"
            columns: ["endpoint_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      worker_tasks: {
        Row: {
          allowed_paths: string[]
          assigned_by: string | null
          created_at: string
          description: string | null
          id: string
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_paths?: string[]
          assigned_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          status?: string
          title: string
          user_id: string
        }
        Update: {
          allowed_paths?: string[]
          assigned_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ab_normal_cdf: { Args: { _z: number }; Returns: number }
      ab_proportion_p_value: {
        Args: { _a: number; _b: number; _n_a: number; _n_b: number }
        Returns: number
      }
      add_suppressions: {
        Args: { _reason: string; _source: string; _values: string[] }
        Returns: number
      }
      advance_campaign_waves: { Args: { _server: string }; Returns: undefined }
      agent_campaign_holds: { Args: { _server: string }; Returns: string[] }
      agent_campaign_releases: {
        Args: { _ids: string[]; _server: string }
        Returns: string[]
      }
      agent_confirm_suppressions: {
        Args: { _ids: string[]; _server: string }
        Returns: string[]
      }
      agent_may_inject: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_approved: {
        Args: { _id: string; _revision: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_approval: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_calendar: {
        Args: { _id: string; _revision: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_domain_quota: {
        Args: { _id: string; _revision: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_placement: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_retries: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_send_window: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_sponsor_preferences: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_before_waves: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_may_inject_marketing: {
        Args: { _id: string; _server: string }
        Returns: boolean
      }
      agent_provider_holds: {
        Args: { _server: string }
        Returns: {
          campaign: string
          domain: string
          until_at: string
        }[]
      }
      approve_scheduled_campaign: {
        Args: { _campaign: string; _revision: string }
        Returns: boolean
      }
      archive_campaign_version: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _source: string
        }
        Returns: undefined
      }
      autopilot_decision: {
        Args: {
          _bounce: number
          _complaint: number
          _deferred: number
          _delivered: number
          _sample: number
        }
        Returns: string
      }
      build_daily_report_snapshot: { Args: { _end: string }; Returns: Json }
      campaign_audience_page:
        | {
            Args: { _after: string; _list: string; _with_time_zone: boolean }
            Returns: {
              email: string
              first_name: string
              id: string
              suppressed: boolean
              time_zone: string
            }[]
          }
        | {
            Args: {
              _after: string
              _digest: boolean
              _list: string
              _with_time_zone: boolean
            }
            Returns: {
              email: string
              first_name: string
              format_excluded: boolean
              id: string
              suppressed: boolean
              time_zone: string
            }[]
          }
      campaign_can_claim: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _server: string
        }
        Returns: boolean
      }
      campaign_job_ready: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_job_ready_before_ab_holdout: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_job_ready_before_approval: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_job_ready_before_calendar: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_job_ready_before_deadline: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_job_ready_before_domain_quota: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_message_ready: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _email: string
        }
        Returns: boolean
      }
      campaign_quiet_next: {
        Args: {
          _at: string
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _zone: string
        }
        Returns: string
      }
      campaign_recipient_provider: {
        Args: { _domain: string }
        Returns: string
      }
      campaign_retry_conflict: { Args: { _message: string }; Returns: boolean }
      campaign_retry_recipient_ok: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_retry_recipient_ok_before_deadline: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
          _message: Omit<
            Database["public"]["Tables"]["campaign_messages"]["Row"],
            Database["public"]["Tables"]["campaign_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      campaign_sender_quota_domain: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
        }
        Returns: string
      }
      campaign_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          campaign_id: string
          failed: number
          queued: number
          sent: number
        }[]
      }
      campaign_sunset_contacts: {
        Args: { _days: number; _ids: string[] }
        Returns: string[]
      }
      campaign_sunset_contacts_by_isp: {
        Args: { _ids: string[] }
        Returns: string[]
      }
      campaign_version_snapshot: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      campaign_version_snapshot_before_deadline: {
        Args: {
          _campaign: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      campaign_wave_ready: {
        Args: { _campaign: string; _email: string; _wave: number }
        Returns: boolean
      }
      can_work_operations_incidents: {
        Args: { _user: string }
        Returns: boolean
      }
      claim_campaign_messages: {
        Args: { _limit: number; _server: string }
        Returns: {
          available_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_revision: string | null
          clicked_at: string | null
          contact_id: string | null
          created_at: string
          delivery_state: string
          delivery_wave: number | null
          email: string
          error: string | null
          expired_at: string | null
          first_name: string | null
          id: string
          injection_uncertain_at: string | null
          opened_at: string | null
          permit_granted_at: string | null
          retry_of: string | null
          send_time_zone: string | null
          sent_at: string | null
          server_id: string
          status: string
          unsub_token: string
          variant: number | null
          verified_click_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_campaign_messages_before_ab_holdout: {
        Args: { _limit: number; _server: string }
        Returns: {
          available_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_revision: string | null
          clicked_at: string | null
          contact_id: string | null
          created_at: string
          delivery_state: string
          delivery_wave: number | null
          email: string
          error: string | null
          expired_at: string | null
          first_name: string | null
          id: string
          injection_uncertain_at: string | null
          opened_at: string | null
          permit_granted_at: string | null
          retry_of: string | null
          send_time_zone: string | null
          sent_at: string | null
          server_id: string
          status: string
          unsub_token: string
          variant: number | null
          verified_click_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_campaign_messages_before_deadline: {
        Args: { _limit: number; _server: string }
        Returns: {
          available_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_revision: string | null
          clicked_at: string | null
          contact_id: string | null
          created_at: string
          delivery_state: string
          delivery_wave: number | null
          email: string
          error: string | null
          expired_at: string | null
          first_name: string | null
          id: string
          injection_uncertain_at: string | null
          opened_at: string | null
          permit_granted_at: string | null
          retry_of: string | null
          send_time_zone: string | null
          sent_at: string | null
          server_id: string
          status: string
          unsub_token: string
          variant: number | null
          verified_click_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_campaign_messages_before_maintenance: {
        Args: { _limit: number; _server: string }
        Returns: {
          available_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_revision: string | null
          clicked_at: string | null
          contact_id: string | null
          created_at: string
          delivery_state: string
          delivery_wave: number | null
          email: string
          error: string | null
          expired_at: string | null
          first_name: string | null
          id: string
          injection_uncertain_at: string | null
          opened_at: string | null
          permit_granted_at: string | null
          retry_of: string | null
          send_time_zone: string | null
          sent_at: string | null
          server_id: string
          status: string
          unsub_token: string
          variant: number | null
          verified_click_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_campaign_messages_before_probe_cleanup: {
        Args: { _limit: number; _server: string }
        Returns: {
          available_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_revision: string | null
          clicked_at: string | null
          contact_id: string | null
          created_at: string
          delivery_state: string
          delivery_wave: number | null
          email: string
          error: string | null
          expired_at: string | null
          first_name: string | null
          id: string
          injection_uncertain_at: string | null
          opened_at: string | null
          permit_granted_at: string | null
          retry_of: string | null
          send_time_zone: string | null
          sent_at: string | null
          server_id: string
          status: string
          unsub_token: string
          variant: number | null
          verified_click_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_incident_notification: {
        Args: { _channel: string; _key: string }
        Returns: boolean
      }
      claim_server_operation: {
        Args: { _server: string }
        Returns: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          kind: string
          lease_token: string | null
          result: Json | null
          server_id: string
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "server_operations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_sponsor_link_checks: {
        Args: Record<PropertyKey, never>
        Returns: {
          baseline: Json
          campaign_id: string
          html: string
          lease_id: string
          offer_status: string
          tracking_url: string
        }[]
      }
      claim_ssh_install: {
        Args: { _relay: string }
        Returns: {
          actor_id: string
          completed_at: string | null
          created_at: string
          encrypted_payload: Json | null
          expires_at: string
          id: string
          lease_expires_at: string | null
          lease_token: string | null
          pending_token_hash: string | null
          relay_id: string
          result_code: string | null
          server_id: string
          stage: string
          status: string
          target_ip: string
        }[]
        SetofOptions: {
          from: "*"
          to: "ssh_install_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_vps_probe: {
        Args: { _server: string }
        Returns: {
          completed_at: string | null
          created_at: string
          expires_at: string
          id: string
          lease_token: string | null
          result: Json | null
          server_id: string
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "vps_probes"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_webhook_retries: {
        Args: { _limit?: number }
        Returns: {
          attempt_count: number
          created_at: string
          endpoint_id: string
          event: string
          id: string
          last_error: string | null
          last_status: number | null
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "webhook_retry_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      close_campaign_if_idle: {
        Args: { _campaign: string; _server: string }
        Returns: undefined
      }
      close_expired_campaign: {
        Args: { _campaign: string }
        Returns: undefined
      }
      confirm_contact_subscription: {
        Args: {
          _email: string
          _list: string
          _proof_payload?: string
          _proof_signature?: string
          _token_hash: string
        }
        Returns: string
      }
      confirm_purchase_offers: {
        Args: {
          _hash: string
          _statement: string
          _topics: string[]
          _weekly: boolean
        }
        Returns: string
      }
      confirm_sender_profile_code: {
        Args: {
          _actor: string
          _email: string
          _hash: string
          _profile: string
        }
        Returns: string
      }
      contact_segment_matches: {
        Args: {
          _contact: Omit<
            Database["public"]["Tables"]["contacts"]["Row"],
            Database["public"]["Tables"]["contacts"]["ComputedFields"]
          >
          _preference: string
          _provider: string
        }
        Returns: boolean
      }
      decide_ab_winners: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      delivery_engagement_anomalies: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted: number
          baseline_accepted: number
          baseline_campaigns: number
          baseline_engaged: number
          campaign_id: string
          campaign_name: string
          engaged: number
          first_at: string
          isp: string
        }[]
      }
      delivery_engagement_cohort: {
        Args: { _campaign: string; _isp: string }
        Returns: {
          accepted: number
          engaged: number
          first_at: string
          last_at: string
        }[]
      }
      delivery_log_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          bounced: number
          complaints: number
          deferred: number
          delivered: number
          events: number
        }[]
      }
      discard_suppressed_campaign_messages: {
        Args: { _campaign: string; _only_message?: string; _server: string }
        Returns: number
      }
      enqueue_server_operation: {
        Args: { _actor: string; _kind: string; _server: string }
        Returns: string
      }
      enqueue_ssh_install: {
        Args: {
          _actor: string
          _hash: string
          _ip: string
          _payload: Json
          _relay: string
          _server: string
        }
        Returns: string
      }
      erase_contact_data: { Args: { _email_md5: string }; Returns: Json }
      evaluate_autonomous_warmup: { Args: { _server: string }; Returns: number }
      expire_campaign_messages: {
        Args: { _campaign?: string; _limit?: number; _server?: string }
        Returns: number
      }
      filter_contact_segment_page: {
        Args: {
          _ids: string[]
          _list: string
          _preference: string
          _provider: string
        }
        Returns: string[]
      }
      finance_campaign_deliveries: {
        Args: { _from: string; _to: string }
        Returns: {
          campaign_id: string
          campaign_name: string
          delivered: number
        }[]
      }
      finance_campaign_metrics: {
        Args: { _from: string; _to: string }
        Returns: {
          account_id: string
          campaign_id: string
          campaign_name: string
          delivered: number
        }[]
      }
      find_campaign_duplicates: {
        Args: {
          _as_of: string
          _body: string
          _offer: string
          _recipients: string[]
        }
        Returns: {
          matches: Json
          overlap: number
        }[]
      }
      finish_campaign_unsubscribe_probe: {
        Args: { _http_ok: boolean; _probe: string }
        Returns: boolean
      }
      finish_operational_job: {
        Args: { _duration_ms: number; _id: string; _success: boolean }
        Returns: boolean
      }
      finish_sponsor_link_check: {
        Args: {
          _alert: boolean
          _baseline: Json
          _campaign: string
          _lease: string
          _result: Json
        }
        Returns: boolean
      }
      forecast_campaign_conflicts: {
        Args: {
          _as_of: string
          _cap_hours: number
          _draft_deadline?: string
          _priority: number
          _recipients: Json
          _server: string
          _window_end: number
          _window_start: number
        }
        Returns: {
          campaigns: Json
          draft_at_risk: number
          overlap: number
        }[]
      }
      forecast_sender_domain_draft_days: {
        Args: {
          _deadline: string
          _slots: Json
          _window_end: number
          _window_start: number
        }
        Returns: {
          day: string
          eligible: boolean
          volume: number
        }[]
      }
      forecast_sender_domain_queue: {
        Args: { _as_of: string; _domain: string; _through: string }
        Returns: {
          cohorts: Json
          daily_limit: number
          used: number
        }[]
      }
      generate_daily_report: {
        Args: { _date: string }
        Returns: {
          generated_at: string
          notification_state: string
          report: NonNullable<Json>
          report_date: string
        }[]
        SetofOptions: {
          from: "*"
          to: "daily_reports"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      has_recent_delivery_engagement: {
        Args: { _days: number; _email: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_contacts_with_time_zones: {
        Args: { _contacts: Json; _list: string }
        Returns: undefined
      }
      ingest_attributed_delivery_events: {
        Args: { _events: Json; _server: string }
        Returns: number
      }
      ingest_delivery_events: {
        Args: { _events: Json; _server: string }
        Returns: number
      }
      issue_sender_profile_code: {
        Args: {
          _actor: string
          _code: string
          _email: string
          _hash: string
          _profile: string
          _server: string
        }
        Returns: string
      }
      lease_campaign_duplicate_review: {
        Args: {
          _body: string
          _offer: string
          _renew?: boolean
          _token: string
        }
        Returns: boolean
      }
      list_sponsor_brands: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      log_sponsor_postback_rejection: {
        Args: { _account: string; _reason: string; _reference_hash: string }
        Returns: undefined
      }
      manage_operations_incident: {
        Args: {
          _action: string
          _actor: string
          _assignee?: string
          _id: string
          _note?: string
        }
        Returns: boolean
      }
      mark_scheduled_audience_change: {
        Args: { _campaigns: string[]; _preparing?: boolean }
        Returns: undefined
      }
      operations_incident_assignees: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          label: string
        }[]
      }
      prepare_campaign_unsubscribe_probe: {
        Args: { _campaign: string }
        Returns: {
          id: string
          token: string
        }[]
      }
      preview_contact_segment: {
        Args: {
          _list: string
          _preference: string
          _provider: string
          _segment: string
        }
        Returns: {
          entering: number
          leaving: number
          next: number
          previous: number
          revision: string
        }[]
      }
      provider_smtp_policy: {
        Args: { _code: number; _detail: string; _provider: string }
        Returns: string
      }
      read_agent_sender_profile_codes: {
        Args: { _ids: string[]; _server: string }
        Returns: {
          code: string
          message_id: string
        }[]
      }
      read_autopilot_yield: { Args: Record<PropertyKey, never>; Returns: Json }
      read_campaign_deadline: {
        Args: { _campaign: string }
        Returns: {
          deadline_reached: boolean
          expired: number
          send_expires_at: string
        }[]
      }
      read_campaign_delivery_by_domain: {
        Args: { _campaign: string }
        Returns: {
          accepted: number
          bounced: number
          claimed: number
          complained: number
          deferred: number
          domain: string
          injected: number
          injection_failed: number
          oldest_due_at: string
          queued: number
        }[]
      }
      read_campaign_delivery_reconciliation: {
        Args: { _campaign: string }
        Returns: {
          excluded_before: number
          observed_at: string
          outcomes: Json
          planned: number
          retries: number
          tracked: number
        }[]
      }
      read_campaign_outcome_comparison: {
        Args: { _left: string; _right: string }
        Returns: Json
      }
      read_campaign_queue_priority: {
        Args: { _campaign: string }
        Returns: {
          label: string
          per_minute: number
          priority: number
          reserved: number
          server_id: string
          waiting_reason: string
        }[]
      }
      read_campaign_queue_priority_before_maintenance: {
        Args: { _campaign: string }
        Returns: {
          label: string
          per_minute: number
          priority: number
          reserved: number
          server_id: string
          waiting_reason: string
        }[]
      }
      read_campaign_retry_status: {
        Args: { _campaign: string }
        Returns: {
          confirmed: number
          uncertain: number
        }[]
      }
      read_campaign_sender_domain_quota: {
        Args: { _campaign: string }
        Returns: {
          daily_limit: number
          domain: string
          exhausted: boolean
          reset_at: string
          used: number
          waiting: boolean
        }[]
      }
      read_campaign_smtp_scans: {
        Args: { _campaign: string }
        Returns: {
          current_scan: boolean
          label: string
          last_event_at: string
          observed_through: string
          reported_at: string
          server_id: string
        }[]
      }
      read_campaign_unsubscribe_reasons: {
        Args: Record<PropertyKey, never>
        Returns: {
          reason: string
          total: number
        }[]
      }
      read_campaign_wave_status: {
        Args: { _campaign: string }
        Returns: {
          accepted: number
          bounced: number
          complaints: number
          deferred: number
          planned: number
          provider: string
          remaining: number
          state: string
          wave: number
        }[]
      }
      read_campaign_wave_status_before_smtp_checks: {
        Args: { _campaign: string }
        Returns: {
          accepted: number
          bounced: number
          complaints: number
          deferred: number
          planned: number
          provider: string
          remaining: number
          state: string
          wave: number
        }[]
      }
      read_contact_history: { Args: { _email: string }; Returns: Json }
      read_contact_list_insights: { Args: { _list: string }; Returns: Json }
      read_contact_subscription_proofs: {
        Args: { _email: string; _list: string }
        Returns: {
          confirmed_at: string
          proof_payload: string
          proof_signature: string
          token_hash: string
        }[]
      }
      read_offer_contact_cohorts: {
        Args: { _offer: string }
        Returns: {
          accepted: number
          month: string
          purchases: number
          unsubscribed: number
        }[]
      }
      read_operations_widgets: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      read_purchase_feedback: {
        Args: { _hash: string }
        Returns: {
          can_subscribe: boolean
          confirmed: boolean
          review_url: string
        }[]
      }
      read_recipient_preferences: { Args: { _token: string }; Returns: Json }
      read_recipient_sponsor_options: {
        Args: { _scope: string; _token: string }
        Returns: {
          blocked: boolean
          id: string
          name: string
        }[]
      }
      read_scheduled_campaign_approval: {
        Args: { _campaign: string }
        Returns: {
          amp_html: string
          approved_at: string
          changes: string[]
          from_email: string
          from_name: string
          html: string
          list_name: string
          outdated_agents: string[]
          pending: boolean
          pool: string
          recipient_count: number
          reply_to: string
          revision: string
          routing_mismatch: boolean
          scheduled_at: string
          servers: string[]
          sponsor_url: string
          subject: string
          variants: Json
        }[]
      }
      read_sender_domain_quota: {
        Args: { _domain: string }
        Returns: {
          daily_limit: number
          domain: string
          exhausted: boolean
          reset_at: string
          used: number
        }[]
      }
      read_sent_campaign_journey: {
        Args: { _campaign: string; _page?: number }
        Returns: Json
      }
      read_server_maintenance: {
        Args: { _server: string }
        Returns: {
          claimed: number
          kumo_messages: number
          maintenance_since: string
          queued: number
          ready: boolean
        }[]
      }
      read_sponsor_buyers: {
        Args: { _offer: string; _offset: number }
        Returns: {
          email: string
          last_purchase_at: string
          purchases: number
          subscribed: boolean
          thank_you_status: string
        }[]
      }
      read_sponsor_conversion_reconciliation: {
        Args: { _campaign: string; _from: string; _offset: number; _to: string }
        Returns: Json
      }
      read_sponsor_delivery_quality: {
        Args: { _offer: string }
        Returns: {
          accepted: number
          complaints: number
          hard_bounces: number
          source: string
          unsubscribes: number
        }[]
      }
      read_sponsor_offer_brand: { Args: { _offer: string }; Returns: string }
      read_sponsor_offer_widgets: { Args: { _offer: string }; Returns: Json }
      read_sponsor_purchase_reviews: {
        Args: { _offer: string }
        Returns: {
          average_rating: number
          total: number
        }[]
      }
      read_weekly_operations_report: { Args: { _now?: string }; Returns: Json }
      receipt_ssh_install: {
        Args: {
          _code: string
          _job: string
          _lease: string
          _relay: string
          _stage: string
        }
        Returns: boolean
      }
      recipient_fatigue_until: {
        Args: { _at: string; _message: string; _recipient: string }
        Returns: string
      }
      reconcile_campaign_injections: {
        Args: { _receipts: Json; _server: string }
        Returns: number
      }
      record_agent_smtp_scan: {
        Args: { _server: string; _through: string }
        Returns: boolean
      }
      record_caddy_probe: {
        Args: { _checked_at: string; _healthy: boolean }
        Returns: string
      }
      record_campaign_unsubscribe_reason: {
        Args: { _reason: string; _token: string }
        Returns: boolean
      }
      record_sender_profile_reply: {
        Args: {
          _domain: string
          _message: string
          _received_at: string
          _source_hash: string
          _token_hash: string
        }
        Returns: string
      }
      record_server_config_revision: {
        Args: { _hash: string; _server: string }
        Returns: boolean
      }
      record_sponsor_postback: {
        Args: {
          _account: string
          _amount: number
          _by: string
          _campaign: string
          _currency: string
          _description: string
          _external_id: string
          _offer: string
          _status: string
        }
        Returns: boolean
      }
      record_sponsor_purchase_postback: {
        Args: {
          _account: string
          _amount: number
          _by: string
          _campaign: string
          _click_id: string
          _currency: string
          _description: string
          _event: string
          _external_id: string
          _offer: string
          _public_origin: string
          _purchase_status: string
          _status: string
        }
        Returns: boolean
      }
      record_sponsor_purchase_review: {
        Args: { _comment: string; _hash: string; _rating: number }
        Returns: boolean
      }
      record_vendor_invoice_payment: {
        Args: {
          _actor: string
          _amount: number
          _currency: string
          _invoice: string
          _paid_on: string
          _reference: string
        }
        Returns: boolean
      }
      register_verified_campaign_click: {
        Args: { _id: string }
        Returns: string
      }
      release_campaign_duplicate_review: {
        Args: { _token: string }
        Returns: undefined
      }
      release_campaign_provider: {
        Args: { _campaign: string; _provider: string }
        Returns: boolean
      }
      release_campaign_provider_before_https: {
        Args: { _campaign: string; _provider: string }
        Returns: boolean
      }
      restore_email_template_version: {
        Args: { _id: string; _version: number }
        Returns: {
          id: string
          version: number
        }[]
      }
      retry_confirmed_campaign_messages: {
        Args: { _campaign: string }
        Returns: {
          excluded: number
          requeued: number
          uncertain: number
        }[]
      }
      revoke_ssh_relay: { Args: { _relay: string }; Returns: boolean }
      save_email_template: {
        Args: { _html: string; _id: string; _name: string; _subject: string }
        Returns: {
          id: string
          version: number
        }[]
      }
      sender_domain_quota_available: {
        Args: { _day: string; _domain: string }
        Returns: boolean
      }
      sender_profile_binding_available: {
        Args: { _email: string; _server: string }
        Returns: boolean
      }
      sender_profile_usable: {
        Args: {
          _from_email: string
          _from_name: string
          _profile: string
          _reply_to: string
          _server: string
        }
        Returns: boolean
      }
      set_campaign_no_send_day: {
        Args: { _day: string; _reason: string }
        Returns: boolean
      }
      set_recipient_digest: { Args: { _token: string }; Returns: string }
      set_recipient_preferences: {
        Args: { _token: string; _weekly: boolean }
        Returns: string
      }
      set_recipient_snooze: {
        Args: { _days: number; _token: string }
        Returns: string
      }
      set_recipient_sponsor_option: {
        Args: {
          _blocked: boolean
          _brand: string
          _scope: string
          _token: string
        }
        Returns: string
      }
      set_recipient_topics: {
        Args: { _token: string; _topics: string[] }
        Returns: string
      }
      set_sender_domain_quota: {
        Args: { _daily_limit: number; _domain: string }
        Returns: boolean
      }
      set_server_campaign_capacity: {
        Args: { _per_minute: number; _server: string }
        Returns: boolean
      }
      set_server_maintenance: {
        Args: { _enabled: boolean; _server: string }
        Returns: boolean
      }
      set_sponsor_offer_brand: {
        Args: { _name: string; _offer: string }
        Returns: boolean
      }
      skip_sponsor_followups: {
        Args: { _message?: string; _offer: string; _recipient: string }
        Returns: undefined
      }
      smtp_scan_current: { Args: { _server: string }; Returns: boolean }
      source_isp_history: {
        Args: { _domains: string[]; _server: string }
        Returns: {
          delivered: number
          domain: string
          sample: number
          server_id: string
          source_ipv4: string
        }[]
      }
      sponsor_followup_blocked_contacts: {
        Args: { _ids: string[]; _offer: string }
        Returns: string[]
      }
      sponsor_preference_blocked_contacts: {
        Args: { _brand: string; _ids: string[] }
        Returns: string[]
      }
      sponsor_preference_recipient: {
        Args: { _scope: string; _token: string }
        Returns: {
          brand_id: string
          recipient_md5: string
        }[]
      }
      start_campaign_placement_monitor: {
        Args: {
          _campaign: string
          _expires: string
          _placement: string
          _seeds: Json
          _server: string
          _token: string
        }
        Returns: undefined
      }
      start_campaign_preflight: {
        Args: {
          _campaign: string
          _expires: string
          _placement: string
          _seeds: Json
          _server: string
          _token: string
        }
        Returns: undefined
      }
      start_operational_job: { Args: { _job: string }; Returns: string }
      sync_operations_incidents: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      sync_stalled_campaign_incidents: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      unsubscribe_campaign_message: {
        Args: { _server?: string; _token: string }
        Returns: {
          campaign_id: string
          email: string
          newly_suppressed: boolean
        }[]
      }
    }
    Enums: {
      app_role: "superadmin" | "worker"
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
      app_role: ["superadmin", "worker"],
    },
  },
} as const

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
      announcements: {
        Row: {
          body: string
          branch_id: string | null
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          organization_id: string
          priority: string
          published_at: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          organization_id: string
          priority?: string
          published_at?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          organization_id?: string
          priority?: string
          published_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_steps: {
        Row: {
          approver_role_id: string | null
          approver_type: string
          approver_user_id: string | null
          created_at: string
          id: string
          organization_id: string
          require_all: boolean
          step_order: number
          updated_at: string
          workflow_id: string
        }
        Insert: {
          approver_role_id?: string | null
          approver_type: string
          approver_user_id?: string | null
          created_at?: string
          id?: string
          organization_id: string
          require_all?: boolean
          step_order: number
          updated_at?: string
          workflow_id: string
        }
        Update: {
          approver_role_id?: string | null
          approver_type?: string
          approver_user_id?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          require_all?: boolean
          step_order?: number
          updated_at?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_steps_approver_role_id_fkey"
            columns: ["approver_role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_steps_approver_user_id_fkey"
            columns: ["approver_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_steps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_steps_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "approval_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_workflows: {
        Row: {
          branch_id: string | null
          created_at: string
          department_id: string | null
          entity_type: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          department_id?: string | null
          entity_type: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          department_id?: string | null
          entity_type?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_workflows_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_workflows_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_workflows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_adjustments: {
        Row: {
          adjustment_payload: Json
          adjustment_type: string
          approved_at: string | null
          approved_by: string | null
          branch_id: string | null
          created_at: string
          daily_summary_id: string | null
          employee_id: string
          id: string
          organization_id: string
          original_snapshot: Json
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          requested_by: string
          revert_reason: string | null
          reverted_at: string | null
          reverted_by: string | null
          status: string
          target_event_id: string | null
          target_exception_id: string | null
          updated_at: string
          work_date: string
        }
        Insert: {
          adjustment_payload?: Json
          adjustment_type: string
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string | null
          created_at?: string
          daily_summary_id?: string | null
          employee_id: string
          id?: string
          organization_id: string
          original_snapshot?: Json
          reason: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          requested_by: string
          revert_reason?: string | null
          reverted_at?: string | null
          reverted_by?: string | null
          status?: string
          target_event_id?: string | null
          target_exception_id?: string | null
          updated_at?: string
          work_date: string
        }
        Update: {
          adjustment_payload?: Json
          adjustment_type?: string
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string | null
          created_at?: string
          daily_summary_id?: string | null
          employee_id?: string
          id?: string
          organization_id?: string
          original_snapshot?: Json
          reason?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          requested_by?: string
          revert_reason?: string | null
          reverted_at?: string | null
          reverted_by?: string | null
          status?: string
          target_event_id?: string | null
          target_exception_id?: string | null
          updated_at?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_adjustments_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_daily_summary_id_fkey"
            columns: ["daily_summary_id"]
            isOneToOne: false
            referencedRelation: "attendance_daily_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_rejected_by_fkey"
            columns: ["rejected_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_reverted_by_fkey"
            columns: ["reverted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_target_event_id_fkey"
            columns: ["target_event_id"]
            isOneToOne: false
            referencedRelation: "attendance_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjustments_target_exception_id_fkey"
            columns: ["target_exception_id"]
            isOneToOne: false
            referencedRelation: "attendance_exceptions"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_calculation_runs: {
        Row: {
          branch_id: string | null
          completed_at: string | null
          created_at: string
          employee_ids: string[]
          engine_version: string
          error_message: string | null
          events_processed: number
          exceptions_raised: number
          id: string
          input_digest: string
          metadata: Json
          organization_id: string
          output_digest: string
          period_end: string
          period_start: string
          rule_snapshot_hash: string
          started_at: string
          status: string
          summaries_written: number
          trigger_type: string
          triggered_by: string | null
        }
        Insert: {
          branch_id?: string | null
          completed_at?: string | null
          created_at?: string
          employee_ids?: string[]
          engine_version: string
          error_message?: string | null
          events_processed?: number
          exceptions_raised?: number
          id?: string
          input_digest: string
          metadata?: Json
          organization_id: string
          output_digest: string
          period_end: string
          period_start: string
          rule_snapshot_hash: string
          started_at?: string
          status?: string
          summaries_written?: number
          trigger_type?: string
          triggered_by?: string | null
        }
        Update: {
          branch_id?: string | null
          completed_at?: string | null
          created_at?: string
          employee_ids?: string[]
          engine_version?: string
          error_message?: string | null
          events_processed?: number
          exceptions_raised?: number
          id?: string
          input_digest?: string
          metadata?: Json
          organization_id?: string
          output_digest?: string
          period_end?: string
          period_start?: string
          rule_snapshot_hash?: string
          started_at?: string
          status?: string
          summaries_written?: number
          trigger_type?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_calculation_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_calculation_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_calculation_runs_triggered_by_fkey"
            columns: ["triggered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_daily_summaries: {
        Row: {
          applied_adjustment_ids: string[]
          branch_id: string | null
          break_minutes: number
          calculated_at: string
          calculation_notes: Json
          calculation_run_id: string | null
          created_at: string
          duplicate_punch_count: number
          early_leave_minutes: number
          employee_id: string
          employee_timezone: string
          first_in_local: string | null
          first_in_offset: string | null
          first_in_utc: string | null
          gross_work_minutes: number
          has_adjustments: boolean
          has_open_exception: boolean
          holiday_name: string | null
          id: string
          is_holiday: boolean
          is_weekly_off: boolean
          last_out_local: string | null
          last_out_offset: string | null
          last_out_utc: string | null
          late_minutes: number
          net_work_minutes: number
          organization_id: string
          overtime_minutes: number
          punch_count: number
          rule_set_id: string | null
          scheduled_end_utc: string | null
          scheduled_minutes: number
          scheduled_start_utc: string | null
          shift_label: string | null
          shift_type: string | null
          status: string
          updated_at: string
          work_date: string
        }
        Insert: {
          applied_adjustment_ids?: string[]
          branch_id?: string | null
          break_minutes?: number
          calculated_at?: string
          calculation_notes?: Json
          calculation_run_id?: string | null
          created_at?: string
          duplicate_punch_count?: number
          early_leave_minutes?: number
          employee_id: string
          employee_timezone?: string
          first_in_local?: string | null
          first_in_offset?: string | null
          first_in_utc?: string | null
          gross_work_minutes?: number
          has_adjustments?: boolean
          has_open_exception?: boolean
          holiday_name?: string | null
          id?: string
          is_holiday?: boolean
          is_weekly_off?: boolean
          last_out_local?: string | null
          last_out_offset?: string | null
          last_out_utc?: string | null
          late_minutes?: number
          net_work_minutes?: number
          organization_id: string
          overtime_minutes?: number
          punch_count?: number
          rule_set_id?: string | null
          scheduled_end_utc?: string | null
          scheduled_minutes?: number
          scheduled_start_utc?: string | null
          shift_label?: string | null
          shift_type?: string | null
          status: string
          updated_at?: string
          work_date: string
        }
        Update: {
          applied_adjustment_ids?: string[]
          branch_id?: string | null
          break_minutes?: number
          calculated_at?: string
          calculation_notes?: Json
          calculation_run_id?: string | null
          created_at?: string
          duplicate_punch_count?: number
          early_leave_minutes?: number
          employee_id?: string
          employee_timezone?: string
          first_in_local?: string | null
          first_in_offset?: string | null
          first_in_utc?: string | null
          gross_work_minutes?: number
          has_adjustments?: boolean
          has_open_exception?: boolean
          holiday_name?: string | null
          id?: string
          is_holiday?: boolean
          is_weekly_off?: boolean
          last_out_local?: string | null
          last_out_offset?: string | null
          last_out_utc?: string | null
          late_minutes?: number
          net_work_minutes?: number
          organization_id?: string
          overtime_minutes?: number
          punch_count?: number
          rule_set_id?: string | null
          scheduled_end_utc?: string | null
          scheduled_minutes?: number
          scheduled_start_utc?: string | null
          shift_label?: string | null
          shift_type?: string | null
          status?: string
          updated_at?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_daily_summaries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_daily_summaries_calculation_run_id_fkey"
            columns: ["calculation_run_id"]
            isOneToOne: false
            referencedRelation: "attendance_calculation_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_daily_summaries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_daily_summaries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_daily_summaries_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "attendance_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_events: {
        Row: {
          branch_id: string | null
          classification_reason: string | null
          classified_direction: string
          created_at: string
          device_direction: string
          device_id: string | null
          device_local_timestamp: string | null
          device_timezone: string
          device_timezone_offset: string | null
          device_transaction_id: string | null
          duplicate_of_event_id: string | null
          employee_id: string | null
          employee_local_date: string
          employee_timezone: string
          event_source: string
          id: string
          is_duplicate: boolean
          occurred_at_utc: string
          organization_id: string
          payload_hash: string
          raw_payload: Json
          raw_transaction_id: string | null
          server_received_at_utc: string
          sync_delay_seconds: number
          verification_mode: string
          work_date: string | null
        }
        Insert: {
          branch_id?: string | null
          classification_reason?: string | null
          classified_direction?: string
          created_at?: string
          device_direction?: string
          device_id?: string | null
          device_local_timestamp?: string | null
          device_timezone?: string
          device_timezone_offset?: string | null
          device_transaction_id?: string | null
          duplicate_of_event_id?: string | null
          employee_id?: string | null
          employee_local_date: string
          employee_timezone?: string
          event_source: string
          id?: string
          is_duplicate?: boolean
          occurred_at_utc: string
          organization_id: string
          payload_hash: string
          raw_payload?: Json
          raw_transaction_id?: string | null
          server_received_at_utc?: string
          sync_delay_seconds?: number
          verification_mode?: string
          work_date?: string | null
        }
        Update: {
          branch_id?: string | null
          classification_reason?: string | null
          classified_direction?: string
          created_at?: string
          device_direction?: string
          device_id?: string | null
          device_local_timestamp?: string | null
          device_timezone?: string
          device_timezone_offset?: string | null
          device_transaction_id?: string | null
          duplicate_of_event_id?: string | null
          employee_id?: string | null
          employee_local_date?: string
          employee_timezone?: string
          event_source?: string
          id?: string
          is_duplicate?: boolean
          occurred_at_utc?: string
          organization_id?: string
          payload_hash?: string
          raw_payload?: Json
          raw_transaction_id?: string | null
          server_received_at_utc?: string
          sync_delay_seconds?: number
          verification_mode?: string
          work_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_events_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_events_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_events_duplicate_of_event_id_fkey"
            columns: ["duplicate_of_event_id"]
            isOneToOne: false
            referencedRelation: "attendance_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_events_raw_transaction_id_fkey"
            columns: ["raw_transaction_id"]
            isOneToOne: true
            referencedRelation: "device_raw_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_exceptions: {
        Row: {
          branch_id: string | null
          calculation_run_id: string | null
          created_at: string
          daily_summary_id: string | null
          description: string
          employee_id: string | null
          event_id: string | null
          exception_type: string
          id: string
          metadata: Json
          minutes_impact: number
          organization_id: string
          resolved_by_adjustment_id: string | null
          severity: string
          status: string
          updated_at: string
          work_date: string
        }
        Insert: {
          branch_id?: string | null
          calculation_run_id?: string | null
          created_at?: string
          daily_summary_id?: string | null
          description: string
          employee_id?: string | null
          event_id?: string | null
          exception_type: string
          id?: string
          metadata?: Json
          minutes_impact?: number
          organization_id: string
          resolved_by_adjustment_id?: string | null
          severity?: string
          status?: string
          updated_at?: string
          work_date: string
        }
        Update: {
          branch_id?: string | null
          calculation_run_id?: string | null
          created_at?: string
          daily_summary_id?: string | null
          description?: string
          employee_id?: string | null
          event_id?: string | null
          exception_type?: string
          id?: string
          metadata?: Json
          minutes_impact?: number
          organization_id?: string
          resolved_by_adjustment_id?: string | null
          severity?: string
          status?: string
          updated_at?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_exceptions_adjustment_fk"
            columns: ["resolved_by_adjustment_id"]
            isOneToOne: false
            referencedRelation: "attendance_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_exceptions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_exceptions_calculation_run_id_fkey"
            columns: ["calculation_run_id"]
            isOneToOne: false
            referencedRelation: "attendance_calculation_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_exceptions_daily_summary_id_fkey"
            columns: ["daily_summary_id"]
            isOneToOne: false
            referencedRelation: "attendance_daily_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_exceptions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_exceptions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "attendance_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_exceptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_rule_sets: {
        Row: {
          auto_deduct_after_minutes: number
          auto_deduct_break_minutes: number
          branch_id: string | null
          break_mode: string
          code: string
          created_at: string
          created_by: string | null
          dedup_window_seconds: number
          delayed_sync_threshold_seconds: number
          department_id: string | null
          description: string | null
          early_leave_grace_minutes: number
          effective_from: string | null
          effective_to: string | null
          employee_id: string | null
          grace_deduction_mode: string
          half_day_threshold_minutes: number
          holiday_work_as_overtime: boolean
          holidays: Json
          id: string
          is_active: boolean
          is_default: boolean
          late_grace_minutes: number
          metadata: Json
          min_present_minutes: number
          name: string
          organization_id: string
          overtime_enabled: boolean
          overtime_grace_minutes: number
          overtime_threshold_minutes: number
          priority: number
          punch_classification_mode: string
          rotation_anchor_date: string | null
          rotation_cycle: Json
          round_overtime_minutes: boolean
          round_punches: boolean
          round_work_minutes: boolean
          rounding_interval_minutes: number
          rounding_mode: string
          schedule_blocks: Json
          scope_type: string
          shift_type: string
          timezone: string | null
          updated_at: string
          weekly_off_days: number[]
          weekly_off_work_as_overtime: boolean
        }
        Insert: {
          auto_deduct_after_minutes?: number
          auto_deduct_break_minutes?: number
          branch_id?: string | null
          break_mode?: string
          code: string
          created_at?: string
          created_by?: string | null
          dedup_window_seconds?: number
          delayed_sync_threshold_seconds?: number
          department_id?: string | null
          description?: string | null
          early_leave_grace_minutes?: number
          effective_from?: string | null
          effective_to?: string | null
          employee_id?: string | null
          grace_deduction_mode?: string
          half_day_threshold_minutes?: number
          holiday_work_as_overtime?: boolean
          holidays?: Json
          id?: string
          is_active?: boolean
          is_default?: boolean
          late_grace_minutes?: number
          metadata?: Json
          min_present_minutes?: number
          name: string
          organization_id: string
          overtime_enabled?: boolean
          overtime_grace_minutes?: number
          overtime_threshold_minutes?: number
          priority?: number
          punch_classification_mode?: string
          rotation_anchor_date?: string | null
          rotation_cycle?: Json
          round_overtime_minutes?: boolean
          round_punches?: boolean
          round_work_minutes?: boolean
          rounding_interval_minutes?: number
          rounding_mode?: string
          schedule_blocks?: Json
          scope_type?: string
          shift_type?: string
          timezone?: string | null
          updated_at?: string
          weekly_off_days?: number[]
          weekly_off_work_as_overtime?: boolean
        }
        Update: {
          auto_deduct_after_minutes?: number
          auto_deduct_break_minutes?: number
          branch_id?: string | null
          break_mode?: string
          code?: string
          created_at?: string
          created_by?: string | null
          dedup_window_seconds?: number
          delayed_sync_threshold_seconds?: number
          department_id?: string | null
          description?: string | null
          early_leave_grace_minutes?: number
          effective_from?: string | null
          effective_to?: string | null
          employee_id?: string | null
          grace_deduction_mode?: string
          half_day_threshold_minutes?: number
          holiday_work_as_overtime?: boolean
          holidays?: Json
          id?: string
          is_active?: boolean
          is_default?: boolean
          late_grace_minutes?: number
          metadata?: Json
          min_present_minutes?: number
          name?: string
          organization_id?: string
          overtime_enabled?: boolean
          overtime_grace_minutes?: number
          overtime_threshold_minutes?: number
          priority?: number
          punch_classification_mode?: string
          rotation_anchor_date?: string | null
          rotation_cycle?: Json
          round_overtime_minutes?: boolean
          round_punches?: boolean
          round_work_minutes?: boolean
          rounding_interval_minutes?: number
          rounding_mode?: string
          schedule_blocks?: Json
          scope_type?: string
          shift_type?: string
          timezone?: string | null
          updated_at?: string
          weekly_off_days?: number[]
          weekly_off_work_as_overtime?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "attendance_rule_sets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_rule_sets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_rule_sets_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_rule_sets_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_rule_sets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_segments: {
        Row: {
          branch_id: string | null
          calculation_run_id: string | null
          created_at: string
          daily_summary_id: string
          duration_minutes: number
          employee_id: string
          end_event_id: string | null
          end_local_timestamp: string | null
          end_time_utc: string | null
          id: string
          is_auto_deducted: boolean
          is_incomplete: boolean
          is_paid: boolean
          metadata: Json
          organization_id: string
          segment_index: number
          segment_type: string
          shift_block_label: string | null
          start_event_id: string | null
          start_local_timestamp: string | null
          start_time_utc: string | null
          work_date: string
        }
        Insert: {
          branch_id?: string | null
          calculation_run_id?: string | null
          created_at?: string
          daily_summary_id: string
          duration_minutes?: number
          employee_id: string
          end_event_id?: string | null
          end_local_timestamp?: string | null
          end_time_utc?: string | null
          id?: string
          is_auto_deducted?: boolean
          is_incomplete?: boolean
          is_paid?: boolean
          metadata?: Json
          organization_id: string
          segment_index: number
          segment_type: string
          shift_block_label?: string | null
          start_event_id?: string | null
          start_local_timestamp?: string | null
          start_time_utc?: string | null
          work_date: string
        }
        Update: {
          branch_id?: string | null
          calculation_run_id?: string | null
          created_at?: string
          daily_summary_id?: string
          duration_minutes?: number
          employee_id?: string
          end_event_id?: string | null
          end_local_timestamp?: string | null
          end_time_utc?: string | null
          id?: string
          is_auto_deducted?: boolean
          is_incomplete?: boolean
          is_paid?: boolean
          metadata?: Json
          organization_id?: string
          segment_index?: number
          segment_type?: string
          shift_block_label?: string | null
          start_event_id?: string | null
          start_local_timestamp?: string | null
          start_time_utc?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_segments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_segments_calculation_run_id_fkey"
            columns: ["calculation_run_id"]
            isOneToOne: false
            referencedRelation: "attendance_calculation_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_segments_daily_summary_id_fkey"
            columns: ["daily_summary_id"]
            isOneToOne: false
            referencedRelation: "attendance_daily_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_segments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_segments_end_event_id_fkey"
            columns: ["end_event_id"]
            isOneToOne: false
            referencedRelation: "attendance_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_segments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_segments_start_event_id_fkey"
            columns: ["start_event_id"]
            isOneToOne: false
            referencedRelation: "attendance_events"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: unknown
          metadata: Json
          organization_id: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: unknown
          metadata?: Json
          organization_id?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          metadata?: Json
          organization_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          city: string | null
          code: string
          country: string | null
          created_at: string
          id: string
          is_active: boolean
          is_headquarters: boolean
          latitude: number | null
          longitude: number | null
          name: string
          organization_id: string
          timezone: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          code: string
          country?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_headquarters?: boolean
          latitude?: number | null
          longitude?: number | null
          name: string
          organization_id: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          code?: string
          country?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_headquarters?: boolean
          latitude?: number | null
          longitude?: number | null
          name?: string
          organization_id?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_centers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          manager_employee_id: string | null
          name: string
          organization_id: string
          parent_id: string | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          manager_employee_id?: string | null
          name: string
          organization_id: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          manager_employee_id?: string | null
          name?: string
          organization_id?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_manager_employee_fk"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      device_capabilities: {
        Row: {
          capability_key: string
          capability_value: string
          created_at: string
          device_id: string | null
          device_model_id: string | null
          id: string
          organization_id: string | null
          updated_at: string
          verified: boolean
        }
        Insert: {
          capability_key: string
          capability_value: string
          created_at?: string
          device_id?: string | null
          device_model_id?: string | null
          id?: string
          organization_id?: string | null
          updated_at?: string
          verified?: boolean
        }
        Update: {
          capability_key?: string
          capability_value?: string
          created_at?: string
          device_id?: string | null
          device_model_id?: string | null
          id?: string
          organization_id?: string | null
          updated_at?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "device_capabilities_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_capabilities_device_model_id_fkey"
            columns: ["device_model_id"]
            isOneToOne: false
            referencedRelation: "device_models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_capabilities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_command_results: {
        Row: {
          cmd_return: string | null
          command_id: string
          command_seq: number
          device_id: string
          id: string
          organization_id: string
          raw_response: string
          received_at: string
          return_code: number
        }
        Insert: {
          cmd_return?: string | null
          command_id: string
          command_seq: number
          device_id: string
          id?: string
          organization_id: string
          raw_response: string
          received_at?: string
          return_code: number
        }
        Update: {
          cmd_return?: string | null
          command_id?: string
          command_seq?: number
          device_id?: string
          id?: string
          organization_id?: string
          raw_response?: string
          received_at?: string
          return_code?: number
        }
        Relationships: [
          {
            foreignKeyName: "device_command_results_command_id_fkey"
            columns: ["command_id"]
            isOneToOne: false
            referencedRelation: "device_commands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_command_results_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_command_results_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_commands: {
        Row: {
          acknowledged_at: string | null
          command_payload: string
          command_seq: number
          command_type: string
          created_at: string
          device_id: string
          dispatched_at: string | null
          expires_at: string
          id: string
          issued_by: string | null
          organization_id: string
          retry_count: number
          status: string
          updated_at: string
        }
        Insert: {
          acknowledged_at?: string | null
          command_payload: string
          command_seq?: number
          command_type: string
          created_at?: string
          device_id: string
          dispatched_at?: string | null
          expires_at?: string
          id?: string
          issued_by?: string | null
          organization_id: string
          retry_count?: number
          status?: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          command_payload?: string
          command_seq?: number
          command_type?: string
          created_at?: string
          device_id?: string
          dispatched_at?: string | null
          expires_at?: string
          id?: string
          issued_by?: string | null
          organization_id?: string
          retry_count?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_commands_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_commands_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_commands_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_credentials: {
        Row: {
          auth_scheme: string
          created_at: string
          created_by: string | null
          credential_prefix: string
          credential_version: number
          device_id: string
          encrypted_secret: string | null
          expires_at: string | null
          id: string
          last_nonce: string | null
          last_used_at: string | null
          organization_id: string
          rotated_at: string | null
          secret_hash: string
          status: string
          updated_at: string
        }
        Insert: {
          auth_scheme?: string
          created_at?: string
          created_by?: string | null
          credential_prefix: string
          credential_version?: number
          device_id: string
          encrypted_secret?: string | null
          expires_at?: string | null
          id?: string
          last_nonce?: string | null
          last_used_at?: string | null
          organization_id: string
          rotated_at?: string | null
          secret_hash: string
          status?: string
          updated_at?: string
        }
        Update: {
          auth_scheme?: string
          created_at?: string
          created_by?: string | null
          credential_prefix?: string
          credential_version?: number
          device_id?: string
          encrypted_secret?: string | null
          expires_at?: string | null
          id?: string
          last_nonce?: string | null
          last_used_at?: string | null
          organization_id?: string
          rotated_at?: string | null
          secret_hash?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_credentials_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_credentials_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_credentials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_employee_mappings: {
        Row: {
          created_at: string
          device_employee_identifier: string
          device_id: string
          employee_id: string
          id: string
          last_synced_at: string | null
          organization_id: string
          sync_status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          device_employee_identifier: string
          device_id: string
          employee_id: string
          id?: string
          last_synced_at?: string | null
          organization_id: string
          sync_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          device_employee_identifier?: string
          device_id?: string
          employee_id?: string
          id?: string
          last_synced_at?: string | null
          organization_id?: string
          sync_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_employee_mappings_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_employee_mappings_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_employee_mappings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_heartbeats: {
        Row: {
          device_id: string
          device_serial_number: string
          employee_count: number | null
          face_count: number | null
          fingerprint_count: number | null
          firmware_version: string | null
          id: string
          ip_address: string | null
          organization_id: string
          payload: Json
          received_at: string
          transaction_count: number | null
        }
        Insert: {
          device_id: string
          device_serial_number: string
          employee_count?: number | null
          face_count?: number | null
          fingerprint_count?: number | null
          firmware_version?: string | null
          id?: string
          ip_address?: string | null
          organization_id: string
          payload?: Json
          received_at?: string
          transaction_count?: number | null
        }
        Update: {
          device_id?: string
          device_serial_number?: string
          employee_count?: number | null
          face_count?: number | null
          fingerprint_count?: number | null
          firmware_version?: string | null
          id?: string
          ip_address?: string | null
          organization_id?: string
          payload?: Json
          received_at?: string
          transaction_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "device_heartbeats_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_heartbeats_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_models: {
        Row: {
          created_at: string
          device_type: string
          display_name: string
          id: string
          is_active: boolean
          limitations: string | null
          max_logs: number | null
          max_users: number | null
          model_code: string
          push_version: string | null
          supported_protocols: string[]
          supports_biometric_sync: boolean
          supports_photo: boolean
          updated_at: string
          vendor: string
        }
        Insert: {
          created_at?: string
          device_type: string
          display_name: string
          id?: string
          is_active?: boolean
          limitations?: string | null
          max_logs?: number | null
          max_users?: number | null
          model_code: string
          push_version?: string | null
          supported_protocols?: string[]
          supports_biometric_sync?: boolean
          supports_photo?: boolean
          updated_at?: string
          vendor?: string
        }
        Update: {
          created_at?: string
          device_type?: string
          display_name?: string
          id?: string
          is_active?: boolean
          limitations?: string | null
          max_logs?: number | null
          max_users?: number | null
          model_code?: string
          push_version?: string | null
          supported_protocols?: string[]
          supports_biometric_sync?: boolean
          supports_photo?: boolean
          updated_at?: string
          vendor?: string
        }
        Relationships: []
      }
      device_raw_transactions: {
        Row: {
          device_id: string
          device_serial_number: string
          device_timestamp_raw: string
          device_timestamp_utc: string
          device_timezone: string
          device_transaction_id: string | null
          employee_device_identifier: string
          employee_id: string | null
          id: string
          organization_id: string
          payload_hash: string
          processing_status: string
          punch_state_raw: string | null
          punch_type: string
          raw_payload: string
          server_received_at: string
          verification_mode: string
          verify_mode_raw: string | null
          work_code: string | null
        }
        Insert: {
          device_id: string
          device_serial_number: string
          device_timestamp_raw: string
          device_timestamp_utc: string
          device_timezone?: string
          device_transaction_id?: string | null
          employee_device_identifier: string
          employee_id?: string | null
          id?: string
          organization_id: string
          payload_hash: string
          processing_status?: string
          punch_state_raw?: string | null
          punch_type?: string
          raw_payload: string
          server_received_at?: string
          verification_mode?: string
          verify_mode_raw?: string | null
          work_code?: string | null
        }
        Update: {
          device_id?: string
          device_serial_number?: string
          device_timestamp_raw?: string
          device_timestamp_utc?: string
          device_timezone?: string
          device_transaction_id?: string | null
          employee_device_identifier?: string
          employee_id?: string | null
          id?: string
          organization_id?: string
          payload_hash?: string
          processing_status?: string
          punch_state_raw?: string | null
          punch_type?: string
          raw_payload?: string
          server_received_at?: string
          verification_mode?: string
          verify_mode_raw?: string | null
          work_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_raw_transactions_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_raw_transactions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_raw_transactions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_sync_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          device_id: string
          error_message: string | null
          id: string
          job_type: string
          metadata: Json
          organization_id: string
          records_deduplicated: number
          records_failed: number
          records_inserted: number
          records_received: number
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          device_id: string
          error_message?: string | null
          id?: string
          job_type: string
          metadata?: Json
          organization_id: string
          records_deduplicated?: number
          records_failed?: number
          records_inserted?: number
          records_received?: number
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          device_id?: string
          error_message?: string | null
          id?: string
          job_type?: string
          metadata?: Json
          organization_id?: string
          records_deduplicated?: number
          records_failed?: number
          records_inserted?: number
          records_received?: number
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_sync_jobs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_sync_logs: {
        Row: {
          created_at: string
          details: Json
          device_id: string | null
          device_serial_number: string | null
          direction: string
          endpoint: string
          id: string
          level: string
          message: string
          organization_id: string | null
          sync_job_id: string | null
        }
        Insert: {
          created_at?: string
          details?: Json
          device_id?: string | null
          device_serial_number?: string | null
          direction: string
          endpoint: string
          id?: string
          level?: string
          message: string
          organization_id?: string | null
          sync_job_id?: string | null
        }
        Update: {
          created_at?: string
          details?: Json
          device_id?: string | null
          device_serial_number?: string | null
          direction?: string
          endpoint?: string
          id?: string
          level?: string
          message?: string
          organization_id?: string | null
          sync_job_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_sync_logs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_logs_sync_job_id_fkey"
            columns: ["sync_job_id"]
            isOneToOne: false
            referencedRelation: "device_sync_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          active_status: string
          branch_id: string | null
          capabilities: Json
          connection_status: string
          connection_type: string
          created_at: string
          device_model_id: string | null
          device_name: string
          device_serial_number: string
          device_type: string
          firmware_version: string | null
          heartbeat_interval_seconds: number
          id: string
          is_active: boolean
          last_heartbeat_at: string | null
          last_ip_address: string | null
          last_op_stamp: string | null
          last_seen_at: string | null
          last_stamp: string | null
          last_sync_at: string | null
          location_id: string | null
          model: string
          offline_threshold_seconds: number
          organization_id: string
          protocol: string
          registered_by: string | null
          timezone: string
          updated_at: string
        }
        Insert: {
          active_status?: string
          branch_id?: string | null
          capabilities?: Json
          connection_status?: string
          connection_type?: string
          created_at?: string
          device_model_id?: string | null
          device_name: string
          device_serial_number: string
          device_type: string
          firmware_version?: string | null
          heartbeat_interval_seconds?: number
          id?: string
          is_active?: boolean
          last_heartbeat_at?: string | null
          last_ip_address?: string | null
          last_op_stamp?: string | null
          last_seen_at?: string | null
          last_stamp?: string | null
          last_sync_at?: string | null
          location_id?: string | null
          model: string
          offline_threshold_seconds?: number
          organization_id: string
          protocol: string
          registered_by?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          active_status?: string
          branch_id?: string | null
          capabilities?: Json
          connection_status?: string
          connection_type?: string
          created_at?: string
          device_model_id?: string | null
          device_name?: string
          device_serial_number?: string
          device_type?: string
          firmware_version?: string | null
          heartbeat_interval_seconds?: number
          id?: string
          is_active?: boolean
          last_heartbeat_at?: string | null
          last_ip_address?: string | null
          last_op_stamp?: string | null
          last_seen_at?: string | null
          last_stamp?: string | null
          last_sync_at?: string | null
          location_id?: string | null
          model?: string
          offline_threshold_seconds?: number
          organization_id?: string
          protocol?: string
          registered_by?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devices_device_model_id_fkey"
            columns: ["device_model_id"]
            isOneToOne: false
            referencedRelation: "device_models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devices_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devices_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_documents: {
        Row: {
          created_at: string
          document_number: string | null
          document_type: string
          employee_id: string
          expires_on: string | null
          file_name: string | null
          file_size_bytes: number | null
          id: string
          issued_on: string | null
          mime_type: string | null
          organization_id: string
          status: string
          storage_bucket: string | null
          storage_path: string | null
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          document_number?: string | null
          document_type: string
          employee_id: string
          expires_on?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          issued_on?: string | null
          mime_type?: string | null
          organization_id: string
          status?: string
          storage_bucket?: string | null
          storage_path?: string | null
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          document_number?: string | null
          document_type?: string
          employee_id?: string
          expires_on?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          issued_on?: string | null
          mime_type?: string | null
          organization_id?: string
          status?: string
          storage_bucket?: string | null
          storage_path?: string | null
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          branch_id: string | null
          cost_center_id: string | null
          created_at: string
          department_id: string | null
          email: string | null
          employee_code: string
          first_name: string
          hire_date: string
          id: string
          is_active: boolean
          last_name: string
          location_id: string | null
          manager_id: string | null
          organization_id: string
          phone: string | null
          position_title: string | null
          status: string
          termination_date: string | null
          timezone: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          branch_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          department_id?: string | null
          email?: string | null
          employee_code: string
          first_name: string
          hire_date?: string
          id?: string
          is_active?: boolean
          last_name: string
          location_id?: string | null
          manager_id?: string | null
          organization_id: string
          phone?: string | null
          position_title?: string | null
          status?: string
          termination_date?: string | null
          timezone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          branch_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          department_id?: string | null
          email?: string | null
          employee_code?: string
          first_name?: string
          hire_date?: string
          id?: string
          is_active?: boolean
          last_name?: string
          location_id?: string | null
          manager_id?: string | null
          organization_id?: string
          phone?: string | null
          position_title?: string | null
          status?: string
          termination_date?: string | null
          timezone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          branch_id: string | null
          country_code: string | null
          created_at: string
          created_by: string | null
          description: string | null
          employee_id: string | null
          holiday_date: string
          holiday_year: number
          id: string
          is_paid: boolean
          is_recurring: boolean
          name: string
          organization_id: string
          overtime_multiplier: number
          scope: string
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          employee_id?: string | null
          holiday_date: string
          holiday_year: number
          id?: string
          is_paid?: boolean
          is_recurring?: boolean
          name: string
          organization_id: string
          overtime_multiplier?: number
          scope?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          employee_id?: string | null
          holiday_date?: string
          holiday_year?: number
          id?: string
          is_paid?: boolean
          is_recurring?: boolean
          name?: string
          organization_id?: string
          overtime_multiplier?: number
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holidays_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holidays_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holidays_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_accrual_logs: {
        Row: {
          accrual_month: number | null
          accrual_type: string
          accrual_year: number
          created_at: string
          created_by: string | null
          days_delta: number
          employee_id: string
          id: string
          leave_balance_id: string
          leave_type_id: string
          notes: string | null
          organization_id: string
        }
        Insert: {
          accrual_month?: number | null
          accrual_type: string
          accrual_year: number
          created_at?: string
          created_by?: string | null
          days_delta: number
          employee_id: string
          id?: string
          leave_balance_id: string
          leave_type_id: string
          notes?: string | null
          organization_id: string
        }
        Update: {
          accrual_month?: number | null
          accrual_type?: string
          accrual_year?: number
          created_at?: string
          created_by?: string | null
          days_delta?: number
          employee_id?: string
          id?: string
          leave_balance_id?: string
          leave_type_id?: string
          notes?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_accrual_logs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_accrual_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_accrual_logs_leave_balance_id_fkey"
            columns: ["leave_balance_id"]
            isOneToOne: false
            referencedRelation: "leave_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_accrual_logs_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_accrual_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_balances: {
        Row: {
          accrued_days: number
          adjusted_days: number
          balance_year: number
          carried_over_days: number
          created_at: string
          employee_id: string
          entitled_days: number
          id: string
          last_accrued_at: string | null
          leave_type_id: string
          organization_id: string
          pending_days: number
          updated_at: string
          used_days: number
        }
        Insert: {
          accrued_days?: number
          adjusted_days?: number
          balance_year: number
          carried_over_days?: number
          created_at?: string
          employee_id: string
          entitled_days?: number
          id?: string
          last_accrued_at?: string | null
          leave_type_id: string
          organization_id: string
          pending_days?: number
          updated_at?: string
          used_days?: number
        }
        Update: {
          accrued_days?: number
          adjusted_days?: number
          balance_year?: number
          carried_over_days?: number
          created_at?: string
          employee_id?: string
          entitled_days?: number
          id?: string
          last_accrued_at?: string | null
          leave_type_id?: string
          organization_id?: string
          pending_days?: number
          updated_at?: string
          used_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "leave_balances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balances_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balances_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          approval_history: Json
          attachment_url: string | null
          branch_id: string | null
          created_at: string
          created_by: string | null
          current_step: number
          employee_id: string
          end_date: string
          final_decision_at: string | null
          final_decision_by: string | null
          half_day_period: string | null
          id: string
          is_half_day: boolean
          leave_type_id: string
          organization_id: string
          reason: string
          rejection_reason: string | null
          start_date: string
          status: string
          total_days: number
          total_steps: number
          updated_at: string
          workflow_id: string | null
        }
        Insert: {
          approval_history?: Json
          attachment_url?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          current_step?: number
          employee_id: string
          end_date: string
          final_decision_at?: string | null
          final_decision_by?: string | null
          half_day_period?: string | null
          id?: string
          is_half_day?: boolean
          leave_type_id: string
          organization_id: string
          reason: string
          rejection_reason?: string | null
          start_date: string
          status?: string
          total_days: number
          total_steps?: number
          updated_at?: string
          workflow_id?: string | null
        }
        Update: {
          approval_history?: Json
          attachment_url?: string | null
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          current_step?: number
          employee_id?: string
          end_date?: string
          final_decision_at?: string | null
          final_decision_by?: string | null
          half_day_period?: string | null
          id?: string
          is_half_day?: boolean
          leave_type_id?: string
          organization_id?: string
          reason?: string
          rejection_reason?: string | null
          start_date?: string
          status?: string
          total_days?: number
          total_steps?: number
          updated_at?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_final_decision_by_fkey"
            columns: ["final_decision_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "approval_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_types: {
        Row: {
          allow_negative_balance: boolean
          category: string
          code: string
          color_hex: string
          created_at: string
          default_annual_days: number
          id: string
          is_active: boolean
          is_paid: boolean
          max_carryover_days: number
          min_notice_days: number
          monthly_accrual_days: number
          name: string
          organization_id: string
          requires_approval: boolean
          requires_document: boolean
          updated_at: string
        }
        Insert: {
          allow_negative_balance?: boolean
          category?: string
          code: string
          color_hex?: string
          created_at?: string
          default_annual_days?: number
          id?: string
          is_active?: boolean
          is_paid?: boolean
          max_carryover_days?: number
          min_notice_days?: number
          monthly_accrual_days?: number
          name: string
          organization_id: string
          requires_approval?: boolean
          requires_document?: boolean
          updated_at?: string
        }
        Update: {
          allow_negative_balance?: boolean
          category?: string
          code?: string
          color_hex?: string
          created_at?: string
          default_annual_days?: number
          id?: string
          is_active?: boolean
          is_paid?: boolean
          max_carryover_days?: number
          min_notice_days?: number
          monthly_accrual_days?: number
          name?: string
          organization_id?: string
          requires_approval?: boolean
          requires_document?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          allow_outside_geofence: boolean
          branch_id: string
          code: string
          created_at: string
          geofence_radius_meters: number | null
          id: string
          is_active: boolean
          is_project_site: boolean
          latitude: number | null
          longitude: number | null
          max_accuracy_meters: number
          name: string
          organization_id: string
          project_code: string | null
          require_photo_verification: boolean
          updated_at: string
        }
        Insert: {
          address?: string | null
          allow_outside_geofence?: boolean
          branch_id: string
          code: string
          created_at?: string
          geofence_radius_meters?: number | null
          id?: string
          is_active?: boolean
          is_project_site?: boolean
          latitude?: number | null
          longitude?: number | null
          max_accuracy_meters?: number
          name: string
          organization_id: string
          project_code?: string | null
          require_photo_verification?: boolean
          updated_at?: string
        }
        Update: {
          address?: string | null
          allow_outside_geofence?: boolean
          branch_id?: string
          code?: string
          created_at?: string
          geofence_radius_meters?: number | null
          id?: string
          is_active?: boolean
          is_project_site?: boolean
          latitude?: number | null
          longitude?: number | null
          max_accuracy_meters?: number
          name?: string
          organization_id?: string
          project_code?: string | null
          require_photo_verification?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          branch_ids: string[]
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          organization_id: string
          role_id: string
          status: string
          token_hash: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          branch_ids?: string[]
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id: string
          role_id: string
          status?: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          branch_ids?: string[]
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          role_id?: string
          status?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          created_at: string
          date_format: string
          features: Json
          id: string
          organization_id: string
          retention_days: number
          time_format: string
          timezone: string
          updated_at: string
          week_start_day: number
        }
        Insert: {
          created_at?: string
          date_format?: string
          features?: Json
          id?: string
          organization_id: string
          retention_days?: number
          time_format?: string
          timezone?: string
          updated_at?: string
          week_start_day?: number
        }
        Update: {
          created_at?: string
          date_format?: string
          features?: Json
          id?: string
          organization_id?: string
          retention_days?: number
          time_format?: string
          timezone?: string
          updated_at?: string
          week_start_day?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_subscriptions: {
        Row: {
          auto_suspend_on_expiry: boolean
          created_at: string
          ends_at: string | null
          id: string
          max_branches_override: number | null
          max_devices_override: number | null
          max_employees_override: number | null
          notes: string | null
          organization_id: string
          plan_id: string
          starts_at: string
          status: string
          suspension_reason: string | null
          trial_ends_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          auto_suspend_on_expiry?: boolean
          created_at?: string
          ends_at?: string | null
          id?: string
          max_branches_override?: number | null
          max_devices_override?: number | null
          max_employees_override?: number | null
          notes?: string | null
          organization_id: string
          plan_id: string
          starts_at?: string
          status?: string
          suspension_reason?: string | null
          trial_ends_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_suspend_on_expiry?: boolean
          created_at?: string
          ends_at?: string | null
          id?: string
          max_branches_override?: number | null
          max_devices_override?: number | null
          max_employees_override?: number | null
          notes?: string | null
          organization_id?: string
          plan_id?: string
          starts_at?: string
          status?: string
          suspension_reason?: string | null
          trial_ends_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_usage_snapshots: {
        Row: {
          active_branches: number
          active_devices: number
          active_employees: number
          active_memberships: number
          api_calls_mtd: number
          calculated_at: string
          id: string
          metadata: Json
          mobile_punches_mtd: number
          organization_id: string
          report_exports_mtd: number
          snapshot_date: string
        }
        Insert: {
          active_branches?: number
          active_devices?: number
          active_employees?: number
          active_memberships?: number
          api_calls_mtd?: number
          calculated_at?: string
          id?: string
          metadata?: Json
          mobile_punches_mtd?: number
          organization_id: string
          report_exports_mtd?: number
          snapshot_date?: string
        }
        Update: {
          active_branches?: number
          active_devices?: number
          active_employees?: number
          active_memberships?: number
          api_calls_mtd?: number
          calculated_at?: string
          id?: string
          metadata?: Json
          mobile_punches_mtd?: number
          organization_id?: string
          report_exports_mtd?: number
          snapshot_date?: string
        }
        Relationships: []
      }
      organizations: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          contact_email: string | null
          country_code: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          last_activity_at: string | null
          logo_bucket: string | null
          logo_mime_type: string | null
          logo_path: string | null
          logo_updated_at: string | null
          logo_url: string | null
          name: string
          slug: string
          status: string
          suspended_at: string | null
          suspended_by: string | null
          suspension_reason: string | null
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          contact_email?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          last_activity_at?: string | null
          logo_bucket?: string | null
          logo_mime_type?: string | null
          logo_path?: string | null
          logo_updated_at?: string | null
          logo_url?: string | null
          name: string
          slug: string
          status?: string
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          contact_email?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          last_activity_at?: string | null
          logo_bucket?: string | null
          logo_mime_type?: string | null
          logo_path?: string | null
          logo_updated_at?: string | null
          logo_url?: string | null
          name?: string
          slug?: string
          status?: string
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      overtime_requests: {
        Row: {
          approval_history: Json
          approved_minutes: number
          branch_id: string | null
          calculated_minutes: number
          created_at: string
          created_by: string | null
          current_step: number
          employee_id: string
          end_time: string | null
          id: string
          organization_id: string
          overtime_rule_id: string | null
          reason: string
          requested_minutes: number
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          start_time: string | null
          status: string
          total_steps: number
          updated_at: string
          work_date: string
          workflow_id: string | null
        }
        Insert: {
          approval_history?: Json
          approved_minutes?: number
          branch_id?: string | null
          calculated_minutes?: number
          created_at?: string
          created_by?: string | null
          current_step?: number
          employee_id: string
          end_time?: string | null
          id?: string
          organization_id: string
          overtime_rule_id?: string | null
          reason: string
          requested_minutes: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_time?: string | null
          status?: string
          total_steps?: number
          updated_at?: string
          work_date: string
          workflow_id?: string | null
        }
        Update: {
          approval_history?: Json
          approved_minutes?: number
          branch_id?: string | null
          calculated_minutes?: number
          created_at?: string
          created_by?: string | null
          current_step?: number
          employee_id?: string
          end_time?: string | null
          id?: string
          organization_id?: string
          overtime_rule_id?: string | null
          reason?: string
          requested_minutes?: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_time?: string | null
          status?: string
          total_steps?: number
          updated_at?: string
          work_date?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "overtime_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_overtime_rule_id_fkey"
            columns: ["overtime_rule_id"]
            isOneToOne: false
            referencedRelation: "overtime_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "approval_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_rules: {
        Row: {
          branch_id: string | null
          code: string
          created_at: string
          holiday_multiplier: number
          id: string
          is_active: boolean
          is_default: boolean
          max_daily_minutes: number
          max_monthly_minutes: number
          min_block_minutes: number
          name: string
          organization_id: string
          requires_pre_approval: boolean
          updated_at: string
          weekday_multiplier: number
          weekend_multiplier: number
        }
        Insert: {
          branch_id?: string | null
          code: string
          created_at?: string
          holiday_multiplier?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          max_daily_minutes?: number
          max_monthly_minutes?: number
          min_block_minutes?: number
          name: string
          organization_id: string
          requires_pre_approval?: boolean
          updated_at?: string
          weekday_multiplier?: number
          weekend_multiplier?: number
        }
        Update: {
          branch_id?: string | null
          code?: string
          created_at?: string
          holiday_multiplier?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          max_daily_minutes?: number
          max_monthly_minutes?: number
          min_block_minutes?: number
          name?: string
          organization_id?: string
          requires_pre_approval?: boolean
          updated_at?: string
          weekday_multiplier?: number
          weekend_multiplier?: number
        }
        Relationships: [
          {
            foreignKeyName: "overtime_rules_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          module: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          module: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          module?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          created_at: string
          permission_id: string
          role_id: string
        }
        Insert: {
          created_at?: string
          permission_id: string
          role_id: string
        }
        Update: {
          created_at?: string
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          created_at: string
          description: string | null
          hierarchy_level: number
          id: string
          is_system: boolean
          name: string
          organization_id: string | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          hierarchy_level?: number
          id?: string
          is_system?: boolean
          name: string
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          hierarchy_level?: number
          id?: string
          is_system?: boolean
          name?: string
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      roster_entries: {
        Row: {
          assigned_by: string | null
          branch_id: string | null
          created_at: string
          employee_id: string
          end_time: string | null
          id: string
          is_off_day: boolean
          is_overnight: boolean
          notes: string | null
          organization_id: string
          roster_date: string
          rule_set_id: string | null
          shift_name: string
          shift_pattern_id: string | null
          shift_template_id: string | null
          start_time: string | null
          status: string
          updated_at: string
        }
        Insert: {
          assigned_by?: string | null
          branch_id?: string | null
          created_at?: string
          employee_id: string
          end_time?: string | null
          id?: string
          is_off_day?: boolean
          is_overnight?: boolean
          notes?: string | null
          organization_id: string
          roster_date: string
          rule_set_id?: string | null
          shift_name: string
          shift_pattern_id?: string | null
          shift_template_id?: string | null
          start_time?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string | null
          branch_id?: string | null
          created_at?: string
          employee_id?: string
          end_time?: string | null
          id?: string
          is_off_day?: boolean
          is_overnight?: boolean
          notes?: string | null
          organization_id?: string
          roster_date?: string
          rule_set_id?: string | null
          shift_name?: string
          shift_pattern_id?: string | null
          shift_template_id?: string | null
          start_time?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roster_entries_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_entries_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "attendance_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_entries_shift_pattern_id_fkey"
            columns: ["shift_pattern_id"]
            isOneToOne: false
            referencedRelation: "shift_patterns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_entries_shift_template_id_fkey"
            columns: ["shift_template_id"]
            isOneToOne: false
            referencedRelation: "shift_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      roster_history: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          employee_id: string
          id: string
          new_snapshot: Json
          notes: string | null
          organization_id: string
          previous_snapshot: Json
          roster_date: string
          roster_entry_id: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          employee_id: string
          id?: string
          new_snapshot?: Json
          notes?: string | null
          organization_id: string
          previous_snapshot?: Json
          roster_date: string
          roster_entry_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          new_snapshot?: Json
          notes?: string | null
          organization_id?: string
          previous_snapshot?: Json
          roster_date?: string
          roster_entry_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "roster_history_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roster_history_roster_entry_id_fkey"
            columns: ["roster_entry_id"]
            isOneToOne: false
            referencedRelation: "roster_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_patterns: {
        Row: {
          anchor_date: string
          branch_id: string | null
          code: string
          created_at: string
          created_by: string | null
          cycle_days: number
          description: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string
          pattern_entries: Json
          updated_at: string
        }
        Insert: {
          anchor_date: string
          branch_id?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          cycle_days: number
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          pattern_entries?: Json
          updated_at?: string
        }
        Update: {
          anchor_date?: string
          branch_id?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          cycle_days?: number
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          pattern_entries?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_patterns_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_patterns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_patterns_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_swap_requests: {
        Row: {
          branch_id: string | null
          created_at: string
          id: string
          manager_reviewed_at: string | null
          manager_reviewed_by: string | null
          organization_id: string
          peer_responded_at: string | null
          reason: string
          requester_date: string
          requester_employee_id: string
          requester_roster_id: string
          review_note: string | null
          status: string
          target_date: string
          target_employee_id: string
          target_roster_id: string
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          id?: string
          manager_reviewed_at?: string | null
          manager_reviewed_by?: string | null
          organization_id: string
          peer_responded_at?: string | null
          reason: string
          requester_date: string
          requester_employee_id: string
          requester_roster_id: string
          review_note?: string | null
          status?: string
          target_date: string
          target_employee_id: string
          target_roster_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          id?: string
          manager_reviewed_at?: string | null
          manager_reviewed_by?: string | null
          organization_id?: string
          peer_responded_at?: string | null
          reason?: string
          requester_date?: string
          requester_employee_id?: string
          requester_roster_id?: string
          review_note?: string | null
          status?: string
          target_date?: string
          target_employee_id?: string
          target_roster_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_swap_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_manager_reviewed_by_fkey"
            columns: ["manager_reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_requester_employee_id_fkey"
            columns: ["requester_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_requester_roster_id_fkey"
            columns: ["requester_roster_id"]
            isOneToOne: false
            referencedRelation: "roster_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_target_employee_id_fkey"
            columns: ["target_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_swap_requests_target_roster_id_fkey"
            columns: ["target_roster_id"]
            isOneToOne: false
            referencedRelation: "roster_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_templates: {
        Row: {
          branch_id: string | null
          break_minutes: number
          code: string
          color_hex: string
          created_at: string
          created_by: string | null
          end_time: string
          grace_early_minutes: number
          grace_late_minutes: number
          id: string
          is_active: boolean
          is_overnight: boolean
          min_rest_hours_before: number
          min_staff_count: number
          name: string
          organization_id: string
          paid_break: boolean
          rule_set_id: string | null
          schedule_blocks: Json
          shift_type: string
          start_time: string
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          break_minutes?: number
          code: string
          color_hex?: string
          created_at?: string
          created_by?: string | null
          end_time: string
          grace_early_minutes?: number
          grace_late_minutes?: number
          id?: string
          is_active?: boolean
          is_overnight?: boolean
          min_rest_hours_before?: number
          min_staff_count?: number
          name: string
          organization_id: string
          paid_break?: boolean
          rule_set_id?: string | null
          schedule_blocks?: Json
          shift_type?: string
          start_time: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          break_minutes?: number
          code?: string
          color_hex?: string
          created_at?: string
          created_by?: string | null
          end_time?: string
          grace_early_minutes?: number
          grace_late_minutes?: number
          id?: string
          is_active?: boolean
          is_overnight?: boolean
          min_rest_hours_before?: number
          min_staff_count?: number
          name?: string
          organization_id?: string
          paid_break?: boolean
          rule_set_id?: string | null
          schedule_blocks?: Json
          shift_type?: string
          start_time?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_templates_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_templates_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "attendance_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          billing_model: string
          code: string
          created_at: string
          description: string | null
          enabled_modules: Json
          id: string
          is_active: boolean
          max_branches: number
          max_devices: number
          max_employees: number
          name: string
          sort_order: number
          trial_days: number
          updated_at: string
        }
        Insert: {
          billing_model?: string
          code: string
          created_at?: string
          description?: string | null
          enabled_modules?: Json
          id?: string
          is_active?: boolean
          max_branches?: number
          max_devices?: number
          max_employees?: number
          name: string
          sort_order?: number
          trial_days?: number
          updated_at?: string
        }
        Update: {
          billing_model?: string
          code?: string
          created_at?: string
          description?: string | null
          enabled_modules?: Json
          id?: string
          is_active?: boolean
          max_branches?: number
          max_devices?: number
          max_employees?: number
          name?: string
          sort_order?: number
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      user_branch_assignments: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          membership_id: string
          organization_id: string
          user_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          membership_id: string
          organization_id: string
          user_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          membership_id?: string
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_branch_assignments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_branch_assignments_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "user_organization_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_branch_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_branch_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_organization_memberships: {
        Row: {
          branch_scope_mode: string
          created_at: string
          employee_id: string | null
          id: string
          invited_by: string | null
          is_active: boolean
          joined_at: string | null
          organization_id: string
          role_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          branch_scope_mode?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          invited_by?: string | null
          is_active?: boolean
          joined_at?: string | null
          organization_id: string
          role_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_scope_mode?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          invited_by?: string | null
          is_active?: boolean
          joined_at?: string | null
          organization_id?: string
          role_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_organization_memberships_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_organization_memberships_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_organization_memberships_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_organization_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          default_organization_id: string | null
          display_name: string | null
          first_name: string
          id: string
          last_name: string
          phone: string | null
          preferred_locale: string
          preferred_timezone: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          default_organization_id?: string | null
          display_name?: string | null
          first_name?: string
          id: string
          last_name?: string
          phone?: string | null
          preferred_locale?: string
          preferred_timezone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          default_organization_id?: string | null
          display_name?: string | null
          first_name?: string
          id?: string
          last_name?: string
          phone?: string | null
          preferred_locale?: string
          preferred_timezone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_default_organization_id_fkey"
            columns: ["default_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          created_at: string
          email: string
          id: string
          is_active: boolean
          is_platform_admin: boolean
          last_sign_in_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id: string
          is_active?: boolean
          is_platform_admin?: boolean
          last_sign_in_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_active?: boolean
          is_platform_admin?: boolean
          last_sign_in_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      employee_authorized_locations: {
        Row: {
          created_at: string
          created_by: string | null
          effective_from: string | null
          effective_to: string | null
          employee_id: string
          id: string
          is_active: boolean
          is_primary: boolean
          location_id: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          employee_id: string
          id?: string
          is_active?: boolean
          is_primary?: boolean
          location_id: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          employee_id?: string
          id?: string
          is_active?: boolean
          is_primary?: boolean
          location_id?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      mobile_attendance_events: {
        Row: {
          attendance_event_id: string | null
          branch_id: string | null
          client_event_id: string
          coordinates_purged_at: string | null
          created_at: string
          distance_meters: number | null
          employee_id: string
          geofence_radius_meters: number | null
          gps_accuracy_meters: number | null
          id: string
          identity_disclaimer: string
          is_offline_queued: boolean
          latitude: number | null
          location_id: string | null
          location_verification_status: string
          longitude: number | null
          mobile_device_id: string | null
          mobile_session_id: string | null
          occurred_at_utc: string
          organization_id: string
          photo_captured: boolean
          photo_data_url: string | null
          photo_sha256: string | null
          punch_type: string
          server_received_at_utc: string
          synced_at_utc: string | null
          verification_reason: string | null
        }
        Insert: {
          attendance_event_id?: string | null
          branch_id?: string | null
          client_event_id: string
          coordinates_purged_at?: string | null
          created_at?: string
          distance_meters?: number | null
          employee_id: string
          geofence_radius_meters?: number | null
          gps_accuracy_meters?: number | null
          id?: string
          identity_disclaimer?: string
          is_offline_queued?: boolean
          latitude?: number | null
          location_id?: string | null
          location_verification_status: string
          longitude?: number | null
          mobile_device_id?: string | null
          mobile_session_id?: string | null
          occurred_at_utc: string
          organization_id: string
          photo_captured?: boolean
          photo_data_url?: string | null
          photo_sha256?: string | null
          punch_type: string
          server_received_at_utc?: string
          synced_at_utc?: string | null
          verification_reason?: string | null
        }
        Update: {
          attendance_event_id?: string | null
          branch_id?: string | null
          client_event_id?: string
          coordinates_purged_at?: string | null
          created_at?: string
          distance_meters?: number | null
          employee_id?: string
          geofence_radius_meters?: number | null
          gps_accuracy_meters?: number | null
          id?: string
          identity_disclaimer?: string
          is_offline_queued?: boolean
          latitude?: number | null
          location_id?: string | null
          location_verification_status?: string
          longitude?: number | null
          mobile_device_id?: string | null
          mobile_session_id?: string | null
          occurred_at_utc?: string
          organization_id?: string
          photo_captured?: boolean
          photo_data_url?: string | null
          photo_sha256?: string | null
          punch_type?: string
          server_received_at_utc?: string
          synced_at_utc?: string | null
          verification_reason?: string | null
        }
        Relationships: []
      }
      mobile_devices: {
        Row: {
          app_version: string | null
          created_at: string
          device_fingerprint: string
          device_label: string
          employee_id: string | null
          id: string
          is_revoked: boolean
          is_trusted: boolean
          last_seen_at: string
          organization_id: string
          platform: string
          revoked_at: string | null
          revoked_by: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          device_fingerprint: string
          device_label: string
          employee_id?: string | null
          id?: string
          is_revoked?: boolean
          is_trusted?: boolean
          last_seen_at?: string
          organization_id: string
          platform?: string
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          device_fingerprint?: string
          device_label?: string
          employee_id?: string | null
          id?: string
          is_revoked?: boolean
          is_trusted?: boolean
          last_seen_at?: string
          organization_id?: string
          platform?: string
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      mobile_notifications: {
        Row: {
          body: string
          category: string
          created_at: string
          employee_id: string | null
          id: string
          is_read: boolean
          metadata: Json
          organization_id: string
          read_at: string | null
          title: string
          user_id: string | null
        }
        Insert: {
          body: string
          category: string
          created_at?: string
          employee_id?: string | null
          id?: string
          is_read?: boolean
          metadata?: Json
          organization_id: string
          read_at?: string | null
          title: string
          user_id?: string | null
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          employee_id?: string | null
          id?: string
          is_read?: boolean
          metadata?: Json
          organization_id?: string
          read_at?: string | null
          title?: string
          user_id?: string | null
        }
        Relationships: []
      }
      mobile_privacy_settings: {
        Row: {
          allow_manual_site_selection: boolean
          continuous_tracking_prohibited: boolean
          created_at: string
          id: string
          location_retention_days: number
          mask_coordinates_for_non_managers: boolean
          max_acceptable_gps_accuracy_meters: number
          organization_id: string
          photo_retention_days: number
          require_photo_verification: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allow_manual_site_selection?: boolean
          continuous_tracking_prohibited?: boolean
          created_at?: string
          id?: string
          location_retention_days?: number
          mask_coordinates_for_non_managers?: boolean
          max_acceptable_gps_accuracy_meters?: number
          organization_id: string
          photo_retention_days?: number
          require_photo_verification?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allow_manual_site_selection?: boolean
          continuous_tracking_prohibited?: boolean
          created_at?: string
          id?: string
          location_retention_days?: number
          mask_coordinates_for_non_managers?: boolean
          max_acceptable_gps_accuracy_meters?: number
          organization_id?: string
          photo_retention_days?: number
          require_photo_verification?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      mobile_sessions: {
        Row: {
          employee_id: string | null
          ended_at: string | null
          id: string
          is_offline_capable: boolean
          last_activity_at: string
          mobile_device_id: string
          organization_id: string
          session_status: string
          started_at: string
          user_id: string
        }
        Insert: {
          employee_id?: string | null
          ended_at?: string | null
          id?: string
          is_offline_capable?: boolean
          last_activity_at?: string
          mobile_device_id: string
          organization_id: string
          session_status?: string
          started_at?: string
          user_id: string
        }
        Update: {
          employee_id?: string | null
          ended_at?: string | null
          id?: string
          is_offline_capable?: boolean
          last_activity_at?: string
          mobile_device_id?: string
          organization_id?: string
          session_status?: string
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      integration_api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          organization_id: string
          revoked_at: string | null
          revoked_by: string | null
          scopes: string[]
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          organization_id: string
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          organization_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      integration_logs: {
        Row: {
          api_key_id: string | null
          attempt_count: number
          channel: string
          created_at: string
          direction: string
          error_message: string | null
          event_type: string
          http_status: number | null
          id: string
          last_attempt_at: string
          max_attempts: number
          next_retry_at: string | null
          organization_id: string
          request_summary: Json
          response_summary: Json
          status: string
          webhook_subscription_id: string | null
        }
        Insert: {
          api_key_id?: string | null
          attempt_count?: number
          channel: string
          created_at?: string
          direction: string
          error_message?: string | null
          event_type: string
          http_status?: number | null
          id?: string
          last_attempt_at?: string
          max_attempts?: number
          next_retry_at?: string | null
          organization_id: string
          request_summary?: Json
          response_summary?: Json
          status: string
          webhook_subscription_id?: string | null
        }
        Update: {
          api_key_id?: string | null
          attempt_count?: number
          channel?: string
          created_at?: string
          direction?: string
          error_message?: string | null
          event_type?: string
          http_status?: number | null
          id?: string
          last_attempt_at?: string
          max_attempts?: number
          next_retry_at?: string | null
          organization_id?: string
          request_summary?: Json
          response_summary?: Json
          status?: string
          webhook_subscription_id?: string | null
        }
        Relationships: []
      }
      notification_deliveries: {
        Row: {
          category: string
          channel: string
          created_at: string
          created_by: string | null
          error_message: string | null
          id: string
          metadata: Json
          organization_id: string
          provider_message_id: string | null
          provider_name: string
          recipient_address: string | null
          recipient_user_id: string | null
          rendered_body: string
          status: string
          subject: string | null
          template_id: string | null
        }
        Insert: {
          category: string
          channel: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          id?: string
          metadata?: Json
          organization_id: string
          provider_message_id?: string | null
          provider_name: string
          recipient_address?: string | null
          recipient_user_id?: string | null
          rendered_body: string
          status: string
          subject?: string | null
          template_id?: string | null
        }
        Update: {
          category?: string
          channel?: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          id?: string
          metadata?: Json
          organization_id?: string
          provider_message_id?: string | null
          provider_name?: string
          recipient_address?: string | null
          recipient_user_id?: string | null
          rendered_body?: string
          status?: string
          subject?: string | null
          template_id?: string | null
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          category: string
          created_at: string
          email_enabled: boolean
          id: string
          in_app_enabled: boolean
          organization_id: string
          push_enabled: boolean
          updated_at: string
          user_id: string | null
          whatsapp_enabled: boolean
        }
        Insert: {
          category: string
          created_at?: string
          email_enabled?: boolean
          id?: string
          in_app_enabled?: boolean
          organization_id: string
          push_enabled?: boolean
          updated_at?: string
          user_id?: string | null
          whatsapp_enabled?: boolean
        }
        Update: {
          category?: string
          created_at?: string
          email_enabled?: boolean
          id?: string
          in_app_enabled?: boolean
          organization_id?: string
          push_enabled?: boolean
          updated_at?: string
          user_id?: string | null
          whatsapp_enabled?: boolean
        }
        Relationships: []
      }
      notification_provider_configs: {
        Row: {
          channel: string
          config_metadata: Json
          cost_notice: string | null
          created_at: string
          endpoint_url: string | null
          id: string
          is_enabled: boolean
          is_paid_external_provider: boolean
          organization_id: string
          provider_name: string
          secret_ciphertext: string | null
          sender_identity: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          channel: string
          config_metadata?: Json
          cost_notice?: string | null
          created_at?: string
          endpoint_url?: string | null
          id?: string
          is_enabled?: boolean
          is_paid_external_provider?: boolean
          organization_id: string
          provider_name: string
          secret_ciphertext?: string | null
          sender_identity?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          channel?: string
          config_metadata?: Json
          cost_notice?: string | null
          created_at?: string
          endpoint_url?: string | null
          id?: string
          is_enabled?: boolean
          is_paid_external_provider?: boolean
          organization_id?: string
          provider_name?: string
          secret_ciphertext?: string | null
          sender_identity?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notification_templates: {
        Row: {
          body_template: string
          category: string
          channel: string
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          subject_template: string | null
          updated_at: string
          updated_by: string | null
          variables: string[]
        }
        Insert: {
          body_template: string
          category: string
          channel: string
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          subject_template?: string | null
          updated_at?: string
          updated_by?: string | null
          variables?: string[]
        }
        Update: {
          body_template?: string
          category?: string
          channel?: string
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          subject_template?: string | null
          updated_at?: string
          updated_by?: string | null
          variables?: string[]
        }
        Relationships: []
      }
      payroll_periods: {
        Row: {
          branch_id: string | null
          calculated_at: string | null
          calculated_by: string | null
          compliance_disclaimer: string
          created_at: string
          created_by: string | null
          digest_sha256: string | null
          employee_count: number
          end_date: string
          id: string
          label: string
          lock_note: string | null
          locked_at: string | null
          locked_by: string | null
          organization_id: string
          period_code: string
          policy_id: string | null
          start_date: string
          status: string
          total_overtime_hours: number
          total_payable_days: number
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          calculated_at?: string | null
          calculated_by?: string | null
          compliance_disclaimer?: string
          created_at?: string
          created_by?: string | null
          digest_sha256?: string | null
          employee_count?: number
          end_date: string
          id?: string
          label: string
          lock_note?: string | null
          locked_at?: string | null
          locked_by?: string | null
          organization_id: string
          period_code: string
          policy_id?: string | null
          start_date: string
          status?: string
          total_overtime_hours?: number
          total_payable_days?: number
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          calculated_at?: string | null
          calculated_by?: string | null
          compliance_disclaimer?: string
          created_at?: string
          created_by?: string | null
          digest_sha256?: string | null
          employee_count?: number
          end_date?: string
          id?: string
          label?: string
          lock_note?: string | null
          locked_at?: string | null
          locked_by?: string | null
          organization_id?: string
          period_code?: string
          policy_id?: string | null
          start_date?: string
          status?: string
          total_overtime_hours?: number
          total_payable_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      payroll_policies: {
        Row: {
          branch_id: string | null
          compliance_disclaimer: string
          count_approved_adjustments: boolean
          created_at: string
          created_by: string | null
          deduct_absences: boolean
          deduct_unpaid_leave: boolean
          early_leave_deduction_multiplier: number
          early_leave_grace_minutes: number
          id: string
          is_default: boolean
          late_deduction_multiplier: number
          late_grace_minutes: number
          name: string
          organization_id: string
          overtime_multiplier: number
          standard_daily_hours: number
          standard_working_days_per_month: number
          updated_at: string
          weekend_overtime_multiplier: number
        }
        Insert: {
          branch_id?: string | null
          compliance_disclaimer?: string
          count_approved_adjustments?: boolean
          created_at?: string
          created_by?: string | null
          deduct_absences?: boolean
          deduct_unpaid_leave?: boolean
          early_leave_deduction_multiplier?: number
          early_leave_grace_minutes?: number
          id?: string
          is_default?: boolean
          late_deduction_multiplier?: number
          late_grace_minutes?: number
          name?: string
          organization_id: string
          overtime_multiplier?: number
          standard_daily_hours?: number
          standard_working_days_per_month?: number
          updated_at?: string
          weekend_overtime_multiplier?: number
        }
        Update: {
          branch_id?: string | null
          compliance_disclaimer?: string
          count_approved_adjustments?: boolean
          created_at?: string
          created_by?: string | null
          deduct_absences?: boolean
          deduct_unpaid_leave?: boolean
          early_leave_deduction_multiplier?: number
          early_leave_grace_minutes?: number
          id?: string
          is_default?: boolean
          late_deduction_multiplier?: number
          late_grace_minutes?: number
          name?: string
          organization_id?: string
          overtime_multiplier?: number
          standard_daily_hours?: number
          standard_working_days_per_month?: number
          updated_at?: string
          weekend_overtime_multiplier?: number
        }
        Relationships: []
      }
      payroll_summaries: {
        Row: {
          absent_days: number
          adjustment_minutes: number
          approved_adjustment_count: number
          branch_id: string | null
          calculated_at: string
          created_at: string
          department_id: string | null
          early_deduction_minutes: number
          early_leave_minutes: number
          employee_id: string
          id: string
          late_deduction_minutes: number
          late_minutes: number
          notes: Json
          organization_id: string
          overtime_hours: number
          overtime_minutes: number
          paid_leave_days: number
          payable_days: number
          payroll_period_id: string
          present_days: number
          regular_minutes: number
          unpaid_leave_days: number
          updated_at: string
          working_days: number
        }
        Insert: {
          absent_days?: number
          adjustment_minutes?: number
          approved_adjustment_count?: number
          branch_id?: string | null
          calculated_at?: string
          created_at?: string
          department_id?: string | null
          early_deduction_minutes?: number
          early_leave_minutes?: number
          employee_id: string
          id?: string
          late_deduction_minutes?: number
          late_minutes?: number
          notes?: Json
          organization_id: string
          overtime_hours?: number
          overtime_minutes?: number
          paid_leave_days?: number
          payable_days?: number
          payroll_period_id: string
          present_days?: number
          regular_minutes?: number
          unpaid_leave_days?: number
          updated_at?: string
          working_days?: number
        }
        Update: {
          absent_days?: number
          adjustment_minutes?: number
          approved_adjustment_count?: number
          branch_id?: string | null
          calculated_at?: string
          created_at?: string
          department_id?: string | null
          early_deduction_minutes?: number
          early_leave_minutes?: number
          employee_id?: string
          id?: string
          late_deduction_minutes?: number
          late_minutes?: number
          notes?: Json
          organization_id?: string
          overtime_hours?: number
          overtime_minutes?: number
          paid_leave_days?: number
          payable_days?: number
          payroll_period_id?: string
          present_days?: number
          regular_minutes?: number
          unpaid_leave_days?: number
          updated_at?: string
          working_days?: number
        }
        Relationships: []
      }
      report_export_jobs: {
        Row: {
          completed_at: string
          created_at: string
          created_by: string | null
          error_message: string | null
          file_name: string
          file_sha256: string
          filters: Json
          format: string
          id: string
          organization_id: string
          report_type: string
          row_count: number
          status: string
        }
        Insert: {
          completed_at?: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          file_name: string
          file_sha256: string
          filters?: Json
          format: string
          id?: string
          organization_id: string
          report_type: string
          row_count?: number
          status?: string
        }
        Update: {
          completed_at?: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          file_name?: string
          file_sha256?: string
          filters?: Json
          format?: string
          id?: string
          organization_id?: string
          report_type?: string
          row_count?: number
          status?: string
        }
        Relationships: []
      }
      webhook_subscriptions: {
        Row: {
          created_at: string
          created_by: string | null
          events: string[]
          id: string
          is_active: boolean
          last_delivery_at: string | null
          last_delivery_status: string | null
          max_retries: number
          name: string
          organization_id: string
          secret_prefix: string
          signing_secret_encrypted: string
          target_url: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          events?: string[]
          id?: string
          is_active?: boolean
          last_delivery_at?: string | null
          last_delivery_status?: string | null
          max_retries?: number
          name: string
          organization_id: string
          secret_prefix: string
          signing_secret_encrypted: string
          target_url: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          events?: string[]
          id?: string
          is_active?: boolean
          last_delivery_at?: string | null
          last_delivery_status?: string | null
          max_retries?: number
          name?: string
          organization_id?: string
          secret_prefix?: string
          signing_secret_encrypted?: string
          target_url?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_assistant_messages: {
        Row: {
          answer: string
          citations: Json
          created_at: string
          data_scope_label: string
          detected_intent: string
          id: string
          is_prediction: boolean
          organization_id: string
          period_end: string
          period_start: string
          provider_used: string
          question: string
          role: string
          session_id: string
          used_fallback: boolean
          user_id: string
        }
        Insert: {
          answer: string
          citations?: Json
          created_at?: string
          data_scope_label: string
          detected_intent: string
          id?: string
          is_prediction?: boolean
          organization_id: string
          period_end: string
          period_start: string
          provider_used: string
          question: string
          role: string
          session_id: string
          used_fallback?: boolean
          user_id: string
        }
        Update: {
          answer?: string
          citations?: Json
          created_at?: string
          data_scope_label?: string
          detected_intent?: string
          id?: string
          is_prediction?: boolean
          organization_id?: string
          period_end?: string
          period_start?: string
          provider_used?: string
          question?: string
          role?: string
          session_id?: string
          used_fallback?: boolean
          user_id?: string
        }
        Relationships: []
      }
      ai_assistant_sessions: {
        Row: {
          branch_id: string | null
          created_at: string
          id: string
          organization_id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          id?: string
          organization_id: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_provider_configs: {
        Row: {
          created_at: string
          display_name: string
          endpoint_url: string | null
          id: string
          is_enabled: boolean
          model_name: string
          organization_id: string
          provider_kind: string
          secret_ciphertext: string | null
          temperature: number
          timeout_ms: number
          updated_at: string
          updated_by: string | null
          use_deterministic_fallback: boolean
        }
        Insert: {
          created_at?: string
          display_name?: string
          endpoint_url?: string | null
          id?: string
          is_enabled?: boolean
          model_name?: string
          organization_id: string
          provider_kind?: string
          secret_ciphertext?: string | null
          temperature?: number
          timeout_ms?: number
          updated_at?: string
          updated_by?: string | null
          use_deterministic_fallback?: boolean
        }
        Update: {
          created_at?: string
          display_name?: string
          endpoint_url?: string | null
          id?: string
          is_enabled?: boolean
          model_name?: string
          organization_id?: string
          provider_kind?: string
          secret_ciphertext?: string | null
          temperature?: number
          timeout_ms?: number
          updated_at?: string
          updated_by?: string | null
          use_deterministic_fallback?: boolean
        }
        Relationships: []
      }
      workforce_insights: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string | null
          category: string
          confidence_score: number
          created_at: string
          data_scope_label: string
          employee_id: string | null
          evidence_json: Json
          fingerprint: string
          id: string
          is_prediction: boolean
          organization_id: string
          period_end: string
          period_start: string
          provider_used: string
          recommendation: string
          resolution_note: string | null
          severity: string
          status: string
          summary: string
          title: string
          updated_at: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id?: string | null
          category: string
          confidence_score?: number
          created_at?: string
          data_scope_label: string
          employee_id?: string | null
          evidence_json?: Json
          fingerprint: string
          id?: string
          is_prediction?: boolean
          organization_id: string
          period_end: string
          period_start: string
          provider_used?: string
          recommendation: string
          resolution_note?: string | null
          severity?: string
          status?: string
          summary: string
          title: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id?: string | null
          category?: string
          confidence_score?: number
          created_at?: string
          data_scope_label?: string
          employee_id?: string | null
          evidence_json?: Json
          fingerprint?: string
          id?: string
          is_prediction?: boolean
          organization_id?: string
          period_end?: string
          period_start?: string
          provider_used?: string
          recommendation?: string
          resolution_note?: string | null
          severity?: string
          status?: string
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_user_id: string | null
          created_at: string
          id: string
          metadata: Json
          summary: string
          target_entity_id: string | null
          target_entity_type: string
          target_organization_id: string | null
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_user_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          summary: string
          target_entity_id?: string | null
          target_entity_type: string
          target_organization_id?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_user_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          summary?: string
          target_entity_id?: string | null
          target_entity_type?: string
          target_organization_id?: string | null
        }
        Relationships: []
      }
      platform_support_access_grants: {
        Row: {
          approved_at: string
          created_at: string
          expires_at: string
          granted_by_user_id: string | null
          id: string
          last_used_at: string | null
          organization_id: string
          reason: string
          requested_by_user_id: string | null
          revoked_at: string | null
          scope: string
          status: string
          support_user_id: string | null
          updated_at: string
        }
        Insert: {
          approved_at?: string
          created_at?: string
          expires_at: string
          granted_by_user_id?: string | null
          id?: string
          last_used_at?: string | null
          organization_id: string
          reason: string
          requested_by_user_id?: string | null
          revoked_at?: string | null
          scope?: string
          status?: string
          support_user_id?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string
          created_at?: string
          expires_at?: string
          granted_by_user_id?: string | null
          id?: string
          last_used_at?: string | null
          organization_id?: string
          reason?: string
          requested_by_user_id?: string | null
          revoked_at?: string | null
          scope?: string
          status?: string
          support_user_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      platform_client_documents: {
        Row: {
          document_type: string
          file_name: string
          file_size_bytes: number
          id: string
          mime_type: string
          organization_id: string
          storage_bucket: string
          storage_path: string
          updated_at: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          document_type: string
          file_name: string
          file_size_bytes: number
          id?: string
          mime_type?: string
          organization_id: string
          storage_bucket?: string
          storage_path: string
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          document_type?: string
          file_name?: string
          file_size_bytes?: number
          id?: string
          mime_type?: string
          organization_id?: string
          storage_bucket?: string
          storage_path?: string
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_organization_invitation: {
        Args: { p_token: string }
        Returns: Json
      }
      create_organization_with_owner: {
        Args: { p_name: string; p_slug: string; p_timezone?: string }
        Returns: Json
      }
      register_organization_pending: {
        Args: {
          p_contact_email?: string
          p_country_code?: string
          p_name: string
          p_plan_code?: string
          p_slug: string
          p_timezone?: string
        }
        Returns: Json
      }
      switch_active_organization: {
        Args: { p_organization_id: string }
        Returns: Json
      }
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

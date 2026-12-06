
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"bumps": {
                  Row: {
                    "at": string,"id": number,"matched_with": string | null,"outcome": string | null,"state": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"id"?: never,"matched_with"?: string | null,"outcome"?: string | null,"state"?: string,"user_id": string
                  }
                  Update: {
                    "at"?: string,"id"?: never,"matched_with"?: string | null,"outcome"?: string | null,"state"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bumps_matched_with_fkey"
      columns: ["matched_with"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bumps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"connections": {
                  Row: {
                    "created_at": string,"introduced_by": string | null,"kind": string,"user_a": string,"user_b": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"introduced_by"?: string | null,"kind": string,"user_a": string,"user_b": string
                  }
                  Update: {
                    "created_at"?: string,"introduced_by"?: string | null,"kind"?: string,"user_a"?: string,"user_b"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "connections_introduced_by_fkey"
      columns: ["introduced_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "connections_user_a_fkey"
      columns: ["user_a"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "connections_user_b_fkey"
      columns: ["user_b"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversation_members": {
                  Row: {
                    "conversation_id": string,"hidden_before": string | null,"joined_at": string,"left_at": string | null,"muted": boolean,"read_at": string | null,"removed_at": string | null,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"hidden_before"?: string | null,"joined_at"?: string,"left_at"?: string | null,"muted"?: boolean,"read_at"?: string | null,"removed_at"?: string | null,"role"?: string,"user_id": string
                  }
                  Update: {
                    "conversation_id"?: string,"hidden_before"?: string | null,"joined_at"?: string,"left_at"?: string | null,"muted"?: boolean,"read_at"?: string | null,"removed_at"?: string | null,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_members_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "created_at": string,"direct_high": string | null,"direct_low": string | null,"id": string,"kind": string,"request_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"direct_high"?: string | null,"direct_low"?: string | null,"id"?: string,"kind": string,"request_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"direct_high"?: string | null,"direct_low"?: string | null,"id"?: string,"kind"?: string,"request_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_direct_high_fkey"
      columns: ["direct_high"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_direct_low_fkey"
      columns: ["direct_low"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "intro_requests"
      referencedColumns: ["id"]
    }
                  ]
                },"intro_requests": {
                  Row: {
                    "close_reason": string | null,"closed_at": string | null,"closed_by": string | null,"created_at": string,"id": string,"message": string,"mutual_id": string,"requester_id": string,"status": string,"tags": (string)[],"updated_at": string,"vouched_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "close_reason"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"id"?: string,"message": string,"mutual_id": string,"requester_id": string,"status"?: string,"tags"?: (string)[],"updated_at"?: string,"vouched_at"?: string | null
                  }
                  Update: {
                    "close_reason"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"id"?: string,"message"?: string,"mutual_id"?: string,"requester_id"?: string,"status"?: string,"tags"?: (string)[],"updated_at"?: string,"vouched_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "intro_requests_closed_by_fkey"
      columns: ["closed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intro_requests_mutual_id_fkey"
      columns: ["mutual_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intro_requests_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"intro_targets": {
                  Row: {
                    "answered_at": string | null,"close_reason": string | null,"closed_at": string | null,"closed_by": string | null,"conversation_id": string | null,"created_at": string,"pick": number,"request_id": string,"requester_closed_at": string | null,"status": string,"target_id": string,"updated_at": string,"vouch_note": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string | null,"close_reason"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"conversation_id"?: string | null,"created_at"?: string,"pick"?: number,"request_id": string,"requester_closed_at"?: string | null,"status"?: string,"target_id": string,"updated_at"?: string,"vouch_note": string
                  }
                  Update: {
                    "answered_at"?: string | null,"close_reason"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"conversation_id"?: string | null,"created_at"?: string,"pick"?: number,"request_id"?: string,"requester_closed_at"?: string | null,"status"?: string,"target_id"?: string,"updated_at"?: string,"vouch_note"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "intro_targets_closed_by_fkey"
      columns: ["closed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intro_targets_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intro_targets_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "intro_requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intro_targets_target_id_fkey"
      columns: ["target_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "body": string,"client_id": string | null,"conversation_id": string,"created_at": string,"id": number,"kind": string,"sender_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_id"?: string | null,"conversation_id": string,"created_at"?: string,"id"?: never,"kind"?: string,"sender_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"client_id"?: string | null,"conversation_id"?: string,"created_at"?: string,"id"?: never,"kind"?: string,"sender_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string | null,"conversation_id": string | null,"created_at": string,"id": number,"kind": string,"request_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"conversation_id"?: string | null,"created_at"?: string,"id"?: never,"kind": string,"request_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"conversation_id"?: string | null,"created_at"?: string,"id"?: never,"kind"?: string,"request_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "intro_requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar": number,"bio": string | null,"created_at": string,"first_name": string,"id": string,"tags": (string)[],"tour_done_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar": number,"bio"?: string | null,"created_at"?: string,"first_name": string,"id": string,"tags"?: (string)[],"tour_done_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "avatar"?: number,"bio"?: string | null,"created_at"?: string,"first_name"?: string,"id"?: string,"tags"?: (string)[],"tour_done_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"qr_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"redeemed_at": string | null,"token_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"redeemed_at"?: string | null,"token_hash": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"redeemed_at"?: string | null,"token_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "qr_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"id": number,"note": string | null,"reason": string,"reported_id": string,"reporter_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"note"?: string | null,"reason": string,"reported_id": string,"reporter_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"note"?: string | null,"reason"?: string,"reported_id"?: string,"reporter_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reported_id_fkey"
      columns: ["reported_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tip_dismissals": {
                  Row: {
                    "dismissed_at": string,"tip": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "dismissed_at"?: string,"tip": string,"user_id": string
                  }
                  Update: {
                    "dismissed_at"?: string,"tip"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "ai_allow_call":
{ Args: { "p_action": string,"p_user": string }; Returns: boolean
                           },
"ai_network_tags":
{ Args: { "p_user": string }; Returns: (string)[]
                           },
"block_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"bump_connect":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"bump_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"cancel_intro_request":
{ Args: { "p_request": string }; Returns: undefined
                           },
"create_intro_request":
{ Args: { "p_message": string,"p_mutual": string,"p_tags"?: (string)[] }; Returns: string
                           },
"create_qr_token":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"delete_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delete_conversation":
{ Args: { "p_conversation": string }; Returns: undefined
                           },
"dismiss_tips":
{ Args: { "p_tips": (string)[] }; Returns: (string)[]
                           },
"get_ask_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_ask_topics":
{ Args: { "p_mutual": string }; Returns: Json
                           },
"get_blocked":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_chat":
{ Args: { "p_conversation": string }; Returns: Json
                           },
"get_chats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_inbox":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_my_profile":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_network":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_past_requests":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_profile":
{ Args: { "p_contact": string }; Returns: Json
                           },
"get_tips":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"get_vouch_candidates":
{ Args: { "p_request": string }; Returns: Json
                           },
"leave_conversation":
{ Args: { "p_conversation": string }; Returns: undefined
                           },
"mark_read":
{ Args: { "p_conversation": string }; Returns: undefined
                           },
"mark_tour_done":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"open_direct_chat":
{ Args: { "p_contact": string }; Returns: string
                           },
"pass_on_request":
{ Args: { "p_request": string }; Returns: undefined
                           },
"redeem_qr_token":
{ Args: { "p_token": string }; Returns: Json
                           },
"remove_connection":
{ Args: { "p_both": boolean,"p_contact": string }; Returns: undefined
                           },
"report_user":
{ Args: { "p_note"?: string,"p_reason": string,"p_user": string }; Returns: undefined
                           },
"respond_to_intro":
{ Args: { "p_accept": boolean,"p_request": string }; Returns: Json
                           },
"search_network":
{ Args: { "p_tags"?: (string)[],"p_text"?: string }; Returns: Json
                           },
"set_muted":
{ Args: { "p_conversation": string,"p_muted": boolean }; Returns: undefined
                           },
"set_typing":
{ Args: { "p_conversation": string,"p_typing": boolean }; Returns: undefined
                           },
"submit_vouch":
{ Args: { "p_note": string,"p_request": string,"p_target": string }; Returns: undefined
                           } |
{ Args: { "p_request": string,"p_targets": Json }; Returns: undefined
                           },
"unblock_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"update_profile":
{ Args: { "p_avatar"?: number,"p_bio"?: string,"p_first_name"?: string,"p_tags"?: (string)[] }; Returns: Json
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const

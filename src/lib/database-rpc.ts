import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type Functions = Database['public']['Functions'];
type NullableFunction =
  | 'find_campaign_duplicates' | 'lease_campaign_duplicate_review'
  | 'set_campaign_no_send_day' | 'preview_contact_segment' | 'filter_contact_segment_page'
  | 'set_sender_domain_quota' | 'save_email_template' | 'manage_operations_incident'
  | 'source_isp_history' | 'sender_profile_usable' | 'read_sponsor_delivery_quality'
  | 'campaign_audience_page' | 'forecast_sender_domain_draft_days' | 'forecast_campaign_conflicts'
  | 'set_recipient_topics' | 'set_server_campaign_capacity' | 'record_sponsor_purchase_postback' | 'record_sponsor_postback';

// PostgreSQL's generated argument types omit nullable inputs. These existing
// functions explicitly handle SQL NULL; preserve it instead of substituting
// empty strings/zero or omitting an argument with a different default.
type NullableArgs<Args> = Args extends unknown ? { [Key in keyof Args]: Args[Key] | null } : never;
export type NullableRpcArgs<Name extends NullableFunction> = NullableArgs<Functions[Name]['Args']>;

export function nullableRpc<Name extends NullableFunction, Args extends NullableRpcArgs<Name>>(
  client: SupabaseClient<Database>, name: Name, args: Args,
) {
  return client.rpc<Name, Args & Functions[Name]['Args']>(name, args as Args & Functions[Name]['Args']);
}
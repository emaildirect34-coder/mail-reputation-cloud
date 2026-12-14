import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { selfHostedSupabaseUrl, selfHostedFetch } from './self-hosted-supabase';

/** Server-only, no fallback to the managed Cloud credential. Invoke inside an authenticated handler. */
export function createSelfHostedAdminClient() {
  const key = process.env['SELF_HOSTED_SUPABASE_SERVICE_ROLE_KEY'];
  if (!key || key.startsWith('sb_publishable_')) {
    throw new Error('La clé serveur privée de Supabase auto-hébergé doit être configurée avant la migration.');
  }
  return createClient<Database>(selfHostedSupabaseUrl, key, {
    global: { fetch: selfHostedFetch(key) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

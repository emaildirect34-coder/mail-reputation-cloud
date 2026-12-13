import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { clickCountry } from './geo-targeting';

const ipv4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/**
 * Country of a verified click. Tracking subdomains are relayed by our own servers' Caddy,
 * which replaces X-Forwarded-For with the real visitor IP; that header is trusted only when
 * the connecting IP is one of our managed servers. Unknown always returns null.
 */
export async function verifiedClickCountry(db: SupabaseClient<Database>, headers: Headers) {
  const connecting = (headers.get('cf-connecting-ip') ?? '').trim();
  if (!ipv4.test(connecting)) return clickCountry(headers);
  const [servers, ips] = await Promise.all([
    db.from('managed_servers').select('id').eq('ipv4', connecting).limit(1),
    db.from('server_ips').select('id').eq('address', connecting).limit(1),
  ]);
  if (servers.error || ips.error) return null;
  if (!servers.data?.length && !ips.data?.length) return clickCountry(headers);
  const visitor = (headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() ?? '';
  if (!ipv4.test(visitor) || visitor === connecting) return null;
  try {
    const response = await fetch(`https://api.country.is/${visitor}`, { redirect: 'error', signal: AbortSignal.timeout(2500) });
    if (!response.ok) return null;
    const body = (await response.text()).slice(0, 2000);
    const country = (JSON.parse(body) as { country?: unknown }).country;
    return typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null;
  } catch {
    return null;
  }
}

import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

/** Public configuration supplied by the owner; never use Cloud environment fallbacks. */
export const selfHostedSupabaseUrl = 'https://supabase.priviway.com';
export const selfHostedPublishableKey = 'sb_publishable_lJhBYxc9mdzVS1t2cCBDKI_Z-BWBh5e';

export function selfHostedFetch(key: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    if ((key.startsWith('sb_publishable_') || key.startsWith('sb_secret_')) && headers.get('Authorization') === `Bearer ${key}`) {
      headers.delete('Authorization');
    }
    headers.set('apikey', key);
    return fetch(input, { ...init, headers });
  };
}

/** Non-persistent public client for server-side reads and token verification. */
export function createSelfHostedPublicClient(token?: string) {
  return createClient<Database>(selfHostedSupabaseUrl, selfHostedPublishableKey, {
    global: { fetch: selfHostedFetch(selfHostedPublishableKey), ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createSelfHostedBrowserClient() {
  return createClient<Database>(selfHostedSupabaseUrl, selfHostedPublishableKey, {
    global: { fetch: selfHostedFetch(selfHostedPublishableKey) },
    auth: { storageKey: 'email-direct-self-hosted-auth', persistSession: true, autoRefreshToken: true },
  });
}

let browserClient: ReturnType<typeof createSelfHostedBrowserClient> | undefined;
export const supabase = new Proxy({} as ReturnType<typeof createSelfHostedBrowserClient>, {
  get(_, property, receiver) {
    browserClient ??= createSelfHostedBrowserClient();
    return Reflect.get(browserClient, property, receiver);
  },
});

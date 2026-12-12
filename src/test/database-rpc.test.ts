import { describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { nullableRpc } from '@/lib/database-rpc';

describe('nullable PostgreSQL inputs', () => {
  it('preserves an explicit null quota rather than replacing it with zero', async () => {
    const fetcher = vi.fn(async () => new Response('true', { headers: { 'Content-Type': 'application/json' } }));
    const client = createClient<Database>('https://example.com', 'public-test-key', {
      auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetcher },
    });
    const result = await nullableRpc(client, 'set_sender_domain_quota', { _domain: 'example.com', _daily_limit: null });
    expect(result.data).toBe(true);
    expect(fetcher.mock.calls.length).toBe(1);
    const request = fetcher.mock.calls[0] as unknown as [RequestInfo, RequestInit];
    expect(JSON.parse(String(request[1].body))).toEqual({ _domain: 'example.com', _daily_limit: null });
  });
});
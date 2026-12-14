import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifySelfHostedSession } from '../lib/self-hosted-auth.server';

afterEach(() => vi.unstubAllGlobals());

describe('Self-hosted session verification', () => {
  it('rejects missing and malformed authorization before any request', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(verifySelfHostedSession(null)).rejects.toThrow('Unauthorized');
    await expect(verifySelfHostedSession('Bearer opaque')).rejects.toThrow('Unauthorized');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects a token refused by the owner auth server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: 'Invalid JWT' }), { status: 401, headers: { 'Content-Type': 'application/json' } })));
    await expect(verifySelfHostedSession('Bearer test.invalid.token')).rejects.toThrow('Unauthorized');
  });
  it('checks the user on the owner server and keeps queries under that user', async () => {
    const requests: { url: string; bearer: string | null }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, bearer: new Headers(init?.headers).get('Authorization') });
      return new Response(JSON.stringify(url.includes('/auth/') ? { id: 'user-1', user_metadata: {}, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01' } : []), { headers: { 'Content-Type': 'application/json' } });
    }));
    const context = await verifySelfHostedSession('Bearer test.user.token');
    expect(context.userId).toBe('user-1');
    await context.supabase.from('user_roles').select('role');
    expect(requests.map(r => r.url)).toEqual([
      'https://supabase.priviway.com/auth/v1/user',
      'https://supabase.priviway.com/rest/v1/user_roles?select=role',
    ]);
    expect(requests.every(r => r.bearer === 'Bearer test.user.token')).toBe(true);
  });
});
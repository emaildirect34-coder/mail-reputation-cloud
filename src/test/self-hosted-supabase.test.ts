import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSelfHostedPublicClient, selfHostedFetch, selfHostedPublishableKey } from '../lib/self-hosted-supabase';
import { createSelfHostedAdminClient } from '../lib/self-hosted-supabase.server';
import { diagnose } from '../lib/ai.server';
import { generateSubjects } from '../lib/subjects.server';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Self-hosted migration safety', () => {
  it('uses only the owner URL even when Cloud environment variables exist', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://cloud.invalid');
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      requests.push(String(input));
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    await createSelfHostedPublicClient().from('sponsor_offers').select('id');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain('https://supabase.priviway.com/rest/v1/sponsor_offers');
  });
  it('rejects an absent private credential rather than using the Cloud service role', () => {
    vi.stubEnv('SELF_HOSTED_SUPABASE_SERVICE_ROLE_KEY', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-cloud-credential');
    expect(() => createSelfHostedAdminClient()).toThrow('clé serveur privée');
  });
  it('rejects the public credential for privileged operations', () => {
    vi.stubEnv('SELF_HOSTED_SUPABASE_SERVICE_ROLE_KEY', selfHostedPublishableKey);
    expect(() => createSelfHostedAdminClient()).toThrow('clé serveur privée');
  });
  it('sends an opaque API key without treating it as a bearer JWT', async () => {
    let headers = new Headers();
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      headers = new Headers(init?.headers);
      return new Response('');
    }));
    await selfHostedFetch(selfHostedPublishableKey)('https://supabase.priviway.com/auth/v1/health', { headers: { Authorization: `Bearer ${selfHostedPublishableKey}` } });
    expect(headers.get('apikey')).toBe(selfHostedPublishableKey);
    expect(headers.has('Authorization')).toBe(false);
  });
  it('keeps a signed-in user bearer token', async () => {
    let headers = new Headers();
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      headers = new Headers(init?.headers);
      return new Response('');
    }));
    await selfHostedFetch(selfHostedPublishableKey)('https://supabase.priviway.com/rest/v1/profiles', { headers: { Authorization: 'Bearer test-user-token' } });
    expect(headers.get('Authorization')).toBe('Bearer test-user-token');
  });
  it('disables diagnostics without making an AI request', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(diagnose({ skill: 'subject', subject: 'Bonjour' }, {})).rejects.toThrow('IA est désactivée');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('disables subject generation without making an AI request', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(generateSubjects('Bonjour', 'Texte', 'Offre')).rejects.toThrow('IA est désactivée');
    expect(fetch).not.toHaveBeenCalled();
  });
});

import { afterEach, expect, it, vi } from 'vitest';
import { confirmedImageOrigin } from '@/lib/creative-images.server';
vi.mock('@/lib/sender-dns.server', () => ({ senderRecords: vi.fn() }));
import { senderRecords } from '@/lib/sender-dns.server';

const path = '/api/public/creative/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001.png';
function database(address = '8.8.8.8') {
  return {
    from: (table: string) => ({ select: () => ({ eq: () => table === 'sending_domains'
      ? { maybeSingle: async () => ({ data: { tracking_host: 't.example.org' }, error: null }) }
      : Promise.resolve({ data: [{ address }], error: null }) }) }),
    storage: { from: () => ({ download: async () => ({ data: { size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }, error: null }) }) },
  } as unknown as Parameters<typeof confirmedImageOrigin>[0];
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('ne contacte pas un relais qui ne pointe pas vers une IP possédée', async () => {
  vi.mocked(senderRecords).mockResolvedValue(['9.9.9.9']);
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  expect(await confirmedImageOrigin(database(), 'example.org', path)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it('confirme le domaine uniquement si le relais retourne exactement l’image conservée', async () => {
  vi.mocked(senderRecords).mockResolvedValue(['8.8.8.8']);
  const fetch = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } }));
  vi.stubGlobal('fetch', fetch);
  expect(await confirmedImageOrigin(database(), 'example.org', path)).toBe('https://t.example.org');
  expect(fetch).toHaveBeenCalledWith(`https://t.example.org${path}`, expect.objectContaining({ redirect: 'error' }));
});

it('garde les liens d’origine si le relais retourne un contenu différent', async () => {
  vi.mocked(senderRecords).mockResolvedValue(['8.8.8.8']);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([7, 8, 9]), { headers: { 'Content-Type': 'image/png' } })));
  expect(await confirmedImageOrigin(database(), 'example.org', path)).toBeNull();
});
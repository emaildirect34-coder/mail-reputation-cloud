import { describe, expect, it, vi, afterEach } from 'vitest';
import { fotboServers, publicFotboIp } from '../lib/fotbo';
import { fotboInventory, fotboRequest } from '../lib/fotbo.server';
const account = { provider: 'fotbo', auth_type: 'token', secret: 'test-only', email: null };
afterEach(() => vi.unstubAllGlobals());
describe('Fotbo', () => {
  it('importe les instances documentées sans inventer des IP supplémentaires', () => {
    expect(fotboServers({ count: 1, next: null, objects: [{ id: 'vps1', name: 'srv1', access_ip: '8.8.8.8', region: 'fr', display_status: 'active', flavor: { name: 'basic' } }] })).toEqual([{ external_id: 'vps1', label: 'srv1', region: 'fr', plan: 'basic', status: 'active', ipv4: '8.8.8.8', ips: [{ address: '8.8.8.8', family: 4, rdns: null }] }]);
  });
  it('ne traite pas une IP privée ou invalide comme IP publique d’envoi', () => {
    for (const ip of ['10.0.0.1', '192.168.1.1', '127.0.0.1', '172.16.0.1', '999.1.1.1', '0.0.0.0', '100.64.0.1']) expect(publicFotboIp(ip)).toBeNull();
  });
  it('utilise App-Token et ne suit jamais les liens de pagination externes', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ count: 2, next: 'https://untrusted.invalid/page2', objects: [{ id: '1', name: 'one' }] })).mockResolvedValueOnce(Response.json({ count: 2, next: null, objects: [{ id: '2', name: 'two' }] }));
    vi.stubGlobal('fetch', fetcher);
    expect(await fotboInventory(account)).toHaveLength(2);
    expect(fetcher.mock.calls[1]?.[0]).toBe('https://api.fotbo.com/backend/api/openstack/instances?page=2&page_size=100');
    expect(fetcher.mock.calls[0]?.[1].headers.Authorization).toBe('App-Token test-only');
  });
  it('refuse une réponse mal formée au lieu de vider l’inventaire', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ objects: [] })));
    await expect(fotboInventory(account)).rejects.toThrow('aucun serveur supprimé');
  });
  it('ne renvoie jamais le corps d’une erreur fournisseur', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private provider content', { status: 403 })));
    await expect(fotboRequest(account, '/backend/api/openstack/instances')).rejects.toThrow('Vérifiez le jeton');
  });
});

import { fotboPage, fotboServers } from './fotbo';
import type { Account, InventoryServer, Plan, Region } from './providers.server';
import { z } from 'zod';
export async function fotboRequest(a: Account, path: string, body?: unknown) {
  if (!path.startsWith('/backend/api/openstack/')) throw new Error('Requête Fotbo non autorisée.');
  const res = await fetch(`https://api.fotbo.com${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `App-Token ${a.secret}`, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!res.ok) { await res.body?.cancel(); throw new Error('Fotbo refuse la connexion. Vérifiez le jeton et ses autorisations.'); }
  const reader = res.body?.getReader(); if (!reader) throw new Error('Réponse Fotbo vide.');
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 2_000_000) { await reader.cancel(); throw new Error('Réponse Fotbo trop volumineuse.'); } chunks.push(value); }
  const bytes = new Uint8Array(size); let offset = 0; for (const c of chunks) { bytes.set(c, offset); offset += c.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)) as unknown; } catch { throw new Error('Réponse Fotbo non reconnue.'); }
}
export async function fotboInventory(a: Account): Promise<InventoryServer[]> {
  const result: InventoryServer[] = [];
  for (let page = 1; page <= 20; page++) {
    const raw = await fotboRequest(a, `/backend/api/openstack/instances?page=${page}&page_size=100`);
    const parsed = fotboPage.safeParse(raw); if (!parsed.success) throw new Error('Format de l’inventaire Fotbo non reconnu ; aucun serveur supprimé.');
    result.push(...fotboServers(parsed.data));
    if (!parsed.data.next) return result;
    if (!parsed.data.objects.length) throw new Error('Pagination Fotbo incohérente.');
  }
  throw new Error('Inventaire Fotbo trop volumineux ; synchronisation interrompue sans suppression.');
}
export async function fotboCatalog(a: Account): Promise<{ plans: Plan[]; regions: Region[] }> {
  const [raw, rawRegions] = await Promise.all([fotboRequest(a, '/backend/api/openstack/instances/create_options'), fotboRequest(a, '/backend/api/openstack/regions')]);
  const options = z.object({ flavor: z.array(z.object({ id: z.union([z.string(), z.number()]), name: z.string(), vcpus: z.number(), memory_mb: z.number(), root_gb: z.number(), out_of_stock: z.boolean().optional() })).max(500) }).safeParse(raw);
  const regions = z.object({ next: z.string().nullish(), objects: z.array(z.object({ id: z.string(), description: z.string(), enabled: z.boolean() })).max(200) }).safeParse(rawRegions);
  if (!options.success || !regions.success || regions.data.next) throw new Error('Catalogue Fotbo incomplet ; consultez le portail fournisseur.');
  return { plans: options.data.flavor.filter(f => !f.out_of_stock).map(f => ({ id: String(f.id), label: f.name, vcpus: f.vcpus, memoryMb: f.memory_mb, diskGb: f.root_gb, monthly: 0, hourly: null, purchasable: false })), regions: regions.data.objects.filter(r => r.enabled).map(r => ({ id: r.id, label: r.description })) };
}

/** Set the PTR of an instance's fixed public IPv4 (documented create_or_update_ptr), then confirm it by reading it back. */
export async function fotboSetPtr(a: Account, ip: string, hostname: string, region: string | null): Promise<boolean> {
  if (!region) throw new Error('Région Fotbo inconnue : synchronisez l’inventaire du compte avant le PTR.');
  if (!/^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i.test(hostname)) throw new Error('Nom PTR invalide.');
  await fotboRequest(a, '/backend/api/openstack/dns/create_or_update_ptr', { ip, record: hostname, region_name: region });
  const back = z.object({ record: z.string() }).safeParse(await fotboRequest(a, `/backend/api/openstack/dns/get_ptr_from_ip?ip=${encodeURIComponent(ip)}&region_name=${encodeURIComponent(region)}`));
  return back.success && back.data.record.replace(/\.$/, '').toLowerCase() === hostname.toLowerCase();
}

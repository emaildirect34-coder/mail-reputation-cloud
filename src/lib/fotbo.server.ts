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

const instanceId = (id: string) => { if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new Error('Identifiant d’instance Fotbo invalide.'); return encodeURIComponent(id); };
export type FotboPower = 'reboot' | 'start' | 'stop';
/** Documented power actions; returns the provider's acknowledgement text only. */
export async function fotboPower(a: Account, id: string, action: FotboPower) {
  const r = z.object({ detail: z.string().max(500) }).safeParse(await fotboRequest(a, `/backend/api/openstack/instances/${instanceId(id)}/${action}`, {}));
  return r.success ? r.data.detail : 'Demande acceptée par Fotbo';
}
/** Rebuild (OS reinstall) with a provider image; erases the disk, so the agent must be reinstalled afterwards. */
export async function fotboRebuild(a: Account, id: string, image: string) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(image)) throw new Error('Image OS invalide.');
  const r = z.object({ detail: z.string().max(500) }).safeParse(await fotboRequest(a, `/backend/api/openstack/instances/${instanceId(id)}/rebuild`, { image, ssh_keys: '' }));
  return r.success ? r.data.detail : 'Réinstallation acceptée par Fotbo';
}
export async function fotboInstanceStatus(a: Account, id: string) {
  const r = z.object({ display_status: z.string().optional(), status: z.string().optional() }).safeParse(await fotboRequest(a, `/backend/api/openstack/instances/${instanceId(id)}`));
  return r.success ? (r.data.display_status ?? r.data.status ?? 'inconnu') : 'inconnu';
}
export async function fotboConsole(a: Account, id: string) {
  const raw = await fotboRequest(a, `/backend/api/openstack/instances/${instanceId(id)}/get_console_output`);
  const r = z.object({ console_output: z.string() }).safeParse(raw);
  const text = r.success ? r.data.console_output : typeof raw === 'string' ? raw : '';
  return text.slice(-8000);
}
export async function fotboImages(a: Account) {
  const r = z.object({ objects: z.array(z.object({ id: z.union([z.string(), z.number()]), name: z.string().optional(), display_name: z.string().optional() })).max(500) }).safeParse(await fotboRequest(a, '/backend/api/openstack/images?page_size=100'));
  if (!r.success) throw new Error('Liste des images Fotbo non reconnue.');
  return r.data.objects.map(i => ({ id: String(i.id), label: i.display_name ?? i.name ?? String(i.id) }));
}

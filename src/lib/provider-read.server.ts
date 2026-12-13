import { z } from 'zod';
import type { Account, InventoryServer } from './providers.server';

const BASES: Record<string, string> = {
  hostinger: 'https://developers.hostinger.com/api/vps/v1', bunny: 'https://api.bunny.net',
  cloudns: 'https://api.cloudns.net', digitalocean_dns: 'https://api.digitalocean.com/v2',
  cloudflare: 'https://api.cloudflare.com/client/v4',
};
export type ProviderZone = { id: string; name: string; status: string };
export type ProviderRecord = { id: string; type: string; name: string; content: string; ttl: number | null };
const object = z.record(z.unknown());
const rows = z.array(object).max(5000);
const str = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v) : '';

/** Fixed HTTPS hosts, no redirects, bounded body; private auth never appears in URLs/errors. */
export async function providerRead(a: Account, path: string, params: Record<string, string> = {}) {
  const base = BASES[a.provider];
  if (!base || !path.startsWith('/') || path.includes('://')) throw new Error('Lecture fournisseur non disponible.');
  const headers: Record<string,string> = { Accept: 'application/json' };
  let init: RequestInit = { method: 'GET' };
  if (a.provider === 'cloudns') {
    let credential: { authId: string; password: string };
    try { credential = z.object({ authId: z.string().regex(/^[1-9]\d{0,11}$/), password: z.string().min(8) }).parse(JSON.parse(a.secret)); }
    catch { throw new Error('Renseignez à nouveau l’identifiant et le mot de passe API ClouDNS.'); }
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init = { method: 'POST', body: new URLSearchParams({ ...params, 'auth-id': credential.authId, 'auth-password': credential.password }) };
  } else if (a.provider === 'bunny') headers['AccessKey'] = a.secret;
  else if (a.provider === 'cloudflare' && a.auth_type === 'global') { headers['X-Auth-Email'] = a.email ?? ''; headers['X-Auth-Key'] = a.secret; }
  else headers['Authorization'] = `Bearer ${a.secret}`;
  let response: Response;
  try { response = await fetch(`${base}${path}`, { ...init, headers, redirect: 'error', signal: AbortSignal.timeout(7000) }); }
  catch { throw new Error('Le fournisseur ne répond pas. Réessayez la lecture du compte.'); }
  if (!response.ok) { await response.body?.cancel(); throw new Error(`Accès fournisseur refusé (${response.status}). Vérifiez les identifiants et les droits de lecture.`); }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Réponse fournisseur vide.');
  let size = 0; const chunks: Uint8Array[] = [];
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength;
    if (size > 2_000_000) { await reader.cancel(); throw new Error('Réponse fournisseur trop volumineuse.'); } chunks.push(value); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  let result: unknown;
  try { result = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('Format de réponse fournisseur non reconnu.'); }
  const envelope = object.safeParse(result);
  if (envelope.success && (envelope.data['status'] === 'Failed' || envelope.data['success'] === false)) throw new Error('Le fournisseur a refusé la lecture. Vérifiez les identifiants et les droits.');
  return result;
}

export async function readProviderZones(a: Account): Promise<ProviderZone[]> {
  const out: ProviderZone[] = [];
  for (let page = 1; page <= 20; page++) {
    let list: Record<string,unknown>[], more: boolean;
    if (a.provider === 'bunny') {
      const r = z.object({ Items: rows, HasMoreItems: z.boolean() }).parse(await providerRead(a, `/dnszone?page=${page}&perPage=100&view=1`));
      list = r.Items; more = r.HasMoreItems;
    } else if (a.provider === 'cloudns') {
      list = rows.parse(await providerRead(a, '/dns/list-zones.json', { page: String(page), 'rows-per-page': '100' })); more = list.length === 100;
    } else if (a.provider === 'digitalocean_dns') {
      const r = z.object({ domains: rows, links: object.optional() }).parse(await providerRead(a, `/domains?page=${page}&per_page=100`));
      list = r.domains; more = !!object.safeParse(r.links?.['pages']).data?.['next'];
    } else if (a.provider === 'cloudflare') {
      const r = z.object({ result: rows, result_info: z.object({ total_pages: z.number() }) }).parse(await providerRead(a, `/zones?page=${page}&per_page=50`));
      list = r.result; more = page < r.result_info.total_pages;
    } else throw new Error('Lecture DNS non raccordée pour ce compte.');
    for (const item of list) {
      const name = str(item['Domain'] ?? item['name']); const id = str(item['Id'] ?? item['id'] ?? name);
      if (!id || !name) throw new Error('Zone fournisseur incomplète.');
      out.push({ id, name, status: str(item['status']) || 'Présente chez le fournisseur' });
    }
    if (!more) return out;
  }
  throw new Error('Trop de zones : lecture interrompue, aucun résultat partiel utilisé.');
}

const BUNNY_TYPES = ['A','AAAA','CNAME','TXT','MX','Redirect','Flatten','Pull Zone','SRV','CAA','PTR','Script','NS','SVCB','HTTPS','TLSA'];
export async function readProviderRecords(a: Account, zoneId: string): Promise<ProviderRecord[]> {
  // Revalidate ownership through this exact account before constructing any record path.
  const zone = (await readProviderZones(a)).find(z => z.id === zoneId);
  if (!zone) throw new Error('Zone absente de ce compte fournisseur.');
  const out: ProviderRecord[] = [];
  for (let page = 1; page <= 20; page++) {
    let list: Record<string,unknown>[], more: boolean;
    const id = encodeURIComponent(zone.id);
    if (a.provider === 'bunny') {
      const r = z.object({ Items: rows, HasMoreItems: z.boolean() }).parse(await providerRead(a, `/dnszone/${id}/records?page=${page}&perPage=100`)); list=r.Items; more=r.HasMoreItems;
    } else if (a.provider === 'cloudns') {
      const r = object.parse(await providerRead(a, '/dns/records.json', { 'domain-name':zone.name, page:String(page), 'rows-per-page':'100', 'include-notes':'0' }));
      list = Object.entries(r).map(([key,value]) => ({ ...object.parse(value), id:key })); more=list.length===100;
    } else if (a.provider === 'digitalocean_dns') {
      const r = z.object({ domain_records: rows, links: object.optional() }).parse(await providerRead(a, `/domains/${encodeURIComponent(zone.name)}/records?page=${page}&per_page=100`)); list=r.domain_records; more=!!object.safeParse(r.links?.['pages']).data?.['next'];
    } else {
      const r = z.object({ result:rows, result_info:z.object({ total_pages:z.number() }) }).parse(await providerRead(a, `/zones/${id}/dns_records?page=${page}&per_page=100`)); list=r.result; more=page<r.result_info.total_pages;
    }
    for (const item of list) {
      const recordId = str(item['Id'] ?? item['id']);
      const type = a.provider === 'bunny' ? BUNNY_TYPES[Number(item['Type'])] ?? 'Type inconnu' : str(item['type']);
      if (!recordId || !type) throw new Error('Enregistrement fournisseur incomplet.');
      out.push({ id:recordId, type, name:str(item['Name'] ?? item['name'] ?? item['host']) || '@', content:str(item['Value'] ?? item['content'] ?? item['data'] ?? item['record']), ttl:Number(item['Ttl'] ?? item['ttl']) || null });
    }
    if (!more) return out;
  }
  throw new Error('Trop d’enregistrements : lecture interrompue.');
}

export async function hostingerInventory(a: Account): Promise<InventoryServer[]> {
  const data = rows.parse(await providerRead(a, '/virtual-machines'));
  return data.map(item => {
    const id = str(item['id']); if (!/^\d+$/.test(id)) throw new Error('Identifiant VPS Hostinger non reconnu.');
    const ips: InventoryServer['ips'] = [];
    for (const [field,family] of [['ipv4',4],['ipv6',6]] as const) {
      const value=item[field]; if (value == null) continue;
      for (const address of rows.parse(Array.isArray(value) ? value : [value])) {
        const ip=str(address['address']);
        if (family === 4 && (!/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(ip) || /^(0\.|10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))) continue;
        if (family === 6 && !ip.includes(':')) continue;
        ips.push({ address:ip, family, rdns:str(address['ptr']) || null });
      }
    }
    return { external_id:id, label:str(item['hostname']) || id, region:str(item['data_center_id']) || null, plan:str(item['plan']) || null, status:str(item['state']) || 'unknown', ipv4:ips.find(i=>i.family===4)?.address ?? null, ips };
  });
}
// Server-only adapters for each cloud / DNS provider. Each account has its own credentials.
export type ProviderId = "fotbo" | "linode" | "vultr" | "hetzner" | "digitalocean" | "cloudflare" | "google_postmaster" | "hostinger" | "bunny" | "cloudns" | "digitalocean_dns";
export type Account = { provider: string; auth_type: string; secret: string; email: string | null };
export type Plan = { id: string; label: string; vcpus: number; memoryMb: number; diskGb: number; monthly: number; hourly: number | null; regions?: string[]; purchasable?: boolean };
export type Region = { id: string; label: string };

const BASES: Record<string, string> = {
  linode: "https://api.linode.com/v4",
  vultr: "https://api.vultr.com/v2",
  hetzner: "https://api.hetzner.cloud/v1",
  digitalocean: "https://api.digitalocean.com/v2",
  cloudflare: "https://api.cloudflare.com/client/v4",
};

function headers(a: Account): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (a.provider === "cloudflare" && a.auth_type === "global") {
    h["X-Auth-Email"] = a.email ?? "";
    h["X-Auth-Key"] = a.secret;
  } else h["Authorization"] = `Bearer ${a.secret}`;
  return h;
}

async function call(a: Account, path: string, init: RequestInit = {}) {
  const res = await fetch(BASES[a.provider] + path, { ...init, signal: init.signal ?? AbortSignal.timeout(7000), headers: { ...headers(a), ...(init.headers as any) } });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok || (a.provider === "cloudflare" && body && body.success === false)) {
    const msg = body?.errors?.[0]?.message ?? body?.errors?.[0]?.reason ?? body?.error?.message ?? body?.error ?? body?.message ?? text;
    throw new Error(`${a.provider} [${res.status}] ${typeof msg === "string" ? msg : JSON.stringify(msg)}`.slice(0, 400));
  }
  return body;
}

export async function verifyAccount(a: Account): Promise<Record<string, unknown>> {
  switch (a.provider) {
    case 'hostinger': { const {hostingerInventory}=await import('./provider-read.server'); return {servers:(await hostingerInventory(a)).length, access:'Inventaire en lecture seulement'}; }
    case 'bunny': case 'cloudns': case 'digitalocean_dns': { const {readProviderZones}=await import('./provider-read.server'); return {zones:(await readProviderZones(a)).length, access:'DNS en lecture seulement'}; }
    case "fotbo": { const { fotboRequest } = await import("./fotbo.server"); const { fotboPage } = await import("./fotbo"); const page = fotboPage.safeParse(await fotboRequest(a, "/backend/api/openstack/instances?page_size=1")); if (!page.success) throw new Error("Inventaire Fotbo non reconnu."); return { servers: page.data.count }; }
    case "linode": { const p = await call(a, "/profile"); return { user: p.username, email: p.email }; }
    case "vultr": { const r = await call(a, "/account"); return { user: r.account?.name, email: r.account?.email, balance: r.account?.balance }; }
    case "hetzner": { const r = await call(a, "/servers?per_page=1"); return { servers: r.meta?.pagination?.total_entries ?? 0 }; }
    case "digitalocean": { const r = await call(a, "/account"); return { email: r.account?.email, droplet_limit: r.account?.droplet_limit }; }
    case "cloudflare": {
      if (a.auth_type === "global") { const r = await call(a, "/user"); const {readProviderZones}=await import('./provider-read.server'); return { email: r.result?.email, zones:(await readProviderZones(a)).length, access:'Lecture zones confirmée ; droits de publication non testés' }; }
      const r = await call(a, "/user/tokens/verify");
      if(r.result?.status !== 'active')throw new Error('Le jeton Cloudflare n’est pas actif.');
      const {readProviderZones}=await import('./provider-read.server');
      return { token_status: r.result.status, zones:(await readProviderZones(a)).length, access:'Lecture zones confirmée ; droits de publication non testés'};
    }
    case "google_postmaster": return { note: "Connexion Google OAuth requise pour lire les données" };
    default: throw new Error("Fournisseur inconnu");
  }
}

export async function catalog(a: Account): Promise<{ plans: Plan[]; regions: Region[] }> {
  if (a.provider === "fotbo") { const { fotboCatalog } = await import("./fotbo.server"); return fotboCatalog(a); }
  switch (a.provider) {
    case "linode": {
      const [t, r] = await Promise.all([call(a, "/linode/types?page_size=200"), call(a, "/regions?page_size=200")]);
      return {
        plans: t.data.map((x: any) => ({ id: x.id, label: x.label, vcpus: x.vcpus, memoryMb: x.memory, diskGb: Math.round(x.disk / 1024), monthly: x.price?.monthly ?? 0, hourly: x.price?.hourly ?? null })),
        regions: r.data.filter((x: any) => x.capabilities?.includes("Linodes")).map((x: any) => ({ id: x.id, label: `${x.label} (${x.id})` })),
      };
    }
    case "vultr": {
      const [p, r] = await Promise.all([call(a, "/plans?type=vc2&per_page=500"), call(a, "/regions?per_page=500")]);
      return {
        plans: p.plans.map((x: any) => ({ id: x.id, label: x.id, vcpus: x.vcpu_count, memoryMb: x.ram, diskGb: x.disk, monthly: x.monthly_cost, hourly: null, regions: x.locations })),
        regions: r.regions.map((x: any) => ({ id: x.id, label: `${x.city}, ${x.country}` })),
      };
    }
    case "hetzner": {
      const [p, r] = await Promise.all([call(a, "/server_types?per_page=50"), call(a, "/locations")]);
      return {
        plans: p.server_types.filter((x: any) => !x.deprecated).map((x: any) => ({
          id: x.name, label: x.description || x.name, vcpus: x.cores, memoryMb: x.memory * 1024, diskGb: x.disk,
          monthly: Number(x.prices?.[0]?.price_monthly?.gross ?? 0), hourly: Number(x.prices?.[0]?.price_hourly?.gross ?? 0),
          regions: x.prices?.map((pp: any) => pp.location),
        })),
        regions: r.locations.map((x: any) => ({ id: x.name, label: `${x.city} (${x.name})` })),
      };
    }
    case "digitalocean": {
      const [p, r] = await Promise.all([call(a, "/sizes?per_page=200"), call(a, "/regions?per_page=200")]);
      return {
        plans: p.sizes.filter((x: any) => x.available).map((x: any) => ({ id: x.slug, label: x.description || x.slug, vcpus: x.vcpus, memoryMb: x.memory, diskGb: x.disk, monthly: x.price_monthly, hourly: x.price_hourly, regions: x.regions })),
        regions: r.regions.filter((x: any) => x.available).map((x: any) => ({ id: x.slug, label: x.name })),
      };
    }
    default: throw new Error("Ce fournisseur ne vend pas de serveurs");
  }
}

export const KUMO_CLOUD_INIT_BASE = `#!/bin/bash
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update && apt-get install -y curl gnupg ca-certificates
curl -fsSL https://openrepo.kumomta.com/kumomta-ubuntu-22/public.gpg | gpg --yes --dearmor -o /usr/share/keyrings/kumomta.gpg
curl -fsSL https://openrepo.kumomta.com/files/kumomta-ubuntu22.list -o /etc/apt/sources.list.d/kumomta.list
apt-get update && apt-get install -y kumomta
systemctl enable --now kumomta
`;

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
function randomPass() {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return "Km!" + Array.from(b, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 30) + "A9";
}

export function agentCloudInit(origin: string, token: string) {
  return `#!/bin/bash
set -e
export DEBIAN_FRONTEND=noninteractive
for i in $(seq 1 30); do apt-get update -y && apt-get install -y curl && break; sleep 10; done
curl -fsSL ${origin}/api/public/agent/install.sh | KAG_TOKEN=${token} bash > /var/log/kumo-agent-install.log 2>&1
`;
}

export async function deploy(a: Account, o: { plan: string; region: string; label: string; userData?: string }): Promise<{ id: string; ipv4: string | null }> {
  if (a.provider === "fotbo") throw new Error("Commande Fotbo non activée : le contrat de création doit être validé avec votre compte. Importez un VPS existant.");
  const KUMO_CLOUD_INIT = o.userData ?? KUMO_CLOUD_INIT_BASE;
  switch (a.provider) {
    case "linode": {
      const r = await call(a, "/linode/instances", { method: "POST", body: JSON.stringify({ type: o.plan, region: o.region, label: o.label, image: "linode/ubuntu22.04", root_pass: randomPass(), metadata: { user_data: b64(KUMO_CLOUD_INIT) } }) });
      return { id: String(r.id), ipv4: r.ipv4?.[0] ?? null };
    }
    case "vultr": {
      const r = await call(a, "/instances", { method: "POST", body: JSON.stringify({ plan: o.plan, region: o.region, label: o.label, hostname: o.label, os_id: 1743, user_data: b64(KUMO_CLOUD_INIT) }) });
      return { id: r.instance.id, ipv4: r.instance.main_ip && r.instance.main_ip !== "0.0.0.0" ? r.instance.main_ip : null };
    }
    case "hetzner": {
      const r = await call(a, "/servers", { method: "POST", body: JSON.stringify({ name: o.label, server_type: o.plan, location: o.region, image: "ubuntu-22.04", user_data: KUMO_CLOUD_INIT }) });
      return { id: String(r.server.id), ipv4: r.server.public_net?.ipv4?.ip ?? null };
    }
    case "digitalocean": {
      const r = await call(a, "/droplets", { method: "POST", body: JSON.stringify({ name: o.label, region: o.region, size: o.plan, image: "ubuntu-22-04-x64", user_data: KUMO_CLOUD_INIT }) });
      return { id: String(r.droplet.id), ipv4: null };
    }
    default: throw new Error("Ce fournisseur ne vend pas de serveurs");
  }
}

export async function cfZones(a: Account) {
  if(a.provider!=='cloudflare')throw new Error('Compte Cloudflare requis.');
  const {readProviderZones}=await import('./provider-read.server');
  return readProviderZones(a);
}

export async function inspectResources(a: Account, zoneId?:string) {
  const {hostingerInventory,readProviderZones,readProviderRecords}=await import('./provider-read.server');
  if(a.provider==='hostinger')return {zones:[],records:[],servers:await hostingerInventory(a)};
  const zones=await readProviderZones(a);
  return {zones,records:zoneId?await readProviderRecords(a,zoneId):[],servers:[]};
}

export async function cfCertificatePacks(a: Account, zoneId: string) {
  if (a.provider !== 'cloudflare') throw new Error('Compte Cloudflare requis.');
  const r = await call(a, `/zones/${zoneId}/ssl/certificate_packs?status=all&per_page=50`);
  const certificates=((r.result ?? []) as any[]).flatMap(pack => (pack.certificates ?? []).map((cert: any) => ({
    host: (cert.hosts ?? pack.hosts ?? []).join(', '), status: String(cert.status ?? pack.status ?? 'unknown'),
    expires_on: cert.expires_on ?? null,
  })));
  const byHost=new Map<string,typeof certificates[number]>();
  for(const cert of certificates){const current=byHost.get(cert.host);if(!current||cert.status==='active'&&current.status!=='active'||cert.status===current.status&&cert.expires_on&&(!current.expires_on||Date.parse(cert.expires_on)<Date.parse(current.expires_on)))byHost.set(cert.host,cert);}
  return [...byHost.values()];
}

type ManagedDnsRecord={type:string;name:string;marker:string};
function matchesManagedDns(item:ManagedDnsRecord,record:any){
  if(record.type!==item.type||record.name.toLowerCase()!==item.name.toLowerCase())return false;
  if(item.type==='TXT')return String(record.content??'').replace(/^"|"$/g,'').toLowerCase().startsWith(item.marker.toLowerCase());
  if(item.type==='MX')return String(record.content??'').replace(/\.$/,'').toLowerCase()===item.marker.replace(/\.$/,'').toLowerCase();
  return item.marker==='*';
}
export async function cfCaptureDnsRecords(a: Account, zoneId: string, managed: ManagedDnsRecord[]) {
  const unique=[...new Map(managed.map(item=>[`${item.type}:${item.name.toLowerCase()}:${item.marker}`,item])).values()];
  const all=await Promise.all(unique.map(async item=>{
    const q=new URLSearchParams({type:item.type,'name.exact':item.name,per_page:'100'});
    const r=await call(a,`/zones/${zoneId}/dns_records?${q}`);
    return ((r.result??[]) as any[]).filter(x=>matchesManagedDns(item,x)).map(x=>({id:x.id,type:x.type,name:x.name,content:x.content,ttl:x.ttl,priority:x.priority,proxied:x.proxied,data:x.data}));
  }));
  return {managed:unique,records:all.flat()};
}

export async function cfRestoreDnsRecords(a: Account, zoneId: string, managed: ManagedDnsRecord[], snapshot: any[]) {
  const results:{type:string;name:string;ok:boolean;error?:string}[]=[];
  for(const item of managed){
    try{
      const q=new URLSearchParams({type:item.type,'name.exact':item.name,per_page:'100'});const r=await call(a,`/zones/${zoneId}/dns_records?${q}`);
      const current=((r.result??[]) as any[]).filter(x=>matchesManagedDns(item,x));
      const wanted=snapshot.filter(x=>matchesManagedDns(item,x));
      for(let i=0;i<Math.max(current.length,wanted.length);i++){
        const body=wanted[i];const present=current[i];
        if(body&&present){const {id:_id,...record}=body;await call(a,`/zones/${zoneId}/dns_records/${present.id}`,{method:'PUT',body:JSON.stringify(record)});}
        else if(body) {const {id:_id,...record}=body;await call(a,`/zones/${zoneId}/dns_records`,{method:'POST',body:JSON.stringify(record)});}
        else if(present) await call(a,`/zones/${zoneId}/dns_records/${present.id}`,{method:'DELETE'});
      }
      results.push({type:item.type,name:item.name,ok:true});
    }catch(e){results.push({type:item.type,name:item.name,ok:false,error:(e as Error).message.slice(0,250)});}
  }
  return results;
}

export async function cfPublishInitialTlsa(a: Account, zoneId: string, owner: string, fingerprint: string) {
  const zone = `/zones/${zoneId}`;
  const { result: dnssec } = await call(a, `${zone}/dnssec`);
  if (dnssec?.status !== 'active') throw new Error('DNSSEC doit être actif sur la zone Cloudflare.');
  const path = `${zone}/dns_records`;
  const query = new URLSearchParams({ type: 'TLSA', 'name.exact': owner });
  const { result } = await call(a, `${path}?${query}`);
  const records = (result as { name: string; type: string; content?: string; data?: { usage: number; selector: number; matching_type: number; certificate: string } }[])
    .filter(record => record.type === 'TLSA' && record.name.toLowerCase().replace(/\.$/, '') === owner);
  if (records.some(({ data, content }) => (data?.usage === 3 && data.selector === 1 && data.matching_type === 1 &&
      data.certificate?.toLowerCase() === fingerprint) || content?.trim().toLowerCase().replace(/\s+/g, ' ') === `3 1 1 ${fingerprint}`)) return 'present' as const;
  if (records.length) throw new Error('Une autre association TLSA existe. Planifiez une rotation de clé.');
  await call(a, path, { method: 'POST', body: JSON.stringify({ type: 'TLSA', name: owner, ttl: 300,
    data: { usage: 3, selector: 1, matching_type: 1, certificate: fingerprint } }) });
  return 'published' as const;
}

export async function cfPublishDmarcAuthorization(a: Account, zoneId: string, owner: string) {
  const path = `/zones/${zoneId}/dns_records`;
  const query = new URLSearchParams({ 'name.exact': owner });
  const { result } = await call(a, `${path}?${query}`);
  const existing = (result as { name: string; type: string; content: string }[])
    .filter(record => record.name.toLowerCase().replace(/\.$/, '') === owner);
  if (existing.some(record => record.type === 'TXT' && /^v=DMARC1;?$/.test(record.content.trim().replace(/^"(.*)"$/, '$1')))) return 'present' as const;
  if (existing.length) throw new Error('Ce nom DNS est déjà utilisé. Vérifiez les enregistrements existants.');
  await call(a, path, { method: 'POST', body: JSON.stringify({ type: 'TXT', name: owner, ttl: 3600, content: 'v=DMARC1;' }) });
  return 'published' as const;
}

export async function cfEnsureDirectIpv4(a: Account, zoneId: string, owner: string, ip: string) {
  const path = `/zones/${zoneId}/dns_records`;
  const query = new URLSearchParams({ 'name.exact': owner });
  const { result } = await call(a, `${path}?${query}`);
  const existing = (result as { name: string; type: string; content: string; proxied?: boolean }[])
    .filter(record => record.name.toLowerCase().replace(/\.$/, '') === owner);
  if (existing.some(record => record.type === 'A' && record.content === ip && record.proxied === false)) return;
  if (existing.length) throw new Error('Le nom DNS existe déjà. Aucun enregistrement n’a été remplacé.');
  await call(a, path, { method: 'POST', body: JSON.stringify({ type: 'A', name: owner, content: ip, proxied: false, ttl: 300 }) });
}

// Upsert records into a Cloudflare zone (update if same type+name exists, else create).
export async function cfUpsert(a: Account, zoneId: string, recs: { key: string; type: string; name: string; content: string; priority?: number }[]) {
  const out: { key: string; name: string; type: string; ok: boolean; error?: string }[] = [];
  for (const rec of recs) {
    try {
      const body = { type: rec.type, name: rec.name, content: rec.content, ttl: 3600, proxied: false, ...(rec.priority != null ? { priority: rec.priority } : {}) };
      const ex = await call(a, `/zones/${zoneId}/dns_records?type=${rec.type}&name=${encodeURIComponent(rec.name)}`);
      let match = (ex.result as any[])[0];
      if (rec.type === "TXT") match = (ex.result as any[]).find((r) => String(r.content).replace(/"/g, "").startsWith(rec.content.split(";")[0]?.split(" ")[0] ?? rec.content));
      if (match) await call(a, `/zones/${zoneId}/dns_records/${match.id}`, { method: "PUT", body: JSON.stringify(body) });
      else await call(a, `/zones/${zoneId}/dns_records`, { method: "POST", body: JSON.stringify(body) });
      out.push({ key: rec.key, name: rec.name, type: rec.type, ok: true });
    } catch (e) { out.push({ key: rec.key, name: rec.name, type: rec.type, ok: false, error: (e as Error).message }); }
  }
  return out;
}

export async function cfMailDns(a: Account, zoneId: string, domain: string, ip: string) {
  if(a.provider!=='cloudflare')throw new Error('Compte Cloudflare requis.');
  const recs = [
    { type: "A", name: `mail.${domain}`, content: ip, ttl: 3600, proxied: false },
    { type: "MX", name: domain, content: `mail.${domain}`, priority: 10, ttl: 3600 },
    { type: "TXT", name: domain, content: `v=spf1 ip4:${ip} -all`, ttl: 3600 },
    { type: "TXT", name: `_dmarc.${domain}`, content: `v=DMARC1; p=reject; adkim=s; aspf=s; rua=mailto:dmarc@${domain}`, ttl: 3600 },
  ];
  // Complete conflict check before the first write. Never duplicate/replace an existing policy.
  const present=new Set<string>();
  for(const rec of recs){
    const query=new URLSearchParams({type:rec.type,'name.exact':rec.name,per_page:'100'});
    const existing=await call(a,`/zones/${zoneId}/dns_records?${query}`);
    const matches=(existing.result as any[]).filter(r=>r.type===rec.type&&r.name.toLowerCase()===rec.name.toLowerCase());
    const relevant=rec.type==='TXT'?matches.filter(r=>String(r.content).replace(/^"|"$/g,'').startsWith(rec.content.split(' ')[0]?.split(';')[0]??'')):matches;
    if(relevant.some(r=>String(r.content).replace(/^"|"$/g,'')!==rec.content||(rec.type==='MX'&&Number(r.priority)!==rec.priority)||(rec.type==='A'&&r.proxied===true)))throw new Error(`Conflit DNS sur ${rec.name}. Aucun enregistrement n’a été modifié.`);
    if(relevant.length)present.add(`${rec.type}:${rec.name}`);
  }
  const out: { name: string; type: string; ok: boolean; error?: string }[] = [];
  for (const rec of recs) {
    if(present.has(`${rec.type}:${rec.name}`)){out.push({name:rec.name,type:rec.type,ok:true});continue;}
    try { await call(a, `/zones/${zoneId}/dns_records`, { method: "POST", body: JSON.stringify(rec) }); out.push({ name: rec.name, type: rec.type, ok: true }); }
    catch (e) { out.push({ name: rec.name, type: rec.type, ok: false, error: (e as Error).message }); }
  }
  return out;
}

export type InventoryServer = { external_id: string; label: string; region: string | null; plan: string | null; status: string; ipv4: string | null; ips: { address: string; family: number; rdns: string | null }[] };
export async function inventory(a: Account): Promise<InventoryServer[]> {
  if (a.provider === "fotbo") { const { fotboInventory } = await import("./fotbo.server"); return fotboInventory(a); }
  const out: InventoryServer[] = [];
  let cursor = '';
  for (let page = 1; page <= 100; page++) {
    let rows: any[] = [], next = false;
    if (a.provider === 'linode') {
      const r = await call(a, `/linode/instances?page=${page}&page_size=100`);
      rows = r.data; next = page < r.pages;
    } else if (a.provider === 'vultr') {
      const r = await call(a, `/instances?per_page=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      rows = r.instances;
      const raw = r.meta?.links?.next;
      cursor = raw ? new URL(raw, BASES['vultr']).searchParams.get('cursor') ?? '' : '';
      next = !!cursor;
    } else if (a.provider === 'hetzner') {
      const r = await call(a, `/servers?page=${page}&per_page=50`);
      rows = r.servers; next = !!r.meta?.pagination?.next_page;
    } else if (a.provider === 'digitalocean') {
      const r = await call(a, `/droplets?page=${page}&per_page=200`);
      rows = r.droplets; next = !!r.links?.pages?.next;
    } else throw new Error('Ce fournisseur ne possède pas de serveurs');
    for (const s of rows) {
      const ips: InventoryServer['ips'] = [];
      const add = (address: unknown, family: number, rdns: string | null = null) => {
        if (typeof address === 'string' && address && address !== '0.0.0.0') ips.push({ address, family, rdns });
      };
      let label = s.label ?? s.name ?? String(s.id), region = s.region, plan = s.plan ?? s.type;
      if (a.provider === 'linode') { for (const ip of s.ipv4 ?? []) { if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) add(ip,4); } add(s.ipv6,6); }
      if (a.provider === 'vultr') { add(s.main_ip,4); add(s.v6_main_ip,6); }
      if (a.provider === 'hetzner') { add(s.public_net?.ipv4?.ip,4,s.public_net?.ipv4?.dns_ptr); add(s.public_net?.ipv6?.ip,6); region = s.datacenter?.location?.name; plan = s.server_type?.name; }
      if (a.provider === 'digitalocean') { for (const n of s.networks?.v4 ?? []) if (n.type === 'public') add(n.ip_address,4); for (const n of s.networks?.v6 ?? []) if (n.type === 'public') add(n.ip_address,6); region = s.region?.slug; plan = s.size_slug; }
      out.push({ external_id:String(s.id), label, region:region ?? null, plan:plan ?? null, status:s.status ?? 'unknown', ipv4:ips.find(i=>i.family===4)?.address ?? null, ips });
    }
    if (!next) return out;
  }
  throw new Error('Inventaire trop volumineux : synchronisation interrompue sans suppression');
}

// Set the reverse DNS (PTR) of a public IPv4 at the hosting provider. Returns false when the provider has no PTR API.
export async function setRdns(a: Account, serverExternalId: string | null, ip: string, hostname: string, region: string | null = null): Promise<boolean> {
  switch (a.provider) {
    case "fotbo": { const { fotboSetPtr } = await import("./fotbo.server"); return fotboSetPtr(a, ip, hostname, region); }
    case "linode": await call(a, `/networking/ips/${ip}`, { method: "PUT", body: JSON.stringify({ rdns: hostname }) }); return true;
    case "vultr": if (!serverExternalId) return false; await call(a, `/instances/${serverExternalId}/ipv4/reverse`, { method: "POST", body: JSON.stringify({ ip, reverse: hostname }) }); return true;
    case "hetzner": if (!serverExternalId) return false; await call(a, `/servers/${serverExternalId}/actions/change_dns_ptr`, { method: "POST", body: JSON.stringify({ ip, dns_ptr: hostname }) }); return true;
    case "digitalocean": if (!serverExternalId) return false; await call(a, `/droplets/${serverExternalId}/actions`, { method: "POST", body: JSON.stringify({ type: "rename", name: hostname }) }); return true;
    default: return false;
  }
}

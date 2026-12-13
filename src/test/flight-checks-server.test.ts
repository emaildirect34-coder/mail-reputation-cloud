import { beforeEach, describe, expect, it, vi } from 'vitest';
const fixtures = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, status: 'ACTIVE', ptr: 'ok', records: ['187.7.66.53'] as string[] }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: (table: string) => {
  const query: any = { then: (resolve: any) => Promise.resolve({ data: fixtures.rows[table], error: null }).then(resolve) };
  for (const method of ['select','in','eq','maybeSingle','single']) query[method] = () => query;
  return query;
} } }));
vi.mock('@/lib/sender-dns.server', () => ({ forwardConfirmedIpv4: async () => fixtures.ptr === 'ok' ? {status:'ok',hostname:'mail.example.org'} : {status:'unknown'}, senderRecords: async () => fixtures.records }));
vi.mock('@/lib/fotbo.server', () => ({ fotboInstanceStatus: async () => fixtures.status }));
import { operationalPreflight } from '@/lib/flight-checks.server';
beforeEach(() => {
 fixtures.status='ACTIVE'; fixtures.ptr='ok'; fixtures.records=['187.7.66.53'];
 fixtures.rows={ managed_servers:[{id:'server',label:'Fotbo VPS',provider:'fotbo',status:'running',account_id:'account',external_id:'instance'}],server_ips:[{id:'ip',address:'187.7.66.53',server_id:'server',pool_id:'pool',active:true,quarantined_at:null,family:4}],vmta_pools:[{id:'pool',name:'Production',purpose:'marketing',status:'active'}],server_agents:[{server_id:'server',status:'online',last_seen:new Date().toISOString(),config_hash:'hash',applied_hash:'hash'}],sending_domains:{tracking_host:'t.example.org'},warmup_plans:[{ip_id:'ip',status:'completed'}],provider_accounts:{id:'account'} };
 vi.stubGlobal('fetch',vi.fn(async () => new Response('Lien invalide',{status:404})));
});
describe('Pré-vol opérationnel partagé', () => {
 it('confirms public PTR, marketing pool, live Fotbo and HTTPS without a real click',async () => {
  const checks=await operationalPreflight(['server'],'example.org','pool');
  expect(checks.every(check => check.tone==='ok')).toBe(true);
  expect(checks.find(check=>check.name.startsWith('PTR'))?.detail).toContain('mail.example.org');
  expect(fetch).toHaveBeenCalledWith('https://t.example.org/api/public/c/preflight-invalid',expect.objectContaining({redirect:'manual'}));
 });
 it('blocks unknown Fotbo and PTR, wrong pool and private tracking DNS',async () => {
  fixtures.status='inconnu';fixtures.ptr='unknown';fixtures.records=['127.0.0.1'];
  fixtures.rows['vmta_pools']=[{id:'pool',name:'Other',purpose:'transactional',status:'active'}];
  fixtures.rows['warmup_plans']=[{ip_id:'ip',status:'draft'}];
  const checks=await operationalPreflight(['server'],'example.org','pool');
  for (const name of ['Statut Fotbo','PTR / FCrDNS','IP affectée au pool','HTTPS']) expect(checks.find(check=>check.name.startsWith(name))?.tone).toBe('bad');
  expect(checks.find(check=>check.name.startsWith('Chauffe'))?.tone).toBe('warn');
  expect(fetch).not.toHaveBeenCalled();
 });
});

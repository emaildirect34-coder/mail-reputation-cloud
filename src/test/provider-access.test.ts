import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerAccountInput, accountVerificationStatus, PROVIDERS } from '@/lib/provider-settings';
import { hostingerInventory, providerRead, readProviderRecords, readProviderZones } from '@/lib/provider-read.server';
import { cfMailDns, verifyAccount } from '@/lib/providers.server';
const account=(provider:string)=>({provider,auth_type:'token',secret:'test-only-credential',email:null});
afterEach(()=>vi.unstubAllGlobals());

describe('Accès multi-fournisseurs',()=>{
  it('requires both ClouDNS credentials instead of pretending one token is enough',()=>{
    expect(()=>providerAccountInput.parse({provider:'cloudns',label:'DNS',secret:'test-only-password'})).toThrow('Identifiant API');
    const parsed=providerAccountInput.parse({provider:'cloudns',label:'DNS',secret:'test-only-password',authId:'42'});
    expect(JSON.parse(parsed.secret)).toEqual({authId:'42',password:'test-only-password'});
  });
  it('rejects unsupported accounts and keeps legacy Google checks pending',()=>{
    expect(()=>providerAccountInput.parse({provider:'google_postmaster',label:'Google',secret:'test-only'})).toThrow('non disponible');
    expect(()=>providerAccountInput.parse({provider:'unknown',label:'Test',secret:'test-only'})).toThrow('non disponible');
    expect(accountVerificationStatus('google_postmaster')).toBe('pending');
    expect(accountVerificationStatus('bunny')).toBe('ok');
  });
  it('never offers purchases through read-only connectors',()=>{
    for(const id of ['hostinger','bunny','cloudns','digitalocean_dns','fotbo'])expect(PROVIDERS.find(p=>p.id===id)?.purchase).toBe(false);
  });
  it('requires a valid email for a Cloudflare global key',()=>{
    expect(()=>providerAccountInput.parse({provider:'cloudflare',label:'DNS',authType:'global',secret:'test-only',email:'not-email'})).toThrow('Email Cloudflare');
  });
  it('rejects inactive Cloudflare tokens rather than marking them verified',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({success:true,result:{status:'expired'}})));
    await expect(verifyAccount(account('cloudflare'))).rejects.toThrow('n’est pas actif');
  });
  it('uses fixed Bunny host and AccessKey with bounded pagination',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({Items:[{Id:1,Domain:'one.example'}],HasMoreItems:true})).mockResolvedValueOnce(Response.json({Items:[{Id:2,Domain:'two.example'}],HasMoreItems:false}));vi.stubGlobal('fetch',fetcher);
    expect(await readProviderZones(account('bunny'))).toHaveLength(2);
    expect(fetcher.mock.calls[1]?.[0]).toBe('https://api.bunny.net/dnszone?page=2&perPage=100&view=1');
    expect(fetcher.mock.calls[0]?.[1].headers['AccessKey']).toBe('test-only-credential');
    expect(fetcher.mock.calls[0]?.[1].redirect).toBe('error');
  });
  it('sends ClouDNS credentials in a private body, never a URL',async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json([]));vi.stubGlobal('fetch',fetcher);
    await readProviderZones({...account('cloudns'),secret:JSON.stringify({authId:'42',password:'test-only-password'})});
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.cloudns.net/dns/list-zones.json');
    expect(fetcher.mock.calls[0]?.[1].method).toBe('POST');
    expect(fetcher.mock.calls[0]?.[1].body.get('auth-id')).toBe('42');
  });
  it('rejects foreign DNS zones before reading records',async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({Items:[{Id:1,Domain:'owned.example'}],HasMoreItems:false}));vi.stubGlobal('fetch',fetcher);
    await expect(readProviderRecords(account('bunny'),'2')).rejects.toThrow('Zone absente');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('decodes documented Bunny TLSA without assuming live DANE validity',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({Items:[{Id:1,Domain:'owned.example'}],HasMoreItems:false})).mockResolvedValueOnce(Response.json({Items:[{Id:2,Type:15,Name:'_25._tcp.mail',Value:'3 1 1 abc',Ttl:300}],HasMoreItems:false}));vi.stubGlobal('fetch',fetcher);
    expect(await readProviderRecords(account('bunny'),'1')).toEqual([{id:'2',type:'TLSA',name:'_25._tcp.mail',content:'3 1 1 abc',ttl:300}]);
  });
  it('rejects malformed inventories rather than treating them as empty',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({Items:[]})));
    await expect(readProviderZones(account('bunny'))).rejects.toThrow();
  });
  it('reads Hostinger only and does not invent a primary IP from an invalid example',async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json([{id:1,hostname:'vps.example',state:'running',ipv4:[{address:'999.1.1.1'},{address:'8.8.8.8',ptr:'mail.example'}]}]));vi.stubGlobal('fetch',fetcher);
    const result=await hostingerInventory(account('hostinger'));
    expect(result[0]?.ipv4).toBe('8.8.8.8');expect(result[0]?.ips).toHaveLength(1);
    expect(fetcher.mock.calls[0]?.[1].method).toBe('GET');
  });
  it('does not expose provider error bodies or oversized responses',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('private credential echo',{status:403})));
    await expect(providerRead(account('bunny'),'/dnszone')).rejects.toThrow('Accès fournisseur refusé (403)');
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('x'.repeat(2_000_001))));
    await expect(providerRead(account('bunny'),'/dnszone')).rejects.toThrow('trop volumineuse');
  });
});
describe('Publication DNS existante',()=>{
  it('prevents all writes if an existing SPF conflicts',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({result:[]})).mockResolvedValueOnce(Response.json({result:[]})).mockResolvedValueOnce(Response.json({result:[{type:'TXT',name:'example.org',content:'v=spf1 include:existing.example -all'}]}));vi.stubGlobal('fetch',fetcher);
    await expect(cfMailDns(account('cloudflare'),'zone','example.org','8.8.8.8')).rejects.toThrow('Aucun enregistrement');
    expect(fetcher.mock.calls.every(call=>!call[1]?.method||call[1].method==='GET')).toBe(true);
  });
  it('does not recreate identical existing mail records',async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({result:[{type:'A',name:'mail.example.org',content:'8.8.8.8',proxied:false}]})).mockResolvedValueOnce(Response.json({result:[{type:'MX',name:'example.org',content:'mail.example.org',priority:10}]})).mockResolvedValueOnce(Response.json({result:[{type:'TXT',name:'example.org',content:'v=spf1 ip4:8.8.8.8 -all'}]})).mockResolvedValueOnce(Response.json({result:[{type:'TXT',name:'_dmarc.example.org',content:'v=DMARC1; p=reject; adkim=s; aspf=s; rua=mailto:dmarc@example.org'}]}));vi.stubGlobal('fetch',fetcher);
    expect((await cfMailDns(account('cloudflare'),'zone','example.org','8.8.8.8')).every(r=>r.ok)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
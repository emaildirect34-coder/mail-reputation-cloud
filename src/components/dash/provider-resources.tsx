import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { Panel } from './kit';
import { inspectProviderResources } from '@/lib/providers.functions';
import { PROVIDERS } from '@/lib/provider-settings';

export function ProviderResources({accounts}:{accounts:{id:string;label:string;provider:string;status:string}[]}) {
  const fn=useServerFn(inspectProviderResources);
  const [accountId,setAccountId]=useState(''),[zoneId,setZoneId]=useState(''),[opened,setOpened]=useState(false);
  const readable=accounts.filter(a=>a.status==='ok'&&PROVIDERS.some(p=>p.id===a.provider&&(p.dnsRead||p.id==='hostinger')));
  const account=readable.find(a=>a.id===accountId);
  const query=useQuery({queryKey:['provider-resources',accountId,zoneId],queryFn:()=>fn({data:{id:accountId,...(zoneId?{zoneId}:{})}}),enabled:opened&&!!account});
  return <Panel title="Explorer les ressources du fournisseur">
    <p className="mb-3 text-sm text-muted-foreground">Lecture réelle des zones et enregistrements DNS, ou de l’inventaire Hostinger. Aucun DNS, VPS, pool ou plafond de chauffe n’est modifié. La présence d’une zone ne confirme pas sa délégation DNS publique.</p>
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1"><label htmlFor="resource-account" className="text-sm">Compte à consulter</label><select id="resource-account" className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={accountId} onChange={e=>{setAccountId(e.target.value);setZoneId('');setOpened(false);}}><option value="">Choisir un compte</option>{readable.map(a=><option key={a.id} value={a.id}>{a.label} · {PROVIDERS.find(p=>p.id===a.provider)?.name}</option>)}</select></div>
      <Button variant="outline" disabled={!account||query.isFetching} onClick={()=>{if(opened)void query.refetch();else setOpened(true);}}>Lire les ressources</Button>
    </div>
    {query.isFetching&&<p role="status" className="mt-3 text-sm">Lecture du fournisseur…</p>}
    {query.error&&<p role="alert" className="mt-3 text-sm text-destructive">{query.error instanceof Error?query.error.message:'Lecture impossible.'}</p>}
    {query.data&&<div className="mt-4 space-y-3">
      {account?.provider==='hostinger'?<><p className="text-sm">{query.data.servers.length} VPS consulté(s) · inventaire non synchronisé</p>{query.data.servers.map(s=><article key={s.external_id} className="rounded-lg border p-3 text-sm"><strong className="break-all">{s.label}</strong><p>{s.status} · {s.plan??'Offre inconnue'}</p><p className="break-all">{s.ipv4??'IPv4 non confirmée'} · PTR : {s.ips.find(ip=>ip.family===4)?.rdns??'Non renseigné'}</p></article>)}</>:<>
        <label htmlFor="resource-zone" className="block text-sm">Zone DNS ({query.data.zones.length})</label><select id="resource-zone" className="w-full rounded-md border bg-background p-2 text-sm" value={zoneId} onChange={e=>setZoneId(e.target.value)}><option value="">Choisir une zone</option>{query.data.zones.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select>
        {zoneId&&<><p className="text-sm">{query.data.records.length} enregistrement(s) · {Math.min(200,query.data.records.length)} affiché(s)</p><ul className="divide-y">{query.data.records.slice(0,200).map(r=><li key={r.id} className="py-2 text-sm"><strong>{r.type} · {r.name}</strong><p className="break-all text-muted-foreground">{r.content}</p><p className="text-xs">TTL : {r.ttl??'Non renseigné'}</p></li>)}</ul></>}
      </>}
    </div>}
    {!readable.length&&<p className="mt-3 text-sm">Ajoutez un compte compatible pour consulter ses ressources.</p>}
  </Panel>;
}
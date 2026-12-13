import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery,useMutation,useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Panel,Pill } from './kit';
import { addSshRelay,readSshInstaller,requestSshInstall,revokeSshRelay } from '@/lib/ssh-installer.functions';
import { sshCredentials,sshStatus,sshJobInput,sshResultLabel } from '@/lib/ssh-installer';
import type { z } from 'zod';
type Target=z.infer<typeof sshCredentials>;
const selectClass='h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm';
export function SshInstaller({servers,admin,serverId='',bulk=false}:{servers:{id:string;label:string;ipv4:string|null;status:string}[];admin:boolean;serverId?:string;bulk?:boolean}) {
  const qc=useQueryClient(),read=useServerFn(readSshInstaller),add=useServerFn(addSshRelay),send=useServerFn(requestSshInstall),revoke=useServerFn(revokeSshRelay);
  const q=useQuery({queryKey:['ssh-installer'],queryFn:()=>read(),enabled:admin,refetchInterval:5000});
  const [relay,setRelay]=useState(''),[name,setName]=useState(''),[publicKey,setPublicKey]=useState(''),[token,setToken]=useState('');
  const [selected,setSelected]=useState(''),[port,setPort]=useState('22'),[authType,setAuthType]=useState<'password'|'key'>('password'),[secret,setSecret]=useState(''),[fingerprint,setFingerprint]=useState(''),[confirmed,setConfirmed]=useState(false),[targets,setTargets]=useState<Target[]>([]);
  const refresh=()=>{void qc.invalidateQueries({queryKey:['ssh-installer']});void qc.invalidateQueries({queryKey:['infrastructure']});};
  const addM=useMutation({mutationFn:add,onSuccess:r=>{setRelay(r.id);setToken(r.token);setPublicKey('');refresh();},onError:e=>toast.error(e.message)});
  const sendM=useMutation({mutationFn:(vars:{data:z.infer<typeof sshJobInput>})=>send(vars),onSuccess:r=>{setSecret('');setTargets([]);setConfirmed(false);const count=r.results.filter(r=>r.queued).length;toast(`${count} demande(s) enregistrée(s), ${r.results.length-count} refusée(s). Aucun succès d’installation présumé.`);refresh();},onError:()=>{setSecret('');setTargets([]);toast.error('Demande refusée. Vérifiez le relais, les accès et les demandes déjà en attente.');},onSettled:(_data,_error,variables)=>{for(const t of variables?.data.targets??[])t.secret='';}});
  const revokeM=useMutation({mutationFn:revoke,onSuccess:()=>{setToken('');refresh();},onError:e=>toast.error(e.message)});
  const id=bulk?selected:serverId;
  const fresh=(q.data?.relays??[]).filter(r=>r.enabled&&!!r.last_seen&&Date.now()-Date.parse(r.last_seen)<120000);
  function target(){return sshCredentials.parse({serverId:id,port:Number(port),username:'root',authType,secret,fingerprint});}
  function queueTarget(){try{const t=target();if(targets.length>=20||targets.some(v=>v.serverId===t.serverId))throw new Error();setTargets(v=>[...v,t]);setSecret('');setFingerprint('');setSelected('');}catch{toast.error('Sélectionnez un serveur et renseignez ses accès et son empreinte SSH.');}}
  function submit(){try{sendM.mutate({data:{relayId:relay,confirm:true,targets:bulk?targets:[target()]}});}catch{toast.error('Vérifiez les accès et l’empreinte SSH.');}}
  return <Panel title={bulk?'Installation SSH automatique · par lot':'Installation SSH automatique'}>
    <p className="mb-4 text-sm text-muted-foreground">Le relais se connecte à vos VPS et exécute uniquement l’installateur KumoMTA. Les accès sont chiffrés pour ce relais et ne sont jamais affichés dans le suivi. Une IPv4 seule ne déclenche pas d’installation.</p>
    {q.error&&<p role="alert">{q.error.message}</p>}
    <details className="mb-4 rounded-lg border p-4"><summary className="cursor-pointer font-medium">Configurer le VPS relais avec Codex</summary>
      <p className="my-3 text-sm">Codex installe scripts/vps_ssh_installer.py sur votre VPS de contrôle et génère une clé RSA. Collez uniquement sa clé publique ici, jamais sa clé privée.</p>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();addM.mutate({data:{name,publicKey}});}}>
        <Label htmlFor="ssh-relay-name">Nom du relais</Label><Input id="ssh-relay-name" value={name} onChange={e=>setName(e.target.value)} required/>
        <Label htmlFor="ssh-relay-key">Clé publique du relais · PEM RSA 3072 bits minimum</Label><textarea id="ssh-relay-key" className="min-h-28 w-full rounded-md border bg-background p-3 text-xs" value={publicKey} onChange={e=>setPublicKey(e.target.value)} required/>
        <Button type="submit" disabled={!admin||addM.isPending}>Enregistrer le relais</Button>
      </form>
      {token&&<div className="mt-3 rounded-md border p-3"><p className="text-sm">Jeton privé à remettre uniquement à Codex sur le VPS relais. Visible une seule fois dans cette session.</p><code className="block break-all text-xs">{token}</code><Button className="mt-2" variant="outline" onClick={()=>setToken('')}>Masquer le jeton</Button></div>}
    </details>
    <div className="mb-4 space-y-2">{q.data?.relays.map(r=><div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm"><strong className="break-all">{r.name}</strong><Pill tone={fresh.some(f=>f.id===r.id)?'ok':'warn'}>{!r.enabled?'Révoqué':fresh.some(f=>f.id===r.id)?'Relais connecté':'Relais non confirmé'}</Pill>{r.enabled&&<Button size="sm" variant="outline" disabled={revokeM.isPending} onClick={()=>revokeM.mutate({data:{id:r.id}})}>Révoquer le relais</Button>}</div>)}</div>
    {!fresh.length&&<p role="status" className="mb-4 text-sm">Aucun relais connecté. Déployez le relais avec Codex avant de saisir les accès des serveurs.</p>}
    <fieldset disabled={!admin||!fresh.length||sendM.isPending} className="space-y-4">
      <div><Label htmlFor="ssh-relay-select">Relais d’installation</Label><select id="ssh-relay-select" className={selectClass} value={relay} onChange={e=>setRelay(e.target.value)}><option value="">Choisir le relais connecté</option>{fresh.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
      {bulk&&<div><Label htmlFor="ssh-target">Serveur à ajouter au lot</Label><select id="ssh-target" className={selectClass} value={selected} onChange={e=>{setSelected(e.target.value);setSecret('');setFingerprint('');}}><option value="">Choisir le serveur</option>{servers.filter(s=>s.status!=='absent').map(s=><option key={s.id} value={s.id}>{s.label} · {s.ipv4}</option>)}</select></div>}
      <div className="grid gap-4 sm:grid-cols-3"><div><Label htmlFor="ssh-user">Utilisateur SSH</Label><Input id="ssh-user" value="root" readOnly/></div><div><Label htmlFor="ssh-port">Port SSH</Label><Input id="ssh-port" type="number" min={1} max={65535} value={port} onChange={e=>setPort(e.target.value)}/></div><div><Label htmlFor="ssh-auth">Type d’authentification SSH</Label><select id="ssh-auth" className={selectClass} value={authType} onChange={e=>{setAuthType(e.target.value==='key'?'key':'password');setSecret('');}}><option value="password">Mot de passe</option><option value="key">Clé privée SSH</option></select></div></div>
      <div><Label htmlFor="ssh-secret">{authType==='password'?'Mot de passe SSH':'Clé privée SSH · sans phrase secrète'}</Label>{authType==='password'?<Input id="ssh-secret" type="password" autoComplete="new-password" value={secret} onChange={e=>setSecret(e.target.value)}/>:<textarea id="ssh-secret" className="min-h-28 w-full rounded-md border bg-background p-3 text-xs" autoComplete="off" value={secret} onChange={e=>setSecret(e.target.value)}/>}</div>
      <div><Label htmlFor="ssh-fingerprint">Empreinte SSH du serveur · SHA256</Label><Input id="ssh-fingerprint" value={fingerprint} onChange={e=>setFingerprint(e.target.value)}/><p className="mt-2 text-xs text-muted-foreground">À vérifier depuis une console de confiance du fournisseur. Le relais refuse toute empreinte différente ; aucune acceptation automatique.</p></div>
      {bulk&&<><Button variant="outline" onClick={queueTarget}>Ajouter ce serveur au lot SSH</Button><div className="space-y-2">{targets.map(t=><div key={t.serverId} className="flex flex-wrap items-center gap-2 text-sm"><span>{servers.find(s=>s.id===t.serverId)?.label} · {t.authType==='key'?'Clé SSH':'Mot de passe'} · accès masqués</span><Button size="sm" variant="outline" onClick={()=>setTargets(v=>v.filter(x=>x.serverId!==t.serverId))}>Retirer</Button></div>)}</div></>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>Je possède ces VPS et autorise leur installation ou réinstallation. Le jeton de l’agent sera remplacé après la connexion SSH ; les files et pauses protectrices sont conservées.</span></label>
      <Button disabled={!confirmed||!relay||!fresh.some(r=>r.id===relay)||(bulk?!targets.length:!id)} onClick={submit}>{sendM.isPending?'Transmission…':bulk?'Lancer le lot SSH':'Lancer l’installation SSH automatique'}</Button>
    </fieldset>
    <div className="mt-5 space-y-3" role="log" aria-label="Suivi des installations SSH">{q.data?.jobs.filter(j=>bulk||j.server_id===serverId).map(j=><article key={j.id} className="rounded-lg border p-3 text-sm"><strong>{servers.find(s=>s.id===j.server_id)?.label??'Serveur'}</strong><p>{sshStatus(j.status,j.stage,j.lease_expires_at??j.expires_at)}</p>{j.result_code&&<p className="break-all text-xs">{sshResultLabel(j.result_code)}</p>}</article>)}<p className="text-xs text-muted-foreground">Actualisation toutes les 5 secondes. « Script terminé » ne confirme ni la configuration ni la capacité d’envoi : consultez le dernier contact de l’agent.</p></div>
  </Panel>;
}

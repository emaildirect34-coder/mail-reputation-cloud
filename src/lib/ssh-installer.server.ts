import { relayInput, sshJobInput, sshTarget } from './ssh-installer';
import type { z } from 'zod';
import { sha256, newToken } from './kumo.server';
import type { supabaseAdmin } from '@/integrations/supabase/client.server';
type Db = typeof supabaseAdmin;
function b64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)); }
export async function relayPublicKey(pem: string) {
  if(!/^-----BEGIN PUBLIC KEY-----\n[\s\S]+\n-----END PUBLIC KEY-----$/.test(pem))throw new Error('Clé publique RSA PEM requise.');
  try {
    const der=Uint8Array.from(atob(pem.replace(/-----[^\n]+-----/g,'').replace(/\s/g,'')),c=>c.charCodeAt(0));
    const key=await crypto.subtle.importKey('spki',der,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
    if((key.algorithm as RsaHashedKeyAlgorithm).modulusLength<3072)throw new Error();
    return key;
  } catch {throw new Error('Clé publique RSA 3072 bits minimum requise.');}
}
export async function sealSshPayload(key: CryptoKey, data: unknown, context='') {
  const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(context)},aes,new TextEncoder().encode(JSON.stringify(data)));
  const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},key,await crypto.subtle.exportKey('raw',aes));
  return {iv:b64(iv),key:b64(new Uint8Array(wrapped)),ciphertext:b64(new Uint8Array(encrypted))};
}
export async function registerRelay(db:Db,input:z.infer<typeof relayInput>) {
  await relayPublicKey(input.publicKey);
  const token=newToken();
  const r=await db.from('ssh_relays').insert({name:input.name,public_key:input.publicKey,token_hash:await sha256(token)}).select('id').single();
  if(r.error||!r.data)throw new Error('Impossible d’enregistrer le relais.');
  return {id:r.data.id,token};
}
export async function enqueueSsh(db:Db,input:z.infer<typeof sshJobInput>,actor:string) {
  const relay=await db.from('ssh_relays').select('public_key,last_seen').eq('id',input.relayId).eq('enabled',true).single();
  if(!relay.data?.last_seen||Date.now()-Date.parse(relay.data.last_seen)>120000)throw new Error('Le relais doit être connecté avant de lancer l’installation.');
  const key=await relayPublicKey(relay.data.public_key);
  const servers=await db.from('managed_servers').select('id,ipv4,status').in('id',input.targets.map(t=>t.serverId));
  if(servers.error)throw new Error('Inventaire indisponible.');
  // Validate every target before creating any request. Never accept a browser-supplied IP or command.
  for(const t of input.targets){const s=servers.data?.find(s=>s.id===t.serverId);if(!s?.ipv4||s.status==='absent')throw new Error('Serveur non disponible.');sshTarget(s.ipv4);}
  const response=await fetch('https://mail-reputation-cloud.lovable.app/api/public/agent/install.sh',{signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok||!response.body)throw new Error('Installateur publié indisponible.');
  const reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>1048576){await reader.cancel();throw new Error('Installateur trop volumineux.');}chunks.push(n.value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  const installerSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const results:{serverId:string;queued:boolean}[]=[];
  for(const t of input.targets){
    const s=servers.data!.find(s=>s.id===t.serverId)!;
    const token=newToken();
    const payload=await sealSshPayload(key,{...t,ip:s.ipv4,agentToken:token,installerSha256},`${t.serverId}:${input.relayId}`);
    const r=await db.rpc('enqueue_ssh_install',{_server:t.serverId,_relay:input.relayId,_actor:actor,_ip:s.ipv4!,_payload:payload,_hash:await sha256(token)});
    results.push({serverId:t.serverId,queued:!r.error});
  }
  return {results};
}
export async function relayFromRequest(request:Request) {
  const token=request.headers.get('authorization')?.match(/^Bearer (kag_[a-f0-9]{64})$/)?.[1];
  if(!token)return null;
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const r=await db.from('ssh_relays').select('id').eq('token_hash',await sha256(token)).eq('enabled',true).maybeSingle();
  return r.data?{db,id:r.data.id}:null;
}

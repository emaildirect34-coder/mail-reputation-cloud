import { createFileRoute } from '@tanstack/react-router';
import { sshReceipt } from '@/lib/ssh-installer';
export const Route=createFileRoute('/api/public/agent/ssh-jobs')({server:{handlers:{
  GET:async({request})=>{
    const {relayFromRequest}=await import('@/lib/ssh-installer.server');const a=await relayFromRequest(request);
    if(!a)return new Response('Unauthorized',{status:401});
    const seen=await a.db.from('ssh_relays').update({last_seen:new Date().toISOString()}).eq('id',a.id);if(seen.error)return new Response('Unavailable',{status:503});
    const r=await a.db.rpc('claim_ssh_install',{_relay:a.id});if(r.error)return new Response('Unavailable',{status:503});
    return Response.json({jobs:(r.data??[]).map(j=>({id:j.id,relayId:a.id,serverId:j.server_id,leaseToken:j.lease_token,expiresAt:j.lease_expires_at,payload:j.encrypted_payload}))},{headers:{'Cache-Control':'no-store'}});
  },
  POST:async({request})=>{
    const {relayFromRequest}=await import('@/lib/ssh-installer.server');const a=await relayFromRequest(request);
    if(!a)return new Response('Unauthorized',{status:401});
    const reader=request.body?.getReader();if(!reader)return new Response('Bad request',{status:400});
    let text='';let size=0;const decoder=new TextDecoder();for(;;){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>2048){await reader.cancel();return new Response('Too large',{status:413});}text+=decoder.decode(n.value,{stream:true});}
    let input:unknown;try{input=JSON.parse(text+decoder.decode());}catch{return new Response('Bad request',{status:400});}
    const p=sshReceipt.safeParse(input);if(!p.success)return new Response('Bad request',{status:400});
    const r=await a.db.rpc('receipt_ssh_install',{_relay:a.id,_job:p.data.id,_lease:p.data.leaseToken,_stage:p.data.stage,_code:p.data.code});
    if(r.error)return new Response('Unavailable',{status:503});if(!r.data)return new Response('Invalid or expired lease',{status:409});return Response.json({ok:true});
  }
}}});

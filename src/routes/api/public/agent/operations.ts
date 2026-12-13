import { createFileRoute } from '@tanstack/react-router';
import { operationReceipt } from '@/lib/delivery-management';
export const Route=createFileRoute('/api/public/agent/operations')({server:{handlers:{
  GET:async({request})=>{
    const {agentFromRequest}=await import('@/lib/kumo.server');const a=await agentFromRequest(request);
    if(!a)return new Response('Unauthorized',{status:401});
    const r=await a.db.rpc('claim_server_operation',{_server:a.serverId});
    if(r.error)return new Response('Unavailable',{status:503});
    return Response.json({operations:(r.data??[]).map(o=>({id:o.id,kind:o.kind,leaseToken:o.lease_token,expiresAt:o.expires_at}))},{headers:{'Cache-Control':'no-store'}});
  },
  POST:async({request})=>{
    const {agentFromRequest}=await import('@/lib/kumo.server');const a=await agentFromRequest(request);
    if(!a)return new Response('Unauthorized',{status:401});
    if(Number(request.headers.get('content-length')??0)>8192)return new Response('Too large',{status:413});
    const reader=request.body?.getReader();if(!reader)return new Response('Bad request',{status:400});
    const chunks:Uint8Array[]=[];let total=0;
    for(;;){const next=await reader.read();if(next.done)break;total+=next.value.byteLength;if(total>8192){await reader.cancel();return new Response('Too large',{status:413});}chunks.push(next.value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let body:unknown;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return new Response('Bad request',{status:400});}
    const parsed=operationReceipt.safeParse(body);if(!parsed.success)return new Response('Bad request',{status:400});const p=parsed.data;
    const current=await a.db.from('server_operations').select('kind').eq('id',p.id).eq('server_id',a.serverId).eq('lease_token',p.leaseToken).eq('status','running').gt('expires_at',new Date().toISOString()).maybeSingle();
    if(current.error)return new Response('Unavailable',{status:503}); if(!current.data)return new Response('Expired or invalid operation',{status:409});
    if(p.ok&&current.data.kind==='reload'&&!p.result.reloaded)return new Response('Reload not confirmed',{status:400});
    const r=await a.db.from('server_operations').update({status:p.ok?'completed':'failed',result:p.result,completed_at:new Date().toISOString()}).eq('id',p.id).eq('server_id',a.serverId).eq('lease_token',p.leaseToken).eq('status','running').gt('expires_at',new Date().toISOString()).select('id').maybeSingle();
    if(r.error)return new Response('Unavailable',{status:503});if(!r.data)return new Response('Expired or invalid operation',{status:409});return Response.json({ok:true});
  }
}}});
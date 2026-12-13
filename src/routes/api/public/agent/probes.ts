import { createFileRoute } from '@tanstack/react-router';
import { probeReceipt } from '@/lib/vps-probes';
export const Route = createFileRoute('/api/public/agent/probes')({server:{handlers:{
  GET:async({request})=> {
    const {agentFromRequest}=await import('@/lib/kumo.server'); const a=await agentFromRequest(request);
    if(!a)return new Response('Unauthorized',{status:401});
    const r=await a.db.rpc('claim_vps_probe',{_server:a.serverId});
    if(r.error)return new Response('Probe unavailable',{status:503});
    return Response.json({probes:(r.data??[]).map(p=>({id:p.id,leaseToken:p.lease_token,expiresAt:p.expires_at}))},{headers:{'Cache-Control':'no-store'}});
  },
  POST:async({request})=>{
    const {agentFromRequest}=await import('@/lib/kumo.server');const a=await agentFromRequest(request);
    if(!a)return new Response('Unauthorized',{status:401});
    if(Number(request.headers.get('content-length')??0)>4096)return new Response('Too large',{status:413});
    const p=probeReceipt.safeParse(await request.json().catch(()=>null));if(!p.success)return new Response('Bad request',{status:400});
    const r=await a.db.from('vps_probes').update({status:'completed',result:p.data.result,completed_at:new Date().toISOString()}).eq('id',p.data.id).eq('server_id',a.serverId).eq('lease_token',p.data.leaseToken).eq('status','running').gt('expires_at',new Date().toISOString()).select('id').maybeSingle();
    if(r.error)return new Response('Probe unavailable',{status:503});if(!r.data)return new Response('Expired or invalid probe',{status:409});
    return Response.json({ok:true});
  }
}}});

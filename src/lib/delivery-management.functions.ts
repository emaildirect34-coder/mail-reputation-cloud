import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { mtaLimits, operationInput, connectionInput, parseBulk, operationResult } from './delivery-management';
async function admin(context:{supabase:any;userId:string}) {
  const r=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'superadmin'});
  if(r.error||!r.data)throw new Error('Accès réservé au superadmin.');
  return (await import('@/integrations/supabase/client.server')).supabaseAdmin;
}
function check(error:{message:string}|null) { if(error)throw new Error('Opération indisponible. Vérifiez votre sélection puis réessayez.'); }
export const readDeliveryManagement=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const db=await admin(context);
  const [profiles,operations,groups,connections,bindings,domains]=await Promise.all([
    db.from('mta_profiles').select('*'), db.from('server_operations').select('id,server_id,kind,status,result,created_at,expires_at,completed_at').order('created_at',{ascending:false}).limit(50),
    db.from('smtp_groups').select('id,name,server_id,enabled'),db.from('delivery_connections').select('id,group_id,name,provider,host,port,from_email,tls_mode,status'),
    db.from('server_domain_bindings').select('id,server_id,domain_id,status'),db.from('sending_domains').select('id,domain'),
  ]); for(const r of [profiles,operations,groups,connections,bindings,domains])check(r.error);
  return {profiles:profiles.data??[],operations:operations.data??[],groups:groups.data??[],connections:connections.data??[],bindings:bindings.data??[],domains:domains.data??[]};
});
export const saveMtaProfile=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>z.object({serverId:z.string().uuid().nullable(),limits:mtaLimits}).parse(i)).handler(async({context,data})=>{
  const db=await admin(context);const current=data.serverId?await db.from('mta_profiles').select('id').eq('server_id',data.serverId).maybeSingle():await db.from('mta_profiles').select('id').is('server_id',null).maybeSingle();check(current.error);
  const row={server_id:data.serverId,limits:data.limits,updated_at:new Date().toISOString()};
  check((current.data?await db.from('mta_profiles').update(row).eq('id',current.data.id):await db.from('mta_profiles').insert(row)).error);
  const {recordAuditEvent}=await import('./audit-log.server');await recordAuditEvent(db,{actorId:context.userId,action:'mta.profile_saved',entityType:'mta_profile',entityId:current.data?.id??data.serverId??'global'});
  return {ok:true};
});
export const requestServerOperation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>operationInput.parse(i)).handler(async({context,data})=>{
  const db=await admin(context);const r=await db.rpc('enqueue_server_operation',{_server:data.serverId,_kind:data.kind,_actor:context.userId});
  if(r.error)throw new Error('Serveur indisponible ou opération déjà en attente.'); return {ok:true};
});
export const declareBulkServers=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>z.object({text:z.string().max(5000),prefix:z.string().trim().min(1).max(40),provider:z.string().trim().min(1).max(40)}).parse(i)).handler(async({context,data})=>{
  const db=await admin(context);const rows=parseBulk(data.text,data.prefix);const dup=await db.from('managed_servers').select('ipv4').in('ipv4',rows.map(r=>r.ip));check(dup.error);if(dup.data?.length)throw new Error('Un serveur de ce lot existe déjà. Aucun nouveau serveur ajouté.');
  const r=await db.from('managed_servers').insert(rows.map(s=>({label:s.name,ipv4:s.ip,provider:data.provider,external_id:`manual-${s.ip}`,status:'running',created_by:context.userId}))).select('id,ipv4');check(r.error);
  check((await db.from('server_ips').insert((r.data??[]).map(s=>({server_id:s.id,address:s.ipv4!,family:4,active:true})))).error);return {count:r.data?.length??0};
});
export const createSmtpGroup=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>z.object({name:z.string().trim().min(1).max(80),serverId:z.string().uuid()}).parse(i)).handler(async({context,data})=>{const db=await admin(context);check((await db.from('smtp_groups').insert({name:data.name,server_id:data.serverId,enabled:false})).error);return {ok:true};});
export const saveDeliveryConnection=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>connectionInput.parse(i)).handler(async({context,data})=>{const db=await admin(context);check((await db.from('delivery_connections').insert({name:data.name,provider:data.provider,group_id:data.groupId,host:data.provider==='smtp'?data.host:null,port:data.provider==='smtp'?data.port:null,username:data.provider==='smtp'?data.username:null,secret:data.secret,from_email:data.fromEmail,tls_mode:data.tlsMode,status:'configured'})).error);return {ok:true};});
export const deleteDeliveryConnection=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>z.object({id:z.string().uuid()}).parse(i)).handler(async({context,data})=>{const db=await admin(context);check((await db.from('delivery_connections').delete().eq('id',data.id)).error);return {ok:true};});
export const importDiscoveredIps=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>z.object({id:z.string().uuid()}).parse(i)).handler(async({context,data})=>{
  const db=await admin(context);const r=await db.from('server_operations').select('server_id,result').eq('id',data.id).eq('status','completed').eq('kind','inventory').single();check(r.error);if(!r.data)throw new Error('Découverte non confirmée.');
  const addresses=operationResult.parse(r.data.result).addresses;
  const {publicFotboIp}=await import('./fotbo');
  if(addresses.some(ip=>!publicFotboIp(ip)||/^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(ip)))throw new Error('Adresse non publique dans le rapport.');
  if(!addresses.length)return {count:0};
  const existing=await db.from('server_ips').select('server_id,address').in('address',addresses);check(existing.error);if(existing.data?.some(ip=>ip.server_id!==r.data!.server_id))throw new Error('Une IP appartient déjà à un autre serveur. Vérifiez son allocation chez le fournisseur.');
  check((await db.from('server_ips').upsert(addresses.map(address=>({server_id:r.data!.server_id,address,family:4,active:true,synced_at:new Date().toISOString()})),{onConflict:'server_id,address'})).error);
  return {count:addresses.length};
});
export const testDeliveryConnection=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(i=>z.object({id:z.string().uuid()}).parse(i)).handler(async({context,data})=>{
  const db=await admin(context);const r=await db.from('delivery_connections').select('provider,secret,from_email').eq('id',data.id).single();check(r.error);
  const {checkConnection}=await import('./connection-check.server');const out=await checkConnection(r.data!);
  check((await db.from('delivery_connections').update({status:out.status}).eq('id',data.id)).error);return out;
});

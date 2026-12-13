import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { relayInput,sshJobInput } from './ssh-installer';
async function admin(context:{supabase:any;userId:string}) {
  const r=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'superadmin'});
  if(r.error||!r.data)throw new Error('Accès réservé au superadmin.');
  return (await import('@/integrations/supabase/client.server')).supabaseAdmin;
}
export const readSshInstaller=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const db=await admin(context);
  const [relays,jobs]=await Promise.all([db.from('ssh_relays').select('id,name,enabled,last_seen').order('created_at',{ascending:false}).limit(30),db.from('ssh_install_jobs').select('id,server_id,relay_id,status,stage,result_code,expires_at,lease_expires_at,created_at').order('created_at',{ascending:false}).limit(50)]);
  if(relays.error||jobs.error)throw new Error('Suivi SSH indisponible.');
  return {relays:relays.data??[],jobs:jobs.data??[]};
});
export const addSshRelay=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(v=>relayInput.parse(v)).handler(async({context,data})=>{
  const db=await admin(context);const {registerRelay}=await import('./ssh-installer.server');return registerRelay(db,data);
});
export const requestSshInstall=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(v=>sshJobInput.parse(v)).handler(async({context,data})=>{
  const db=await admin(context);const {enqueueSsh}=await import('./ssh-installer.server');return enqueueSsh(db,data,context.userId);
});
export const revokeSshRelay=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(v=>z.object({id:z.string().uuid()}).parse(v)).handler(async({context,data})=>{
  const db=await admin(context);const r=await db.rpc('revoke_ssh_relay',{_relay:data.id});if(r.error)throw new Error('Révocation impossible.');return {ok:true};
});

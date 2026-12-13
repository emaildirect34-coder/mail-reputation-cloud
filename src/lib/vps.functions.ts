import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
async function authorized(context: { supabase: any; userId: string }) {
  const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'superadmin' });
  if (role.error || !role.data) throw new Error('Réservé au superadmin.');
  return (await import('@/integrations/supabase/client.server')).supabaseAdmin;
}
export const readVpsEvents = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
.inputValidator(i => z.object({ id: z.string().uuid() }).parse(i)).handler(async ({ data, context }) => {
  const db = await authorized(context);
  const [events, probes] = await Promise.all([
    db.from('delivery_events').select('id,event_type,isp,smtp_code,occurred_at,source_ipv4').eq('server_id', data.id).order('occurred_at', { ascending: false }).limit(50),
    db.from('vps_probes').select('id,status,result,expires_at,created_at,completed_at').eq('server_id', data.id).order('created_at', { ascending: false }).limit(10),
  ]);
  if (events.error || probes.error) throw new Error('Impossible de lire les événements du VPS.');
  return { events: events.data ?? [], probes: probes.data ?? [] };
});
export const requestVpsProbe = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
.inputValidator(i => z.object({ id: z.string().uuid() }).parse(i)).handler(async ({ data, context }) => {
  const db = await authorized(context);
  const server = await db.from('managed_servers').select('id,status').eq('id', data.id).single();
  if (server.error || !server.data || server.data.status === 'absent') throw new Error('Serveur indisponible.');
  const expired = await db.from('vps_probes').update({status:'completed',result:{outbound:'unknown',listener:'unknown',durationMs:0}}).eq('server_id',data.id).in('status',['queued','running']).lte('expires_at',new Date().toISOString());
  if(expired.error) throw new Error('Impossible de préparer le test.');
  const saved = await db.from('vps_probes').insert({ server_id: data.id }).select('id').single();
  if (saved.error?.code === '23505') throw new Error('Un test est déjà en attente sur ce VPS.');
  if (saved.error || !saved.data) throw new Error('Impossible de demander le test.');
  return saved.data;
});
export const readDailyReports = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth]).handler(async ({context})=> {
  const db=await authorized(context);
  const r=await db.from('daily_reports').select('*').order('report_date',{ascending:false}).limit(30);
  if(r.error)throw new Error('Impossible de lire les rapports quotidiens.');
  return r.data ?? [];
});

export const previewDailyReport = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const db=await authorized(context);
  const {buildDailyReport}=await import('./daily-report.server');
  const {reportText}=await import('./daily-report');
  return {text:reportText(await buildDailyReport(db))};
});

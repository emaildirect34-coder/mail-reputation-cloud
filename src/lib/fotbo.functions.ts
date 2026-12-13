import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

async function fotboServer(ctx: { supabase: any; userId: string }, serverId: string) {
  const { data: ok, error } = await ctx.supabase.rpc('has_role', { _user_id: ctx.userId, _role: 'superadmin' });
  if (error || !ok) throw new Error('Accès réservé au Superadmin');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const s = await db.from('managed_servers').select('id,provider,account_id,external_id,region,label').eq('id', serverId).single();
  if (s.error || !s.data) throw new Error('Serveur introuvable');
  if (s.data.provider !== 'fotbo' || !s.data.account_id || !s.data.external_id) throw new Error('Ce serveur n’est pas une instance Fotbo synchronisée.');
  const acc = await db.from('provider_accounts').select('*').eq('id', s.data.account_id).single();
  if (acc.error || !acc.data) throw new Error('Compte Fotbo introuvable');
  return { db, server: s.data as { id: string; external_id: string; region: string | null; label: string }, account: acc.data as any };
}
const sid = z.object({ serverId: z.string().uuid() });

export const fotboAction = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(i => sid.extend({ action: z.enum(['reboot', 'start', 'stop', 'rebuild']), image: z.string().max(128).optional(), confirm: z.literal(true) }).parse(i))
  .handler(async ({ data, context }) => {
    const { db, server, account } = await fotboServer(context, data.serverId);
    const f = await import('./fotbo.server');
    let detail: string;
    if (data.action === 'rebuild') { if (!data.image) throw new Error('Choisissez une image OS.'); detail = await f.fotboRebuild(account, server.external_id, data.image); }
    else detail = await f.fotboPower(account, server.external_id, data.action);
    const { recordAuditEvent } = await import('./audit-log.server');
    await recordAuditEvent(db, { actorId: context.userId, action: `server.fotbo_${data.action}`, entityType: 'managed_server', entityId: server.id });
    return { detail };
  });
export const fotboState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(i => sid.parse(i))
  .handler(async ({ data, context }) => { const { server, account } = await fotboServer(context, data.serverId); const { fotboInstanceStatus } = await import('./fotbo.server'); return { status: await fotboInstanceStatus(account, server.external_id) }; });
export const fotboConsoleOutput = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(i => sid.parse(i))
  .handler(async ({ data, context }) => { const { server, account } = await fotboServer(context, data.serverId); const { fotboConsole } = await import('./fotbo.server'); return { output: await fotboConsole(account, server.external_id) }; });
export const fotboImageList = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(i => sid.parse(i))
  .handler(async ({ data, context }) => { const { account } = await fotboServer(context, data.serverId); const { fotboImages } = await import('./fotbo.server'); return { images: await fotboImages(account) }; });
export const fotboPtr = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(i => sid.extend({ ipId: z.string().uuid(), hostname: z.string().trim().toLowerCase().regex(/^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/, 'Nom PTR invalide') }).parse(i))
  .handler(async ({ data, context }) => {
    const { db, server, account } = await fotboServer(context, data.serverId);
    const ip = await db.from('server_ips').select('id,address').eq('id', data.ipId).eq('server_id', server.id).eq('active', true).eq('family', 4).single();
    if (ip.error || !ip.data) throw new Error('IP introuvable sur ce serveur');
    const { fotboSetPtr } = await import('./fotbo.server');
    const confirmed = await fotboSetPtr(account, ip.data.address, data.hostname, server.region);
    if (confirmed) { const u = await db.from('server_ips').update({ rdns: data.hostname }).eq('id', ip.data.id); if (u.error) throw new Error(u.error.message); }
    return { confirmed };
  });

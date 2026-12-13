import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { studioAgentState } from './studio-queue';

export const readStudioQueue = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ serverId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'superadmin' });
    if (role.error || role.data !== true) throw new Error('Accès réservé au Superadmin');
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const expired = new Date(Date.now() - 15 * 60_000).toISOString();
    const [server, agent, queued, claimed, deferred, uncertain] = await Promise.all([
      db.from('managed_servers').select('label,status').eq('id', data.serverId).maybeSingle(),
      db.from('server_agents').select('status,last_seen,config_hash,applied_hash').eq('server_id', data.serverId).maybeSingle(),
      db.from('campaign_messages').select('id', { count: 'exact', head: true }).eq('server_id', data.serverId).eq('status', 'queued'),
      db.from('campaign_messages').select('id', { count: 'exact', head: true }).eq('server_id', data.serverId).eq('status', 'claimed'),
      db.from('campaign_messages').select('id', { count: 'exact', head: true }).eq('server_id', data.serverId).eq('delivery_state', 'deferred'),
      db.from('campaign_messages').select('id', { count: 'exact', head: true }).eq('server_id', data.serverId).or(`injection_uncertain_at.not.is.null,and(status.eq.claimed,claimed_at.lt.${expired},delivery_state.eq.pending)`),
    ]);
    if ([server, agent, queued, claimed, deferred, uncertain].some(result => result.error)) throw new Error('Impossible de lire le statut de la file.');
    if (!server.data) throw new Error('Serveur introuvable.');
    return {
      server: server.data, agentState: studioAgentState(agent.data, Date.now()), lastSeen: agent.data?.last_seen ?? null,
      queued: queued.count ?? 0, claimed: claimed.count ?? 0, deferred: deferred.count ?? 0, uncertain: uncertain.count ?? 0,
      fetchedAt: new Date().toISOString(),
    };
  });
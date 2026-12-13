import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { yieldRows, yieldAllocation, agentReady } from './autopilot';

export const readAutopilot = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'superadmin' });
  if (role.error || !role.data) throw new Error('Le pilotage automatique est réservé aux administrateurs.');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const [states, agents, warmup, ips, campaigns, yieldResult] = await Promise.all([
    db.from('autopilot_states').select('*').order('updated_at', { ascending: false }).limit(50),
    db.from('server_agents').select('server_id,status,last_seen,metrics,applied_hash,vmta_config_hash,kumo_version').limit(100),
    db.from('warmup_plans').select('id,ip_id,isp,current_day,daily_limits,status,health_reason,evaluated_at').eq('autonomous', true).limit(100),
    db.from('server_ips').select('id,address,quarantined_at,quarantine_reason').eq('active', true).limit(200),
    db.from('campaigns').select('id,name,status,auto_pause_reason').order('created_at', { ascending: false }).limit(100),
    db.rpc('read_autopilot_yield'),
  ]);
  if ([states, agents, warmup, ips, campaigns, yieldResult].some(r => r.error)) throw new Error('Impossible de charger le pilotage. Aucune action d’envoi n’a été exécutée.');
  const rows = yieldRows.parse(yieldResult.data);
  const names = new Map(campaigns.data?.map(c => [c.id, c.name]));
  const addresses = new Map(ips.data?.map(ip => [ip.id, ip.address]));
  return {
    states: (states.data ?? []).map(s => ({ ...s, campaign: names.get(s.campaign_id) ?? s.campaign_id })),
    agents: (agents.data ?? []).map(a => ({ serverId: a.server_id, lastSeen: a.last_seen, ready: agentReady(a.status, a.last_seen, a.metrics, Date.now(), { appliedHash: a.applied_hash, expectedHash: a.vmta_config_hash, version: a.kumo_version }) })),
    warmup: (warmup.data ?? []).map(w => ({ ...w, address: addresses.get(w.ip_id) ?? 'IP non visible' })),
    quarantined: (ips.data ?? []).filter(ip => ip.quarantined_at !== null),
    paused: (campaigns.data ?? []).filter(c => c.auto_pause_reason !== null),
    yields: rows.map(row => ({ ...row, allocation: yieldAllocation(rows, row.currency).find(a => a.id === row.id)?.percent ?? null })),
    observedAt: new Date().toISOString(),
  };
});
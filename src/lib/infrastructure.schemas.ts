import { z } from 'zod';

export const uuidInput = z.object({ id: z.string().uuid() });
export const poolInput = z.object({ name: z.string().trim().min(1).max(80), purpose: z.enum(['transactional', 'marketing', 'warmup', 'quarantine']) });
export const assignmentInput = z.object({ ipId: z.string().uuid(), poolId: z.string().uuid().nullable() });
/** Only unassigned usable sources join Production; existing routing and quarantine are preserved. */
export function productionCandidates<T extends { active: boolean; family: number; pool_id: string | null; quarantined_at: string | null }>(ips: T[]) {
  return ips.filter(ip => ip.active && ip.family === 4 && !ip.pool_id && !ip.quarantined_at);
}
export function primaryInterface<T extends { address: string }>(ips: T[], primary: string | null) {
  return primary ? ips.find(ip => ip.address === primary) : undefined;
}
export const bindingInput = z.object({ serverId: z.string().uuid(), domainId: z.string().uuid() });
export const warmupInput = z.object({ ipId: z.string().uuid(), isp: z.enum(['Gmail','Microsoft','Yahoo','Orange','Free / SFR','Autres']), dailyLimits: z.array(z.number().int().min(1).max(1000000)).min(1).max(90) });
export function plannedQuota(limits: number[], day: number) { return limits[Math.max(0, Math.min(day - 1, limits.length - 1))] ?? 0; }

export const infrastructurePaths = ['/dashboard/servers','/dashboard/ips','/dashboard/pools','/dashboard/warmup'];
export function allowsInfrastructure(role: string | null, paths: string[], target: string) {
  return role === 'superadmin' || (role === 'worker' && paths.includes(target) && infrastructurePaths.includes(target));
}
/** Autonomous plans use the day validated from SMTP results; legacy plans retain their calendar progression. */
export function effectiveDay(w: { current_day: number; status: string; created_at: string; daily_limits: number[]; autonomous?: boolean }, now = Date.now()) {
  const extra = w.status === 'active' && !w.autonomous ? Math.floor((now - new Date(w.created_at).getTime()) / 86_400_000) : 0;
  return Math.max(1, Math.min(w.current_day + Math.max(0, extra), w.daily_limits.length));
}
/** Preset curves per mailbox provider (conservative for Microsoft / French ISPs). */
export const warmupPresets: Record<string, number[]> = {
  Gmail: [50, 100, 200, 400, 700, 1000, 1500, 2000, 3000, 4500, 6000, 8000, 10000, 13000, 16000, 20000, 25000, 30000, 40000, 50000],
  Microsoft: [20, 40, 80, 150, 250, 400, 600, 800, 1100, 1500, 2000, 2600, 3300, 4000, 5000, 6500, 8000, 10000, 12000, 15000],
  Yahoo: [50, 100, 200, 350, 550, 800, 1100, 1500, 2000, 2700, 3500, 4500, 6000, 8000, 10000, 13000, 16000, 20000],
  Orange: [20, 40, 70, 120, 200, 300, 450, 650, 900, 1200, 1600, 2100, 2700, 3500, 4500, 6000, 8000, 10000],
  'Free / SFR': [20, 40, 70, 120, 200, 300, 450, 650, 900, 1200, 1600, 2100, 2700, 3500, 4500, 6000, 8000],
  Autres: [100, 200, 400, 800, 1500, 2500, 4000, 6000, 9000, 13000, 18000, 25000],
};

// Dynamic per-ISP regulation from the last hour of delivery events (shared by the agent Lua and the Shaping page).
export const ISP_DOMAINS: Record<string, string[]> = {
  Gmail: ['gmail.com', 'googlemail.com'],
  Microsoft: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'hotmail.fr', 'live.fr', 'outlook.fr'],
  Yahoo: ['yahoo.com', 'yahoo.fr', 'aol.com'],
  Orange: ['orange.fr', 'wanadoo.fr'],
  'Free / SFR': ['free.fr', 'sfr.fr', 'neuf.fr'],
};
export function ispOf(recipient: string) {
  const d = recipient.split('@')[1]?.toLowerCase() ?? '';
  return Object.entries(ISP_DOMAINS).find(([, ds]) => ds.includes(d))?.[0] ?? null;
}
export type IspHealth = { isp: string; total: number; deferred: number; bounced: number; complaints: number; factor: number; reason: string };
export function ispHealth(events: { recipient: string; event_type: string; message_id?: string; smtp_code?: number | null }[]): Record<string, IspHealth> {
  const out: Record<string, IspHealth> = {};
  for (const isp of Object.keys(ISP_DOMAINS)) out[isp] = { isp, total: 0, deferred: 0, bounced: 0, complaints: 0, factor: 1, reason: 'Normal' };
  const messages = new Map<string, { recipient: string; delivered: boolean; bounced: boolean; complained: boolean; deferred: boolean }>();
  for (const [index, e] of events.entries()) {
    const key = e.message_id ?? `legacy-${index}`;
    const m = messages.get(key) ?? { recipient: e.recipient, delivered: false, bounced: false, complained: false, deferred: false };
    m.delivered ||= e.event_type === 'delivered';
    m.bounced ||= e.event_type === 'bounce';
    m.complained ||= e.event_type === 'complaint';
    m.deferred ||= e.event_type === 'deferred';
    messages.set(key, m);
  }
  for (const e of messages.values()) {
    const isp = ispOf(e.recipient); if (!isp) continue;
    const h = out[isp]; if (!h) continue; h.total++;
    if (e.deferred && !e.delivered && !e.bounced) h.deferred++;
    if (e.bounced) h.bounced++;
    if (e.complained) h.complaints++;
  }
  for (const h of Object.values(out)) {
    if (h.deferred > 0 && h.total < 20) { h.factor = 0.5; h.reason = 'Reports SMTP : freinage préventif'; continue; }
    if (h.total < 20 && !h.complaints && !h.bounced) { h.reason = h.total ? 'Pas assez de volume' : 'Aucun envoi récent'; continue; }
    const c = h.complaints / h.total, b = h.bounced / h.total, d = h.deferred / h.total;
    if (c > 0.0008) { h.factor = 0.25; h.reason = `Plaintes ${(c * 100).toFixed(2)} %`; }
    else if (b > 0.03) { h.factor = 0.5; h.reason = `Rebonds ${(b * 100).toFixed(1)} %`; }
    else if (h.deferred > 0) { h.factor = 0.5; h.reason = `Reports ${(d * 100).toFixed(1)} % : freinage préventif`; }
  }
  return out;
}

import { z } from 'zod';

export type Observation = { sample: number; delivered: number; bounced: number; complaints: number; deferred: number };
/** Mirrors the database protection rule; ratios use distinct observed messages, not event count. */
export function protectiveDecision(o: Observation): 'observe' | 'normal' | 'slow' | 'hold' {
  if (o.sample <= 0) return 'observe';
  if (o.complaints / o.sample > 0.0008 || o.bounced / o.sample > 0.03) return 'hold';
  if (o.deferred > 0) return 'slow';
  return o.sample < 20 ? 'observe' : 'normal';
}
export function measuredWarmupDay(day: number, lastDay: number, o: Observation) {
  if (o.sample < 20) return day;
  if (o.complaints > 0 || (o.bounced + o.deferred) / o.sample > 0.02) return Math.max(1, day - 1);
  return o.delivered / o.sample >= 0.98 ? Math.min(lastDay, day + 1) : day;
}
export const yieldRows = z.array(z.object({
  id: z.string().uuid(), name: z.string(), currency: z.string(), revenue_cents: z.coerce.number().finite(),
  delivered: z.coerce.number().nonnegative(), ecpm: z.coerce.number().finite().nullable(), eligible: z.boolean(),
}));
export type YieldRow = z.infer<typeof yieldRows>[number];
/** Recommendation only: never swaps the creative or offer of an approved campaign. */
export function yieldAllocation(rows: YieldRow[], currency: string) {
  const eligible = rows.filter(r => r.eligible && r.currency === currency && r.delivered >= 100 && r.ecpm !== null && r.ecpm > 0)
    .sort((a, b) => (b.ecpm ?? 0) - (a.ecpm ?? 0) || a.id.localeCompare(b.id));
  const best = eligible[0];
  if (!best) return [];
  const alternatives = eligible.slice(1);
  if (!alternatives.length) return [{ id: best.id, percent: 100 }];
  return [{ id: best.id, percent: 90 }, ...alternatives.map(r => ({ id: r.id, percent: 10 / alternatives.length }))];
}
export function agentReady(status: string, lastSeen: string | null, metrics: unknown, now = Date.now(), config?: { appliedHash: string | null; expectedHash: string | null; version: string | null }) {
  const m = metrics && typeof metrics === 'object' && !Array.isArray(metrics) ? metrics as Record<string, unknown> : {};
  return status === 'online' && !!lastSeen && now - Date.parse(lastSeen) >= 0 && now - Date.parse(lastSeen) < 5 * 60_000
    && m['preferencePermit'] === true && m['vmtaRouting'] === true
    && !!config?.appliedHash && config.appliedHash === config.expectedHash
    && (config.version?.match(/^kumod (\d{4}\.\d{2}\.\d{2})/)?.[1] ?? '') >= '2026.09.29';
}
/** Preview inside a single source/ISP's measured cap; never raises warm-up or changes a campaign. */
export function warmupYieldBudget(rows: YieldRow[], currency: string, quota: number, protectedSource = false) {
  if (protectedSource || !Number.isSafeInteger(quota) || quota <= 0) return [];
  const allocation = yieldAllocation(rows, currency);
  if (!allocation.length) return [];
  let assigned = 0;
  return allocation.map((a, i) => {
    const messages = i === allocation.length - 1 ? quota - assigned : Math.floor(quota * a.percent / 100);
    assigned += messages;
    return { ...a, messages };
  });
}

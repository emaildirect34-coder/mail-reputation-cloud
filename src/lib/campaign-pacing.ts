import { z } from 'zod';

/** Campaign pacing from the studio: applied as each message's earliest send time; warm-up and ISP limits still apply on top. */
export const pacingInput = z.object({
  rate: z.number().int().min(0).max(100_000),
  unit: z.enum(['minute', 'hour']),
  batch: z.number().int().min(0).max(100_000),
  pause: z.number().int().min(0).max(1440),
  pauseUnit: z.enum(['second', 'minute']),
});
export type CampaignPacing = z.infer<typeof pacingInput>;

/** Milliseconds after the campaign start before message `index` may leave. 0 rate / 0 batch disables that rule. */
export function pacingOffset(pacing: CampaignPacing, index: number) {
  const byRate = pacing.rate ? Math.floor(index / pacing.rate) * (pacing.unit === 'hour' ? 3_600_000 : 60_000) : 0;
  const byBatch = pacing.batch && pacing.pause ? Math.floor(index / pacing.batch) * pacing.pause * (pacing.pauseUnit === 'minute' ? 60_000 : 1000) : 0;
  return Math.max(byRate, byBatch);
}

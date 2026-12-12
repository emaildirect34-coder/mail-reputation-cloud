import { z } from 'zod';
export const journeySchema = z.object({
  campaign: z.object({ id: z.string(), name: z.string(), subject: z.string(), status: z.string(), offer: z.string().nullable(), sponsor: z.string().nullable(), provider: z.string().nullable() }),
  metrics: z.object({ audience: z.number(), injected: z.number(), delivered: z.number(), bounced: z.number(), opened: z.number(), clicked: z.number() }),
  messages: z.array(z.object({ id: z.string(), email: z.string(), status: z.string(), delivery: z.string(), createdAt: z.string(), sentAt: z.string().nullable(), openedAt: z.string().nullable(), clickedAt: z.string().nullable(), error: z.string().nullable(), events: z.array(z.object({ type: z.string(), at: z.string(), detail: z.string().nullable() })) })),
});
export function observedRate(count: number, delivered: number) {
  return delivered > 0 ? 100 * count / delivered : null;
}

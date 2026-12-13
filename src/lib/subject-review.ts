import { z } from 'zod';

export const subjectReviewSchema = z.object({
  audit: z.array(z.string().max(600)).max(10),
  ideas: z.array(z.object({ angle: z.string().max(40), subject: z.string().min(1).max(55), preheader: z.string().max(90), why: z.string().max(300) })).length(5),
});

export function subjectNeedsApproval(subject: string, approved: string[], sponsored: boolean) {
  return sponsored && !approved.some(text => text.trim() === subject.trim());
}
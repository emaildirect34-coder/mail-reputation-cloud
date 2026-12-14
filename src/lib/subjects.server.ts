import type { z } from 'zod';
import type { subjectReviewSchema } from './subject-review';

export type SubjectIdea = { angle: string; subject: string; preheader: string; why: string };

/** Owner opted out of Lovable AI; approved sponsor choices remain independent of generation. */
export async function generateSubjects(_subject: string, _text: string, _offer: string, _sponsor: { approved_subjects: string[]; approved_from_lines: string[]; geo: string[]; rules: string } | null = null): Promise<z.infer<typeof subjectReviewSchema>> {
  throw new Error('L’IA est désactivée à votre demande. Vous pouvez choisir les objets approuvés par le sponsor.');
}

import type { AiInput, AiResult } from './ai.schemas';

/** Owner opted out of Lovable AI. No model call or substitute analysis is permitted. */
export async function diagnose(_input: AiInput, _evidence: unknown): Promise<AiResult & { analyzedAt: string; model: string }> {
  throw new Error('L’IA est désactivée à votre demande. Votre contenu est conservé ; aucune analyse ni correction effectuée.');
}

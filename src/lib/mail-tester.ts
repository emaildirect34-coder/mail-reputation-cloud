import { z } from 'zod';

export const happyTestId = z.string().regex(/^[A-Za-z0-9_-]{4,160}$/);
export const happyTest = z.object({ id: happyTestId, email: z.string().email(), status: z.string() });
export const happyStatus = z.object({ id: happyTestId, status: z.enum(['pending', 'analyzed']) });
export const happyReport = z.object({
  score: z.number().min(0).max(100),
  grade: z.enum(['A+', 'A', 'B', 'C', 'D', 'E', 'F']),
}).passthrough();

export function reportScoreOnTen(score: number) {
  return happyReport.shape.score.parse(score) / 10;
}

export const happyReportSections = [
  ['authentication', 'Authentification SPF / DKIM / DMARC'],
  ['dns_results', 'Enregistrements DNS'],
  ['spamassassin', 'SpamAssassin'], ['rspamd', 'Rspamd'],
  ['blacklists', 'Listes noires par IP'], ['blacklist_issues', 'Alertes listes noires'],
  ['domain_reputation', 'Réputation du domaine'], ['whitelists', 'Listes de confiance'],
  ['content_analysis', 'Contenu, liens et images'],
  ['attachment_analysis', 'Pièces jointes et antivirus'], ['header_analysis', 'En-têtes'],
  ['summary', 'Scores par catégorie'],
] as const;

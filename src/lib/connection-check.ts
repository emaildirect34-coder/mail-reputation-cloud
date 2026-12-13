/** Pure interpretation of read-only provider checks; acceptance never enables campaign delivery. */
export type CheckOutcome = { status: 'verified' | 'error'; message: string };
export function interpretCheck(provider: string, httpStatus: number, body: unknown): CheckOutcome {
  if (httpStatus === 401 || httpStatus === 403) return { status: 'error', message: 'Clé refusée par le fournisseur.' };
  if (httpStatus === 404) return { status: 'error', message: 'Domaine expéditeur introuvable chez le fournisseur.' };
  if (httpStatus < 200 || httpStatus >= 300) return { status: 'error', message: `Fournisseur indisponible (${httpStatus}).` };
  if (provider === 'sendgrid') {
    const scopes = (body as { scopes?: unknown })?.scopes;
    if (!Array.isArray(scopes) || !scopes.includes('mail.send')) return { status: 'error', message: 'Clé valide mais sans permission d’envoi (mail.send).' };
  }
  return { status: 'verified', message: 'Identifiants acceptés par le fournisseur.' };
}
export function senderDomain(email: string) { return email.split('@')[1]?.toLowerCase() ?? ''; }

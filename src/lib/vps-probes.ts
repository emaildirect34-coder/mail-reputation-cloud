import { z } from 'zod';
export const probeResult = z.object({
  outbound: z.enum(['open','closed','unknown']), listener: z.enum(['open','closed','unknown']),
  durationMs: z.number().int().min(0).max(30000),
});
export const probeReceipt = z.object({ id: z.string().uuid(), leaseToken: z.string().uuid(), result: probeResult });
export function probeLabel(status: string, expiresAt: string, now = Date.now()) {
  if (status === 'completed') return 'Terminé';
  if (Date.parse(expiresAt) <= now) return 'Expiré · agent non confirmé';
  return status === 'running' ? 'Test en cours sur le VPS' : 'En attente de l’agent';
}
export function probeCommand(origin: string) {
  return `curl -fsSL '${origin}/api/public/agent/probe.py' -o /tmp/email-direct-probe.py\n# Utilisez le jeton de cet agent déjà installé, sans le partager.\nsudo python3 /tmp/email-direct-probe.py`;
}

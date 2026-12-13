import { z } from 'zod';
import { publicFotboIp } from './fotbo';
export function sshTarget(ip: string) {
  if (!publicFotboIp(ip) || /^(192\.0\.0\.|192\.0\.2\.|192\.88\.99\.|198\.(18|19|51)\.|203\.0\.113\.)/.test(ip) || ip.split('.').some(p => String(Number(p)) !== p)) throw new Error('Une IPv4 publique réelle est requise.');
  return ip;
}
export const sshCredentials = z.object({ serverId: z.string().uuid(), port: z.number().int().min(1).max(65535), username: z.literal('root'), authType: z.enum(['password','key']), secret: z.string().min(1).max(16384), fingerprint: z.string().regex(/^SHA256:[A-Za-z0-9+/]{43}=?$/) });
export const sshJobInput = z.object({ relayId: z.string().uuid(), confirm: z.literal(true), targets: z.array(sshCredentials).min(1).max(20) }).refine(v => new Set(v.targets.map(t=>t.serverId)).size === v.targets.length, 'Serveur répété.');
export const relayInput = z.object({ name: z.string().trim().min(1).max(80), publicKey: z.string().trim().min(100).max(4096) });
export const sshReceipt = z.object({ id:z.string().uuid(),leaseToken:z.string().uuid(),stage:z.enum(['installing','completed','failed']),code:z.enum(['installer_exit_zero','host_key_mismatch','auth_failed','target_denied','connection_failed','installer_failed','timeout','relay_error']) });
export function sshStatus(status: string, stage: string, expires: string) {
  if ((status==='queued'||status==='running') && Date.parse(expires)<=Date.now()) return 'Expirée · nouvelle demande nécessaire';
  if(status==='completed')return 'Script terminé · agent à confirmer';
  if(status==='failed')return 'Échec · vérifier les accès et le relais';
  if(status==='expired')return 'Expirée';
  return stage==='installing'?'Installation en cours':stage==='connecting'?'Connexion SSH en cours':'En attente du relais';
}

export function sshResultLabel(code:string) {
 const labels:Record<string,string>={installer_exit_zero:'Script terminé sans erreur signalée',host_key_mismatch:'Empreinte SSH différente · connexion refusée',auth_failed:'Authentification SSH refusée',target_denied:'Cible hors des VPS autorisés',connection_failed:'Connexion SSH impossible',installer_failed:'Le script d’installation a échoué',timeout:'Délai d’installation dépassé',relay_error:'Erreur du relais'};
 return labels[code]??'Résultat à vérifier';
}

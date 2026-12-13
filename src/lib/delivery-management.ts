import { z } from 'zod';
export const mtaLimits = z.object({
  connections: z.number().int().min(1).max(20),
  messagesPerHour: z.number().int().min(1).max(100000),
  deliveriesPerConnection: z.number().int().min(1).max(100),
  tls: z.enum(['opportunistic','required']),
}).strict();
export type MtaLimits = z.infer<typeof mtaLimits>;
export const defaultMtaLimits: MtaLimits = { connections: 3, messagesPerHour: 100, deliveriesPerConnection: 20, tls: 'opportunistic' };
export function lowerLimits(global: MtaLimits | null, server: MtaLimits | null): MtaLimits | null {
  if (!global) return server;
  if (!server) return global;
  return { connections: Math.min(global.connections,server.connections), messagesPerHour: Math.min(global.messagesPerHour,server.messagesPerHour), deliveriesPerConnection: Math.min(global.deliveriesPerConnection,server.deliveriesPerConnection), tls: global.tls === 'required' || server.tls === 'required' ? 'required' : 'opportunistic' };
}
export const operationInput = z.object({ serverId:z.string().uuid(),kind:z.enum(['diagnostic','inventory','reload']),confirm:z.literal(true) });
export const operationResult = z.object({ kumoActive:z.boolean(), diskUsedPct:z.number().min(0).max(100), addresses:z.array(z.string().ip({version:'v4'})).max(128), reloaded:z.boolean() }).strict();
export const operationReceipt = z.object({ id:z.string().uuid(),leaseToken:z.string().uuid(),ok:z.boolean(),result:operationResult }).strict();
export function operationStatus(status:string,expires:string) { return ['completed','failed'].includes(status) ? (status==='completed'?'Confirmée par l’agent':'Échec confirmé') : Date.parse(expires)<Date.now()?'Expirée · non confirmée':status==='running'?'En cours sur le VPS':'Demandée · attend l’agent'; }
/** Only an unambiguous enhanced status proves an invalid mailbox. */
export function bounceCategory(code:number|null, detail:string) {
  if (code !== null && code >= 400 && code < 500) return 'Temporaire · réessayer avec freinage';
  if (/\b5\.1\.1\b/.test(detail)) return 'Adresse inexistante · statut explicite';
  if (/\b5\.2\.2\b/.test(detail)) return 'Quota de boîte';
  if (/\b5\.7\.\d+\b/.test(detail)) return 'Politique / authentification';
  return 'Non classé · analyse nécessaire';
}
export const connectionInput=z.object({ name:z.string().trim().min(1).max(80),provider:z.enum(['smtp','ses','sendgrid','mailgun','postmark','sparkpost']),groupId:z.string().uuid().nullable(),host:z.string().trim().max(253),port:z.number().int().min(1).max(65535),username:z.string().trim().max(254),secret:z.string().min(8).max(4096),fromEmail:z.string().email().max(254),tlsMode:z.enum(['starttls','tls']) }).superRefine((v,c)=>{ if(v.provider==='smtp'&&(!/^(?=.{1,253}$)[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])$/i.test(v.host)||!v.username||!v.groupId))c.addIssue({code:'custom',message:'Groupe, hôte SMTP et identifiant requis.'}); });
export function parseBulk(text:string,prefix:string) {
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length||lines.length>20)throw new Error('Indiquez entre 1 et 20 serveurs.');
  const seen=new Set<string>();
  return lines.map((line,i)=>{ const parts=line.split(',').map(s=>s.trim()); if(parts.length!==2)throw new Error(`Ligne ${i+1} : format nom,IPv4 requis. Ne collez pas de mot de passe.`); const name=parts[0]||`${prefix}-${i+1}`,ip=z.string().ip({version:'v4'}).parse(parts[1]); if(seen.has(ip))throw new Error('IP en double dans le lot.'); seen.add(ip);return {name,ip}; });
}
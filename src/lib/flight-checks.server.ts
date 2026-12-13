import type { Check } from './preflight.functions';
import { agentFlightReady, marketingPoolReady, publicFlightIpv4, safeTrackingHost } from './flight-checks';
import { forwardConfirmedIpv4, senderRecords } from './sender-dns.server';

/** Caller must pass the preflight task or superadmin gate before using this aggregate. */
export async function operationalPreflight(serverIds: string[], domain: string, poolId: string | null): Promise<Check[]> {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const [servers, ips, agents, sd] = await Promise.all([
    db.from('managed_servers').select('id,label,provider,status,account_id,external_id').in('id', serverIds),
    db.from('server_ips').select('id,address,server_id,pool_id,active,quarantined_at,family').in('server_id', serverIds),
    db.from('server_agents').select('server_id,status,last_seen,config_hash,applied_hash').in('server_id', serverIds),
    db.from('sending_domains').select('tracking_host').eq('domain', domain).maybeSingle(),
  ]);
  const sourceIds = (ips.data ?? []).map(ip => ip.id);
  const poolIds = [...new Set((ips.data ?? []).flatMap(ip => ip.pool_id ? [ip.pool_id] : []))];
  const [pools, warmups] = await Promise.all([
    db.from('vmta_pools').select('id,name,purpose,status').in('id', poolIds),
    db.from('warmup_plans').select('ip_id,status').in('ip_id', sourceIds),
  ]);
  for (const result of [servers, ips, pools, agents, sd, warmups]) if (result.error) throw new Error('Inventaire pré-vol indisponible.');
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ group: 'Checklist pré-vol', name, tone: ok ? 'ok' : 'bad', detail });
  const selected = (ips.data ?? []).filter(ip => ip.active && ip.family === 4 && !ip.quarantined_at && (!poolId || ip.pool_id === poolId));
  for (const id of serverIds) {
    const server = servers.data?.find(row => row.id === id);
    if (!server) { add('Serveur', false, 'Serveur absent de l’inventaire.'); continue; }
    const sources = selected.filter(ip => ip.server_id === id);
    add(`IP affectée au pool · ${server.label}`, sources.length > 0 && sources.every(ip => marketingPoolReady(pools.data?.find(pool => pool.id === ip.pool_id))), sources.length ? sources.map(ip => `${ip.address} → ${pools.data?.find(pool => pool.id === ip.pool_id)?.name ?? 'sans pool'}`).join(' ; ') : 'Aucune IPv4 active hors quarantaine dans le pool sélectionné.');
    add(`Agent & configuration · ${server.label}`, agentFlightReady(agents.data?.find(row => row.server_id === id) ?? null, Date.now()), 'Signal requis depuis moins de 5 minutes et configuration appliquée identique à celle demandée.');
    if (server.provider === 'fotbo') {
      let status = 'non vérifié';
      if (server.account_id && server.external_id) {
        const account = await db.from('provider_accounts').select('*').eq('id', server.account_id).single();
        if (!account.error && account.data) {
          try { const { fotboInstanceStatus } = await import('./fotbo.server'); status = await fotboInstanceStatus(account.data, server.external_id); } catch { /* Fail closed, no credentials or provider response returned. */ }
        }
      }
      add(`Statut Fotbo · ${server.label}`, ['active', 'running'].includes(status.toLowerCase()), `État relu auprès de Fotbo : ${status}.`);
    } else add(`Statut serveur · ${server.label}`, ['running', 'active'].includes(server.status.toLowerCase()), `Fournisseur ${server.provider} · état enregistré : ${server.status}. Ce serveur n’est pas Fotbo.`);
    for (const ip of sources.slice(0, 24)) {
      const result = await forwardConfirmedIpv4(ip.address, AbortSignal.timeout(7500));
      add(`PTR / FCrDNS · ${ip.address}`, result.status === 'ok', result.status === 'ok' ? `${ip.address} → ${result.hostname} → ${ip.address}` : `Résolution publique : ${result.status}. Le PTR enregistré seul ne suffit pas.`);
      const warming = warmups.data?.some(plan => plan.ip_id === ip.id && plan.status !== 'completed');
      checks.push({ group: 'Checklist pré-vol', name: `Chauffe · ${ip.address}`, tone: warming ? 'warn' : 'ok', detail: warming ? 'Un plan de chauffe limite encore cette IP.' : 'Aucun plafond de chauffe configuré. Les plafonds FAI et protections restent actifs.' });
    }
    if (sources.length > 24) add('Périmètre PTR', false, 'Plus de 24 sources : contrôle incomplet, réduisez le périmètre.');
  }
  const host = sd.data?.tracking_host;
  let https = false;
  let detail = 'Aucun sous-domaine de suivi configuré pour ce domaine d’envoi.';
  if (host && safeTrackingHost(host, domain)) {
    detail = `${host} : HTTPS ou relais de suivi non confirmé.`;
    const records = await senderRecords(host, 'A', AbortSignal.timeout(5000));
    // Only contact an owned, public sending source; no redirects or recipient tokens.
    if (records?.length && records.every(ip => publicFlightIpv4(ip) && selected.some(source => source.address === ip))) {
      try {
        const response = await fetch(`https://${host}/api/public/c/preflight-invalid`, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
        if (response.status === 404) {
          const reader = response.body?.getReader();
          if (reader) { const chunk = await reader.read(); https = !!chunk.value && chunk.value.byteLength <= 256 && new TextDecoder().decode(chunk.value).trim() === 'Lien invalide'; await reader.cancel(); }
        } else await response.body?.cancel();
        if (https) detail = `${host} : certificat HTTPS accepté et relais de suivi confirmé avec un lien invalide, sans enregistrer de clic.`;
      } catch { /* Unknown is blocking, never inferred healthy. */ }
    } else detail = `${host} : le DNS doit pointer uniquement vers les IP publiques du serveur sélectionné.`;
  }
  add('HTTPS du sous-domaine de suivi', https, detail);
  return checks;
}

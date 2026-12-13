import { quarantineDecision, ptrDecision, PTR_REASON } from './ip-health';

// Re-checks a server's IPv4 blacklist status at most hourly; quarantined IPs are left out of the KumoMTA config.
export async function healServerIps(db: any, serverId: string, force = false) {
  const ips = await db.from('server_ips').select('id,address,quarantined_at,checked_at').eq('server_id', serverId).eq('active', true).eq('family', 4);
  if (ips.error) return [];
  const { scanTarget } = await import('./reputation.server');
  const cutoff = Date.now() - 3600_000;
  const out: { address: string; action: string; listed: string[] }[] = [];
  for (const ip of ips.data ?? []) {
    if (!force && ip.checked_at && Date.parse(ip.checked_at) > cutoff) continue;
    const s = await scanTarget(ip.address);
    const listed = s.results.filter(r => r.status === 'listed').map(r => r.list);
    const action = quarantineDecision(!!ip.quarantined_at, listed, s.results.every(r => r.status === 'clean' || r.status === 'listed'));
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { checked_at: now };
    if (action === 'quarantine') Object.assign(patch, { quarantined_at: now, quarantine_reason: 'Listée : ' + listed.join(', ') });
    if (action === 'release') Object.assign(patch, { quarantined_at: null, quarantine_reason: null });
    await db.from('server_ips').update(patch).eq('id', ip.id);
    out.push({ address: ip.address, action, listed });
  }
  return out;
}

// Continuous FCrDNS watch across every active sending IPv4 (fail closed on a confirmed broken PTR).
export async function watchPtrs(db: any, limit = 60) {
  const ips = await db.from('server_ips').select('id,address,quarantined_at,quarantine_reason').eq('active', true).eq('family', 4).limit(limit);
  if (ips.error) return { checked: 0, quarantined: [] as string[], released: [] as string[] };
  const { forwardConfirmedIpv4 } = await import('./sender-dns.server');
  const quarantined: string[] = []; const released: string[] = [];
  for (const ip of ips.data ?? []) {
    const result = await forwardConfirmedIpv4(ip.address, AbortSignal.timeout(5000)).catch(() => ({ status: 'unknown' as const }));
    const action = ptrDecision(result.status, ip.quarantined_at ? (ip.quarantine_reason ?? 'autre') : null);
    if (action === 'quarantine') {
      const now = new Date().toISOString();
      const r = await db.from('server_ips').update({ quarantined_at: now, quarantine_reason: `${PTR_REASON} (${result.status})` }).eq('id', ip.id).is('quarantined_at', null);
      if (!r.error) quarantined.push(ip.address);
    } else if (action === 'release') {
      const r = await db.from('server_ips').update({ quarantined_at: null, quarantine_reason: null }).eq('id', ip.id).like('quarantine_reason', PTR_REASON + '%');
      if (!r.error) released.push(ip.address);
    }
  }
  if (quarantined.length || released.length) {
    const { sendTelegram } = await import('./telegram.server');
    await sendTelegram([quarantined.length ? `PTR invalide, IP retirées de l'envoi : ${quarantined.join(', ')}` : '', released.length ? `PTR rétabli, IP remises en service : ${released.join(', ')}` : ''].filter(Boolean).join('\n')).catch(() => null);
  }
  return { checked: ips.data?.length ?? 0, quarantined, released };
}

// DNSBL sweep for every server (hourly cache inside healServerIps).
export async function sweepBlacklists(db: any) {
  const servers = await db.from('managed_servers').select('id').limit(50);
  if (servers.error) return [];
  const out = [];
  for (const s of servers.data ?? []) out.push(...(await healServerIps(db, s.id)));
  const newly = out.filter(r => r.action === 'quarantine');
  if (newly.length) {
    const { sendTelegram } = await import('./telegram.server');
    await sendTelegram('IP en liste noire, retirées de l\'envoi : ' + newly.map(r => `${r.address} (${r.listed.join(', ')})`).join(', ')).catch(() => null);
  }
  return out;
}

const IP_LISTS = [
  { name: 'Spamhaus ZEN', zone: 'zen.spamhaus.org', delist: 'https://check.spamhaus.org/' },
  { name: 'Barracuda', zone: 'b.barracudacentral.org', delist: 'https://www.barracudacentral.org/rbl/removal-request' },
  { name: 'SpamCop', zone: 'bl.spamcop.net', delist: 'https://www.spamcop.net/bl.shtml' },
  { name: 'UCEPROTECT L1', zone: 'dnsbl-1.uceprotect.net', delist: 'https://www.uceprotect.net/en/rblcheck.php' },
  { name: 'UCEPROTECT L2', zone: 'dnsbl-2.uceprotect.net', delist: 'https://www.uceprotect.net/en/rblcheck.php' },
  { name: 'PSBL', zone: 'psbl.surriel.com', delist: 'https://psbl.org/' },
  { name: 'Mailspike', zone: 'bl.mailspike.net', delist: 'https://mailspike.org/' },
  { name: 'SpamRATS', zone: 'all.spamrats.com', delist: 'https://www.spamrats.com/removal.php' },
  { name: 'DroneBL', zone: 'dnsbl.dronebl.org', delist: 'https://dronebl.org/lookup' },
  { name: '0spam', zone: 'bl.0spam.org', delist: 'https://0spam.org/' },
];
const DOMAIN_LISTS = [
  { name: 'Spamhaus DBL', zone: 'dbl.spamhaus.org', delist: 'https://check.spamhaus.org/' },
  { name: 'SURBL', zone: 'multi.surbl.org', delist: 'https://surbl.org/surbl-analysis' },
  { name: 'URIBL', zone: 'multi.uribl.com', delist: 'https://admin.uribl.com/' },
];

export type ListResult = { list: string; status: 'clean' | 'listed' | 'unknown'; code?: string; delist: string };

async function aLookup(name: string): Promise<string[] | null> {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) { await r.body?.cancel(); return null; }
    const j: any = await r.json();
    if (j.Status === 3) return [];
    if (j.Status !== 0) return null;
    return (j.Answer ?? []).filter((a: any) => a.type === 1).map((a: any) => a.data);
  } catch { return null; }
}

// Lists return 127.255.255.x / 127.0.0.1 (URIBL) when the query is refused from public resolvers: not a listing.
function interpret(a: string[] | null): Pick<ListResult, 'status' | 'code'> {
  if (a === null) return { status: 'unknown' };
  if (!a.length) return { status: 'clean' };
  const real = a.filter(x => x.startsWith('127.') && !x.startsWith('127.255.') && x !== '127.0.0.1');
  return real.length ? { status: 'listed', code: real.join(', ') } : { status: 'unknown', code: 'requête refusée par la liste' };
}

export function isIPv4(s: string) { return /^(\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split('.').every(n => +n <= 255); }

export async function scanTargets(targets: string[]) {
  const scans = targets.map(target => ({ target, kind: isIPv4(target) ? 'ip' as const : 'domain' as const, results: [] as ListResult[], listed: 0 }));
  const tasks = scans.flatMap(scan => {
    const rev = scan.kind === 'ip' ? scan.target.split('.').reverse().join('.') : scan.target.toLowerCase();
    return (scan.kind === 'ip' ? IP_LISTS : DOMAIN_LISTS).map(list => ({ scan, list, name: `${rev}.${list.zone}` }));
  });
  // One global six-slot budget for all targets, not six requests per target.
  for (let offset = 0; offset < tasks.length; offset += 6) {
    const results = await Promise.all(tasks.slice(offset, offset + 6).map(async task => ({ task, result: { list: task.list.name, delist: task.list.delist, ...interpret(await aLookup(task.name)) } })));
    for (const { task, result } of results) task.scan.results.push(result);
  }
  for (const scan of scans) scan.listed = scan.results.filter(r => r.status === 'listed').length;
  return scans;
}
export async function scanTarget(target: string) {
  const scan = (await scanTargets([target]))[0];
  if (!scan) throw new Error('Cible de réputation manquante.');
  return scan;
}


export const marketingPoolReady = (pool: { purpose: string; status: string } | undefined) => pool?.purpose === 'marketing' && pool.status === 'active';
export const agentFlightReady = (agent: { last_seen: string | null; status: string; config_hash: string | null; applied_hash: string | null } | null, now: number) => !!agent && agent.status === 'online' && !!agent.last_seen && now - Date.parse(agent.last_seen) >= 0 && now - Date.parse(agent.last_seen) < 300_000 && !!agent.config_hash && agent.config_hash === agent.applied_hash;
export const safeTrackingHost = (host: string, domain: string) => host.endsWith(`.${domain}`) && /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host);
export const publicFlightIpv4 = (ip: string) => {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(p => !Number.isInteger(p) || p < 0 || p > 255)) return false;
  const [a = 0, b = 0] = parts;
  return ![0, 10, 127].includes(a) && a < 224 && !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || b === 0)) && !(a === 100 && b >= 64 && b <= 127) && !(a === 198 && (b === 18 || b === 19));
};

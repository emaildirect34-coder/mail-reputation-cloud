import { z } from 'zod';
const instance = z.object({ id: z.union([z.string(), z.number()]), name: z.string(), access_ip: z.string().nullish(), display_status: z.string().optional(), region: z.string().nullish(), flavor: z.object({ name: z.string().optional() }).nullish() });
export const fotboPage = z.object({ count: z.number().int().nonnegative(), next: z.string().nullish(), objects: z.array(instance).max(200) });
export function publicFotboIp(value: string | null | undefined) {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 4 || parts.some(p => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return null;
  const [a = 0, b = 0] = parts.map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return null;
  return value;
}
export function fotboServers(input: unknown) {
  return fotboPage.parse(input).objects.map(s => {
    const ipv4 = publicFotboIp(s.access_ip);
    return { external_id: String(s.id), label: s.name, region: s.region ?? null, plan: s.flavor?.name ?? null, status: s.display_status ?? 'unknown', ipv4, ips: ipv4 ? [{ address: ipv4, family: 4, rdns: null }] : [] };
  });
}

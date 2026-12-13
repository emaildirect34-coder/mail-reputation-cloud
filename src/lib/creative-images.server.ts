import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { brandCreativeImages, completeImageAlt, creativeImagePaths } from './creative-images';
import { publicFlightIpv4, safeTrackingHost } from './flight-checks';
import { senderRecords } from './sender-dns.server';

async function boundedImage(response: Response) {
  if (!response.ok || Number(response.headers.get('content-length')) > 2_000_000 || !response.body) throw new Error('Image inaccessible ou trop volumineuse.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > 2_000_000) throw new Error('Image trop volumineuse.');
      chunks.push(next.value);
    }
  } finally { await reader.cancel(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

/** Uses only stored, owned public source IPs, and verifies the exact stored image before rebranding. */
export async function confirmedImageOrigin(db: SupabaseClient<Database>, domain: string, path: string) {
  const sd = await db.from('sending_domains').select('tracking_host').eq('domain', domain).maybeSingle();
  const host = sd.data?.tracking_host;
  if (sd.error || !host || !safeTrackingHost(host, domain)) return null;
  const [records, sources] = await Promise.all([
    senderRecords(host, 'A', AbortSignal.timeout(5000)),
    db.from('server_ips').select('address').eq('active', true),
  ]);
  if (sources.error || !records?.length || !records.every(ip => publicFlightIpv4(ip) && sources.data?.some(source => source.address === ip))) return null;
  const [, , , , offer, file] = path.split('/');
  if (!offer || !file || !creativeImagePaths(path).includes(path)) return null;
  try {
    const stored = await db.storage.from('creative-images').download(`${offer}/${file}`);
    if (stored.error || !stored.data || stored.data.size > 2_000_000) return null;
    const response = await fetch(`https://${host}${path}`, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!/^image\/(jpeg|png|gif|webp)(?:;|$)/i.test(response.headers.get('content-type') ?? '')) { await response.body?.cancel(); return null; }
    const actual = await boundedImage(response);
    const expected = new Uint8Array(await stored.data.arrayBuffer());
    return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]) ? `https://${host}` : null;
  } catch { return null; }
}

export async function prepareOfferImages(db: SupabaseClient<Database>, offer: { id: string; name: string; html: string }, domain: string) {
  let html = completeImageAlt(offer.html, offer.name);
  const allowed = new Set((process.env['CREATIVE_IMAGE_HOSTS'] ?? '').split(',').map(host => host.trim().toLowerCase()).filter(Boolean));
  const tags = [...html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gi)];
  const urls = [...new Set(tags.filter(match => !/\b(?:width|height)\s*=\s*["']?1(?:["'\s>]|$)/i.test(match[0])).map(match => match[2]!))];
  let recovered = 0, skipped = 0, total = 0;
  for (const source of urls.slice(0, 20)) {
    if (creativeImagePaths(source).length) continue;
    const url = URL.parse(source);
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || !allowed.has(url.hostname)) { skipped++; continue; }
    try {
      const bytes = await boundedImage(await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) }));
      total += bytes.length;
      if (total > 4_000_000) { skipped++; break; }
      const { creativeImageMime } = await import('./cake-reporting');
      const mime = creativeImageMime(bytes);
      const file = `${crypto.randomUUID()}.${mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1]}`;
      const uploaded = await db.storage.from('creative-images').upload(`${offer.id}/${file}`, bytes, { contentType: mime });
      if (uploaded.error) { skipped++; continue; }
      const publicUrl = `https://mail-reputation-cloud.lovable.app/api/public/creative/${offer.id}/${file}`;
      html = html.split(source).join(publicUrl);
      recovered++;
    } catch { skipped++; }
  }
  skipped += Math.max(0, urls.length - 20);
  // Persist canonical references before probing the public route's offer-reference guard.
  const saved = await db.from('sponsor_offers').update({ html }).eq('id', offer.id);
  if (saved.error) throw new Error('Images non enregistrées.');
  const paths = creativeImagePaths(html);
  const origin = paths[0] && domain ? await confirmedImageOrigin(db, domain, paths[0]) : null;
  return { html: origin ? brandCreativeImages(html, origin, paths) : html, images: tags.length, recovered, skipped,
    hosting: origin ? `Images sur ${new URL(origin).hostname}` : 'Images conservées sur le site ; relais du domaine non confirmé.' };
}
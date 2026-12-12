import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { z } from 'zod';

// Explicit trust boundary: additional networks require a reviewed host, not an arbitrary URL.
export const cakeHost = 'publisher.cx3ads.com';
export function cakeEndpoint(base: string) {
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.hostname !== cakeHost || url.port || url.username || url.password || url.search || url.hash || !/^\/affiliates\/api\/?$/.test(url.pathname)) {
    throw new Error('Utilisez l’adresse API HTTPS approuvée de cx3.');
  }
  return new URL(`${url.pathname.replace(/\/$/, '')}/1/offers.asmx/OfferFeed`, url.origin);
}
const scalar = z.union([z.string(), z.number()]).transform(String);
const offerSchema = z.object({
  offer_id: scalar, offer_contract_id: scalar, offer_name: scalar,
  status_id: scalar, payout: scalar, price_format: scalar,
  description: scalar.optional(), restrictions: scalar.optional(), vertical: scalar.optional(),
  allowed_countries: z.object({ Country: z.array(z.object({ country_abbr: scalar })) }).optional(),
  allowed_media_types: z.object({ MediaType: z.array(z.object({ type_name: scalar })) }).optional(),
});
export function parseCakeOffers(xml: string, currency: string) {
  if (xml.length > 2_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('Réponse Cake XML invalide ou trop volumineuse.');
  const parsed: unknown = new XMLParser({ parseTagValue: false, processEntities: true, isArray: name => ['Offer','Country','MediaType'].includes(name) }).parse(xml);
  const root = z.object({ ArrayOfOffer: z.union([z.literal(''), z.object({ Offer: z.array(z.unknown()).default([]) })]) }).safeParse(parsed);
  if (!root.success) throw new Error('Cake n’a pas retourné un catalogue d’offres valide.');
  const rows = root.data.ArrayOfOffer === '' ? [] : root.data.ArrayOfOffer.Offer;
  if (rows.length > 5000) throw new Error('Catalogue Cake trop volumineux : import limité à 5 000 offres.');
  const offers = []; let skipped = 0;
  for (const raw of rows) {
    const valid = offerSchema.safeParse(raw);
    if (!valid.success) { skipped++; continue; }
    const o = valid.data;
    const model = o.price_format.trim();
    const payout = /^(\$|€|£)?\s*(\d+(?:\.\d+)?)\s*(%)?$/.exec(o.payout.trim());
    const symbolCurrency = payout?.[1] === '$' ? 'USD' : payout?.[1] === '€' ? 'EUR' : payout?.[1] === '£' ? 'GBP' : null;
    const amount = Number(payout?.[2]);
    if (!['CPA','CPL','CPC','CPM','RevShare'].includes(model) || !payout || !Number.isFinite(amount) || amount > 1_000_000 || (model === 'RevShare') !== !!payout[3] || (symbolCurrency && symbolCurrency !== currency)) { skipped++; continue; }
    // OfferFeed gives preview links, not approved campaign tracking links. Never invent them.
    offers.push({ external_id: `${o.offer_id}:${o.offer_contract_id}`, name: o.offer_name.slice(0,200), model, payout: amount, currency,
      status: 'paused', category: o.vertical ?? '', geo: o.allowed_countries?.Country.map(c => c.country_abbr) ?? [],
      rules: [o.description, o.restrictions, `Statut Cake : ${o.status_id}. Médias : ${o.allowed_media_types?.MediaType.map(m => m.type_name).join(', ') || 'non précisés'}.`, 'Import Cake : vérifier l’autorisation email, les caps et renseigner le lien de campagne approuvé avant activation.'].filter(Boolean).join('\n') });
  }
  return { offers, skipped };
}

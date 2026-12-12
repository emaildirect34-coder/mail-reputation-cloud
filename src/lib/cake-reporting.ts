import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { Unzip, UnzipInflate } from "fflate";
import { cakeEndpoint, cakeHost } from "./sponsor-cake";
const scalar = z.union([z.string(), z.number()]).transform(String);
const count = scalar.transform(Number).pipe(z.number().int().nonnegative().max(1_000_000_000));
const money = scalar
  .transform((value) => {
    if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Montant Cake invalide");
    return Math.round(Number(value) * 100);
  })
  .pipe(z.number().int().nonnegative().max(100_000_000_000));
export function cakeMethod(
  base: string,
  service: "offers" | "reports",
  method: "CampaignSummary" | "DailySummary" | "GetCampaign",
) {
  const url = cakeEndpoint(base);
  url.pathname = url.pathname.replace("offers.asmx/OfferFeed", `${service}.asmx/${method}`);
  return url;
}
function xmlObject(xml: string): Record<string, unknown> {
  if (
    xml.length > 2_000_000 ||
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    XMLValidator.validate(xml) !== true
  )
    throw new Error("Réponse Cake invalide");
  return z
    .record(z.unknown())
    .parse(
      new XMLParser({
        parseTagValue: false,
        isArray: (name) => ["Campaign", "Day", "Creative", "MediaType", "string"].includes(name),
      }).parse(xml),
    );
}
function records(xml: string, root: string, key: string) {
  const parsed = xmlObject(xml);
  const value = parsed[root];
  if (value === "") return [];
  return z.object({ [key]: z.array(z.unknown()).default([]) }).parse(value)[key] ?? [];
}
export function parseCakeSummary(xml: string) {
  return z
    .array(
      z.object({
        offer_id: scalar,
        campaign_id: scalar,
        offer_name: scalar,
        clicks: count,
        conversions: count,
        revenue: money,
      }),
    )
    .max(200)
    .parse(records(xml, "ArrayOfCampaign", "Campaign"));
}
export function cakeDay(value: string) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const day = m
    ? `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`
    : value.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    throw new Error("Date Cake invalide");
  return day;
}
export function parseCakeDays(xml: string, from: string, to: string) {
  const rows = z
    .array(z.object({ date: scalar, clicks: count, conversions: count, revenue: money }))
    .max(366)
    .parse(records(xml, "ArrayOfDay", "Day"))
    .map((row) => ({ ...row, date: cakeDay(row.date) }));
  if (
    rows.some((r) => r.date < from || r.date > to) ||
    new Set(rows.map((r) => r.date)).size !== rows.length
  )
    throw new Error("Période Cake incohérente");
  return rows;
}
const strings = z
  .object({ string: z.array(z.union([scalar, z.literal(null)])).default([]) })
  .transform((v) => v.string.filter((s): s is string => !!s))
  .or(z.literal(""))
  .transform((v) => (v === "" ? [] : v))
  .default({ string: [] });
export function parseCakeCampaign(xml: string) {
  const raw = z.array(z.unknown()).length(1).parse(xmlObject(xml)["Campaign"])[0];
  return z
    .object({
      offer_id: scalar,
      offer_contract_id: scalar,
      campaign_id: scalar,
      status_name: scalar.default(""),
      from_lines: strings,
      subject_lines: strings,
      allowed_media_types: z
        .object({ MediaType: z.array(z.object({ type_name: scalar })).default([]) })
        .or(z.literal(""))
        .optional(),
      creatives: z
        .object({
          Creative: z
            .array(
              z.object({
                creative_id: scalar,
                creative_type: scalar.default(""),
                unique_link: scalar.default(""),
                creative_download_url: scalar.default(""),
              }),
            )
            .max(200)
            .default([]),
        })
        .or(z.literal(""))
        .optional(),
    })
    .parse(raw);
}
export function approvedCakeLink(raw: string, template: string) {
  const u = URL.parse(raw);
  if (
    !u ||
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    !u.hostname.includes(".") ||
    raw.length > 2000
  )
    throw new Error("Lien affilié Cake invalide");
  // HTTPS only: never replace a preview link or invent the affiliate/campaign identifiers.
  u.protocol = "https:";
  u.searchParams.set("s1", "{click_id}");
  u.searchParams.set("s4", "[sponsor]");
  const normalized = template.replace(/^\[user\]/, "[sponsor]");
  if (normalized) {
    const parts = normalized.split("&");
    const first = parts.shift();
    if (first) u.searchParams.set("s2", first);
    for (const part of parts) {
      const at = part.indexOf("=");
      if (at <= 0) throw new Error("Modèle de lien invalide");
      const key = part.slice(0, at);
      if (!/^s[2-5]$/.test(key)) throw new Error("Paramètre Cake non pris en charge");
      u.searchParams.set(key, part.slice(at + 1));
    }
  }
  return u.href
    .replaceAll("%7Bclick_id%7D", "{click_id}")
    .replace(/%5B(offer|campaign|list|email|interface|sponsor)%5D/gi, "[$1]");
}
export function fillSponsorMacros(
  url: string,
  values: Record<"offer" | "campaign" | "list" | "email" | "interface" | "sponsor", string>,
) {
  return url.replace(
    /\[(offer|campaign|list|email|interface|sponsor)\]|%5B(offer|campaign|list|email|interface|sponsor)%5D/gi,
    (_, a: string | undefined, b: string | undefined) =>
      encodeURIComponent(values[(a ?? b)!.toLowerCase() as keyof typeof values]),
  );
}
export function creativeDownloadUrl(raw: string) {
  const u = URL.parse(raw);
  if (
    !u ||
    !["https:", "http:"].includes(u.protocol) ||
    u.hostname !== cakeHost ||
    u.port ||
    u.username ||
    u.password ||
    !/\/dc\.ashx$/i.test(u.pathname)
  )
    throw new Error("Téléchargement créatif non approuvé");
  u.protocol = "https:";
  return u;
}
export function decodeCreative(bytes: Uint8Array) {
  if (bytes.length > 500_000) throw new Error("Créatif trop volumineux");
  let html = "";
  const little = bytes[0] === 255 && bytes[1] === 254,
    big = bytes[0] === 254 && bytes[1] === 255;
  if (little || big) {
    if (bytes.length % 2) throw new Error("Créatif UTF16 incomplet");
    const units = [];
    for (let i = 2; i < bytes.length; i += 2)
      units.push(little ? bytes[i]! | (bytes[i + 1]! << 8) : (bytes[i]! << 8) | bytes[i + 1]!);
    for (let i = 0; i < units.length; i += 8192)
      html += String.fromCharCode(...units.slice(i, i + 8192));
  } else html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  html = html.replace(/^\uFEFF/, "");
  if (!/<(?:html|body|table|div|p)\b/i.test(html)) throw new Error("Créatif HTML absent");
  return html;
}
export function extractCreativeZip(bytes: Uint8Array) {
  if (bytes.length > 2_000_000) throw new Error("Archive trop volumineuse");
  let total = 0,
    files = 0;
  let result = "";
  const unzip = new Unzip((file) => {
    if (++files > 100) throw new Error("Archive trop volumineuse");
    if (!/\.html?$/i.test(file.name) || result) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, data, final) => {
      if (error) throw new Error("Archive invalide");
      size += data.length;
      total += data.length;
      if (size > 500_000 || total > 1_000_000) throw new Error("Créatif trop volumineux");
      chunks.push(data);
      if (final) {
        const all = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          all.set(chunk, offset);
          offset += chunk.length;
        }
        result = decodeCreative(all);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  unzip.push(bytes, true);
  if (!result) throw new Error("Aucun HTML dans le kit");
  return result;
}
export function reportingTotals(
  rows: { clicks: number; conversions: number; revenue_cents: number }[],
) {
  const t = rows.reduce(
    (t, r) => ({
      clicks: t.clicks + r.clicks,
      conversions: t.conversions + r.conversions,
      revenue: t.revenue + r.revenue_cents,
    }),
    { clicks: 0, conversions: 0, revenue: 0 },
  );
  return {
    ...t,
    conversionRate: t.clicks ? (t.conversions / t.clicks) * 100 : null,
    epc: t.clicks ? t.revenue / 100 / t.clicks : null,
  };
}
export function cakeOfferReady(offer: {
  cake_campaign_id: string | null;
  email_allowed: boolean;
  html: string;
  tracking_url: string;
}) {
  return !!offer.cake_campaign_id && offer.email_allowed && !!offer.html && !!offer.tracking_url;
}

export function creativeRedirectUrl(raw: string, base: URL) {
  const url = new URL(raw, base);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.hostname !== "us1-us2.ckcdnassets.com" ||
    url.port ||
    url.username ||
    url.password ||
    !/^\/creativepacks\/[a-zA-Z0-9_./-]+\.zip$/.test(url.pathname)
  )
    throw new Error("Destination créatif non approuvée");
  url.protocol = "https:";
  return url;
}
export function extractCreativeBundle(bytes: Uint8Array) {
  if (bytes.length > 2_000_000) throw new Error("Kit trop volumineux");
  const files = new Map<string, Uint8Array>();
  let total = 0,
    count = 0;
  const unzip = new Unzip((file) => {
    if (++count > 100) throw new Error("Kit trop volumineux");
    if (!/\.(html?|jpe?g|png|gif|webp)$/i.test(file.name)) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, data, final) => {
      if (error) throw new Error("Kit invalide");
      size += data.length;
      total += data.length;
      if (size > 2_000_000 || total > 4_000_000) throw new Error("Kit trop volumineux");
      chunks.push(data);
      if (final) {
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        files.set(file.name, bytes);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  unzip.push(bytes, true);
  const entry = [...files].find(([name]) => /\.html?$/i.test(name));
  if (!entry) throw new Error("HTML absent");
  return { html: decodeCreative(entry[1]), htmlName: entry[0], files };
}
export function creativeImageMime(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 216) return "image/jpeg";
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "image/png";
  if (bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70) return "image/gif";
  if (
    new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" &&
    new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP"
  )
    return "image/webp";
  throw new Error("Image non reconnue");
}

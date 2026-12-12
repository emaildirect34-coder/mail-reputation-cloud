import { z } from "zod";
export const sponsorDrivers = ["cake", "everflow", "tune", "affise"] as const;
export type SponsorDriver = (typeof sponsorDrivers)[number];
export const driverName = (driver: string) =>
  ({ cake: "Cake · cx3", everflow: "Everflow", tune: "TUNE", affise: "Affise" })[
    driver as SponsorDriver
  ] ?? "Import manuel";
export const isSponsorDriver = (value: string): value is SponsorDriver =>
  sponsorDrivers.some((d) => d === value);
export type SponsorSearch = {
  q?: string;
  status?: string;
  offer?: string;
  account?: string;
  page?: number;
};
export function sponsorSearch(s: Record<string, unknown>): SponsorSearch {
  return {
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["status"] === "string" ? { status: s["status"] } : {}),
    ...(typeof s["offer"] === "string" ? { offer: s["offer"] } : {}),
    ...(typeof s["account"] === "string" ? { account: s["account"] } : {}),
    ...(typeof s["page"] === "number" ? { page: s["page"] } : {}),
  };
}
export function tuneEndpoint(networkId: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/i.test(networkId))
    throw new Error("Identifiant réseau TUNE invalide");
  return new URL(`https://${networkId.toLowerCase()}.api.hasoffers.com/Apiv3/json`);
}
export function affiseEndpoint(base: string) {
  const url = URL.parse(base);
  if (
    !url ||
    url.protocol !== "https:" ||
    !/^[a-z0-9][a-z0-9-]*\.affise\.com$/i.test(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["", "/"].includes(url.pathname)
  )
    throw new Error(
      "Adresse API Affise HTTPS requise : hôte réseau affise.com, sans chemin. Un domaine personnalisé nécessite validation.",
    );
  return url;
}
export function safeAffiliateLink(raw: string) {
  const url = URL.parse(raw);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    raw.length > 2000 ||
    !url.hostname.includes(".") ||
    /[\x00-\x20\x7f]/.test(raw)
  )
    return "";
  return url.href;
}
export function sponsorTrackingLink(raw: string, provider: string) {
  const safe = safeAffiliateLink(raw);
  if (!safe) return "";
  const url = new URL(safe);
  const keys =
    provider === "tune"
      ? ["aff_sub", "aff_sub2", "aff_sub3", "aff_sub4", "aff_sub5"]
      : provider === "everflow"
        ? ["sub1", "sub2", "sub3", "sub4", "sub5"]
        : provider === "affise"
          ? ["sub1", "sub2", "sub3", "sub4", "sub5", "sub6"]
          : ["s1", "s2", "s3", "s4", "s5"];
  const values = ["{click_id}", "[offer]-[campaign]", "[list]-[email]", "[interface]", "[sponsor]"];
  // The operator requested all six macros. Email remains a literal until a verified click; the UI explains consent requirements.
  for (let i = 0; i < values.length; i++) url.searchParams.set(keys[i]!, values[i]!);
  return url.href
    .replace(/%7Bclick_id%7D/gi, "{click_id}")
    .replace(/%5B(offer|campaign|list|email|interface|sponsor)%5D/gi, "[$1]");
}
export function offerCanActivate(
  provider: string,
  offer: {
    network_approved?: boolean;
    email_allowed: boolean;
    html: string;
    tracking_url: string;
    cake_campaign_id?: string | null;
  },
) {
  if (provider === "manual") return true;
  return (
    !!safeAffiliateLink(offer.tracking_url) &&
    !!offer.html.trim() &&
    offer.email_allowed &&
    (provider === "cake" ? !!offer.cake_campaign_id : offer.network_approved === true)
  );
}
export function importedOfferStatus(ready: boolean, automatic: boolean, old?: { status: string }) {
  if (old) return !ready && old.status === "active" ? "paused" : old.status;
  return ready && automatic ? "active" : "paused";
}
const scalar = z.union([z.string(), z.number()]).transform(String);
const decimal = scalar
  .refine((v) => /^\d+(?:\.\d+)?$/.test(v))
  .transform(Number)
  .pipe(z.number().finite().nonnegative().max(1000000));
export const tuneOffer = z.object({
  id: scalar,
  name: z.string().min(1).max(200),
  status: z.string(),
  currency: z.string().nullable().optional(),
  default_payout: decimal.optional(),
  percent_payout: decimal.optional(),
  payout_type: z.string(),
  description: z.string().nullable().optional(),
  email_instructions_from: z.string().nullable().optional(),
  email_instructions_subject: z.string().nullable().optional(),
  require_approval: scalar.optional(),
});
export function tuneData(input: unknown) {
  const r = z
    .object({
      response: z.object({
        status: z.union([z.number(), z.string()]),
        data: z.unknown(),
        errors: z.array(z.unknown()).optional(),
      }),
    })
    .parse(input).response;
  if (Number(r.status) !== 1 || r.errors?.length) throw new Error("TUNE a refusé cette opération");
  return r.data;
}
export function tuneRecords(input: unknown): unknown[] {
  const data = tuneData(input);
  if (data === null || data === false) return [];
  if (Array.isArray(data)) return data;
  const object = z.record(z.unknown()).parse(data);
  if (Array.isArray(object["data"])) return object["data"];
  return Object.values(object);
}
export const affiseOffers = z.object({
  status: z.number(),
  offers: z.array(
    z.object({
      id: scalar,
      title: z.string().min(1).max(200),
      link: z.string().nullable().optional(),
      sources: z
        .array(z.object({ title: z.string(), allowed: z.union([z.number(), z.boolean()]) }))
        .optional(),
      payments: z
        .array(
          z.object({
            revenue: decimal,
            currency: z.string(),
            type: z.string(),
            countries: z.array(z.string()).optional(),
          }),
        )
        .optional(),
    }),
  ),
  pagination: z
    .object({
      page: z.number(),
      next_page: z.number().nullable().optional(),
      total_count: z.number(),
    })
    .optional(),
});
export function parseAffiseOffers(input: unknown) {
  const r = affiseOffers.parse(input);
  if (r.status !== 1) throw new Error("Affise a refusé cette opération");
  return r;
}
export function tuneReportRows(input: unknown, from: string, to: string) {
  return tuneRecords(input).map((raw) => {
    const row = z
      .object({
        Stat: z.object({
          date: z.string(),
          offer_id: scalar,
          clicks: decimal,
          conversions: decimal,
          payout: decimal,
        }),
        Offer: z.object({ name: z.string() }).optional(),
      })
      .parse(raw);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(row.Stat.date) ||
      row.Stat.date < from ||
      row.Stat.date > to ||
      !Number.isInteger(row.Stat.clicks) ||
      !Number.isInteger(row.Stat.conversions)
    )
      throw new Error("Rapport TUNE hors période");
    return {
      offer: row.Stat.offer_id,
      name: row.Offer?.name ?? row.Stat.offer_id,
      date: row.Stat.date,
      clicks: row.Stat.clicks,
      conversions: row.Stat.conversions,
      revenue: Math.round(row.Stat.payout * 100),
    };
  });
}

export function revenueSearch(s: Record<string, unknown>): {
  from?: string;
  to?: string;
  account?: string;
  offer?: string;
} {
  return {
    ...(typeof s["from"] === "string" ? { from: s["from"] } : {}),
    ...(typeof s["to"] === "string" ? { to: s["to"] } : {}),
    ...(typeof s["account"] === "string" ? { account: s["account"] } : {}),
    ...(typeof s["offer"] === "string" ? { offer: s["offer"] } : {}),
  };
}

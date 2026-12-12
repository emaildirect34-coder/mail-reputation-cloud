import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  affiseEndpoint,
  tuneEndpoint,
  tuneData,
  tuneRecords,
  tuneOffer,
  parseAffiseOffers,
  sponsorTrackingLink,
  offerCanActivate,
  importedOfferStatus,
  tuneReportRows,
} from "./sponsor-drivers";
export async function boundedSponsorJson(url: URL, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      `Le réseau a refusé la requête (${response.status}). Vérifiez la clé et les droits affiliés.`,
    );
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Réponse du réseau vide");
  const buffer = new Uint8Array(2_000_000);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        throw new Error("Réponse du réseau trop volumineuse");
      }
      buffer.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, size))) as unknown;
  } catch {
    throw new Error("Format de réponse du réseau non reconnu");
  }
}
async function connection(id: string) {
  const [a, c] = await Promise.all([
    db.from("sponsor_accounts").select("*").eq("id", id).single(),
    db.from("sponsor_credentials").select("api_key").eq("account_id", id).maybeSingle(),
  ]);
  if (a.error || c.error || !a.data || a.data.status !== "active" || !c.data?.api_key)
    throw new Error("Compte actif et clé API propre à ce sponsor requis");
  return { account: a.data, key: c.data.api_key };
}
async function tuneRequest(
  c: Awaited<ReturnType<typeof connection>>,
  target: string,
  method: string,
  params: Record<string, string>,
) {
  const url = tuneEndpoint(c.account.network_id);
  url.searchParams.set("api_key", c.key);
  url.searchParams.set("Target", target);
  url.searchParams.set("Method", method);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return boundedSponsorJson(url);
}
async function saveNetworkOffer(
  c: Awaited<ReturnType<typeof connection>>,
  data: {
    external_id: string;
    name: string;
    model: string;
    payout: number;
    currency: string;
    tracking_url: string;
    rules: string;
    network_approved: boolean;
    email_allowed?: boolean;
    geo?: string[];
    approved_subjects?: string[];
    approved_from_lines?: string[];
  },
) {
  const old = await db
    .from("sponsor_offers")
    .select("id,status,html,email_allowed,tracking_url")
    .eq("account_id", c.account.id)
    .eq("external_id", data.external_id)
    .maybeSingle();
  if (old.error) throw new Error("Lecture des offres impossible");
  const link = old.data?.tracking_url || data.tracking_url;
  const email = data.email_allowed ?? old.data?.email_allowed ?? false;
  const ready = offerCanActivate(c.account.provider, {
    network_approved: data.network_approved,
    email_allowed: email,
    html: old.data?.html ?? "",
    tracking_url: link,
  });
  const row = {
    ...data,
    email_allowed: email,
    account_id: c.account.id,
    tracking_url: link,
    status: importedOfferStatus(ready, c.account.auto_activate_imports, old.data ?? undefined),
    synced_at: new Date().toISOString(),
  };
  const r = old.data
    ? await db.from("sponsor_offers").update(row).eq("id", old.data.id)
    : await db.from("sponsor_offers").insert(row);
  if (r.error) throw new Error("Offre non enregistrée");
  return ready;
}
export async function syncNetworkOffers(id: string) {
  const c = await connection(id);
  let imported = 0,
    skipped = 0,
    ready = 0;
  try {
    for (let page = 1; page <= 20; page++) {
      let size = 0,
        next = false;
      if (c.account.provider === "tune") {
        const batch = tuneRecords(
          await tuneRequest(c, "Affiliate_Offer", "findAll", {
            limit: "20",
            page: String(page),
            "contain[]": "TrackingLink",
          }),
        );
        size = batch.length;
        for (const raw of batch) {
          const record = z
            .object({
              Offer: z.unknown(),
              TrackingLink: z.object({ click_url: z.string() }).optional(),
            })
            .parse(raw);
          const o = tuneOffer.parse(record.Offer);
          const model = (
            { cpa_flat: "CPA", cpa_percentage: "RevShare", cpc: "CPC", cpm: "CPM" } as Record<
              string,
              string
            >
          )[o.payout_type];
          const currency = (o.currency || c.account.currency).toUpperCase();
          const payout = model === "RevShare" ? o.percent_payout : o.default_payout;
          if (!model || payout === undefined || !["EUR", "USD", "GBP"].includes(currency)) {
            skipped++;
            continue;
          }
          let link = record.TrackingLink?.click_url ?? "";
          if (!link && o.status === "active") {
            // Only affiliate-generated links, never preview/destination URLs.
            const result = tuneData(
              await tuneRequest(c, "Affiliate_Offer", "generateTrackingLink", {
                offer_id: o.id,
                "options[tiny_url]": "0",
                "params[aff_sub]": "{click_id}",
              }),
            );
            const parsed = z.object({ click_url: z.string() }).safeParse(result);
            if (parsed.success) link = parsed.data.click_url;
          }
          const tracking = sponsorTrackingLink(link, "tune");
          const r = await saveNetworkOffer(c, {
            external_id: o.id,
            name: o.name,
            model,
            payout,
            currency,
            tracking_url: tracking,
            network_approved: o.status === "active" && !!tracking,
            rules: (o.description ?? "").slice(0, 10000),
            approved_subjects: (o.email_instructions_subject ?? "")
              .split(/\r?\n/)
              .filter(Boolean)
              .slice(0, 200),
            approved_from_lines: (o.email_instructions_from ?? "")
              .split(/\r?\n/)
              .filter(Boolean)
              .slice(0, 200),
          });
          if (r) ready++;
          imported++;
        }
        next = size === 20;
      } else if (c.account.provider === "affise") {
        const url = affiseEndpoint(c.account.campaign_api_url);
        url.pathname = "/3.0/partner/offers";
        url.searchParams.set("limit", "100");
        url.searchParams.set("page", String(page));
        const batch = parseAffiseOffers(await boundedSponsorJson(url, { "API-Key": c.key }));
        size = batch.offers.length;
        for (const o of batch.offers) {
          const payout = o.payments?.[0];
          if (
            !payout ||
            o.payments?.length !== 1 ||
            !["fixed", "percent"].includes(payout.type) ||
            !["EUR", "USD", "GBP"].includes(payout.currency.toUpperCase())
          ) {
            skipped++;
            continue;
          }
          const email = o.sources?.find((s) => /^e-?mail$/i.test(s.title.trim()));
          const tracking = sponsorTrackingLink(o.link ?? "", "affise");
          const r = await saveNetworkOffer(c, {
            external_id: o.id,
            name: o.title,
            model: payout.type === "percent" ? "RevShare" : "CPA",
            payout: payout.revenue,
            currency: payout.currency.toUpperCase(),
            tracking_url: tracking,
            network_approved: !!tracking,
            ...(email ? { email_allowed: email.allowed === 1 || email.allowed === true } : {}),
            geo: payout.countries ?? [],
            rules:
              "Offre connectée Affise ; vérifiez autorisation email, restrictions et kit créatif.",
          });
          if (r) ready++;
          imported++;
        }
        next =
          !!batch.pagination?.next_page ||
          (batch.pagination ? batch.pagination.total_count > page * 100 : size === 100);
      } else throw new Error("Pilote TUNE ou Affise requis");
      if (!next) break;
      if (page === 20) throw new Error("Catalogue partiel : limite de 20 pages atteinte");
    }
    const r = await db
      .from("sponsor_accounts")
      .update({ synced_at: new Date().toISOString(), last_error: null })
      .eq("id", id);
    if (r.error) throw new Error("État non enregistré");
    return { imported, skipped, ready };
  } catch {
    await db
      .from("sponsor_accounts")
      .update({
        last_error:
          "Synchronisation interrompue. Vérifiez la clé affilié, le réseau et le format API. Les offres déjà importées sont conservées.",
      })
      .eq("id", id);
    // Never expose network errors or bodies: query credentials may be echoed.
    throw new Error(
      "Synchronisation du réseau interrompue : vérifiez vos paramètres et droits API affiliés.",
    );
  }
}
export async function syncTuneRevenue(id: string, from: string, to: string) {
  const c = await connection(id);
  if (c.account.provider !== "tune") throw new Error("Compte TUNE requis");
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const input = await tuneRequest(c, "Affiliate_Report", "getStats", {
      limit: "100",
      page: String(page),
      currency: c.account.currency,
      "fields[0]": "Stat.date",
      "fields[1]": "Stat.offer_id",
      "fields[2]": "Stat.clicks",
      "fields[3]": "Stat.conversions",
      "fields[4]": "Stat.payout",
      "fields[5]": "Offer.name",
      "filters[Stat.date][conditional]": "BETWEEN",
      "filters[Stat.date][values][0]": from,
      "filters[Stat.date][values][1]": to,
    });
    const batch = tuneReportRows(input, from, to);
    rows.push(...batch);
    if (batch.length < 100) break;
    if (page === 20) throw new Error("Réduisez la période du rapport");
  }
  const seen = new Set<string>();
  for (const r of rows) {
    const k = r.offer + ":" + r.date;
    if (seen.has(k)) throw new Error("Rapport TUNE non agrégé par offre et jour");
    seen.add(k);
  }
  const normalized = rows.map((r) => ({
    account_id: id,
    cake_offer_id: r.offer,
    report_date: r.date,
    offer_name: r.name,
    clicks: r.clicks,
    conversions: r.conversions,
    revenue_cents: r.revenue,
    currency: c.account.currency,
    synced_at: new Date().toISOString(),
  }));
  if (normalized.length) {
    const r = await db
      .from("sponsor_daily_stats")
      .upsert(normalized, { onConflict: "account_id,cake_offer_id,report_date" });
    if (r.error) throw new Error("Rapport non enregistré");
  }
  return { offers: new Set(rows.map((r) => r.offer)).size, days: rows.length };
}

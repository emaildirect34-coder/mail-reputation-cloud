import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  cakeMethod,
  parseCakeSummary,
  parseCakeDays,
  parseCakeCampaign,
  creativeDownloadUrl,
  decodeCreative,
  approvedCakeLink,
  creativeRedirectUrl,
} from "./cake-reporting";
export async function cakeConnection(id: string) {
  const [a, c] = await Promise.all([
    db.from("sponsor_accounts").select("*").eq("id", id).single(),
    db.from("sponsor_credentials").select("api_key").eq("account_id", id).maybeSingle(),
  ]);
  if (a.error || c.error || !a.data || a.data.provider !== "cake" || a.data.status !== "active")
    throw new Error("Compte Cake actif requis");
  const key =
    c.data?.api_key ||
    (id === "3247a7ff-d3c8-4e88-abc8-823be400c3b4" ? process.env["CX3_CAKE_API_KEY"] : "");
  if (!key) throw new Error("Clé Cake requise");
  return { account: a.data, key };
}
export async function boundedCakeFetch(url: URL, creative = false) {
  let r = await fetch(url, {
    redirect: creative ? "manual" : "error",
    signal: AbortSignal.timeout(20000),
  });
  if (creative && r.status >= 300 && r.status < 400) {
    const next = creativeRedirectUrl(r.headers.get("location") ?? "", url);
    await r.body?.cancel();
    r = await fetch(next, { redirect: "error", signal: AbortSignal.timeout(20000) });
  }
  if (!r.ok || Number(r.headers.get("content-length")) > 2_000_000)
    throw new Error("Réponse fournisseur indisponible");
  const reader = r.body?.getReader();
  if (!reader) throw new Error("Réponse vide");
  const buffer = new Uint8Array(2_000_000);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        throw new Error("Réponse trop volumineuse");
      }
      buffer.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return buffer.subarray(0, size);
}
async function request(
  connection: Awaited<ReturnType<typeof cakeConnection>>,
  service: "offers" | "reports",
  method: "CampaignSummary" | "DailySummary" | "GetCampaign",
  args: Record<string, string>,
) {
  const url = cakeMethod(
    service === "reports"
      ? connection.account.reporting_api_url
      : connection.account.campaign_api_url,
    service,
    method,
  );
  url.searchParams.set("affiliate_id", connection.account.affiliate_number);
  url.searchParams.set("api_key", connection.key);
  for (const [k, v] of Object.entries(args)) url.searchParams.set(k, v);
  return new TextDecoder().decode(await boundedCakeFetch(url));
}
export async function syncCakeCreatives(id: string, newOfferIds: string[] = []) {
  const connection = await cakeConnection(id),
    today = new Date().toISOString().slice(0, 10);
  const summary = parseCakeSummary(
    await request(connection, "reports", "CampaignSummary", {
      start_date: today.slice(0, 7) + "-01",
      end_date: today,
    }),
  );
  let ready = 0,
    creativeErrors = 0;
  for (const item of summary) {
    const campaign = parseCakeCampaign(
      await request(connection, "offers", "GetCampaign", { campaign_id: item.campaign_id }),
    );
    if (campaign.campaign_id !== item.campaign_id || campaign.offer_id !== item.offer_id)
      throw new Error("Campagne Cake incohérente");
    const external = `${campaign.offer_id}:${campaign.offer_contract_id}`;
    const offer = await db
      .from("sponsor_offers")
      .select("id,html,status,tracking_url,subject")
      .eq("account_id", id)
      .eq("external_id", external)
      .maybeSingle();
    if (offer.error) throw new Error("Lecture des offres impossible");
    if (!offer.data) continue;
    const media = campaign.allowed_media_types;
    const emailAllowed =
      /^active$/i.test(campaign.status_name) &&
      !!media &&
      media.MediaType.some((m) => /^email$/i.test(m.type_name));
    const creatives = campaign.creatives ? campaign.creatives.Creative : [];
    const creative = creatives.find(
      (c) => /^email$/i.test(c.creative_type) && c.unique_link && c.creative_download_url,
    );
    const link = creative?.unique_link || creatives.find((c) => c.unique_link)?.unique_link;
    let html = offer.data.html,
      status = html ? "imported" : "not_available";
    if (creative && (!html || /src\s*=\s*["'](?!https?:|data:)/i.test(html))) {
      try {
        const bytes = await boundedCakeFetch(
          creativeDownloadUrl(creative.creative_download_url),
          true,
        );
        html =
          bytes[0] === 80 && bytes[1] === 75
            ? await storeCreativeBundle(bytes, offer.data.id)
            : decodeCreative(bytes);
        status = "imported";
      } catch (error) {
        status =
          error instanceof RangeError
            ? "decode_failed"
            : error instanceof TypeError
              ? "download_failed"
              : "failed";
        creativeErrors++;
      }
    }
    let tracking =
      offer.data.tracking_url ||
      (link ? approvedCakeLink(link, connection.account.link_template) : "");
    if (tracking && tracking.includes("{click_id}")) {
      const url = new URL(tracking);
      if (!url.searchParams.has("s4")) url.searchParams.set("s4", "[sponsor]");
      tracking = url.href
        .replaceAll("%7Bclick_id%7D", "{click_id}")
        .replace(/%5B(offer|campaign|list|email|interface|sponsor)%5D/gi, "[$1]");
    }
    if (html && tracking) {
      html = html.replace(
        /href\s*=\s*(["'])(https?:\/\/[^"']+)\1/gi,
        (match: string, _quote: string, url: string) => {
          const host = URL.parse(url.replaceAll("&amp;", "&"))?.hostname;
          return host === URL.parse(link ?? "")?.hostname
            ? `href="${tracking.replaceAll("&", "&amp;")}"`
            : match;
        },
      );
    }
    const { offerCanActivate, importedOfferStatus } = await import("./sponsor-drivers");
    const canActivate = offerCanActivate("cake", {
      cake_campaign_id: campaign.campaign_id,
      email_allowed: emailAllowed,
      html,
      tracking_url: tracking,
    });
    // Auto activation is opt-in per account and never changes a user-paused existing offer.

    const saved = await db
      .from("sponsor_offers")
      .update({
        cake_campaign_id: campaign.campaign_id,
        network_approved: /^active$/i.test(campaign.status_name),
        ...(connection.account.auto_activate_imports &&
        canActivate &&
        newOfferIds.includes(offer.data.id)
          ? { status: importedOfferStatus(canActivate, true) }
          : {}),
        approved_subjects: campaign.subject_lines,
        approved_from_lines: campaign.from_lines,
        email_allowed: emailAllowed,
        creative_import_status: status,
        tracking_url: tracking,
        html,
        subject: offer.data.subject || campaign.subject_lines[0] || "",
        synced_at: new Date().toISOString(),
      })
      .eq("id", offer.data.id);
    if (saved.error) throw new Error("Créatif non enregistré");
    if (emailAllowed && tracking && html && /^active$/i.test(campaign.status_name)) ready++;
  }
  return { ready, creativeErrors };
}
export async function syncCakeRevenue(id: string, from: string, to: string) {
  const connection = await cakeConnection(id);
  const summary = parseCakeSummary(
    await request(connection, "reports", "CampaignSummary", { start_date: from, end_date: to }),
  );
  const unique = [...new Map(summary.map((c) => [c.offer_id, c])).values()];
  if (unique.length > 50) throw new Error("Réduisez le nombre d’offres : 50 par synchronisation");
  const rows = [];
  for (const campaign of unique) {
    const days = parseCakeDays(
      await request(connection, "reports", "DailySummary", {
        start_date: from,
        end_date: to,
        offer_id: campaign.offer_id,
      }),
      from,
      to,
    );
    const byDay = new Map(days.map((d) => [d.date, d]));
    for (let time = Date.parse(from); time <= Date.parse(to); time += 86400000) {
      const date = new Date(time).toISOString().slice(0, 10);
      const d = byDay.get(date);
      rows.push({
        account_id: id,
        cake_offer_id: campaign.offer_id,
        offer_name: campaign.offer_name,
        report_date: date,
        clicks: d?.clicks ?? 0,
        conversions: d?.conversions ?? 0,
        revenue_cents: d?.revenue ?? 0,
        currency: connection.account.currency,
        synced_at: new Date().toISOString(),
      });
    }
  }
  // Fetch and validate all responses first; re-sync replaces the same offer/date, never adds income twice.
  if (rows.length) {
    const result = await db
      .from("sponsor_daily_stats")
      .upsert(rows, { onConflict: "account_id,cake_offer_id,report_date" });
    if (result.error) throw new Error("Rapport non enregistré");
  }
  return { days: rows.length, offers: unique.length };
}
export async function storeCreativeBundle(bytes: Uint8Array, offerId: string) {
  const { extractCreativeBundle, creativeImageMime } = await import("./cake-reporting");
  const { completeImageAlt } = await import('./creative-images');
  const kit = extractCreativeBundle(bytes);
  let html = kit.html;
  const sources = [...html.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/gi)]
    .map((match) => match[1]!)
    .filter((src) => !/^https?:|^data:/i.test(src));
  for (const source of [...new Set(sources)]) {
    const resolved = new URL(source, "https://kit.invalid/" + kit.htmlName).pathname.slice(1);
    const entry = kit.files.get(resolved) ?? kit.files.get(source.replace(/^\.\//, ""));
    if (!entry) throw new Error("Image relative absente du kit");
    const mime = creativeImageMime(entry),
      extension = mime === "image/jpeg" ? "jpg" : mime.split("/")[1]!;
    const file = `${crypto.randomUUID()}.${extension}`;
    const key = `${offerId}/${file}`;
    const uploaded = await db.storage
      .from("creative-images")
      .upload(key, entry, { contentType: mime });
    if (uploaded.error) throw new Error("Image non enregistrée");
    const origin =
      process.env["CREATIVE_PUBLIC_ORIGIN"] || "https://mail-reputation-cloud.lovable.app";
    const url = `${origin}/api/public/creative/${offerId}/${file}`;
    html = html.split(source).join(url);
  }
  const offer = await db.from('sponsor_offers').select('name').eq('id', offerId).single();
  if (offer.error || !offer.data) throw new Error('Offre du créatif introuvable.');
  return completeImageAlt(html, offer.data.name);
}

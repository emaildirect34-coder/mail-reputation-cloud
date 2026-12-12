import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
const responseSchema = z.object({
  offers: z.array(
    z.object({
      network_offer_id: z.number(),
      name: z.string(),
      offer_status: z.string(),
      currency_id: z.string(),
      tracking_url: z.string().default(""),
      relationship: z
        .object({
          payouts: z
            .object({
              entries: z.array(
                z.object({
                  payout_type: z.string(),
                  payout_amount: z.number().default(0),
                  payout_percentage: z.number().default(0),
                }),
              ),
            })
            .optional(),
        })
        .optional(),
    }),
  ),
});
export async function syncEverflow(id: string) {
  const [account, credential] = await Promise.all([
    supabaseAdmin.from("sponsor_accounts").select("provider").eq("id", id).single(),
    supabaseAdmin.from("sponsor_credentials").select("api_key").eq("account_id", id).single(),
  ]);
  if (account.data?.provider !== "everflow" || !credential.data)
    throw new Error("Compte API Everflow indisponible");
  let imported = 0,
    skipped = 0;
  try {
    for (let page = 1; page <= 100; page++) {
      const { boundedSponsorJson } = await import("./sponsor-network.server");
      const input = await boundedSponsorJson(
        new URL(`https://api.eflow.team/v1/affiliates/offersrunnable?page=${page}&page_size=20`),
        { "X-Eflow-API-Key": credential.data.api_key },
      );
      const batch = responseSchema.parse(input).offers;
      for (const o of batch) {
        const p = o.relationship?.payouts?.entries[0];
        const currency = o.currency_id.toUpperCase();
        // Multiple payout tiers must not be flattened to a misleading amount.
        if (
          !["EUR", "USD", "GBP"].includes(currency) ||
          !p ||
          o.relationship?.payouts?.entries.length !== 1
        ) {
          skipped++;
          continue;
        }
        const models: Record<string, string> = {
          cpa: "CPA",
          cpl: "CPL",
          cpc: "CPC",
          cpm: "CPM",
          revshare: "RevShare",
          cps: "RevShare",
        };
        const model = models[p.payout_type.toLowerCase()];
        if (!model) {
          skipped++;
          continue;
        }
        const { sponsorTrackingLink } = await import("./sponsor-drivers");
        const row = {
          network_approved: o.offer_status === "active",
          account_id: id,
          external_id: String(o.network_offer_id),
          name: o.name,
          model,
          payout: model === "RevShare" ? p.payout_percentage : p.payout_amount,
          currency,
          status: o.offer_status === "active" ? "active" : "paused",
          tracking_url: sponsorTrackingLink(o.tracking_url, "everflow"),
          rules:
            "Import Everflow : vérifier les règles GEO, caps et créatifs dans le portail sponsor avant envoi.",
          synced_at: new Date().toISOString(),
        };
        const old = await supabaseAdmin
          .from("sponsor_offers")
          .select("id,status,tracking_url")
          .eq("account_id", id)
          .eq("external_id", row.external_id)
          .maybeSingle();
        if (old.error) throw new Error("Lecture des offres impossible");
        const write = old.data
          ? await supabaseAdmin
              .from("sponsor_offers")
              .update({
                ...row,
                status: o.offer_status === "active" ? old.data.status : "paused",
                tracking_url: old.data.tracking_url || row.tracking_url,
              })
              .eq("id", old.data.id)
          : await supabaseAdmin.from("sponsor_offers").insert({ ...row, status: "paused" });
        if (write.error) throw new Error("Enregistrement des offres impossible");
        imported++;
      }
      if (batch.length < 20) break;
      if (page === 100) throw new Error("Catalogue trop volumineux : synchronisation partielle");
    }
    await supabaseAdmin
      .from("sponsor_accounts")
      .update({ synced_at: new Date().toISOString(), last_error: null })
      .eq("id", id);
    return { imported, skipped };
  } catch {
    await supabaseAdmin
      .from("sponsor_accounts")
      .update({
        last_error: "Synchronisation interrompue; les offres déjà importées sont conservées.",
      })
      .eq("id", id);
    throw new Error(
      "Synchronisation Everflow interrompue. Vérifiez la clé affilié et les droits API.",
    );
  }
}

export async function syncSponsorAccount(id: string) {
  const account = await supabaseAdmin.from("sponsor_accounts").select("*").eq("id", id).single();
  if (account.error || !account.data) throw new Error("Compte sponsor introuvable.");
  if (account.data.status !== "active")
    throw new Error("Réactivez le compte avant synchronisation.");
  if (account.data.provider === "everflow") return syncEverflow(id);
  if (["tune", "affise"].includes(account.data.provider)) {
    const { syncNetworkOffers } = await import("./sponsor-network.server");
    return syncNetworkOffers(id);
  }
  if (account.data.provider !== "cake") throw new Error("Ce compte utilise l’import manuel.");
  const { cakeEndpoint, parseCakeOffers } = await import("./sponsor-cake");
  const credential = await supabaseAdmin
    .from("sponsor_credentials")
    .select("api_key")
    .eq("account_id", id)
    .maybeSingle();
  if (credential.error) throw new Error("Lecture de la connexion impossible.");
  const key =
    credential.data?.api_key ||
    (id === "3247a7ff-d3c8-4e88-abc8-823be400c3b4" ? process.env["CX3_CAKE_API_KEY"] : "");
  if (!key) throw new Error("Renseignez la clé API Cake dans les paramètres du compte.");
  if (!/^[1-9]\d*$/.test(account.data.affiliate_number))
    throw new Error("Numéro affilié Cake invalide.");
  const url = cakeEndpoint(account.data.campaign_api_url);
  url.searchParams.set("affiliate_id", account.data.affiliate_number);
  url.searchParams.set("api_key", key);
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("Cake a refusé la synchronisation.");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Réponse Cake vide.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 2_000_000) {
        await reader.cancel();
        throw new Error("Catalogue Cake trop volumineux.");
      }
      chunks.push(next.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const parsed = parseCakeOffers(new TextDecoder().decode(bytes), account.data.currency);
    let imported = 0;
    const newOfferIds: string[] = [];
    for (const offer of parsed.offers) {
      // Preserve user-approved tracking links, creatives and activation on re-sync.
      const old = await supabaseAdmin
        .from("sponsor_offers")
        .select("id")
        .eq("account_id", id)
        .eq("external_id", offer.external_id)
        .maybeSingle();
      if (old.error) throw new Error("Lecture des offres impossible.");
      const { status, ...details } = offer;
      const row = { ...details, account_id: id, synced_at: new Date().toISOString() };
      const write = old.data
        ? await supabaseAdmin.from("sponsor_offers").update(row).eq("id", old.data.id)
        : await supabaseAdmin
            .from("sponsor_offers")
            .insert({ ...row, status })
            .select("id")
            .single();
      if (write.error) throw new Error("Enregistrement des offres impossible.");
      if (!old.data && write.data && "id" in write.data) newOfferIds.push(String(write.data.id));
      imported++;
    }
    const saved = await supabaseAdmin
      .from("sponsor_accounts")
      .update({ synced_at: new Date().toISOString(), last_error: null })
      .eq("id", id);
    if (saved.error) throw new Error("État de synchronisation non enregistré.");
    const { syncCakeCreatives } = await import("./cake-api.server");
    const kits = await syncCakeCreatives(id, newOfferIds);
    return { imported, skipped: parsed.skipped, ...kits };
  } catch {
    // Never return or log provider bodies, URLs, parser exceptions: they may echo credentials.
    await supabaseAdmin
      .from("sponsor_accounts")
      .update({
        last_error:
          "Synchronisation Cake interrompue : vérifiez la connexion, la devise et les droits API. Les offres déjà importées sont conservées.",
      })
      .eq("id", id);
    throw new Error("Synchronisation Cake interrompue. Vérifiez la connexion et les droits API.");
  }
}

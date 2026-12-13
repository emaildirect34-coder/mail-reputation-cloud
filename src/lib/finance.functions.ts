import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canOpen } from "./access";
import {
  accountInput,
  offerInput,
  financeFilters,
  entryBatch,
  entryStatus,
  day,
} from "./finance.schemas";
import { purchaseReviewUrl } from "./sponsor-buyers";
import { linkCheckSchema, reconciliationSchema } from "./sponsor-oversight";
import { sponsorWidgetSchema } from "./operations-widgets";
async function authorize(
  ctx: { supabase: SupabaseClient<Database>; userId: string },
  path: string,
  write = false,
) {
  const role = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "superadmin" });
  if (role.error) throw new Error("Droits indisponibles");
  if (role.data) return true;
  if (write) throw new Error("Modification réservée aux Superadmins");
  const tasks = await ctx.supabase
    .from("worker_tasks")
    .select("allowed_paths")
    .eq("user_id", ctx.userId)
    .eq("status", "active");
  if (
    tasks.error ||
    !canOpen({ role: "worker", paths: (tasks.data ?? []).flatMap((t) => t.allowed_paths) }, path)
  )
    throw new Error("Accès non autorisé");
  return false;
}
const check = (error: { message: string } | null) => {
  if (error) throw new Error("Opération impossible : " + error.message);
};
export const readSponsors = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const isAdmin = await authorize(context, "/dashboard/templates");
    const [accounts, offers] = await Promise.all([
      context.supabase.from("sponsor_accounts").select("*").order("name"),
      context.supabase.from("sponsor_offers").select("*").order("name"),
    ]);
    check(accounts.error);
    check(offers.error);
    return { accounts: accounts.data ?? [], offers: offers.data ?? [], isAdmin };
  });
export const campaignOffers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await authorize(context, "/dashboard/campaigns");
    const r = await context.supabase
      .from("sponsor_offers")
      .select(
        "id,name,subject,html,tracking_url,currency,payout,account_id,status,creative_import_status,approved_subjects,approved_from_lines,geo,rules",
      )
      .or("status.eq.active,creative_import_status.eq.imported")
      .order("name");
    check(r.error);
    return r.data ?? [];
  });
export const prepareSponsorImages = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ id: z.string().uuid(), fromEmail: z.string().max(254) }).parse(input))
  .handler(async ({ data, context }) => {
    await authorize(context, '/dashboard/campaigns', true);
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const offer = await db.from('sponsor_offers').select('id,name,html').eq('id', data.id).single();
    if (offer.error || !offer.data) throw new Error('Offre introuvable.');
    const { prepareOfferImages } = await import('./creative-images.server');
    const { recipientDomain } = await import('./email-address');
    return prepareOfferImages(db, offer.data, recipientDomain(data.fromEmail) ?? '');
  });
export const saveSponsorAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => accountInput.parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    if (["everflow", "tune", "affise"].includes(data.provider) && !data.id && !data.apiKey.trim())
      throw new Error("Clé API affilié propre à ce sponsor requise");
    if (data.provider === "cake") {
      const { cakeEndpoint } = await import("./sponsor-cake");
      cakeEndpoint(data.campaignApiUrl);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.provider === "tune") {
      const { tuneEndpoint } = await import("./sponsor-drivers");
      tuneEndpoint(data.networkId);
    }
    if (data.provider === "affise") {
      const { affiseEndpoint } = await import("./sponsor-drivers");
      affiseEndpoint(data.campaignApiUrl);
    }
    const row = {
      network_id: data.networkId,
      auto_activate_imports: data.autoActivateImports,
      name: data.name,
      provider: data.provider,
      currency: data.currency,
      status: data.status,
      affiliate_number: data.affiliateNumber,
      campaign_api_url: data.campaignApiUrl,
      reporting_api_url: data.reportingApiUrl,
      login_url: data.loginUrl,
      home_url: data.homeUrl,
      link_template: data.linkTemplate,
      description: data.description,
    };
    // Credentials first on edits: a failed key write must never report success.
    if (data.id && data.apiKey.trim()) {
      const key = await supabaseAdmin
        .from("sponsor_credentials")
        .upsert({ account_id: data.id, api_key: data.apiKey.trim() });
      if (key.error) throw new Error("Clé non enregistrée");
    }
    const r = data.id
      ? await context.supabase
          .from("sponsor_accounts")
          .update(row)
          .eq("id", data.id)
          .select("id")
          .single()
      : await context.supabase
          .from("sponsor_accounts")
          .insert({ ...row, created_by: context.userId })
          .select("id")
          .single();
    check(r.error);
    if (!r.data) throw new Error("Compte non enregistré");
    if (!data.id && data.apiKey.trim()) {
      const key = await supabaseAdmin
        .from("sponsor_credentials")
        .insert({ account_id: r.data.id, api_key: data.apiKey.trim() });
      if (key.error) {
        await supabaseAdmin.from("sponsor_accounts").delete().eq("id", r.data.id);
        throw new Error("Clé non enregistrée");
      }
    }
    return { id: r.data.id };
  });
export const saveSponsorOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => offerInput.parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const account = await context.supabase
      .from("sponsor_accounts")
      .select("provider")
      .eq("id", data.accountId)
      .single();
    check(account.error);
    if (account.data && account.data.provider !== "manual" && data.status === "active") {
      const existing = data.id
        ? await context.supabase
            .from("sponsor_offers")
            .select("cake_campaign_id,network_approved,email_allowed,html,tracking_url")
            .eq("id", data.id)
            .eq("account_id", data.accountId)
            .maybeSingle()
        : null;
      const { offerCanActivate } = await import("./sponsor-drivers");
      if (
        !existing?.data ||
        !offerCanActivate(account.data.provider, {
          ...existing.data,
          html: data.html,
          tracking_url: data.trackingUrl,
        })
      )
        throw new Error(
          "Importez l’offre affiliée autorisée, confirmez le trafic email et ajoutez son créatif et son lien avant activation.",
        );
    }
    const row = {
      account_id: data.accountId,
      ...(data.externalId ? { external_id: data.externalId } : {}),
      name: data.name,
      category: data.category,
      model: data.model,
      payout: data.payout,
      currency: data.currency,
      geo: data.geo,
      status: data.status,
      tracking_url: data.trackingUrl,
      subject: data.subject,
      html: data.html,
      rules: data.rules,
    };
    const r = data.id
      ? await context.supabase.from("sponsor_offers").update(row).eq("id", data.id)
      : await context.supabase.from("sponsor_offers").insert(row);
    check(r.error);
    return { ok: true };
  });
export const importSponsorCreative = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("Fichier requis");
    const id = z.string().uuid().parse(input.get("id"));
    const file = input.get("file");
    if (
      !(file instanceof File) ||
      file.size > 2_000_000 ||
      !file.size ||
      !/\.(zip|html?)$/i.test(file.name)
    )
      throw new Error("Choisissez un kit ZIP ou HTML de moins de 2 Mo");
    return { id, file };
  })
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { decodeCreative } = await import("./cake-reporting");
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    const { storeCreativeBundle } = await import("./cake-api.server");
    const html = /\.zip$/i.test(data.file.name)
      ? await storeCreativeBundle(bytes, data.id)
      : decodeCreative(bytes);
    const result = await context.supabase
      .from("sponsor_offers")
      .update({ html, creative_import_status: "imported" })
      .eq("id", data.id)
      .select("id")
      .single();
    check(result.error);
    return { ok: true };
  });
export const setSponsorOfferStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ id: z.string().uuid(), active: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const offer = await context.supabase
      .from("sponsor_offers")
      .select("*,sponsor_accounts(provider)")
      .eq("id", data.id)
      .single();
    check(offer.error);
    if (!offer.data) throw new Error("Offre introuvable");
    const { offerCanActivate } = await import("./sponsor-drivers");
    if (data.active && !offerCanActivate(offer.data.sponsor_accounts.provider, offer.data))
      throw new Error("Campagne approuvée, autorisation email, créatif et lien requis.");
    check(
      (
        await context.supabase
          .from("sponsor_offers")
          .update({ status: data.active ? "active" : "paused" })
          .eq("id", data.id)
      ).error,
    );
    return { ok: true };
  });
export const syncSponsorOffers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { syncSponsorAccount } = await import("./sponsors.server");
    return syncSponsorAccount(data.id);
  });
export const readFinance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => financeFilters.parse(i))
  .handler(async ({ data, context }) => {
    const isAdmin = await authorize(context, "/dashboard/finance");
    let q = context.supabase
      .from("finance_entries")
      .select("*")
      .gte("occurred_on", data.from)
      .lte("occurred_on", data.to)
      .eq("currency", data.currency)
      .order("occurred_on", { ascending: false })
      .order("id");
    if (data.accountId) q = q.eq("account_id", data.accountId);
    if (data.campaignId) q = q.eq("campaign_id", data.campaignId);
    const entries: Database["public"]["Tables"]["finance_entries"]["Row"][] = [];
    for (let offset = 0; ; offset += 1000) {
      const r = await q.range(offset, offset + 999);
      check(r.error);
      entries.push(...(r.data ?? []));
      if ((r.data ?? []).length < 1000) break;
      if (offset >= 99000) throw new Error("Réduisez la période : plus de 100 000 écritures");
    }
    const [accounts, campaigns, offers] = await Promise.all([
      context.supabase.from("sponsor_accounts").select("id,name,currency"),
      context.supabase.rpc("finance_campaign_metrics", { _from: data.from, _to: data.to }),
      context.supabase.from("sponsor_offers").select("id,name,account_id"),
    ]);
    for (const r of [accounts, campaigns, offers]) check(r.error);
    return {
      entries,
      accounts: accounts.data ?? [],
      campaigns: campaigns.data ?? [],
      offers: offers.data ?? [],
      isAdmin,
    };
  });
export const recordFinanceEntries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => entryBatch.parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance", true);
    const r = await context.supabase
      .from("finance_entries")
      .upsert(
        data.entries.map((e) => ({
          account_id: e.accountId,
          campaign_id: e.campaignId ?? null,
          offer_id: e.offerId ?? null,
          external_id: e.externalId,
          kind: e.kind,
          status: e.status,
          amount_cents: e.amountCents,
          currency: e.currency,
          category: e.category,
          description: e.description,
          occurred_on: e.occurredOn,
          due_on: e.dueOn ?? null,
          source: data.entries.length > 1 ? "import" : "manual",
          created_by: context.userId,
        })),
        { onConflict: "account_id,external_id", ignoreDuplicates: true },
      )
      .select("id");
    check(r.error);
    return { inserted: r.data?.length ?? 0 };
  });
export const updateFinanceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => entryStatus.parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance", true);
    check(
      (
        await context.supabase
          .from("finance_entries")
          .update({ status: data.status })
          .eq("id", data.id)
      ).error,
    );
    return { ok: true };
  });
export const createPostback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { sha256Hex } = await import("./postback");
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const token = "pb_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin
      .from("sponsor_postbacks")
      .upsert(
        { account_id: data.id, token_hash: await sha256Hex(token), hits: 0, last_at: null },
        { onConflict: "account_id" },
      );
    check(r.error);
    return { token };
  });
export const postbackStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await authorize(context, "/dashboard/templates"))) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin
      .from("sponsor_postbacks")
      .select("account_id,hits,last_at,created_at");
    check(r.error);
    return r.data ?? [];
  });

export const readSponsorBuyers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ offerId: z.string().uuid(), page: z.number().int().min(0).max(100000) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [settings, buyers, lists, quality, offer, brand, brands] = await Promise.all([
      db.from("sponsor_purchase_settings").select("*").eq("offer_id", data.offerId).maybeSingle(),
      db.rpc("read_sponsor_buyers", { _offer: data.offerId, _offset: data.page * 50 }),
      db.from("contact_lists").select("id,name").is("quarantined_at", null).order("name"),
      db.rpc("read_sponsor_delivery_quality", { _offer: data.offerId }),
      db.from("sponsor_offers").select("*").eq("id", data.offerId).single(),
      db.rpc("read_sponsor_offer_brand", { _offer: data.offerId }),
      db.rpc("list_sponsor_brands"),
    ]);
    for (const result of [settings, buyers, lists, offer]) check(result.error);
    if (quality.error?.code !== "PGRST202") check(quality.error);
    if (brand.error?.code !== "PGRST202") check(brand.error);
    if (brands.error?.code !== "PGRST202") check(brands.error);
    return {
      settings: settings.data,
      buyers: buyers.data ?? [],
      lists: lists.data ?? [],
      quality: quality.data,
      paused: offer.data?.delivery_paused === true,
      brand: brand.data,
      brands: brands.data ?? [],
      brandAvailable: !brand.error,
    };
  });

export const assignSponsorBrand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ offerId: z.string().uuid(), name: z.string().trim().min(1).max(100) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const result = await db.rpc("set_sponsor_offer_brand", {
      _offer: data.offerId,
      _name: data.name,
    });
    check(result.error);
    if (!result.data) throw new Error("Offre introuvable.");
    return { ok: true };
  });

export const auditSponsorOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const offer = await db.from("sponsor_offers").select("tracking_url").eq("id", data.id).single();
    check(offer.error);
    const { checkSponsorDestination } = await import("./sponsor-destination.server");
    return checkSponsorDestination(offer.data?.tracking_url ?? "");
  });

export const pauseSponsorOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid(), paused: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    check(
      (
        await context.supabase
          .from("sponsor_offers")
          .update({ delivery_paused: data.paused })
          .eq("id", data.id)
      ).error,
    );
    return { ok: true };
  });

export const saveSponsorPurchaseSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        offerId: z.string().uuid(),
        eventKey: z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_.:-]{1,100}$/),
        enabled: z.boolean(),
        reviewUrl: z.string().trim().max(2048),
        consentListId: z.string().uuid().nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const reviewUrl = data.reviewUrl ? purchaseReviewUrl(data.reviewUrl) : null;
    if (data.reviewUrl && !reviewUrl)
      throw new Error("Utilisez une adresse HTTPS pour la page d’avis.");
    if (data.enabled && !data.consentListId)
      throw new Error("Sélectionnez la liste des abonnés qui donnent leur accord.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (data.consentListId) {
      const list = await db
        .from("contact_lists")
        .select("id")
        .eq("id", data.consentListId)
        .is("quarantined_at", null)
        .maybeSingle();
      check(list.error);
      if (!list.data) throw new Error("Cette liste est indisponible.");
    }
    check(
      (
        await db.from("sponsor_purchase_settings").upsert({
          offer_id: data.offerId,
          event_key: data.eventKey,
          thank_you_enabled: data.enabled,
          review_url: reviewUrl,
          consent_list_id: data.consentListId,
        })
      ).error,
    );
    return { ok: true };
  });

export const readSponsorLinkMonitoring = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const result = await db
      .from("sponsor_link_monitor")
      .select(
        "campaign_id,checked_at,alert_since,result,campaigns!inner(name,sponsor_offers(name))",
      )
      .gt("active_until", new Date().toISOString())
      .order("alert_since", { ascending: false, nullsFirst: false })
      .order("checked_at", { ascending: false, nullsFirst: false })
      .limit(50);
    if (result.error && !["PGRST205", "42P01"].includes(result.error.code)) check(result.error);
    return {
      configured: !!process.env["SPONSOR_AUDIT_HOSTS"]?.trim(),
      available: !result.error,
      campaigns: (result.data ?? []).map((row) => ({
        id: row.campaign_id,
        name: row.campaigns.name,
        offer: row.campaigns.sponsor_offers?.name,
        checkedAt: row.checked_at,
        alertSince: row.alert_since,
        check: linkCheckSchema.safeParse(row.result).data,
      })),
    };
  });

export const syncSponsorRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid(), from: day, to: day }).parse(input))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance", true);
    verifyReportPeriod(data);
    const a = await context.supabase
      .from("sponsor_accounts")
      .select("provider")
      .eq("id", data.id)
      .single();
    check(a.error);
    if (a.data?.provider === "tune") {
      const { syncTuneRevenue } = await import("./sponsor-network.server");
      try {
        return await syncTuneRevenue(data.id, data.from, data.to);
      } catch {
        throw new Error(
          "Revenus TUNE indisponibles : vérifiez les droits reporting et le format du réseau.",
        );
      }
    }
    if (a.data?.provider !== "cake")
      throw new Error(
        "Ce pilote dispose du journal financier et des postbacks ; son import quotidien de revenus n’est pas encore validé.",
      );
    const { syncCakeRevenue } = await import("./cake-api.server");
    try {
      return await syncCakeRevenue(data.id, data.from, data.to);
    } catch {
      throw new Error(
        "Synchronisation des revenus interrompue. Vérifiez la connexion et les droits reporting.",
      );
    }
  });
export const readSponsorRevenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ from: day, to: day }).parse(input))
  .handler(async ({ data, context }) => {
    const isAdmin = await authorize(context, "/dashboard/finance");
    verifyReportPeriod(data);
    const [accounts, offers, payments] = await Promise.all([
      context.supabase.from("sponsor_accounts").select("id,name,currency,provider,synced_at"),
      context.supabase
        .from("sponsor_offers")
        .select(
          "id,account_id,external_id,name,status,cake_campaign_id,network_approved,creative_import_status,email_allowed",
        ),
      context.supabase
        .from("finance_entries")
        .select("account_id,offer_id,amount_cents,currency,occurred_on,external_id")
        .eq("kind", "revenue")
        .eq("status", "paid")
        .gte("occurred_on", data.from)
        .lte("occurred_on", data.to)
        .limit(1000),
    ]);
    for (const r of [accounts, offers, payments]) check(r.error);
    if (payments.data?.length === 1000) throw new Error("Réduisez la période des paiements.");
    const rows: Database["public"]["Tables"]["sponsor_daily_stats"]["Row"][] = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const r = await context.supabase
        .from("sponsor_daily_stats")
        .select("*")
        .gte("report_date", data.from)
        .lte("report_date", data.to)
        .order("report_date")
        .order("account_id")
        .order("cake_offer_id")
        .range(offset, offset + 999);
      check(r.error);
      rows.push(...(r.data ?? []));
      if ((r.data ?? []).length < 1000) break;
      if (offset === 9000) throw new Error("Réduisez la période du rapport.");
    }
    return {
      rows,
      accounts: accounts.data ?? [],
      offers: offers.data ?? [],
      payments: payments.data ?? [],
      isAdmin,
    };
  });
const reportPeriod = z.object({ campaignId: z.string().uuid(), from: day, to: day });
function verifyReportPeriod({ from, to }: { from: string; to: string }) {
  const interval = Date.parse(to) - Date.parse(from);
  if (interval < 0 || interval > 30 * 86_400_000)
    throw new Error("Choisis une période de 1 à 31 jours.");
}

export const sponsorConversionCampaigns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ offerId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const result = await db
      .from("campaigns")
      .select("id,name,created_at")
      .eq("sponsor_offer_id", data.offerId)
      .not("list_id", "is", null)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(250);
    check(result.error);
    return result.data ?? [];
  });

export const importSponsorConversionReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    reportPeriod
      .extend({
        transactionIds: z
          .array(
            z
              .string()
              .trim()
              .min(1)
              .max(120)
              .regex(/^[^{}#\x00-\x1f\x7f]+$/),
          )
          .max(5000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance", true);
    verifyReportPeriod(data);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const campaign = await db
      .from("campaigns")
      .select("id")
      .eq("id", data.campaignId)
      .not("sponsor_offer_id", "is", null)
      .not("list_id", "is", null)
      .maybeSingle();
    check(campaign.error);
    if (!campaign.data) throw new Error("Campagne sponsor introuvable.");
    const transactionIds = [...new Set(data.transactionIds)];
    const result = await db.from("sponsor_conversion_reports").upsert(
      {
        campaign_id: data.campaignId,
        date_from: data.from,
        date_to: data.to,
        transaction_ids: transactionIds,
        imported_by: context.userId,
        imported_at: new Date().toISOString(),
      },
      { onConflict: "campaign_id,date_from,date_to" },
    );
    if (result.error && ["PGRST205", "42P01"].includes(result.error.code))
      throw new Error("Appliquez la migration 0069 pour importer le rapport.");
    check(result.error);
    return transactionIds.length;
  });

export const readSponsorConversionReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    reportPeriod.extend({ page: z.number().int().min(0).max(100000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance");
    verifyReportPeriod(data);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const result = await db.rpc("read_sponsor_conversion_reconciliation", {
      _campaign: data.campaignId,
      _from: data.from,
      _to: data.to,
      _offset: data.page * 50,
    });
    if (result.error?.code === "PGRST202") return { available: false, report: null };
    check(result.error);
    return {
      available: true,
      report: result.data === null ? null : reconciliationSchema.parse(result.data),
    };
  });

export const exportSponsorDiscrepancies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reportPeriod.parse(input))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/finance");
    verifyReportPeriod(data);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    async function read(offset: number) {
      const result = await db.rpc("read_sponsor_conversion_reconciliation", {
        _campaign: data.campaignId,
        _from: data.from,
        _to: data.to,
        _offset: offset,
      });
      check(result.error);
      if (!result.data) throw new Error("Rapport sponsor introuvable.");
      return reconciliationSchema.parse(result.data);
    }
    const report = await read(0);
    const total = report.reported - report.counts.matched + report.counts.local_only;
    if (total > 5000) throw new Error("Réduis la période pour exporter au maximum 5 000 écarts.");
    const issues = [...report.issues];
    for (let offset = 50; offset < total; offset += 250) {
      const offsets = Array.from(
        { length: Math.min(5, Math.ceil((total - offset) / 50)) },
        (_, index) => offset + index * 50,
      );
      const pages = await Promise.all(offsets.map(read));
      for (const page of pages) {
        if (
          page.importedAt !== report.importedAt ||
          Object.entries(report.counts).some(
            ([reason, count]) => page.counts[reason as keyof typeof report.counts] !== count,
          )
        ) {
          throw new Error(
            "Les écarts ont changé pendant l’export. Actualise le rapport et réessaie.",
          );
        }
        issues.push(...page.issues);
      }
    }
    if (
      issues.length !== total ||
      new Set(issues.map((issue) => issue.transaction_id)).size !== total
    ) {
      throw new Error("Les écarts ont changé pendant l’export. Réessaie.");
    }
    const campaign = await db
      .from("campaigns")
      .select("name,sponsor_offers(name,sponsor_accounts(name))")
      .eq("id", data.campaignId)
      .single();
    check(campaign.error);
    return {
      ...data,
      campaignName: campaign.data?.name,
      offerName: campaign.data?.sponsor_offers?.name,
      accountName: campaign.data?.sponsor_offers?.sponsor_accounts?.name,
      exportedAt: new Date().toISOString(),
      importedAt: report.importedAt,
      counts: report.counts,
      issues,
    };
  });

export const readSponsorPostbackDiagnostics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ accountId: z.string().uuid(), transactionId: z.string().trim().max(120) })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    let rejectionQuery = db
      .from("sponsor_postback_rejections")
      .select("reason,attempts,last_seen")
      .eq("account_id", data.accountId)
      .gte("last_seen", since)
      .order("last_seen", { ascending: false })
      .limit(100);
    if (data.transactionId) {
      const { postbackReferenceFingerprint } = await import("./postback");
      rejectionQuery = rejectionQuery.eq(
        "reference_hash",
        await postbackReferenceFingerprint(data.accountId, data.transactionId),
      );
    }
    const [rejections, diagnostic] = await Promise.all([
      rejectionQuery,
      db
        .from("sponsor_postback_diagnostics")
        .select("expected_event,expires_at,checked_at,succeeded,detail")
        .eq("account_id", data.accountId)
        .maybeSingle(),
    ]);
    for (const result of [rejections, diagnostic]) {
      if (result.error && ["PGRST205", "42P01"].includes(result.error.code)) return null;
      check(result.error);
    }
    return { rejections: rejections.data ?? [], diagnostic: diagnostic.data };
  });

export const createSponsorPostbackDiagnostic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        accountId: z.string().uuid(),
        event: z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_.:-]{1,100}$/),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { sha256Hex } = await import("./postback");
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const token = "pt_" + secret;
    const result = await db.from("sponsor_postback_diagnostics").upsert(
      {
        account_id: data.accountId,
        token_hash: await sha256Hex(token),
        expected_event: data.event,
        expires_at: new Date(Date.now() + 20 * 60_000).toISOString(),
        checked_at: null,
        succeeded: null,
        detail: null,
      },
      { onConflict: "account_id" },
    );
    check(result.error);
    return { token, clickId: secret.slice(0, 36), event: data.event };
  });

export const readSponsorWidgets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ offerId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [result, cohorts, reviews] = await Promise.all([
      db.rpc("read_sponsor_offer_widgets", { _offer: data.offerId }),
      db.rpc("read_offer_contact_cohorts", { _offer: data.offerId }),
      db.rpc("read_sponsor_purchase_reviews", { _offer: data.offerId }).maybeSingle(),
    ]);
    if (result.error?.code === "PGRST202") return null;
    check(result.error);
    if (cohorts.error?.code !== "PGRST202") check(cohorts.error);
    if (reviews.error?.code !== "PGRST202") check(reviews.error);
    return {
      ...sponsorWidgetSchema.parse(result.data),
      cohorts: cohorts.data,
      reviews: reviews.data,
    };
  });

export const saveSponsorDailyTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        offerId: z.string().uuid(),
        limit: z.number().int().min(1).max(10_000_000).nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const result =
      data.limit === null
        ? await db.from("sponsor_offer_daily_targets").delete().eq("offer_id", data.offerId)
        : await db
            .from("sponsor_offer_daily_targets")
            .upsert(
              { offer_id: data.offerId, daily_limit: data.limit },
              { onConflict: "offer_id" },
            );
    check(result.error);
    return { ok: true };
  });

export const confirmSponsorEmailPermission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ id: z.string().uuid(), allowed: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await authorize(context, "/dashboard/templates", true);
    const o = await context.supabase
      .from("sponsor_offers")
      .select("id,status")
      .eq("id", data.id)
      .single();
    check(o.error);
    const r = await context.supabase
      .from("sponsor_offers")
      .update({ email_allowed: data.allowed, ...(!data.allowed ? { status: "paused" } : {}) })
      .eq("id", data.id);
    check(r.error);
    return { ok: true };
  });
export const readSponsorCampaignLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await authorize(context, "/dashboard/finance");
    const r = await context.supabase
      .from("campaigns")
      .select(
        "id,name,status,list_id,vmta_pool_id,sponsor_offer_id,sponsor_offers(id,name,external_id,account_id,tracking_url,sponsor_accounts(provider))",
      )
      .not("sponsor_offer_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(200);
    check(r.error);
    return (r.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      listId: c.list_id,
      interfaceId: c.vmta_pool_id,
      offer: c.sponsor_offers,
    }));
  });

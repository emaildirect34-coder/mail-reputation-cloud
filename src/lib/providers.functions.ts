import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const PROVIDERS = [
  { id: "fotbo", name: "Fotbo", kind: "servers" },
  { id: "linode", name: "Linode (Akamai)", kind: "servers" },
  { id: "vultr", name: "Vultr", kind: "servers" },
  { id: "hetzner", name: "Hetzner Cloud", kind: "servers" },
  { id: "digitalocean", name: "DigitalOcean", kind: "servers" },
  { id: "cloudflare", name: "Cloudflare", kind: "dns" },
  { id: "google_postmaster", name: "Google Postmaster Tools", kind: "reputation" },
] as const;
const IDS = PROVIDERS.map((p) => p.id) as string[];

async function admin(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "superadmin" });
  if (!data) throw new Error("Accès réservé au Superadmin");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
async function loadAccount(db: any, id: string) {
  const { data, error } = await db.from("provider_accounts").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Compte introuvable");
  return data;
}
const idInput = (i: { id: string }) => ({ id: String(i.id) });

export const listAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context);
    const { data, error } = await db.from("provider_accounts").select("id, provider, label, auth_type, email, status, info, created_at, checked_at").order("created_at");
    if (error) throw new Error("Impossible de charger les comptes fournisseurs.");
    return (data ?? []).map((a: any) => ({ ...a, info: (a.info ?? {}) as Record<string, string | number | null> }));
  });

export const addAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { provider: string; label: string; authType: string; secret: string; email?: string }) => {
    if (!IDS.includes(i.provider)) throw new Error("Fournisseur inconnu");
    const label = String(i.label).trim().slice(0, 80);
    const secret = String(i.secret).trim();
    if (!label || secret.length < 8) throw new Error("Nom et clé API obligatoires");
    const authType = i.provider === "cloudflare" && i.authType === "global" ? "global" : "token";
    const email = i.email ? String(i.email).trim() : null;
    if (authType === "global" && !email) throw new Error("Email du compte Cloudflare requis pour la clé globale");
    return { provider: i.provider, label, authType, secret, email };
  })
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const { verifyAccount } = await import("./providers.server");
    const info = await verifyAccount({ provider: data.provider, auth_type: data.authType, secret: data.secret, email: data.email });
    const created = await db.from("provider_accounts").insert({
      provider: data.provider, label: data.label, auth_type: data.authType, secret: data.secret, email: data.email,
      status: data.provider === "google_postmaster" ? "pending" : "ok", info: info as any, created_by: context.userId, checked_at: new Date().toISOString(),
    }).select('id').single();
    if (created.error || !created.data) throw new Error(created.error?.message ?? 'Impossible de créer ce compte.');
    const { recordAuditEvent } = await import('./audit-log.server');
    await recordAuditEvent(db, { actorId: context.userId, action: 'provider_account.created', entityType: 'provider_account', entityId: created.data.id, summary: { provider: data.provider } });
    return { ok: true };
  });

export const recheckAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(idInput)
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const acc = await loadAccount(db, data.id);
    const { verifyAccount } = await import("./providers.server");
    let status = "ok", info: any = {};
    try { info = await verifyAccount(acc); } catch (e) { status = "error"; info = { error: (e as Error).message }; }
    await db.from("provider_accounts").update({ status, info, checked_at: new Date().toISOString() }).eq("id", data.id);
    const { recordAuditEvent } = await import('./audit-log.server');
    await recordAuditEvent(db, { actorId: context.userId, action: 'provider_account.checked', entityType: 'provider_account', entityId: data.id, summary: { status } });
    return { status };
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(idInput)
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    await db.from("provider_accounts").delete().eq("id", data.id);
    const { recordAuditEvent } = await import('./audit-log.server');
    await recordAuditEvent(db, { actorId: context.userId, action: 'provider_account.deleted', entityType: 'provider_account', entityId: data.id });
    return { ok: true };
  });

export const getCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(idInput)
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const { catalog } = await import("./providers.server");
    return catalog(await loadAccount(db, data.id));
  });

export const deployServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { accountId: string; plan: string; region: string; label: string; monthly: number }) => {
    const label = String(i.label).trim();
    if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(label)) throw new Error("Nom invalide (minuscules, chiffres, tirets)");
    return { accountId: String(i.accountId), plan: String(i.plan), region: String(i.region), label, monthly: Number(i.monthly) || 0 };
  })
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const acc = await loadAccount(db, data.accountId);
    const { deploy, agentCloudInit, catalog } = await import("./providers.server");
    if(acc.provider==='fotbo')throw new Error('Achat Fotbo non activé : prix et création à vérifier avec votre compte.');
    const live=await catalog(acc); const plan=live.plans.find(p=>p.id===data.plan);
    if(!plan||plan.purchasable===false||!Number.isFinite(plan.monthly)||plan.monthly<=0||!live.regions.some(r=>r.id===data.region)||(plan.regions&&!plan.regions.includes(data.region)))throw new Error('Offre ou région non disponible.');
    if(Math.abs(plan.monthly-data.monthly)>0.001)throw new Error('Le tarif a changé. Actualisez le catalogue et confirmez à nouveau.');
    const { newToken, sha256 } = await import("./kumo.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    const ins = await db.from("managed_servers").insert({
      account_id: acc.id, provider: acc.provider, external_id: `pending-${crypto.randomUUID()}`, label: data.label, region: data.region,
      plan: data.plan, monthly_price: data.monthly, status: "provisioning", created_by: context.userId,
    }).select("id").single();
    if (ins.error) throw new Error(ins.error.message);
    const token = newToken();
    const ag = await db.from("server_agents").upsert({ server_id: ins.data.id, token_hash: await sha256(token), status: "awaiting", last_error: null }, { onConflict: "server_id" });
    if (ag.error) { await db.from("managed_servers").delete().eq("id", ins.data.id); throw new Error(ag.error.message); }
    try {
      const r = await deploy(acc, { ...data, userData: agentCloudInit(origin, token) });
      await db.from("managed_servers").update({ external_id: r.id, ipv4: r.ipv4 }).eq("id", ins.data.id);
      return r;
    } catch (e) {
      await db.from("managed_servers").delete().eq("id", ins.data.id);
      throw e;
    }
  });

export const listManagedServers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context);
    const { data } = await db.from("managed_servers").select("*").order("created_at", { ascending: false });
    return data ?? [];
  });

export const listZones = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(idInput)
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const { cfZones } = await import("./providers.server");
    return cfZones(await loadAccount(db, data.id));
  });

export const deployMailDns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { accountId: string; zoneId: string; domain: string; ip: string }) => {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(String(i.ip))) throw new Error("Adresse IP invalide");
    return { accountId: String(i.accountId), zoneId: String(i.zoneId), domain: String(i.domain), ip: String(i.ip) };
  })
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const { cfMailDns } = await import("./providers.server");
    return cfMailDns(await loadAccount(db, data.accountId), data.zoneId, data.domain, data.ip);
  });

export const declareServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { label: string; ipv4: string; provider: string }) => {
    const label = String(i.label ?? "").trim().slice(0, 80);
    const ipv4 = String(i.ipv4 ?? "").trim();
    const provider = String(i.provider ?? "").trim().toLowerCase().slice(0, 40) || "autre";
    if (!label) throw new Error("Nom requis");
    if (!/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(ipv4)) throw new Error("Adresse IPv4 invalide");
    return { label, ipv4, provider };
  })
  .handler(async ({ data, context }) => {
    const db = await admin(context);
    const { data: dup } = await db.from("managed_servers").select("id").eq("ipv4", data.ipv4).maybeSingle();
    if (dup) throw new Error("Un serveur avec cette IP existe déjà");
    const { data: row, error } = await db.from("managed_servers").insert({
      label: data.label, ipv4: data.ipv4, provider: data.provider, external_id: `manual-${data.ipv4}`,
      status: "running", created_by: context.userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await db.from("server_ips").insert({ server_id: row.id, address: data.ipv4, family: 4, active: true, synced_at: new Date().toISOString() });
    return { id: row.id as string };
  });

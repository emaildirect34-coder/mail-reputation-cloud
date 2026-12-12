import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw, Download, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, Stat, Pill } from "@/components/dash/kit";
import {
  readSponsors,
  saveSponsorOffer,
  syncSponsorOffers,
  createPostback,
  postbackStats,
  syncSponsorRevenue,
  setSponsorOfferStatus,
  importSponsorCreative,
} from "@/lib/finance.functions";
import { cakeOfferReady } from "@/lib/cake-reporting";
import { sponsorCatalogOffers } from "@/lib/sponsor-catalog";
import { offerInput } from "@/lib/finance.schemas";
import { SponsorAccountEditor } from "@/components/dash/sponsor-account-editor";
import type { Database } from "@/integrations/supabase/types";
import { SponsorImport } from "@/components/dash/sponsor-import";
import { SponsorBuyers } from "@/components/dash/sponsor-buyers";
import { SponsorLinkMonitoring } from "@/components/dash/sponsor-oversight";
import { SponsorPostbackDiagnostics } from "@/components/dash/sponsor-postback-diagnostics";
export const Route = createFileRoute("/dashboard/templates")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { q?: string; status?: string; offer?: string; account?: string; page?: number } => ({
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["status"] === "string" ? { status: s["status"] } : {}),
    ...(typeof s["offer"] === "string" ? { offer: s["offer"] } : {}),
    ...(typeof s["account"] === "string" ? { account: s["account"] } : {}),
    ...(typeof s["page"] === "number" ? { page: s["page"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Offres sponsors & comptes — Email Direct" },
      {
        name: "description",
        content: "Comptes sponsors, offres réelles, rémunération et créations autorisées.",
      },
      { property: "og:title", content: "Offres Sponsors — Email Direct" },
      {
        property: "og:description",
        content: "Catalogue des offres partenaires et synchronisation API.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Offers,
});
const cls = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";
function Offers() {
  const filters = Route.useSearch(),
    navigate = Route.useNavigate(),
    search = filters.q ?? "",
    selected = filters.offer ?? "",
    filter = filters.status ?? "all",
    page = Math.max(0, Math.floor(filters.page ?? 0));
  const change = (key: "q" | "status" | "offer" | "account" | "page", value: string | number) =>
    void navigate({
      search: (prev) => {
        const next = { ...prev };
        if (key === "page") next.page = Number(value);
        else if (value) next[key] = String(value);
        else delete next[key];
        if (key === "q" || key === "status" || key === "account") delete next.page;
        if (key === "account") delete next.offer;
        return next;
      },
    });
  const read = useServerFn(readSponsors),
    save = useServerFn(saveSponsorOffer),
    sync = useServerFn(syncSponsorOffers),
    qc = useQueryClient();
  const q = useQuery({ queryKey: ["sponsors"], queryFn: () => read() });
  const importKit = useServerFn(importSponsorCreative);
  const importMutation = useMutation({
    mutationFn: importKit,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["sponsors"] }),
        qc.invalidateQueries({ queryKey: ["campaign-offers"] }),
      ]);
      toast.success("Créatif importé");
    },
    onError: (e) => toast.error(e.message),
  });
  const revenueSync = useServerFn(syncSponsorRevenue),
    setStatus = useServerFn(setSponsorOfferStatus);
  const revenueMutation = useMutation({
    mutationFn: revenueSync,
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["sponsor-revenue"] });
      toast.success(`${r.offers} offres · ${r.days} journées de revenus importées`);
    },
    onError: (e) => toast.error(e.message),
  });
  const statusMutation = useMutation({
    mutationFn: setStatus,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["sponsors"] }),
        qc.invalidateQueries({ queryKey: ["campaign-offers"] }),
      ]);
      toast.success("État enregistré");
    },
    onError: (e) => toast.error(e.message),
  });
  const syncMutation = useMutation({
    mutationFn: sync,
    onSuccess: async (r) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["sponsors"] }),
        qc.invalidateQueries({ queryKey: ["campaign-offers"] }),
      ]);
      toast.success(
        `${r.imported} offres importées · ${"ready" in r ? r.ready : 0} kits prêts · ${r.skipped} ignorées`,
      );
    },
    onError: (e) => toast.error(e.message),
  });
  const mkPb = useServerFn(createPostback),
    pbRead = useServerFn(postbackStats);
  const pbq = useQuery({ queryKey: ["postbacks"], queryFn: () => pbRead() });
  const [pbUrl, setPbUrl] = useState<{ name: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingAccount, setEditingAccount] = useState<
    Database["public"]["Tables"]["sponsor_accounts"]["Row"] | null
  >(null);
  const [showAccountEditor, setShowAccountEditor] = useState(false);
  const [offer, setOffer] = useState({
    id: "",
    accountId: "",
    name: "",
    category: "",
    model: "CPL",
    payout: "0",
    currency: "EUR",
    geo: "",
    status: "active",
    trackingUrl: "",
    subject: "",
    html: "",
    rules: "",
  });
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["sponsors"] });
      toast.success("Enregistré");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  };
  const accounts = q.data?.accounts ?? [],
    offers = q.data?.offers ?? [];
  const account =
    accounts.find((a) => a.id === filters.account) ??
    accounts.find((a) => a.id === offers.find((o) => o.id === selected)?.account_id) ??
    accounts[0];
  const scopedOffers = sponsorCatalogOffers(offers, account?.id);
  const cur = scopedOffers.find((o) => o.id === selected);
  const driverLabel = (provider: string) =>
    provider === "cake" ? "Cake" : provider === "everflow" ? "Everflow" : "Import manuel";
  const list = scopedOffers.filter(
    (o) =>
      `${o.name} ${o.external_id ?? ""} ${o.category} ${o.geo.join(" ")} ${accounts.find((a) => a.id === o.account_id)?.name}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "all" ||
        (filter === "ready" && cakeOfferReady(o)) ||
        (filter === "email" && o.email_allowed) ||
        o.status === filter),
  );
  function edit() {
    if (!cur) return;
    setOffer({
      id: cur.id,
      accountId: cur.account_id,
      name: cur.name,
      category: cur.category,
      model: cur.model,
      payout: String(cur.payout),
      currency: cur.currency,
      geo: cur.geo.join(","),
      status: cur.status,
      trackingUrl: cur.tracking_url,
      subject: cur.subject,
      html: cur.html,
      rules: cur.rules,
    });
  }
  return (
    <div className="sponsor-catalog min-w-0 space-y-3 text-foreground">
      <PageHeader
        title="Offres Sponsors"
        desc="Choisissez un sponsor pour consulter ses offres, créatifs et rémunérations."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Pill>
              {account ? `Pilote : ${driverLabel(account.provider)}` : "Aucun pilote sélectionné"}
            </Pill>
            <Button variant="outline" asChild>
              <Link to="/dashboard/finance/sponsors">Suivi revenus sponsors</Link>
            </Button>
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Comptes sponsors" value={String(accounts.length)} />
        <Stat label="Offres du sponsor" value={String(scopedOffers.length)} />
        <Stat
          label="Actives"
          value={String(scopedOffers.filter((o) => o.status === "active").length)}
        />
        <Stat label="Kits prêts" value={String(scopedOffers.filter(cakeOfferReady).length)} />
      </div>
      {q.error && (
        <p role="alert" className="text-destructive">
          {q.error.message}
        </p>
      )}
      <Panel title="Sponsor & filtres">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold">
            Sponsor
            <select
              aria-label="Choisir un sponsor"
              className={cls}
              value={account?.id ?? ""}
              onChange={(e) => change("account", e.target.value)}
            >
              {!accounts.length && <option value="">Aucun sponsor enregistré</option>}
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {driverLabel(a.provider)}
                </option>
              ))}
            </select>
          </label>
          {q.data?.isAdmin && (
            <Button
              variant="outline"
              onClick={() => {
                setEditingAccount(null);
                setShowAccountEditor(true);
              }}
            >
              <Plus className="size-4" />
              Ajouter un sponsor
            </Button>
          )}
        </div>
        <details className="mt-3 text-sm text-muted-foreground">
          <summary className="cursor-pointer">
            Pourquoi certaines offres sont-elles en pause ?
          </summary>
          <p className="mt-2">
            L’import du catalogue ne vaut pas autorisation d’envoi. Une offre Cake nécessite une
            campagne approuvée, l’autorisation email, un lien affilié et un créatif. La
            synchronisation conserve votre choix d’activation.
          </p>
        </details>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            ["all", "Toutes"],
            ["ready", "Kits prêts"],
            ["email", "Email autorisé"],
            ["active", "Actives"],
            ["paused", "En pause"],
          ].map(([value, label]) => (
            <Button
              key={value}
              variant={filter === value ? "default" : "outline"}
              size="sm"
              onClick={() => change("status", value ?? "all")}
            >
              {label}
            </Button>
          ))}
        </div>
      </Panel>
      {cur && (
        <Panel title={`Détails — ${cur.name}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            <p>
              {accounts.find((a) => a.id === cur.account_id)?.name} · {cur.model} · #
              {cur.external_id}
            </p>
            <p>
              {cur.payout} {cur.model === "RevShare" ? "%" : cur.currency} ·{" "}
              {cur.geo.join(" · ") || "GEO non renseignés"}
            </p>
            <div className="flex flex-wrap gap-2">
              <Pill tone={cur.status === "active" ? "ok" : "warn"}>
                {cur.status === "active" ? "Active" : "En pause"}
              </Pill>
              <Pill tone={cakeOfferReady(cur) ? "ok" : "warn"}>
                {cakeOfferReady(cur) ? "Kit prêt" : "Kit à compléter"}
              </Pill>
            </div>
          </div>
          <p className="mt-3 text-sm">
            Campagne Cake : {cur.cake_campaign_id ?? "Non approuvée / non synchronisée"} · Email :{" "}
            {cur.email_allowed ? "autorisé par Cake" : "à vérifier"} · Créatif :{" "}
            {cur.creative_import_status === "imported"
              ? "HTML importé"
              : cur.creative_import_status.endsWith("failed")
                ? "Téléchargement à réessayer"
                : "non disponible"}
          </p>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-semibold">
              Conditions & restrictions
            </summary>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
              {cur.rules.replace(/<[^>]*>/g, " ") || "Règles non renseignées"}
            </p>
          </details>
          {cur.html ? (
            <iframe
              title="Créatif sponsor"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline';">${cur.html.replaceAll("https://mail-reputation-cloud.lovable.app/api/public/creative/", "/api/public/creative/")}`}
              className="mt-4 h-96 w-full rounded-xl border border-border bg-background"
            />
          ) : (
            <p className="mt-4 rounded-lg border border-border p-4 text-sm text-muted-foreground">
              Aucun design importé. Synchronisez le sponsor : Cake fournit les créatifs seulement
              pour vos campagnes affiliées approuvées.
            </p>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold">
              Sujets autorisés
              <select
                aria-label="Sujets Cake autorisés"
                className={cls}
                onChange={(e) => {
                  void navigator.clipboard.writeText(e.target.value);
                  toast.success("Sujet copié");
                }}
              >
                <option value="">
                  {cur.approved_subjects.length} sujets · choisir pour copier
                </option>
                {cur.approved_subjects.map((text, i) => (
                  <option key={i}>{text}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold">
              Noms d’expéditeur autorisés
              <select
                aria-label="Expéditeurs Cake autorisés"
                className={cls}
                onChange={(e) => {
                  void navigator.clipboard.writeText(e.target.value);
                  toast.success("Nom copié");
                }}
              >
                <option value="">
                  {cur.approved_from_lines.length} noms · choisir pour copier
                </option>
                {cur.approved_from_lines.map((text, i) => (
                  <option key={i}>{text}</option>
                ))}
              </select>
            </label>
          </div>
          {q.data?.isAdmin && (
            <label className="mt-4 block rounded-lg border border-border p-3 text-xs font-semibold">
              Importer un kit créatif (ZIP / HTML)
              <Input
                aria-label="Kit créatif sponsor"
                type="file"
                accept=".zip,.html,.htm"
                disabled={importMutation.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (!confirm("Remplacer le créatif de cette offre par ce fichier ?")) return;
                  const data = new FormData();
                  data.set("id", cur.id);
                  data.set("file", file);
                  importMutation.mutate({ data });
                  e.target.value = "";
                }}
              />
              <p className="mt-2 font-normal text-muted-foreground">
                Pour un kit Drive, téléchargez le ZIP/HTML du sponsor puis importez-le ici. L’accès
                automatique à un Drive privé n’est pas connecté.
              </p>
            </label>
          )}
          <label className="mt-3 block text-xs font-semibold">
            Lien affilié & macros
            <Input aria-label="Lien Cake généré" readOnly value={cur.tracking_url} />
          </label>
          <p className="mt-2 text-xs text-muted-foreground">
            [offer], [campaign], [list], [email], [interface], [sponsor] sont remplacés lors du clic
            vérifié. [email] transmet l’adresse au sponsor : utilisez-la uniquement si votre
            consentement et vos règles de confidentialité le permettent.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {q.data?.isAdmin && (
              <>
                <Button variant="outline" onClick={edit}>
                  Modifier l’offre
                </Button>
                <Button
                  disabled={
                    statusMutation.isPending || (cur.status !== "active" && !cakeOfferReady(cur))
                  }
                  onClick={() => {
                    if (
                      cur.status !== "active" &&
                      !confirm(
                        "Les conditions, pays, suppressions et autorisations de cette offre ont-ils été vérifiés ?",
                      )
                    )
                      return;
                    statusMutation.mutate({
                      data: { id: cur.id, active: cur.status !== "active" },
                    });
                  }}
                >
                  {cur.status === "active" ? "Mettre en pause" : "Activer l’offre prête"}
                </Button>
              </>
            )}
            <Button disabled={cur.status !== "active"} asChild={cur.status === "active"}>
              {cur.status === "active" ? (
                <Link to="/dashboard/campaigns/new" search={{ offer: cur.id }}>
                  <Send className="size-4" />
                  Charger dans le Studio
                </Link>
              ) : (
                <span>Activer avant de créer la campagne</span>
              )}
            </Button>
            <Button variant="outline" asChild>
              <Link
                to="/dashboard/finance/sponsors"
                search={{
                  account: cur.account_id,
                  ...(cur.external_id ? { offer: cur.external_id.split(":")[0] } : {}),
                }}
              >
                Voir ses revenus
              </Link>
            </Button>
          </div>
        </Panel>
      )}
      <Panel title="Catalogue">
        <Input
          aria-label="Rechercher une offre"
          placeholder="Nom, identifiant, catégorie ou pays de l’offre"
          value={search}
          onChange={(e) => change("q", e.target.value)}
          className="mb-3"
        />
        {q.isPending ? (
          <p>Chargement…</p>
        ) : !list.length ? (
          <p className="text-sm text-muted-foreground">Aucune offre enregistrée.</p>
        ) : (
          <div className="sponsor-offer-table rounded-xl border border-border/60">
            <table
              className="w-full table-fixed text-sm"
              aria-label="Catalogue des offres du sponsor"
            >
              <colgroup>
                <col className="w-[49%]" />
                <col className="w-[17%]" />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead>
                <tr className="bg-primary/5 text-left text-xs text-muted-foreground">
                  {["Offre", "Rémunération", "GEO", "État", "Actions"].map((name) => (
                    <th key={name} className="px-3 py-3 font-semibold">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.slice(page * 50, page * 50 + 50).map((o) => (
                  <tr key={o.id} className="border-t border-border/50 hover:bg-primary/5">
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words font-medium">{o.name}</span>
                        <Pill>{o.model}</Pill>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {o.payout} {o.model === "RevShare" ? "%" : o.currency}
                    </td>
                    <td className="break-words px-3 py-3">{o.geo.join(", ") || "—"}</td>
                    <td className="px-3 py-3">
                      <Pill tone={o.status === "active" ? "ok" : "warn"}>
                        {o.status === "active" ? "Active" : "En pause"}
                      </Pill>
                    </td>
                    <td className="px-3 py-3">
                      <Button size="sm" variant="outline" onClick={() => change("offer", o.id)}>
                        Détails
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {list.length} offres · page {page + 1}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!page}
              onClick={() => change("page", page - 1)}
            >
              Précédent
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={(page + 1) * 50 >= list.length}
              onClick={() => change("page", page + 1)}
            >
              Suivant
            </Button>
          </div>
        </div>
      </Panel>
      {pbUrl && (
        <Panel title={`URL de postback — ${pbUrl.name}`}>
          <p className="mb-2 text-sm text-muted-foreground">
            Collez cette URL dans votre réseau d’affiliation (Everflow, Cake, Tune, Affise…). Elle
            ne sera plus affichée : régénérez-la si besoin. Dans le lien de l’offre, mettez{" "}
            <code>{"{click_id}"}</code> à l’emplacement sub1/aff_sub.
          </p>
          <div className="flex flex-wrap gap-2">
            <Input readOnly value={pbUrl.url} className="flex-1 font-mono text-xs" />
            <Button
              onClick={() => {
                void navigator.clipboard.writeText(pbUrl.url);
                toast.success("Copiée");
              }}
            >
              Copier
            </Button>
          </div>
        </Panel>
      )}
      {account && (
        <Panel title="Actions du sponsor sélectionné">
          <div className="flex flex-wrap gap-2">
            {q.data?.isAdmin && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditingAccount(account);
                    setShowAccountEditor(true);
                  }}
                >
                  Modifier le sponsor
                </Button>
                {account.provider !== "manual" && (
                  <Button
                    variant="outline"
                    disabled={syncMutation.isPending}
                    onClick={() => syncMutation.mutate({ data: { id: account.id } })}
                  >
                    <RefreshCw className="size-4" />
                    {syncMutation.isPending ? "Synchronisation…" : "Synchroniser offres & créatifs"}
                  </Button>
                )}
                {account.provider === "cake" && (
                  <Button
                    variant="outline"
                    disabled={revenueMutation.isPending}
                    onClick={() => {
                      const to = new Date().toISOString().slice(0, 10);
                      revenueMutation.mutate({
                        data: { id: account.id, from: to.slice(0, 7) + "-01", to },
                      });
                    }}
                  >
                    <RefreshCw className="size-4" />
                    Synchroniser revenus {account.currency}
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const existing = (pbq.data ?? []).find((x) => x.account_id === account.id);
                      if (
                        existing &&
                        !confirm("Régénérer ? L’ancienne URL cessera de fonctionner.")
                      )
                        return;
                      const r = await mkPb({ data: { id: account.id } });
                      const base = window.location.origin.includes("id-preview--")
                        ? "https://mail-reputation-cloud.lovable.app"
                        : window.location.origin;
                      setPbUrl({
                        name: account.name,
                        url: `${base}/api/public/postback/${r.token}?click_id={click_id}&payout={payout}&txid={transaction_id}&status={status}`,
                      });
                      await pbq.refetch();
                    })
                  }
                >
                  Configurer le postback S2S
                </Button>
              </>
            )}
            {account.login_url && (
              <Button variant="outline" asChild>
                <a href={account.login_url} target="_blank" rel="noopener noreferrer">
                  Portail du sponsor
                </a>
              </Button>
            )}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Dernière synchronisation :{" "}
            {account.synced_at ? new Date(account.synced_at).toLocaleString("fr-FR") : "Jamais"}.
            Plusieurs comptes peuvent utiliser le même pilote ; chaque compte conserve ses propres
            identifiants et offres.
          </p>
          {account.last_error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {account.last_error}
            </p>
          )}
        </Panel>
      )}
      {q.data?.isAdmin && (
        <>
          {showAccountEditor && (
            <SponsorAccountEditor
              account={editingAccount}
              onClose={() => {
                setShowAccountEditor(false);
                setEditingAccount(null);
              }}
            />
          )}
          <details className="card-lux" open={!!offer.id}>
            <summary className="cursor-pointer p-4 font-semibold text-primary">
              {offer.id ? "Édition de l’offre" : "Créer une offre manuellement"}
            </summary>
            <Panel title={offer.id ? "Modifier l’offre" : "Nouvelle offre"}>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(() =>
                    save({
                      data: offerInput.parse({
                        ...offer,
                        id: offer.id || undefined,
                        payout: Number(offer.payout),
                        geo: offer.geo
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }),
                    }),
                  );
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <select
                    aria-label="Compte de l’offre"
                    className={cls}
                    value={offer.accountId}
                    required
                    onChange={(e) => setOffer({ ...offer, accountId: e.target.value })}
                  >
                    <option value="">Compte sponsor</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    aria-label="Nom de l’offre"
                    placeholder="Nom de l’offre"
                    value={offer.name}
                    required
                    onChange={(e) => setOffer({ ...offer, name: e.target.value })}
                  />
                  <select
                    aria-label="Modèle de rémunération"
                    className={cls}
                    value={offer.model}
                    onChange={(e) => setOffer({ ...offer, model: e.target.value })}
                  >
                    {["CPL", "CPA", "CPC", "CPM", "RevShare"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <Input
                    aria-label="Rémunération"
                    type="number"
                    step="0.0001"
                    min="0"
                    value={offer.payout}
                    onChange={(e) => setOffer({ ...offer, payout: e.target.value })}
                  />
                  <select
                    aria-label="Devise offre"
                    className={cls}
                    value={offer.currency}
                    onChange={(e) => setOffer({ ...offer, currency: e.target.value })}
                  >
                    {["EUR", "USD", "GBP"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <Input
                    placeholder="Catégorie"
                    value={offer.category}
                    onChange={(e) => setOffer({ ...offer, category: e.target.value })}
                  />
                  <Input
                    aria-label="GEO"
                    placeholder="GEO : FR, BE"
                    value={offer.geo}
                    onChange={(e) => setOffer({ ...offer, geo: e.target.value })}
                  />
                  <select
                    aria-label="État de l’offre"
                    className={cls}
                    value={offer.status}
                    onChange={(e) => setOffer({ ...offer, status: e.target.value })}
                  >
                    {["active", "paused", "capped"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <Input
                  aria-label="URL sponsor"
                  placeholder="URL de tracking HTTPS"
                  value={offer.trackingUrl}
                  onChange={(e) => setOffer({ ...offer, trackingUrl: e.target.value })}
                />
                <Input
                  aria-label="Objet sponsor"
                  placeholder="Objet autorisé"
                  value={offer.subject}
                  onChange={(e) => setOffer({ ...offer, subject: e.target.value })}
                />
                <Textarea
                  aria-label="HTML sponsor"
                  placeholder="Créatif HTML autorisé"
                  value={offer.html}
                  onChange={(e) => setOffer({ ...offer, html: e.target.value })}
                />
                <Textarea
                  placeholder="Conditions, caps, restrictions email"
                  value={offer.rules}
                  onChange={(e) => setOffer({ ...offer, rules: e.target.value })}
                />
                <Button disabled={busy || !accounts.length}>Enregistrer l’offre</Button>
              </form>
            </Panel>
          </details>
        </>
      )}
      {q.data?.isAdmin && (
        <>
          <SponsorPostbackDiagnostics accounts={accounts} />
          <SponsorLinkMonitoring />
          <SponsorBuyers offers={offers} />
        </>
      )}
      {q.data?.isAdmin && <SponsorImport />}
      <details className="card-lux">
        <summary className="cursor-pointer p-4 font-semibold text-primary">
          Pilotes disponibles & sponsors à évaluer
        </summary>
        <div className="space-y-3 px-4 pb-4 text-sm">
          <p>
            <strong>Cake · cx3 :</strong> offres, kits approuvés et revenus quotidiens.
            Préconfiguration disponible ; identifiants propres à chaque compte requis.{" "}
            <a
              className="text-primary underline"
              href="https://publisher.cx3ads.com/affiliate_signup.aspx"
              target="_blank"
              rel="noopener noreferrer"
            >
              Demande d’affiliation cx3
            </a>
          </p>
          <p>
            <strong>Everflow :</strong> synchronisation des offres affiliées avec votre clé API.
            Créatifs et revenus automatiques ne sont pas raccordés ici.{" "}
            <a
              className="text-primary underline"
              href="https://developers-legacy.everflow.io/docs/affiliate/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Documentation officielle
            </a>
          </p>
          <p>
            <strong>TUNE et Affise :</strong> candidats pour de futurs pilotes, pas encore
            installés. Leurs APIs affiliées sont documentées, mais nécessitent un compte réseau et
            une clé autorisée.{" "}
            <a
              className="text-primary underline"
              href="https://developers.tune.com/affiliate/"
              target="_blank"
              rel="noopener noreferrer"
            >
              TUNE
            </a>{" "}
            ·{" "}
            <a
              className="text-primary underline"
              href="https://help-center.affise.com/en/articles/6812840-api-for-offers-and-statistics-affiliates"
              target="_blank"
              rel="noopener noreferrer"
            >
              Affise
            </a>
          </p>
          <p>
            <strong>Autres réseaux à évaluer :</strong> MaxBounty et ClickBank. Leur autorisation
            email et leur compatibilité technique ne sont pas vérifiées pour votre compte ; aucune
            connexion prête à l’emploi n’est simulée.
          </p>
          <p className="text-muted-foreground">
            Un pilote est le logiciel du réseau, pas un sponsor. Il n’existe pas de meilleur sponsor
            universel : vérifiez pays, consentement, trafic email autorisé, rémunération, limites et
            créatifs de chaque offre avant activation.
          </p>
        </div>
      </details>
      <Panel title="Actions rapides">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void q.refetch()}>
            <RefreshCw className="size-4" />
            Actualiser
          </Button>
          <Button
            variant="outline"
            disabled={!offers.length}
            onClick={() => {
              const u = URL.createObjectURL(
                new Blob([JSON.stringify(offers, null, 2)], { type: "application/json" }),
              );
              const a = document.createElement("a");
              a.href = u;
              a.download = "offres-sponsors.json";
              a.click();
              URL.revokeObjectURL(u);
            }}
          >
            <Download className="size-4" />
            Exporter les offres
          </Button>
          <Button asChild variant="outline">
            <Link to="/dashboard/finance">Tableau financier</Link>
          </Button>
        </div>
      </Panel>
    </div>
  );
}

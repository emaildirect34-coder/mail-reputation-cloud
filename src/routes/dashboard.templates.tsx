import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw, Download, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, Stat, Pill, DataTable } from "@/components/dash/kit";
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
  ): { q?: string; status?: string; offer?: string; page?: number } => ({
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["status"] === "string" ? { status: s["status"] } : {}),
    ...(typeof s["offer"] === "string" ? { offer: s["offer"] } : {}),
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
  const change = (key: "q" | "status" | "offer" | "page", value: string | number) =>
    void navigate({
      search: (prev) => {
        const next = { ...prev };
        if (key === "page") next.page = Number(value);
        else if (value) next[key] = String(value);
        else delete next[key];
        if (key === "q" || key === "status") delete next.page;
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
    offers = q.data?.offers ?? [],
    cur = offers.find((o) => o.id === selected);
  const list = offers.filter(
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
    <div className="space sponsor-workspace relative space-y-3 rounded-2xl p-3 text-foreground">
      <PageHeader
        title="Offres Sponsors"
        desc="Comptes partenaires & catalogue d’offres"
        action={
          <Button variant="outline" asChild>
            <Link to="/dashboard/finance/sponsors">Suivi revenus sponsors</Link>
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Comptes sponsors" value={String(accounts.length)} />
        <Stat label="Offres" value={String(offers.length)} />
        <Stat label="Actives" value={String(offers.filter((o) => o.status === "active").length)} />
        <Stat label="Kits prêts" value={String(offers.filter(cakeOfferReady).length)} />
      </div>
      {q.error && (
        <p role="alert" className="text-destructive">
          {q.error.message}
        </p>
      )}
      <Panel title="Comprendre les états">
        <p className="text-sm text-muted-foreground">
          Le catalogue Cake contient les offres du réseau, pas uniquement vos campagnes approuvées.
          « En pause » protège les envois sans autorisation email, lien affilié ou créatif.
          Synchroniser récupère automatiquement les kits des campagnes approuvées ; activez ensuite
          les offres prêtes après vérification des restrictions.
        </p>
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
          placeholder="Offre ou compte"
          value={search}
          onChange={(e) => change("q", e.target.value)}
          className="mb-3"
        />
        {q.isPending ? (
          <p>Chargement…</p>
        ) : !list.length ? (
          <p className="text-sm text-muted-foreground">Aucune offre enregistrée.</p>
        ) : (
          <DataTable
            cols={["Offre", "Compte", "Modèle", "Rémunération", "GEO", "État", ""]}
            rows={list.slice(page * 50, page * 50 + 50).map((o) => [
              o.name,
              accounts.find((a) => a.id === o.account_id)?.name,
              o.model,
              `${o.payout} ${o.model === "RevShare" ? "%" : o.currency}`,
              o.geo.join(", ") || "—",
              <Pill tone={o.status === "active" ? "ok" : "warn"}>
                {o.status === "active" ? "Active" : "En pause"}
              </Pill>,
              <Button size="sm" variant="outline" onClick={() => change("offer", o.id)}>
                Détails
              </Button>,
            ])}
          />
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
      <Panel title="Comptes sponsors">
        {accounts.length ? (
          <DataTable
            cols={[
              "Compte",
              "Fournisseur",
              "Devise",
              "Postback S2S",
              "Dernière synchronisation",
              "",
            ]}
            rows={accounts.map((a) => [
              a.name,
              a.provider,
              a.currency,
              (() => {
                const pb = (pbq.data ?? []).find((x) => x.account_id === a.id);
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    {pb ? (
                      <Pill tone="ok">
                        {pb.hits} conversions
                        {pb.last_at ? ` · ${new Date(pb.last_at).toLocaleString("fr-FR")}` : ""}
                      </Pill>
                    ) : (
                      <span className="text-muted-foreground">Non configuré</span>
                    )}
                    {q.data?.isAdmin && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void (async () => {
                            if (
                              pb &&
                              !confirm("Régénérer ? L’ancienne URL cessera de fonctionner.")
                            )
                              return;
                            try {
                              const r = await mkPb({ data: { id: a.id } });
                              const base = window.location.origin.includes("id-preview--")
                                ? "https://mail-reputation-cloud.lovable.app"
                                : window.location.origin;
                              setPbUrl({
                                name: a.name,
                                url: `${base}/api/public/postback/${r.token}?click_id={click_id}&payout={payout}&txid={transaction_id}&status={status}`,
                              });
                              void pbq.refetch();
                            } catch (e) {
                              toast.error(e instanceof Error ? e.message : "Erreur");
                            }
                          })()
                        }
                      >
                        {pb ? "Régénérer" : "Créer l’URL"}
                      </Button>
                    )}
                  </div>
                );
              })(),
              <div className="max-w-sm whitespace-normal">
                {a.synced_at ? new Date(a.synced_at).toLocaleString("fr-FR") : "Jamais"}
                {a.last_error && <p className="text-destructive">{a.last_error}</p>}
              </div>,
              q.data?.isAdmin ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingAccount(a);
                      setShowAccountEditor(true);
                    }}
                  >
                    Modifier le sponsor
                  </Button>
                  {a.login_url && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={a.login_url} target="_blank" rel="noopener noreferrer">
                        Portail
                      </a>
                    </Button>
                  )}
                  {a.provider !== "manual" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={syncMutation.isPending}
                      onClick={() => syncMutation.mutate({ data: { id: a.id } })}
                    >
                      <RefreshCw className="size-4" />
                      Synchroniser offres & créatifs
                    </Button>
                  )}
                  {a.provider === "cake" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revenueMutation.isPending}
                      onClick={() => {
                        const to = new Date().toISOString().slice(0, 10);
                        revenueMutation.mutate({
                          data: { id: a.id, from: to.slice(0, 7) + "-01", to },
                        });
                      }}
                    >
                      <RefreshCw className="size-4" />
                      Synchroniser revenus USD
                    </Button>
                  )}
                </div>
              ) : (
                "—"
              ),
            ])}
          />
        ) : (
          <p className="text-muted-foreground">Aucun compte.</p>
        )}
      </Panel>
      {q.data?.isAdmin && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setEditingAccount(null);
                setShowAccountEditor(true);
              }}
            >
              Ajouter un compte sponsor
            </Button>
          </div>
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

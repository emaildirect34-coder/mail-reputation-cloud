import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Panel, Stat, Pill, DataTable } from "@/components/dash/kit";
import { readSponsorRevenue, syncSponsorRevenue } from "@/lib/finance.functions";
import { reportingTotals } from "@/lib/cake-reporting";
export const Route = createFileRoute("/dashboard/finance_/sponsors")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { from?: string; to?: string; account?: string; offer?: string } => ({
    ...(typeof s["from"] === "string" ? { from: s["from"] } : {}),
    ...(typeof s["to"] === "string" ? { to: s["to"] } : {}),
    ...(typeof s["account"] === "string" ? { account: s["account"] } : {}),
    ...(typeof s["offer"] === "string" ? { offer: s["offer"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Suivi revenus sponsors — Email Direct" },
      {
        name: "description",
        content:
          "Clics, conversions et revenus Cake par offre et par jour, paiements déclarés séparés.",
      },
      { property: "og:title", content: "Suivi sponsors — Email Direct" },
      {
        property: "og:description",
        content: "Rapports réels des sponsors et créatifs synchronisés.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Sponsors,
});
const cls = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";
const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(cents / 100);
function Sponsors() {
  const search = Route.useSearch(),
    navigate = Route.useNavigate(),
    now = new Date().toISOString().slice(0, 10),
    from = search.from ?? now.slice(0, 7) + "-01",
    to = search.to ?? now;
  const periodOk =
    /^\d{4}-\d{2}-\d{2}$/.test(from) &&
    /^\d{4}-\d{2}-\d{2}$/.test(to) &&
    from <= to &&
    Date.parse(to) - Date.parse(from) <= 30 * 86400000;
  const read = useServerFn(readSponsorRevenue),
    sync = useServerFn(syncSponsorRevenue),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["sponsor-revenue", from, to],
    queryFn: () => read({ data: { from, to } }),
    enabled: periodOk,
  });
  const mutation = useMutation({
    mutationFn: sync,
    onSuccess: async (r) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["sponsor-revenue"] }),
        qc.invalidateQueries({ queryKey: ["finance"] }),
      ]);
      toast.success(`${r.offers} offres · ${r.days} journées synchronisées`);
    },
    onError: (e) => toast.error(e.message),
  });
  const accounts = q.data?.accounts ?? [],
    offers = q.data?.offers ?? [],
    payments = q.data?.payments ?? [],
    all = q.data?.rows ?? [];
  const rows = all.filter(
    (r) =>
      (!search.account || r.account_id === search.account) &&
      (!search.offer || r.cake_offer_id === search.offer),
  );
  const selected = accounts.filter((a) => !search.account || a.id === search.account),
    currencies = [...new Set(selected.map((a) => a.currency))];
  const groups = [...new Map(rows.map((r) => [`${r.account_id}:${r.cake_offer_id}`, r])).values()];
  const paid = (account: string, currency: string) =>
    payments
      .filter((p) => p.account_id === account && p.currency === currency)
      .reduce((s, p) => s + p.amount_cents, 0);
  const change = (key: "from" | "to" | "account" | "offer", value: string) =>
    void navigate({
      search: (prev) => {
        const next = { ...prev };
        if (value) next[key] = value;
        else delete next[key];
        if (key === "account") delete next.offer;
        return next;
      },
    });
  const last = rows
    .map((r) => r.synced_at)
    .sort()
    .at(-1);
  return (
    <div className="space sponsor-workspace relative space-y-3 rounded-2xl p-3 text-foreground">
      <PageHeader
        title="Suivi revenus sponsors"
        desc="Offres synchronisées · clics · conversions · revenus par jour"
        action={
          <Button variant="outline" asChild>
            <Link to="/dashboard/templates">
              <ArrowRight className="size-4" />
              Offres Sponsors
            </Link>
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sponsors" value={String(selected.length)} />
        <Stat label="Offres dans le rapport" value={String(groups.length)} />
        <Stat label="Clics Cake" value={String(reportingTotals(rows).clicks)} />
        <Stat label="Conversions Cake" value={String(reportingTotals(rows).conversions)} />
        {currencies.map((currency) => {
          const t = reportingTotals(rows.filter((r) => r.currency === currency));
          return (
            <Stat
              key={currency}
              label={`Revenus déclarés · ${currency}`}
              value={money(t.revenue, currency)}
              sub="Non assimilés aux paiements"
            />
          );
        })}
        <Stat
          label="Taux de conversion"
          value={
            reportingTotals(rows).conversionRate === null
              ? "—"
              : `${reportingTotals(rows).conversionRate!.toFixed(2)} %`
          }
        />
      </div>
      <Panel title="Période & sponsor">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs">
            Du
            <Input
              aria-label="Début du suivi sponsors"
              type="date"
              value={from}
              onChange={(e) => change("from", e.target.value)}
            />
          </label>
          <label className="text-xs">
            Au
            <Input
              aria-label="Fin du suivi sponsors"
              type="date"
              value={to}
              onChange={(e) => change("to", e.target.value)}
            />
          </label>
          <label className="text-xs">
            Sponsor
            <select
              aria-label="Sponsor du suivi"
              className={cls}
              value={search.account ?? ""}
              onChange={(e) => change("account", e.target.value)}
            >
              <option value="">Tous les sponsors</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            Offre
            <select
              aria-label="Offre du suivi"
              className={cls}
              value={search.offer ?? ""}
              onChange={(e) => change("offer", e.target.value)}
            >
              <option value="">Toutes les offres</option>
              {groups
                .filter((r) => !search.account || r.account_id === search.account)
                .map((r) => (
                  <option key={`${r.account_id}:${r.cake_offer_id}`} value={r.cake_offer_id}>
                    {r.offer_name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Période maximale : 31 jours. Dates et chiffres dans le fuseau du compte Cake. Dernière
          extraction : {last ? new Date(last).toLocaleString("fr-FR") : "aucune pour ce périmètre"}.
        </p>
        {!periodOk && (
          <p role="alert" className="text-destructive">
            Choisissez une période valide de 1 à 31 jours.
          </p>
        )}
      </Panel>
      {q.error && (
        <p role="alert" className="text-destructive">
          {q.error.message}
        </p>
      )}
      <Panel title="Revenus & paiements par sponsor">
        <DataTable
          cols={[
            "Sponsor",
            "Devise",
            "Offres synchronisées",
            "Clics",
            "Conversions",
            "Taux",
            "Revenus déclarés",
            "Paiements déclarés",
          ]}
          rows={selected.map((a) => {
            const t = reportingTotals(rows.filter((r) => r.account_id === a.id));
            return [
              a.name,
              a.currency,
              String(offers.filter((o) => o.account_id === a.id && o.cake_campaign_id).length),
              String(t.clicks),
              String(t.conversions),
              t.conversionRate === null ? "—" : `${t.conversionRate.toFixed(2)} %`,
              money(t.revenue, a.currency),
              money(paid(a.id, a.currency), a.currency),
            ];
          })}
        />
        <p className="mt-3 text-xs text-muted-foreground">
          Les revenus Cake ne sont pas ajoutés au journal des conversions : aucun cumul avec les
          postbacks. Les paiements viennent uniquement du journal financier marqué « Payé », pas
          d’une confirmation bancaire ou de Cake.
        </p>
      </Panel>
      <Panel title="Performance par offre">
        {q.isPending && periodOk ? (
          <p>Chargement du suivi…</p>
        ) : !groups.length ? (
          <p className="text-muted-foreground">
            Aucun rapport importé pour cette période. Utilisez Synchroniser les revenus ci-dessous.
          </p>
        ) : (
          <DataTable
            cols={[
              "Offre / ID Cake",
              "Sponsor",
              "Créatif",
              "Clics",
              "Conversions",
              "Taux",
              "EPC",
              "Revenus",
            ]}
            rows={groups.map((g) => {
              const t = reportingTotals(
                rows.filter(
                  (r) => r.account_id === g.account_id && r.cake_offer_id === g.cake_offer_id,
                ),
              );
              const matches = offers.filter(
                (o) =>
                  o.account_id === g.account_id && o.external_id?.split(":")[0] === g.cake_offer_id,
              );
              return [
                <div className="max-w-sm whitespace-normal font-medium">
                  {g.offer_name}
                  <p className="text-xs text-muted-foreground">#{g.cake_offer_id}</p>
                </div>,
                accounts.find((a) => a.id === g.account_id)?.name,
                <Pill
                  tone={
                    matches.some((o) => o.creative_import_status === "imported") ? "ok" : "warn"
                  }
                >
                  {matches.some((o) => o.creative_import_status === "imported")
                    ? "HTML importé"
                    : "À importer"}
                </Pill>,
                String(t.clicks),
                String(t.conversions),
                t.conversionRate === null ? "—" : `${t.conversionRate.toFixed(2)} %`,
                t.epc === null ? "—" : money(t.epc * 100, g.currency),
                money(t.revenue, g.currency),
              ];
            })}
          />
        )}
      </Panel>
      <Panel title="Détail quotidien">
        {rows.length ? (
          <DataTable
            cols={["Date", "Sponsor", "Offre", "Clics", "Conversions", "Revenus", "Extraction"]}
            rows={rows
              .filter((r) => r.clicks || r.conversions || r.revenue_cents)
              .sort((a, b) => b.report_date.localeCompare(a.report_date))
              .map((r) => [
                r.report_date,
                accounts.find((a) => a.id === r.account_id)?.name,
                <span className="block max-w-xs truncate">{r.offer_name}</span>,
                String(r.clicks),
                String(r.conversions),
                money(r.revenue_cents, r.currency),
                new Date(r.synced_at).toLocaleString("fr-FR"),
              ])}
          />
        ) : (
          <p className="text-muted-foreground">Pas de données synchronisées.</p>
        )}
      </Panel>
      <Panel title="Actions rapides">
        <div className="flex flex-wrap gap-2">
          {q.data?.isAdmin &&
            selected
              .filter((a) => a.provider === "cake")
              .map((a) => (
                <Button
                  key={a.id}
                  disabled={mutation.isPending || !periodOk}
                  onClick={() => mutation.mutate({ data: { id: a.id, from, to } })}
                >
                  <RefreshCw className={`size-4 ${mutation.isPending ? "animate-spin" : ""}`} />
                  Synchroniser les revenus · {a.name}
                </Button>
              ))}
          <Button variant="outline" asChild>
            <Link to="/dashboard/finance">Journal & paiements</Link>
          </Button>
          <Button variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>
            Actualiser le suivi
          </Button>
        </div>
      </Panel>
    </div>
  );
}

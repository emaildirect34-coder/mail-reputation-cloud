import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { SponsorAccountEditor } from "@/components/dash/sponsor-account-editor";
import { SponsorDriverNav } from "@/components/dash/sponsor-driver-nav";
import { PageHeader, Panel } from "@/components/dash/kit";
import { Button } from "@/components/ui/button";
import { readSponsors } from "@/lib/finance.functions";
import { driverName, isSponsorDriver } from "@/lib/sponsor-drivers";
export const Route = createFileRoute("/dashboard/templates_/$driver_/connect")({
  beforeLoad: ({ params }) => {
    if (!isSponsorDriver(params.driver)) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `Connexion ${driverName(params.driver)} — Email Direct` },
      {
        name: "description",
        content: "Configurer les identifiants API privés des comptes sponsors.",
      },
      { property: "og:title", content: `Connexion ${driverName(params.driver)} — Email Direct` },
      {
        property: "og:description",
        content: "Connexion sécurisée par compte sponsor, sans mot de passe de portail.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Connection,
});
function Connection() {
  const { driver } = Route.useParams(),
    read = useServerFn(readSponsors),
    q = useQuery({ queryKey: ["sponsors"], queryFn: () => read() }),
    [id, setId] = useState(""),
    [closed, setClosed] = useState(false);
  if (!isSponsorDriver(driver)) return null;
  const accounts = (q.data?.accounts ?? []).filter((a) => a.provider === driver);
  return (
    <div className="min-w-0 space-y-3">
      <PageHeader
        title={`Connexion · ${driverName(driver)}`}
        desc="Une clé affilié par compte. Les clés enregistrées ne sont jamais réaffichées."
      />
      <SponsorDriverNav driver={driver} area="connect" />
      <Panel title="Compte à connecter">
        <select
          aria-label="Compte à connecter"
          className="h-10 w-full rounded-md border border-input bg-background px-3"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setClosed(false);
          }}
        >
          <option value="">Ajouter un nouveau compte</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <p className="mt-3 text-sm text-muted-foreground">
          La connexion API importe les données ; elle ne vous connecte pas automatiquement au
          portail et ne lance aucun email. Les offres non approuvées ou incomplètes restent en
          pause.
        </p>
      </Panel>
      {q.error && <p role="alert">{q.error.message}</p>}
      {q.data?.isAdmin && !closed && (
        <SponsorAccountEditor
          key={`${driver}:${id}`}
          initialProvider={driver}
          account={accounts.find((a) => a.id === id) ?? null}
          onClose={() => setClosed(true)}
        />
      )}
      <Button asChild>
        <Link to="/dashboard/templates/$driver" params={{ driver }}>
          Voir les offres · {driverName(driver)}
        </Link>
      </Button>
    </div>
  );
}

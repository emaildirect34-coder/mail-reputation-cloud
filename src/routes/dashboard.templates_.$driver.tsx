import { createFileRoute, notFound } from "@tanstack/react-router";
import { SponsorCatalogPage } from "@/components/dash/sponsor-catalog-page";
import { sponsorSearch, isSponsorDriver, driverName } from "@/lib/sponsor-drivers";
export const Route = createFileRoute("/dashboard/templates_/$driver")({
  validateSearch: sponsorSearch,
  beforeLoad: ({ params }) => {
    if (!isSponsorDriver(params.driver)) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `Offres ${driverName(params.driver)} — Email Direct` },
      {
        name: "description",
        content: "Offres autorisées, créatifs et connexion de ce pilote sponsor.",
      },
      { property: "og:title", content: `Offres ${driverName(params.driver)} — Email Direct` },
      { property: "og:description", content: "Espace dédié du pilote et de ses comptes sponsors." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Workspace,
});
function Workspace() {
  const { driver } = Route.useParams(),
    filters = Route.useSearch(),
    navigate = Route.useNavigate();
  if (!isSponsorDriver(driver)) return null;
  return (
    <SponsorCatalogPage
      driver={driver}
      filters={filters}
      changeSearch={(key, value) =>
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
        })
      }
    />
  );
}

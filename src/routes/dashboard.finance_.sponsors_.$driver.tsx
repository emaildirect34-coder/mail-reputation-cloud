import { createFileRoute, notFound } from "@tanstack/react-router";
import { SponsorRevenuePage } from "@/components/dash/sponsor-revenue-page";
import { revenueSearch, isSponsorDriver, driverName } from "@/lib/sponsor-drivers";
export const Route = createFileRoute("/dashboard/finance_/sponsors_/$driver")({
  validateSearch: revenueSearch,
  beforeLoad: ({ params }) => {
    if (!isSponsorDriver(params.driver)) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `Revenus ${driverName(params.driver)} — Email Direct` },
      { name: "description", content: "Rapports sponsors et liens des campagnes par pilote." },
      { property: "og:title", content: `Revenus ${driverName(params.driver)} — Email Direct` },
      {
        property: "og:description",
        content: "Revenus déclarés, paiements et tracking séparés par compte.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Revenue,
});
function Revenue() {
  const search = Route.useSearch(),
    { driver } = Route.useParams(),
    navigate = Route.useNavigate();
  if (!isSponsorDriver(driver)) return null;
  return (
    <SponsorRevenuePage
      driver={driver}
      search={search}
      changeSearch={(key, value) =>
        void navigate({
          search: (prev) => {
            const next = { ...prev };
            if (value) next[key] = value;
            else delete next[key];
            if (key === "account") delete next.offer;
            return next;
          },
        })
      }
    />
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { SponsorRevenuePage } from "@/components/dash/sponsor-revenue-page";
import { revenueSearch } from "@/lib/sponsor-drivers";
export const Route = createFileRoute("/dashboard/finance_/sponsors")({
  validateSearch: revenueSearch,
  head: () => ({
    meta: [
      { title: "Suivi revenus sponsors — Email Direct" },
      { name: "description", content: "Revenus déclarés et paiements séparés par compte sponsor." },
      { property: "og:title", content: "Suivi revenus sponsors — Email Direct" },
      { property: "og:description", content: "Rapports réseau et liens des campagnes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Revenue,
});
function Revenue() {
  const search = Route.useSearch(),
    navigate = Route.useNavigate();
  return (
    <SponsorRevenuePage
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

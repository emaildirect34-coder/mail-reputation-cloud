import { createFileRoute } from "@tanstack/react-router";
import { SponsorCatalogPage } from "@/components/dash/sponsor-catalog-page";
import { sponsorSearch, type SponsorSearch } from "@/lib/sponsor-drivers";
export const Route = createFileRoute("/dashboard/templates")({
  validateSearch: sponsorSearch,
  head: () => ({
    meta: [
      { title: "Offres sponsors — Email Direct" },
      { name: "description", content: "Espaces sponsors, connexions et offres autorisées." },
      { property: "og:title", content: "Offres sponsors — Email Direct" },
      { property: "og:description", content: "Catalogue par pilote et compte sponsor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Offers,
});
function Offers() {
  const filters = Route.useSearch(),
    navigate = Route.useNavigate();
  return (
    <SponsorCatalogPage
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

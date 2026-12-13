import { createFileRoute } from "@tanstack/react-router";
import { CloudInstaller } from "@/components/dash/cloud-installer";
export const Route = createFileRoute("/dashboard/marketplace")({
  head: () => ({ meta: [{ title: "Achat de serveurs — Email Direct" }, { name: "description", content: "Catalogue réel des fournisseurs VPS et installation KumoMTA." }, { property: "og:title", content: "Achat de serveurs — Email Direct" }, { property: "og:description", content: "Catalogue VPS et déploiement sécurisé." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: CloudInstaller,
});


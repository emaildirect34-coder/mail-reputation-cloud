import { createFileRoute } from "@tanstack/react-router";
import { DeliveryQueues } from "@/components/dash/delivery-queues";
export const Route = createFileRoute("/dashboard/servers_/queues")({
  head: () => ({ meta: [
    { title: "Files KumoMTA — Email Direct" },
    { name: "description", content: "Files d'envoi réelles par domaine destinataire et serveur." },
    { property: "og:title", content: "Files KumoMTA — Email Direct" },
    { property: "og:description", content: "Supervision des files d'envoi en temps réel." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: DeliveryQueues,
});


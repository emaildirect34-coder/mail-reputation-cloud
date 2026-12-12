import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { readSponsorCampaignLinks } from "@/lib/finance.functions";
import { fillSponsorMacros } from "@/lib/cake-reporting";
import { sponsorTrackingLink } from "@/lib/sponsor-drivers";
import { Panel, DataTable } from "./kit";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
export function SponsorCampaignLinks({ accounts }: { accounts: string[] }) {
  const read = useServerFn(readSponsorCampaignLinks),
    q = useQuery({ queryKey: ["sponsor-campaign-links"], queryFn: () => read() });
  const rows = (q.data ?? []).filter((c) => c.offer && accounts.includes(c.offer.account_id));
  return (
    <Panel title="Liens de tracking des campagnes">
      <p className="mb-3 text-sm text-muted-foreground">
        Les identifiants connus sont remplis automatiquement. {"{click_id}"} et [email] restent
        résolus uniquement lors d’un clic vérifié du destinataire. Ces liens sont des modèles, pas
        des liens de test à ouvrir.
      </p>
      {q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">
          Aucune campagne liée aux sponsors sélectionnés.
        </p>
      ) : (
        <DataTable
          cols={["Campagne", "Offre", "Modèle de tracking", ""]}
          rows={rows.map((c) => {
            const o = c.offer!;
            const base = o.tracking_url.includes("{click_id}")
              ? o.tracking_url
              : sponsorTrackingLink(o.tracking_url, o.sponsor_accounts.provider);
            const link = fillSponsorMacros(base, {
              offer: o.external_id?.split(":")[0] ?? o.id,
              campaign: c.id,
              list: c.listId ?? "[list]",
              email: "[email]",
              interface: c.interfaceId ?? "[interface]",
              sponsor: o.account_id,
            })
              .replaceAll("%5Bemail%5D", "[email]")
              .replaceAll("%5Blist%5D", "[list]")
              .replaceAll("%5Binterface%5D", "[interface]");
            return [
              c.name,
              o.name,
              <p className="max-w-md break-all whitespace-normal text-xs">
                {link || "Lien affilié manquant"}
              </p>,
              <Button
                size="sm"
                variant="outline"
                disabled={!link}
                onClick={() => {
                  void navigator.clipboard.writeText(link);
                  toast.success("Modèle de tracking copié");
                }}
              >
                Copier
              </Button>,
            ];
          })}
        />
      )}
    </Panel>
  );
}

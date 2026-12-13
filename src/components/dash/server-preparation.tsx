import { Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Pill } from './kit';
import { prepareProductionPool } from '@/lib/infrastructure.functions';
import { primaryInterface, productionCandidates } from '@/lib/infrastructure.schemas';

type Ip = { id: string; address: string; active: boolean; family: number; pool_id: string | null; quarantined_at: string | null; rdns: string | null };
export function ServerPreparation({ serverId, primaryIpv4, provider, ips, agentRecent, configConfirmed, domainCount, admin }: {
  serverId: string; primaryIpv4: string | null; provider: string; ips: Ip[]; agentRecent: boolean; configConfirmed: boolean; domainCount: number; admin: boolean;
}) {
  const qc = useQueryClient(), prepare = useServerFn(prepareProductionPool);
  const candidates = productionCandidates(ips);
  const primary = primaryInterface(ips.filter(ip => ip.active && ip.family === 4), primaryIpv4);
  const mutation = useMutation({ mutationFn: prepare, onSuccess: result => {
    void qc.invalidateQueries({ queryKey: ['infrastructure'] });
    void qc.invalidateQueries({ queryKey: ['sending'] });
    void qc.invalidateQueries({ queryKey: ['campaign-vmta-pools'] });
    void qc.invalidateQueries({ queryKey: ['campaign-send-servers'] });
    toast(result.assigned ? `${result.assigned} IP affectée(s) au pool Production. Application à confirmer par l’agent.` : 'Aucune IP disponible sans pool. Les affectations existantes sont conservées.');
  }, onError: error => toast.error(error.message) });
  return <section aria-label="Préparation du serveur" className="mt-4 space-y-3 rounded-xl border p-4">
    <h4 className="font-semibold">Préparation du serveur</h4>
    <ul className="space-y-2 text-sm">
      <li><Pill tone={agentRecent ? 'ok' : 'warn'}>{agentRecent ? 'Signal récent' : 'À reconnecter'}</Pill> Agent KumoMTA</li>
      <li><Pill tone={configConfirmed ? 'ok' : 'warn'}>{configConfirmed ? 'Appliquée' : 'À confirmer'}</Pill> Configuration annoncée par l’agent</li>
      <li><Pill>{domainCount} domaine(s) associé(s)</Pill> Vérifiez SPF, DKIM et DMARC avant l’envoi.</li>
      <li><Pill>{primary?.rdns ? 'Nom enregistré' : 'Non renseigné'}</Pill> PTR principal : {primary?.rdns ?? 'à vérifier'}.</li>
      <li><Pill tone={ips.some(ip => ip.quarantined_at) ? 'bad' : 'neutral'}>{ips.filter(ip => ip.quarantined_at).length} IP en quarantaine</Pill> L’absence de quarantaine ne remplace pas un contrôle DNSBL.</li>
    </ul>
    {provider !== 'fotbo' && <p className="text-sm text-muted-foreground">Le PTR principal de {primaryIpv4 ?? 'ce VPS'} est géré par {provider}. La modification personnalisée depuis cette fiche est disponible pour les VPS Fotbo connectés.</p>}
    <p className="text-sm text-muted-foreground">Le pool Production regroupe uniquement les IPv4 actives, non mises en quarantaine et sans pool. Il ne change ni le warm-up ni les protections.</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={!admin || !candidates.length || mutation.isPending} onClick={() => mutation.mutate({ data: { serverId } })}>Préparer le pool Production ({candidates.length} IP)</Button>
      <Button size="sm" variant="outline" asChild><Link to="/dashboard/pools">Voir les pools</Link></Button>
      <Button size="sm" variant="outline" asChild><Link to="/dashboard/domains">Vérifier DNS & suivi</Link></Button>
      <Button size="sm" variant="outline" asChild><Link to="/dashboard/preflight">Contrôle avant envoi</Link></Button>
    </div>
    <p className="text-xs text-muted-foreground">Cette liste reprend les états enregistrés ; elle ne certifie pas la résolution DNS publique ni la livraison des emails.</p>
  </section>;
}
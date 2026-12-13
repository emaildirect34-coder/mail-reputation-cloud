import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { readStudioQueue } from '@/lib/studio-queue.functions';

const agentLabels = { absent: 'Aucun agent installé', stale: 'Agent hors ligne ou signal trop ancien', config: 'Agent connecté · configuration non confirmée', ready: 'Agent connecté · configuration appliquée' };
const serverLabels: Record<string, string> = { running: 'En marche', active: 'Actif', stopped: 'Arrêté', offline: 'Hors ligne', absent: 'Absent', provisioning: 'En préparation', maintenance: 'En maintenance' };

export function StudioQueueStatus({ serverId }: { serverId: string }) {
  const read = useServerFn(readStudioQueue);
  const q = useQuery({ queryKey: ['studio-queue', serverId], queryFn: () => read({ data: { serverId } }), enabled: !!serverId, refetchInterval: 15_000, retry: 1 });
  const d = q.data;
  return <section aria-label="Statut réel de la file" className="space-y-2 rounded-lg border border-border bg-card p-3">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-primary"><Activity className="size-4 shrink-0" />Statut réel de la file</h3>
      {serverId && <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label="Actualiser le statut de la file" disabled={q.isFetching} onClick={() => void q.refetch()}><RefreshCw className={`size-3.5 ${q.isFetching ? 'animate-spin' : ''}`} /></Button>}
    </div>
    {!serverId ? <p className="text-xs text-muted-foreground">Choisissez un serveur pour afficher son état et sa file.</p> : q.isError ? <p role="alert" className="text-xs text-destructive">Statut indisponible. Actualisez pour réessayer.</p> : !d ? <p role="status" className="text-xs text-muted-foreground">Lecture du serveur et de sa file…</p> : <>
      <p className="break-words text-xs font-medium">{d.server.label} · {serverLabels[d.server.status] ?? 'État non reconnu'}</p>
      <p className={`text-xs ${d.agentState === 'ready' ? 'text-neon-green' : 'text-neon-amber'}`}>{agentLabels[d.agentState]}</p>
      <dl className="grid grid-cols-2 gap-2 text-[11px]">{[['En attente', d.queued], ['Pris par l’agent', d.claimed], ['Différés SMTP', d.deferred], ['Injection à vérifier', d.uncertain]].map(([label, value]) => <div key={label} className="rounded-md bg-muted/40 p-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-sm font-semibold text-primary">{typeof value === 'number' ? value.toLocaleString('fr-FR') : value}</dd></div>)}</dl>
      <p className="text-[10.5px] text-muted-foreground">Toutes les campagnes de ce serveur, pas le brouillon actuel. Pris par l’agent ne signifie pas livré.</p>
      <p className="text-[10.5px] text-muted-foreground">Dernier signal : {d.lastSeen ? new Date(d.lastSeen).toLocaleString('fr-FR') : 'jamais reçu'}.</p>
      <p className="text-[10.5px] text-muted-foreground">Actualisé à {new Date(d.fetchedAt).toLocaleTimeString('fr-FR')} · toutes les 15 secondes. File centrale, hors file locale du serveur.</p>
    </>}
  </section>;
}
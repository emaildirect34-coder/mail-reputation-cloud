import { createFileRoute, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, MailCheck } from 'lucide-react';
import { CampaignTabs, ModuleHeader } from '@/components/dash/campaign-tabs';
import { Panel, Stat, Pill, DataTable } from '@/components/dash/kit';
import { Button } from '@/components/ui/button';
import { readCampaignList } from '@/lib/sending.functions';
import { readSentCampaign } from '@/lib/sent-campaign.functions';
import { observedRate } from '@/lib/sent-campaign';

export const Route = createFileRoute('/dashboard/campaigns_/sent')({
  validateSearch: (s: Record<string, unknown>): { campaign?: string; page?: number } => ({ ...(typeof s['campaign'] === 'string' ? { campaign: s['campaign'] } : {}), ...(typeof s['page'] === 'number' ? { page: s['page'] } : {}) }),
  head: () => ({ meta: [{ title: 'Campagnes envoyées — Email Direct' }, { name: 'description', content: 'Livraisons, clics et parcours des emails par offre sponsor.' }, { property: 'og:title', content: 'Campagnes envoyées — Email Direct' }, { property: 'og:description', content: 'Suivi mesuré des offres et des destinataires.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: SentPage,
});
const time = (value: string | null) => value ? new Date(value).toLocaleString('fr-FR') : 'Non observé';
const labels: Record<string, string> = { queued: 'En file', paused: 'En pause', done: 'Terminée', cancelled: 'Annulée', delivered: 'Livré', pending: 'En attente', bounce: 'Rebond', bounced: 'Rebond', hard_bounce: 'Rebond définitif', soft_bounce: 'Rebond temporaire', sent: 'Injecté', failed: 'Échec', deferred: 'Différé', complaint: 'Plainte', dsn: 'Notification SMTP' };
function SentPage() {
  const search = Route.useSearch(), navigate = Route.useNavigate();
  const listFn = useServerFn(readCampaignList), read = useServerFn(readSentCampaign);
  const list = useQuery({ queryKey: ['campaign-list'], queryFn: () => listFn() });
  const id = search.campaign ?? list.data?.rows[0]?.id;
  const page = Math.max(1, Math.min(100000, Math.floor(search.page ?? 1)));
  const journey = useQuery({ queryKey: ['sent-campaign', id, page], queryFn: () => read({ data: { campaignId: id!, page } }), enabled: !!id && list.data?.isAdmin === true, refetchInterval: 15000 });
  const data = journey.data;
  const rate = (count: number, delivered: number) => { const value = observedRate(count, delivered); return value === null ? '—' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`; };
  return <div className="min-w-0 space-y-3">
    <ModuleHeader icon={<MailCheck />} title="Campagnes envoyées" desc="Offre sponsor et parcours réel de chaque email, de la file au clic." actions={<Button variant="outline" disabled={journey.isFetching} onClick={() => { void list.refetch(); void journey.refetch(); }}><RefreshCw />Actualiser le suivi</Button>} />
    <CampaignTabs active="sent" />
    <Panel title="Choisir une campagne">
      <select aria-label="Campagne à suivre" className="w-full rounded-md border bg-background p-2" value={id ?? ''} onChange={e => void navigate({ search: { campaign: e.target.value, page: 1 } })}>
        <option value="" disabled>Sélectionner une campagne</option>
        {list.data?.rows.map(c => <option key={c.id} value={c.id}>{c.name} · {labels[c.status] ?? c.status}</option>)}
      </select>
      {list.isPending && <p role="status">Chargement des campagnes…</p>}
      {list.error && <p role="alert">{list.error.message}</p>}
      {list.data && !list.data.rows.length && <p className="mt-3 text-sm text-muted-foreground">Aucune campagne enregistrée. Lancez un test depuis le Studio campagne pour voir son parcours ici.</p>}
      {list.data && !list.data.isAdmin && <p role="alert">Le parcours des destinataires est réservé aux administrateurs.</p>}
    </Panel>
    {journey.isFetching && id && <p role="status">Actualisation du suivi…</p>}
    {journey.error && <p role="alert">{journey.error.message}</p>}
    {journey.isSuccess && !data && <p role="alert">Campagne introuvable.</p>}
    {data && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Injectés dans KumoMTA" value={String(data.metrics.injected)} sub={`${data.metrics.audience} destinataires`} />
        <Stat label="Livraisons SMTP observées" value={String(data.metrics.delivered)} />
        <Stat label="Ouvertures observées" value={String(data.metrics.opened)} sub={rate(data.metrics.opened, data.metrics.delivered)} />
        <Stat label="Destinataires ayant cliqué" value={String(data.metrics.clicked)} sub={rate(data.metrics.clicked, data.metrics.delivered)} />
      </div>
      <Panel title="Statistiques par offre">
        <p className="mb-3 text-sm">{data.campaign.name} · <Pill>{labels[data.campaign.status] ?? data.campaign.status}</Pill></p>
        <DataTable cols={['Offre', 'Sponsor / pilote', 'Livrés', 'Ouvertures', 'Clics', 'Rebonds']} rows={[[<span className="block max-w-xs whitespace-normal">{data.campaign.offer ?? 'Sans offre sponsor'}</span>, `${data.campaign.sponsor ?? '—'} · ${data.campaign.provider ?? '—'}`, data.metrics.delivered, data.metrics.opened, data.metrics.clicked, data.metrics.bounced]]} />
        <p className="mt-3 text-sm text-muted-foreground">Une campagne est liée à une offre. Une injection n’est pas une livraison, une ouverture peut provenir d’un proxy, et un clic n’est pas une vente. Les taux utilisent les livraisons SMTP comme référence ; sans livraison, le taux reste inconnu. Les revenus déclarés et paiements restent dans le suivi sponsors.</p>
      </Panel>
      <Panel title="Parcours de chaque email">
        <p className="mb-3 text-sm text-muted-foreground">25 destinataires par page. Actualisation toutes les 15 secondes. Aucun clic de test n’est ajouté automatiquement.</p>
        {!data.messages.length && <p>Aucun destinataire sur cette page.</p>}
        <div className="space-y-2">{data.messages.map(m => <details key={m.id} className="rounded-xl border p-3">
          <summary className="cursor-pointer break-all text-sm font-semibold">{m.email} · {labels[m.delivery] ?? m.delivery} · {m.clickedAt ? 'Clic observé' : 'Pas de clic observé'}</summary>
          <ol className="mt-3 space-y-2 border-l-2 border-primary/30 pl-4 text-sm">
            <li>Mis en file · {time(m.createdAt)}</li><li>Injection · {time(m.sentAt)}</li>
            {m.events.map((e, i) => <li key={i}><strong>{labels[e.type] ?? e.type}</strong> · {time(e.at)}{e.detail && <p className="break-words text-muted-foreground">{e.detail}</p>}</li>)}
            <li>Ouverture · {time(m.openedAt)}</li><li>Clic vérifié · {time(m.clickedAt)}</li>
          </ol>
          <p className="mt-2 break-all text-xs text-muted-foreground">Message : {m.id} · État : {labels[m.status] ?? m.status}</p>
          {m.error && <p className="mt-2 break-words text-sm text-destructive">{m.error}</p>}
          <p className="mt-2 text-xs text-muted-foreground">Les 30 derniers événements SMTP de ce message sont affichés.</p>
        </details>)}</div>
        <div className="mt-4 flex flex-wrap items-center gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => void navigate({ search: { campaign: id!, page: page - 1 } })}>Page précédente</Button><span className="text-sm">Page {page}</span><Button variant="outline" disabled={page * 25 >= data.metrics.audience} onClick={() => void navigate({ search: { campaign: id!, page: page + 1 } })}>Page suivante</Button></div>
      </Panel>
    </>}
    <Panel title="Actions"><div className="flex flex-wrap gap-2"><Button asChild><Link to="/dashboard/campaigns/new">Ouvrir le Studio campagne</Link></Button><Button asChild variant="outline"><Link to="/dashboard/finance/sponsors">Suivi revenus sponsors</Link></Button></div></Panel>
  </div>;
}

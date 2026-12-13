import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { readAutopilot } from '@/lib/autopilot.functions';
import { Button } from '@/components/ui/button';
import { Panel, Pill, Stat } from './kit';

const labels = { hold: 'Arrêt protégé', slow: 'Freinage', observe: 'Observation', normal: 'Surveillance' };
export function AutopilotConsole() {
  const read = useServerFn(readAutopilot);
  const q = useQuery({ queryKey: ['autopilot'], queryFn: () => read(), refetchInterval: 15000 });
  const d = q.data;
  return <div className="space-y-4" data-testid="autopilot-console">
    <Panel title="Pilote automatique · sans IA" action={<Button variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>Actualiser le pilotage</Button>}>
      <p className="text-sm">Les événements SMTP déclenchent les protections sans modèle IA. L’affichage s’actualise toutes les 15 secondes.</p>
      <p className="mt-2 text-sm text-muted-foreground">Plaintes &gt; 0,08 % ou rebonds durs &gt; 3 % : pause protectrice sur une fenêtre allant jusqu’à 1 000 messages observés par FAI. Aucun redémarrage ni changement d’offre automatique.</p>
      {q.isPending && <p className="mt-3 text-sm" role="status">Chargement du pilotage…</p>}
      {q.error && <p role="alert" className="mt-3 text-sm text-destructive">{q.error.message}</p>}
      {d && <p className="mt-3 text-xs text-muted-foreground">Dernière lecture : {new Date(d.observedAt).toLocaleString('fr-FR')}</p>}
    </Panel>
    {d && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Agents récents compatibles" value={`${d.agents.filter(a => a.ready).length}/${d.agents.length}`} />
        <Stat label="Campagnes protégées" value={String(d.paused.length)} />
        <Stat label="IP en quarantaine" value={String(d.quarantined.length)} />
        <Stat label="Plans autonomes" value={String(d.warmup.filter(w => w.status === 'active').length)} />
      </div>
      {d.agents.some(a => !a.ready) && <Panel title="Serveur à vérifier"><p className="text-sm">Un agent est ancien ou ne confirme pas les protections. Les autorisations d’injection restent obligatoires.</p><Button variant="outline" className="mt-3" asChild><Link to="/dashboard/servers">Vérifier les serveurs</Link></Button></Panel>}
      <Panel title="Décisions par campagne et FAI">
        {!d.states.length ? <p className="text-sm text-muted-foreground">Aucune observation SMTP reçue depuis l’activation du pilote. Aucun résultat n’est simulé.</p> : <div className="space-y-3">{d.states.map(s => <article key={`${s.campaign_id}/${s.provider}`} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-center gap-2"><strong className="break-all text-sm">{s.campaign} · {s.provider}</strong><Pill tone={s.decision === 'hold' ? 'bad' : s.decision === 'slow' ? 'warn' : 'neutral'}>{labels[s.decision as keyof typeof labels]}</Pill></div>
          <p className="mt-2 text-sm">{s.reason}</p><p className="mt-1 text-xs text-muted-foreground">{s.sample_size} messages distincts · {s.delivered} livraisons · {s.bounced} rebonds · {s.complained} plaintes · {s.deferred} reports non résolus</p>
        </article>)}</div>}
      </Panel>
      <Panel title="Warm-up sur résultats mesurés">
        <p className="mb-3 text-sm text-muted-foreground">Après 24 heures, au moins 20 observations attribuées à l’IP sont nécessaires. ≥ 98 % livrés sans plainte : progression ; erreurs &gt; 2 % ou plainte : réduction. Sinon, maintien. Évaluation lors du prochain retrait de configuration par l’agent.</p>
        {!d.warmup.length ? <p className="text-sm">Aucun plan autonome configuré.</p> : <div className="space-y-2">{d.warmup.map(w => <div key={w.id} className="rounded-xl border border-border p-3 text-sm"><strong>{w.address} · {w.isp}</strong><p>Palier {w.current_day}/{w.daily_limits.length} · {w.status}</p><p className="text-muted-foreground">{w.health_reason}</p></div>)}</div>}
      </Panel>
      <Panel title="Rendement sponsors · recommandations sans IA">
        <p className="mb-3 text-sm text-muted-foreground">Revenus validés attribués aux campagnes ÷ livraisons SMTP × 1 000. Devises séparées ; les rapports Cake quotidiens ne sont pas ajoutés au journal financier. Une répartition 90/10 est proposée après 100 livraisons par offre admissible, jamais appliquée à une campagne approuvée.</p>
        {!d.yields.length ? <p className="text-sm">Pas encore de revenus attribués avec livraisons mesurées : aucun gagnant inventé.</p> : <div className="space-y-2">{d.yields.map(r => <article key={`${r.id}/${r.currency}`} className="rounded-xl border border-border p-3 text-sm"><strong>{r.name}</strong><p>{r.delivered} livraisons · eCPM {r.ecpm === null ? 'non calculable' : `${r.ecpm.toFixed(2)} ${r.currency}`} · allocation conseillée {r.allocation === null ? 'données insuffisantes / offre exclue' : `${r.allocation.toFixed(1)} %`}</p></article>)}</div>}
      </Panel>
      <Panel title="Allocation cx3 & TUNE · 90/10 dans le warm-up">
        <p className="text-sm">Le budget est calculé à l’intérieur du quota mesuré de chaque IP et FAI. Il ne fait pas progresser le warm-up et ne modifie aucune campagne approuvée.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Pill tone={d.yieldReadiness.cx3Connected?'ok':'warn'}>cx3 : {d.yieldReadiness.cx3Connected?'Connecté':'À connecter'}</Pill><Pill tone={d.yieldReadiness.tuneConnected?'ok':'warn'}>TUNE : {d.yieldReadiness.tuneConnected?'Connecté':'À connecter'}</Pill><Pill>{d.yieldReadiness.measuredOffers} offre(s) avec mesures suffisantes</Pill></div>
        <p className="mt-3 text-sm text-muted-foreground">Activation de trafic bloquée : elle nécessite des offres autorisées avec 100 livraisons et des revenus attribués, puis des campagnes multi-offres approuvées. Les revenus quotidiens Cake seuls ne prouvent pas l’eCPM d’une campagne.</p>
        <div className="mt-3 space-y-2">{d.warmupBudgets.map(b=><article key={b.id} className="rounded-xl border p-3 text-sm"><strong>{b.address} · {b.isp}</strong><p>Plafond mesuré : {b.quota} messages/jour</p>{!b.allocation.length?<p>Aucune allocation admissible · données insuffisantes ou source protégée.</p>:b.allocation.map(a=><p key={a.id}>{d.yields.find(r=>r.id===a.id)?.name??a.id} : {a.messages} messages · {a.percent.toFixed(1)} % · prévision non appliquée</p>)}</article>)}</div>
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" asChild><Link to="/dashboard/templates/$driver/connect" params={{driver:'tune'}}>Connecter TUNE</Link></Button><Button variant="outline" asChild><Link to="/dashboard/campaigns/sent">Vérifier les livraisons</Link></Button></div>
      </Panel>
      <Panel title="Garde-fous et raccordements">
        <p className="text-sm">La suppression des désabonnés, les permissions avant injection et les blocages fournisseurs restent prioritaires. Un arrêt n’annule pas les transactions SMTP déjà engagées.</p>
        <p className="mt-2 text-sm text-muted-foreground">Le coffre 149 Go, les boîtes de placement, les comptes TUNE/Affise et les tâches VPS nécessitent leurs connexions. Les alertes et le relais DMARC doivent être déployés ; aucune connexion n’est simulée.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" asChild><Link to="/dashboard/shield">Protections</Link></Button><Button variant="outline" asChild><Link to="/dashboard/shaping">Régulation FAI</Link></Button><Button variant="outline" asChild><Link to="/dashboard/warmup">Warm-up</Link></Button></div>
      </Panel>
    </>}
  </div>;
}
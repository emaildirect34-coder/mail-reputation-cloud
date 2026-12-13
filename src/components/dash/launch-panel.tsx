import { allCountries, countryName } from '@/lib/geo-targeting';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Rocket, Pause, Play, X, Users, Globe2, ShieldCheck, Clock3, Layers, Library } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { campaignSendDeadline, campaignTimeZone, scheduledInstant } from '@/lib/campaign-schedule';
import { campaignTopics, campaignTopicLabels, isCampaignTopic } from '@/lib/campaign-topics';
import { recipientDomain } from '@/lib/email-address';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Pill, DataTable } from './kit';
import { CampaignDeliveryMonitor } from './campaign-delivery-monitor';
import { CampaignConflicts } from './campaign-conflicts';
import { SenderQuotaForecast } from './sender-quota-forecast';
import { runDraftPreflight, type Check } from '@/lib/preflight.functions';
import { readSending, readCampaignVmtaPools, launchCampaign, setCampaignStatus } from '@/lib/sending.functions';
import { readContactSegments } from '@/lib/contact-insights.functions';
import { EmailTemplateLibrary } from './email-template-library';
import type { CampaignConflictsInput, CampaignLaunchInput } from '@/lib/sending.schemas';

const cls = 'h-10 w-full min-w-0 rounded-xl border border-border bg-card px-2 text-[12px]';
type Fields = { name: string; fromName: string; fromEmail: string; replyTo: string; senderProfileId: string; subject: string; body: string; ampHtml?: string; digestText?: string; schedule?: string; sendDeadline: string; scheduleMode?: string; sponsorOfferId?: string; serverId: string; vmtaPoolId: string; topic: string; sendWindowStart: string; sendWindowEnd: string; sendPriority: string; listId: string; segmentId: string; pacingScript?: string; pacingRotate?: string; pacingRate?: string; pacingUnit?: string; pacingBatch?: string; pacingPause?: string; pacingPauseUnit?: string };
type DuplicateReview = Extract<Awaited<ReturnType<typeof launchCampaign>>, { kind: 'duplicate' }>['review'];
const campaignStatuses: Record<string, string> = { queued: 'En file', paused: 'En pause', done: 'Terminée', cancelled: 'Annulée' };

function SendCard({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="studio-send-card min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
    <header className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">{icon}</span><h3 className="font-display text-base font-bold text-primary">{title}</h3></header>
    <div className="space-y-4">{children}</div>
  </section>;
}

export function LaunchPanel({ d, testMode, sponsorCountries = [], onPoolChange, onTopicChange, onServerChange, onSendWindowChange, onPriorityChange, onDeadlineChange, onAudienceChange, onDraftContentChange }: {
  d: Fields; testMode: boolean; onPoolChange: (id: string) => void; onTopicChange: (topic: string) => void;
  sponsorCountries?: string[];
  onServerChange: (id: string) => void;
  onSendWindowChange: (start: string, end: string) => void;
  onPriorityChange: (priority: string) => void;
  onDeadlineChange: (date: string) => void;
  onAudienceChange: (listId: string, segmentId: string) => void;
  onDraftContentChange: (subject: string, html: string) => void;
}) {
  const qc = useQueryClient(), read = useServerFn(readSending), launch = useServerFn(launchCampaign), status = useServerFn(setCampaignStatus);
  const q = useQuery({ queryKey: ['sending'], queryFn: () => read(), refetchInterval: 15000 });
  const readPools = useServerFn(readCampaignVmtaPools);
  const poolQuery = useQuery({ queryKey: ['campaign-vmta-pools'], queryFn: () => readPools() });
  const { listId, segmentId } = d;
  const [busy, setBusy] = useState(false);
  const readSegments = useServerFn(readContactSegments);
  const segments = useQuery({ queryKey: ['contact-segments', listId], queryFn: () => readSegments({ data: { listId } }), enabled: !!listId });
  const segmentUnavailable = !!segmentId && !segments.data?.some(segment => segment.id === segmentId);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); await qc.invalidateQueries({ queryKey: ['sending'] }); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const profile = useQuery({ queryKey: ['campaign-time-zone'], queryFn: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return campaignTimeZone(data.user?.user_metadata['campaign_time_zone'] ?? 'UTC');
  } });
  const recipientLocalTime = Boolean(d.schedule && d.scheduleMode === 'recipient');
  let scheduleLabel = '';
  let scheduleError = '';
  let accountStart: string | null = null;
  if (d.schedule && profile.data) {
    try {
      const displayZone = recipientLocalTime ? 'UTC' : profile.data;
      const instant = scheduledInstant(d.schedule, displayZone);
      if (!recipientLocalTime && Date.parse(instant) <= Date.now()) throw new Error('Choisissez une date de programmation future.');
      if (!recipientLocalTime) accountStart = instant;
      scheduleLabel = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: displayZone }).format(new Date(instant));
    } catch (error) {
      scheduleError = error instanceof Error ? error.message : 'Date de programmation invalide.';
    }
  }
  let deadlineError = '';
  if (d.sendDeadline && profile.data) {
    try { campaignSendDeadline(d.sendDeadline, profile.data, accountStart); }
    catch (error) { deadlineError = error instanceof Error ? error.message : 'Date limite invalide.'; }
  }
  const deadlineInvalid = !!d.sendDeadline && (!profile.data || !!deadlineError);
  const [sendWindowHours, setSendWindowHours] = useState<2 | 4 | 8 | undefined>();
  const [sunsetDays, setSunsetDays] = useState<'isp' | 'off' | 30 | 60 | 90 | 365>('isp');
  const [targetCountries, setTargetCountries] = useState<string[]>([]);
  const sponsorCountryKey = sponsorCountries.filter(code => allCountries.some(([iso]) => iso === code)).join(',');
  useEffect(() => { setTargetCountries(sponsorCountryKey ? sponsorCountryKey.split(',').slice(0, 30) : []); }, [d.sponsorOfferId, sponsorCountryKey]);
  const [typoApproval, setTypoApproval] = useState('');
  const [fatigueProtection, setFatigueProtection] = useState(false);
  const [monitorPlacement, setMonitorPlacement] = useState(true);
  const [monitoredCampaign, setMonitoredCampaign] = useState<string | null>(null);
  const [duplicateReview, setDuplicateReview] = useState<{ fingerprint: string; review: DuplicateReview } | null>(null);
  const preflight = useServerFn(runDraftPreflight);
  const [audit, setAudit] = useState<{ fingerprint: string; checks: Check[] } | null>(null);
  const [auditing, setAuditing] = useState(false);
  const servers = d.serverId ? [d.serverId] : [];
  const auditInput = { fromEmail: d.fromEmail, serverIds: servers, listId: listId || null, poolId: d.vmtaPoolId || null, html: d.body };
  const fingerprint = JSON.stringify(auditInput);
  async function auditDraft() {
    setAuditing(true);
    try {
      setAudit({ fingerprint, checks: await preflight({ data: auditInput }) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Audit Gmail indisponible.');
    } finally {
      setAuditing(false);
    }
  }
  const list = q.data?.lists.find(l => l.id === listId);
  const pools = poolQuery.data ?? [];
  const selectedPool = pools.find(pool => pool.id === d.vmtaPoolId);
  const poolUnavailable = !!d.vmtaPoolId && (!selectedPool || (!!d.serverId && !selectedPool.serverIds.includes(d.serverId)));
  const senderReady = !!(d.name.trim() && d.fromName.trim() && recipientDomain(d.fromEmail.trim()) && d.subject.trim());
  const serversReady = !!q.data?.servers.some(server => server.id === d.serverId);
  const windowEnabled = !!(d.sendWindowStart || d.sendWindowEnd);
  const invalidWindow = windowEnabled && (!d.sendWindowStart || !d.sendWindowEnd || d.sendWindowStart === d.sendWindowEnd);
  const forecastInput: CampaignConflictsInput | null = d.schedule ? {
    listId, segmentId: segmentId || undefined, serverIds: servers, sponsorOfferId: d.sponsorOfferId || undefined,
    schedule: d.schedule, sendDeadline: d.sendDeadline || undefined, scheduleTimeZone: profile.data ?? '', sunsetDays,
    acceptTypoExclusions: typoApproval === listId, targetCountries, sendWindowHours, recipientLocalTime,
    sendPriority: d.sendPriority === '1' ? 1 : d.sendPriority === '-1' ? -1 : 0,
    sendWindow: windowEnabled ? { start: d.sendWindowStart, end: d.sendWindowEnd } : undefined,
    weeklyDigest: !!d.digestText,
  } : null;
  const forecastDisabled = !list || !!list.quarantined_at || !serversReady || !scheduleLabel || invalidWindow || deadlineInvalid || segmentUnavailable;
  const launchData: CampaignLaunchInput = {
      sponsorOfferId: d.sponsorOfferId || undefined, name: d.name, fromName: d.fromName, fromEmail: d.fromEmail,
      replyTo: d.replyTo, subject: d.subject, html: d.body, ampHtml: d.ampHtml || undefined, digestText: d.digestText || undefined, listId, serverIds: servers, vmtaPoolId: d.vmtaPoolId || undefined, schedule: d.schedule || undefined,
      senderProfileId: d.senderProfileId || undefined,
      segmentId: segmentId || undefined,
      sendDeadline: d.sendDeadline || undefined, scheduleTimeZone: d.schedule || d.sendDeadline ? profile.data : undefined,
      sunsetDays, acceptTypoExclusions: typoApproval === listId, targetCountries,
      topic: isCampaignTopic(d.topic) ? d.topic : undefined,
      fatigueProtection: fatigueProtection && !d.digestText,
      sendWindowHours: d.schedule ? sendWindowHours : undefined, recipientLocalTime,
      sendWindow: windowEnabled ? { start: d.sendWindowStart, end: d.sendWindowEnd } : undefined,
      sendPriority: d.sendPriority === '1' ? 1 : d.sendPriority === '-1' ? -1 : 0,
      monitorPlacement,
      pacing: d.pacingScript !== 'burst' && (d.pacingScript === 'delay' || Number(d.pacingRate) > 0 || (Number(d.pacingBatch) > 0 && Number(d.pacingPause) > 0)) ? {
        script: d.pacingScript === 'delay' ? 'delay' : 'queue',
        rate: Math.max(0, Math.floor(Number(d.pacingRate) || 0)), unit: d.pacingUnit === 'hour' ? 'hour' : 'minute',
        batch: Math.max(0, Math.floor(Number(d.pacingBatch) || 0)), pause: Math.max(0, Math.floor(Number(d.pacingPause) || 0)),
        pauseUnit: d.pacingPauseUnit === 'second' ? 'second' : 'minute',
      } : undefined,
  };
  const review = duplicateReview && duplicateReview.fingerprint === JSON.stringify(launchData) ? duplicateReview.review : null;
  const submit = (confirmation?: string) => run(async () => {
    const submitted = JSON.stringify(launchData);
    const result = await launch({ data: { ...launchData, duplicateConfirmation: confirmation } });
    if (result.kind === 'duplicate') {
      setDuplicateReview({ fingerprint: submitted, review: result.review });
      if (confirmation) toast.info('Les correspondances ont changé. Vérifie le nouveau résultat.');
      return;
    }
    setDuplicateReview(null);
    toast.success(`${result.scheduledAt ? 'Envoi programmé · ' : ''}${result.total} en file · ${result.suppressed} en suppression · ${result.inactive} inactif(s) · ${result.invalid} invalide(s)`, {
      description: [
        result.fallbackTimeZones ? `${result.fallbackTimeZones} contact(s) sans fuseau ont été planifiés dans le fuseau du compte (${profile.data}).` : '',
        result.dnsUnverified ? `${result.dnsUnverified} contact(s) conservés malgré une route DNS non confirmée.` : '',
        result.typoCount ? `Dont ${result.typoCount} domaine(s) avec faute probable.` : '',
        result.roleExcluded ? `Dont ${result.roleExcluded} adresse(s) de rôle exclue(s).` : '',
        result.formatExcluded ? `${result.formatExcluded} destinataire(s) hors format choisi.` : '',
        result.buyerExcluded ? `${result.buyerExcluded} destinataire(s) ayant déjà acheté cette offre.` : '',
        result.brandExcluded ? `${result.brandExcluded} destinataire(s) ayant arrêté les offres de cette marque.` : '',
      ].filter(Boolean).join(' ') || undefined,
    });
    if (monitorPlacement || result.sendExpiresAt) setMonitoredCampaign(result.id);
    if (monitorPlacement && result.placementMonitor !== 'started') toast.warning('Campagne en attente. Le test des boîtes témoins n’a pas démarré.', {
      description: result.placementMonitor === 'migration' ? 'Appliquez la migration 0049.'
        : result.placementMonitor === 'unconfigured' ? 'Configurez Mail-Tester.' : 'Vérifiez Mail-Tester et les boîtes témoins enregistrées.',
    });
  });
  return (
    <section id="envoi" className="mb-3 scroll-mt-24 space-y-5">
      <h2 className="flex flex-wrap items-center gap-3 font-display text-lg font-bold text-primary"><Rocket className="size-5" />Audience & options d’envoi<span data-testid="engine-badge" title="Les campagnes partent uniquement par vos serveurs KumoMTA, dans les plafonds warm-up et FAI." className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Moteur : KumoMTA dédié</span></h2>
      {q.error && <p role="alert" className="text-sm text-destructive">{q.error.message}</p>}
      <SendCard title="Bibliothèque de contenus" icon={<Library className="size-5" />}><div><EmailTemplateLibrary subject={d.subject} html={d.body} onApply={onDraftContentChange} /></div></SendCard>
      <SendCard title="Audience & serveur" icon={<Users className="size-5" />}><div className="grid gap-4 sm:grid-cols-2">
        <div><span className="mb-1 block text-[11.5px] font-semibold text-muted-foreground">Liste de contacts</span>
          <select aria-label="Liste de contacts" className={cls} value={listId} onChange={e => onAudienceChange(e.target.value, '')}><option value="">Choisir une liste</option>{(q.data?.lists ?? []).map(l => <option key={l.id} value={l.id} disabled={!!l.quarantined_at}>{l.name} · {l.quarantined_at ? 'En quarantaine' : `${l.active} actifs`}</option>)}</select></div>
        {(!!segments.data?.length || !!segmentId) && <label className="grid gap-1 text-xs font-semibold">Segment de la liste
          <select className={cls} value={segmentId} onChange={event => onAudienceChange(listId, event.target.value)}>
            <option value="">Toute la liste</option>
            {segmentUnavailable && <option value={segmentId} disabled>{segments.isPending ? 'Chargement du segment…' : 'Segment indisponible'}</option>}
            {segments.data?.map(segment => <option key={segment.id} value={segment.id}>{segment.name}</option>)}
          </select>
        </label>}
        <label className="space-y-1"><span className="block text-[11.5px] font-semibold text-muted-foreground">Serveur d’envoi</span>
          <select className={cls} value={d.serverId} disabled={busy || q.isPending} onChange={e => onServerChange(e.target.value)}>
            <option value="">{q.isPending ? 'Chargement des serveurs…' : 'Choisir le serveur de cette campagne'}</option>
            {d.serverId && !serversReady && <option value={d.serverId} disabled>Serveur enregistré indisponible</option>}
            {(q.data?.servers ?? []).map(server => <option key={server.id} value={server.id}>{server.label}</option>)}
          </select>
        </label>

      </div>
      {q.data?.servers.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Aucun serveur avec agent. <Link to="/dashboard/servers" className="text-primary underline">Ajouter un serveur</Link></p>}
      {!!q.data?.lists.length && <div className="mt-4 overflow-x-auto">
        <DataTable cols={['Liste source', 'Contacts actifs', 'État', 'Sélection']} rows={q.data.lists.map(source => [
          source.name, source.active.toLocaleString('fr-FR'), <Pill tone={source.quarantined_at ? 'warn' : 'ok'}>{source.quarantined_at ? 'En quarantaine' : 'Disponible'}</Pill>,
          <Button size="sm" variant={listId === source.id ? 'default' : 'outline'} disabled={!!source.quarantined_at || busy} onClick={() => onAudienceChange(source.id, '')}>{listId === source.id ? 'Sélectionnée' : 'Sélectionner'}</Button>,
        ])} />
      </div>}
      </SendCard>
      <SendCard title="Distribution & priorité" icon={<Layers className="size-5" />}>
      <label className="grid gap-1 text-sm">
        Priorité dans la file d’envoi
        <select className={cls} value={d.sendPriority} onChange={event => onPriorityChange(event.target.value)}>
          <option value="1">Haute</option><option value="0">Normale</option><option value="-1">Basse</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Pool VMTA marketing
        <select className={cls} value={d.vmtaPoolId} onChange={event => onPoolChange(event.target.value)}>
          <option value="">Pool par défaut</option>
          {d.vmtaPoolId && !selectedPool && <option value={d.vmtaPoolId}>Pool indisponible</option>}
          {pools.map(pool => <option key={pool.id} value={pool.id}>{pool.name}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">Le pool choisi doit disposer d’une IPv4 utilisable sur le serveur sélectionné.</span>
        {poolUnavailable && <span className="text-xs text-destructive">Ce pool est indisponible pour ce serveur.</span>}
        {poolQuery.error && <span role="alert" className="text-xs text-destructive">Impossible de charger les pools.</span>}
      </label>
      <label className="grid gap-1 text-sm">
        Thème de la campagne
        <select className={cls} value={d.topic} onChange={event => onTopicChange(event.target.value)}>
          <option value="">Sans thème</option>
          {campaignTopics.map(topic => <option key={topic} value={topic}>{campaignTopicLabels[topic]}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">Un thème applique les centres d’intérêt choisis par les destinataires.</span>
      </label>
      </SendCard>
      <SendCard title="Ciblage géographique" icon={<Globe2 className="size-5" />}>
      <div className="grid gap-3 text-sm">
        <label htmlFor="target-country" className="font-display text-[15px] font-bold text-primary">Région ciblée</label>
        <select id="target-country" className={cls} value="" onChange={e => {
          const code = e.target.value;
          if (code === 'ALL') setTargetCountries([]);
          else if (code && !targetCountries.includes(code) && targetCountries.length < 30) setTargetCountries([...targetCountries, code]);
        }}>
          <option value="">{targetCountries.length ? 'Ajouter un pays…' : 'Tous les pays'}</option>
          <option value="ALL">Tous les pays</option>
          {allCountries.map(([code, label]) => <option key={code} value={code} disabled={targetCountries.includes(code)}>{label}</option>)}
        </select>
        <div className="flex flex-wrap gap-1.5">
          {!targetCountries.length && <span className="rounded-full border border-border px-2.5 py-1 text-xs">Tous les pays</span>}
          {targetCountries.map(code => <button key={code} type="button" aria-label={`Retirer ${countryName(code)}`} onClick={() => setTargetCountries(targetCountries.filter(item => item !== code))}
            className="rounded-full bg-primary px-2.5 py-1 text-xs text-primary-foreground">{countryName(code)} ×</button>)}
        </div>
        <span className="text-xs text-muted-foreground">Le pays d’un contact est détecté lors d’un clic vérifié sur un lien de suivi. Avec un pays choisi, les contacts dont le pays est inconnu ou différent sont écartés.</span>
        {sponsorCountryKey && <span className="text-xs text-muted-foreground">Pays du sponsor préremplis. Toute modification reste soumise à ses conditions.</span>}
      </div>
      </SendCard>
      <SendCard title="Protections & contrôle Gmail" icon={<ShieldCheck className="size-5" />}>
      {list?.quarantined_at && <p role="alert" className="mt-2 text-xs text-destructive">Liste en quarantaine. {list.quarantine_reason}</p>}
      <div className="space-y-3">
        <Button size="sm" variant="outline" disabled={auditing || !d.fromEmail.trim() || !servers.length} onClick={() => void auditDraft()}>
          {auditing ? 'Audit en cours…' : 'Vérifier la configuration Gmail'}
        </Button>
        {audit?.fingerprint === fingerprint && <DataTable cols={['Contrôle Gmail', 'Résultat', 'Détail']} rows={audit.checks.map(check => [
          check.name, <Pill tone={check.tone}>{check.tone === 'ok' ? 'Vérifié' : check.tone === 'bad' ? 'À corriger' : 'À confirmer'}</Pill>, check.detail,
        ])} />}
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
        <input type="checkbox" checked={monitorPlacement} onChange={event => setMonitorPlacement(event.target.checked)} />
        <span>Tester avant d’envoyer. Chaque fournisseur reste en attente jusqu’à validation de ses boîtes témoins.</span>
      </label>
      <label className="grid gap-1 text-sm">
        Filtrage des contacts sans engagement
        <select className={cls} value={sunsetDays} onChange={e => {
          const value = e.target.value;
          setSunsetDays(value === 'off' ? 'off' : value === '30' ? 30 : value === '60' ? 60 : value === '90' ? 90 : value === '365' ? 365 : 'isp');
        }}>
          <option value="isp">Automatique par fournisseur (30, 60 ou 90 jours)</option>
          <option value="off">Désactivé</option>
          <option value="30">Écarter après 30 jours</option>
          <option value="60">Écarter après 60 jours</option>
          <option value="90">Écarter après 90 jours</option>
          <option value="365">Écarter après 365 jours</option>
        </select>
        <span className="text-xs text-muted-foreground">En mode automatique, Gmail et Yahoo suivent un délai de 30 jours, Orange, SFR et Free de 60 jours, et les autres fournisseurs de 90 jours. Les contacts sans ancienne livraison restent éligibles.</span>
      </label>
      <label className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
        <input type="checkbox" checked={!!listId && typoApproval === listId} disabled={!listId} onChange={event => setTypoApproval(event.target.checked ? listId : '')} />
        Confirmer l’exclusion des domaines avec une faute probable si leur proportion est élevée.
      </label>
      <p className="mt-2 text-xs text-muted-foreground">Les adresses mal formées et les domaines dont l’absence de route mail est confirmée sont écartés de la campagne. Le contrôle DNS est limité aux domaines les plus fréquents.</p>
      {!d.digestText && <label className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
        <input type="checkbox" checked={fatigueProtection} onChange={event => setFatigueProtection(event.target.checked)} />
        <span>Espacer les envois aux destinataires très sollicités. Sans clic récent enregistré, les envois de cette campagne sont écartés pendant 14 ou 30 jours selon la fréquence passée.</span>
      </label>}
      </SendCard>
      <SendCard title="Horaires & date limite" icon={<Clock3 className="size-5" />}>
      {d.schedule && <label className="grid gap-1 text-sm">
        Étaler l’envoi après le départ programmé
        <select className={cls} value={sendWindowHours ?? ''} onChange={e => {
          const hours = Number(e.target.value);
          setSendWindowHours(hours === 2 || hours === 4 || hours === 8 ? hours : undefined);
        }}>
          <option value="">Mise en file à l’heure programmée</option>
          <option value="2">Répartir sur 2 heures</option>
          <option value="4">Répartir sur 4 heures</option>
          <option value="8">Répartir sur 8 heures</option>
        </select>
      </label>}
      <fieldset className=" space-y-2 text-sm">
        <legend className="font-medium">Plage horaire autorisée</legend>
        <div className="grid grid-cols-2 gap-2">
          <label>Début<input className={cls} type="time" value={d.sendWindowStart} onChange={event => onSendWindowChange(event.target.value, d.sendWindowEnd)} /></label>
          <label>Fin<input className={cls} type="time" value={d.sendWindowEnd} onChange={event => onSendWindowChange(d.sendWindowStart, event.target.value)} /></label>
        </div>
        <p className="text-xs text-muted-foreground">Facultatif. Heure locale du destinataire, avec le fuseau du compte en secours.</p>
        {invalidWindow && <p role="alert" className="text-xs text-destructive">Renseignez deux heures différentes.</p>}
      </fieldset>
      {d.schedule && <p className="mt-2 text-sm" role="status">
        {q.data?.supportsScheduling === false ? 'La programmation nécessite la mise à jour de la base de données.' : scheduleError || (scheduleLabel
          ? recipientLocalTime
            ? `Envoi prévu le ${scheduleLabel}, à l’heure locale de chaque destinataire. Les contacts sans fuseau utilisent celui du compte (${profile.data}).`
            : `Envoi prévu le ${scheduleLabel} (${profile.data}).`
          : profile.error?.message || 'Chargement du fuseau horaire…')}
      </p>}
      <label className="grid gap-1 text-sm">
        Date limite d’envoi
        <Input className={cls} type="datetime-local" value={d.sendDeadline} onChange={event => onDeadlineChange(event.target.value)} />
        <span className="text-xs text-muted-foreground">Facultative{profile.data ? ' · ' + profile.data : ''}. À cette heure, les messages encore en attente d’une autorisation d’envoi expirent.</span>
      </label>
      {deadlineError && <p role="alert" className="mt-1 text-sm text-destructive">{deadlineError}</p>}
      {!!d.sendDeadline && !deadlineError && profile.error && <p role="alert" className="mt-1 text-sm text-destructive">{profile.error.message}</p>}
      {forecastInput && <>
        <CampaignConflicts disabled={forecastDisabled} input={forecastInput} />
        <SenderQuotaForecast disabled={forecastDisabled || !recipientDomain(d.fromEmail.trim())} input={{ ...forecastInput, fromEmail: d.fromEmail }} />
      </>}
      </SendCard>
      <SendCard title="Validation de l’envoi" icon={<Rocket className="size-5" />}>
      <p className="mt-2 text-[12px] text-muted-foreground">{testMode ? 'Désactivez le Mode Test pour lancer un envoi réel. ' : ''}Les adresses désinscrites ou en liste de suppression sont retirées automatiquement. Un lien de désinscription en un clic est ajouté à chaque email.{list ? ` Liste choisie : ${list.active} contact(s) actif(s).` : ''} <Link to="/dashboard/suppression" className="text-primary underline">Gérer les listes</Link></p>
<div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">        <Button disabled={busy || testMode || !list || !!list.quarantined_at || !serversReady || !senderReady || invalidWindow || deadlineInvalid || d.body.trim().length < 20 || poolUnavailable || segmentUnavailable || (!!d.schedule && (!q.data?.supportsScheduling || !scheduleLabel))} onClick={() => void submit()}><Rocket className="h-4 w-4" /> {d.schedule ? 'Valider et programmer' : 'Lancer l’envoi'}</Button></div>
      </SendCard>
      {!!q.data?.campaigns.length && <SendCard title="Campagnes & suivi" icon={<Layers className="size-5" />}><div className="overflow-x-auto"><DataTable cols={['Campagne', 'Objet', 'Programmation', 'Envoyés', 'En file', 'Échecs', 'Exclus', 'État', '']} rows={q.data.campaigns.map(c => [c.name, c.subject, c.scheduled_at ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: profile.data ?? 'UTC' }).format(new Date(c.scheduled_at)) + ' (' + (profile.data ?? 'UTC') + ')' : '—', String(c.sent), String(c.queued), String(c.failed), String(c.suppressed),
        <Pill tone={c.status === 'done' ? 'ok' : c.status === 'queued' ? 'warn' : 'neutral'}>{c.status === 'queued' && c.scheduled_at && Date.parse(c.scheduled_at) > Date.now() ? 'Planifiée' : ({ queued: 'En cours', paused: 'En pause', done: 'Terminée', cancelled: 'Annulée' } as Record<string, string>)[c.status] ?? c.status}</Pill>,
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => setMonitoredCampaign(c.id)} aria-label={`Suivi de ${c.name}`}>Suivi</Button>
          {c.status !== 'done' && c.status !== 'cancelled' && <>
            {c.status === 'queued' ? <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => status({ data: { id: c.id, status: 'paused' } }))}><Pause className="h-3 w-3" /></Button> : <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => status({ data: { id: c.id, status: 'queued' } }))}><Play className="h-3 w-3" /></Button>}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => status({ data: { id: c.id, status: 'cancelled' } }))}><X className="h-3 w-3" /></Button>
          </>}
        </div>])} /></div></SendCard>}
      <CampaignDeliveryMonitor id={monitoredCampaign} close={() => setMonitoredCampaign(null)} />
      <Dialog open={!!review} onOpenChange={open => { if (!open && !busy) setDuplicateReview(null); }}>
        <DialogContent className="max-h-[85dvh] max-w-4xl overflow-auto">
          <DialogTitle>Campagne potentiellement en double</DialogTitle>
          <DialogDescription>
            {review?.overlap.toLocaleString('fr-FR')} destinataire(s) du brouillon figurent déjà dans les campagnes ci-dessous. Vérifie le chevauchement avant de continuer.
          </DialogDescription>
          {review && <>
            <DataTable cols={['Campagne', 'Date prévue ou création', 'État', 'Correspondance', 'Destinataires communs']} rows={review.campaigns.map(campaign => [
              campaign.name,
              new Date(campaign.scheduled_at ?? campaign.created_at).toLocaleString('fr-FR', { timeZone: profile.data ?? 'UTC' }),
              campaignStatuses[campaign.status] ?? campaign.status,
              [campaign.same_body ? 'Même contenu HTML' : '', campaign.same_offer ? 'Même offre sponsor' : ''].filter(Boolean).join(' · '),
              campaign.overlap.toLocaleString('fr-FR'),
            ])} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setDuplicateReview(null)}>Revoir la campagne</Button>
              <Button disabled={busy} onClick={() => void submit(review.token)}>
                {busy ? 'Vérification…' : d.schedule ? 'Confirmer et programmer' : 'Confirmer et lancer'}
              </Button>
            </div>
          </>}
        </DialogContent>
      </Dialog>
    </section>
  );
}

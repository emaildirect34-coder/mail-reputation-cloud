import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pill } from './kit';
import { fotboAction, fotboState, fotboConsoleOutput, fotboImageList, fotboPtr } from '@/lib/fotbo.functions';
import { primaryInterface } from '@/lib/infrastructure.schemas';

type Action = 'reboot' | 'start' | 'stop' | 'rebuild';
const labels: Record<Action, string> = { reboot: 'Redémarrer', start: 'Démarrer', stop: 'Arrêter', rebuild: 'Réinstaller l’OS' };
const isUp = (s: string) => /active|running|en marche/i.test(s);
const isDown = (s: string) => /shutoff|stopped|arrêt/i.test(s);
type Step = { label: string; state: 'wait' | 'run' | 'ok' | 'bad' };

export function FotboControls({ serverId, ips, primaryIpv4, admin, agentFresh }: { serverId: string; ips: { id: string; address: string; rdns: string | null }[]; primaryIpv4: string | null; admin: boolean; agentFresh: boolean }) {
  const primary = primaryInterface(ips, primaryIpv4);
  const secondary = ips.filter(ip => ip.id !== primary?.id);
  const act = useServerFn(fotboAction), state = useServerFn(fotboState), cons = useServerFn(fotboConsoleOutput), imgs = useServerFn(fotboImageList);
  const [pending, setPending] = useState<Action | null>(null), [image, setImage] = useState(''), [confirm, setConfirm] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]), [watch, setWatch] = useState<Action | null>(null), [output, setOutput] = useState('');
  const status = useQuery({ queryKey: ['fotbo-state', serverId], queryFn: () => state({ data: { serverId } }), enabled: admin, refetchInterval: watch ? 5000 : 30000 });
  const images = useQuery({ queryKey: ['fotbo-images', serverId], queryFn: () => imgs({ data: { serverId } }), enabled: admin && pending === 'rebuild', staleTime: 600000 });
  const set = (i: number, s: Step['state']) => setSteps(p => p.map((x, j) => (j === i ? { ...x, state: s } : x)));
  const m = useMutation({ mutationFn: act, onSuccess: r => { set(0, 'ok'); set(1, 'run'); toast(r.detail); setWatch(pending); setPending(null); setConfirm(false); }, onError: e => { set(0, 'bad'); toast.error(e.message); } });
  const c = useMutation({ mutationFn: cons, onSuccess: r => setOutput(r.output || 'Console vide.'), onError: e => toast.error(e.message) });
  const current = status.data?.status ?? '';
  useEffect(() => {
    if (!watch || !current) return;
    const reached = watch === 'stop' ? isDown(current) : isUp(current);
    if (reached) { set(1, 'ok'); if (watch === 'stop') { setWatch(null); } else set(2, agentFresh && watch !== 'rebuild' ? 'ok' : 'run'); }
    if (reached && watch !== 'stop' && agentFresh && watch !== 'rebuild') setWatch(null);
  }, [current, watch, agentFresh]);
  function launch(a: Action) {
    setSteps([{ label: 'Ordre envoyé à l’API Fotbo', state: 'run' }, { label: a === 'stop' ? 'VPS arrêté chez Fotbo' : 'VPS en marche chez Fotbo', state: 'wait' }, ...(a === 'stop' ? [] : [{ label: a === 'rebuild' ? 'Agent KumoMTA à réinstaller (disque effacé)' : 'Signal de l’agent KumoMTA', state: 'wait' as const }])]);
    m.mutate({ data: { serverId, action: a, confirm: true, ...(a === 'rebuild' ? { image } : {}) } });
  }
  return <div className="mt-4 rounded-xl border p-4">
    <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Contrôle Fotbo</h3><Pill tone={isUp(current) ? 'ok' : 'warn'}>{status.isLoading ? 'Lecture…' : current || 'État inconnu'}</Pill></div>
    <div className="mt-3 flex flex-wrap gap-2">{(Object.keys(labels) as Action[]).map(a => <Button key={a} size="sm" variant={a === 'rebuild' || a === 'stop' ? 'outline' : 'default'} disabled={!admin || m.isPending} onClick={() => { setPending(a); setConfirm(false); }}>{labels[a]}</Button>)}<Button size="sm" variant="outline" disabled={!admin || c.isPending} onClick={() => c.mutate({ data: { serverId } })}>Voir la console</Button></div>
    {pending && <div className="mt-3 space-y-2 rounded-lg bg-muted/40 p-3 text-sm">
      {pending === 'rebuild' && <><label htmlFor={`img-${serverId}`}>Image OS</label><select id={`img-${serverId}`} className="h-10 w-full rounded-md border bg-background px-3" value={image} onChange={e => setImage(e.target.value)}><option value="">{images.isLoading ? 'Chargement…' : 'Choisir une image'}</option>{images.data?.images.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select>{images.error && <p role="alert">{images.error.message}</p>}<p className="text-destructive">Le disque sera entièrement effacé. Il faudra réinstaller l’agent KumoMTA ensuite.</p></>}
      <label className="flex items-start gap-2"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} /><span>Je confirme : {labels[pending]} ce VPS.</span></label>
      <div className="flex gap-2"><Button size="sm" disabled={!confirm || m.isPending || (pending === 'rebuild' && !image)} onClick={() => launch(pending)}>Confirmer · {labels[pending]}</Button><Button size="sm" variant="outline" onClick={() => setPending(null)}>Annuler</Button></div>
    </div>}
    {steps.length > 0 && <ol aria-label="Suivi des étapes" className="mt-3 space-y-1 text-sm">{steps.map((s, i) => <li key={i} className="flex items-center gap-2"><Pill tone={s.state === 'ok' ? 'ok' : s.state === 'bad' ? 'bad' : 'warn'}>{s.state === 'ok' ? 'Fait' : s.state === 'bad' ? 'Échec' : s.state === 'run' ? 'En cours' : 'En attente'}</Pill>{s.label}</li>)}</ol>}
    {output && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted/40 p-3 text-xs">{output}</pre>}
    <section aria-label="PTR du serveur" className="mt-4 space-y-2 rounded-lg border p-3">
      <h4 className="font-semibold">Reverse DNS (PTR) du serveur</h4>
      <p className="text-sm text-muted-foreground">Ce nom s’applique à l’IPv4 principale du VPS : {primaryIpv4 ?? 'non renseignée'}. Le nom doit aussi pointer vers cette IP dans votre DNS.</p>
      {primary ? <PtrRow key={primary.id} serverId={serverId} ip={primary} admin={admin} primary /> : <p role="status" className="text-sm">Synchronisez l’inventaire : l’IP principale n’est pas confirmée parmi les interfaces actives.</p>}
      {!!secondary.length && <details><summary className="cursor-pointer text-sm">PTR des IP supplémentaires ({secondary.length})</summary><div className="mt-3 space-y-3">{secondary.map(ip => <PtrRow key={ip.id} serverId={serverId} ip={ip} admin={admin} />)}</div></details>}
    </section>
  </div>;
}
function PtrRow({ serverId, ip, admin, primary = false }: { serverId: string; ip: { id: string; address: string; rdns: string | null }; admin: boolean; primary?: boolean }) {
  const qc = useQueryClient();
  const fn = useServerFn(fotboPtr), [host, setHost] = useState(ip.rdns ?? '');
  const m = useMutation({ mutationFn: (input: { data: { serverId: string; ipId: string; hostname: string } }) => fn(input), onSuccess: (r, variables) => { if (r.confirmed) { void qc.invalidateQueries({ queryKey: ['infrastructure'] }); toast.success(`PTR confirmé : ${ip.address} → ${variables.data.hostname}`); } else toast.warning('Fotbo a accepté, mais la relecture ne confirme pas encore le PTR.'); }, onError: e => toast.error(e.message) });
  return <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={e => { e.preventDefault(); m.mutate({ data: { serverId, ipId: ip.id, hostname: host } }); }}><div className="min-w-0"><label htmlFor={`ptr-${ip.id}`} className="text-sm">{primary ? 'Nom PTR du serveur' : `PTR de ${ip.address}`}</label><Input id={`ptr-${ip.id}`} value={host} placeholder="mta1.votredomaine.com" onChange={e => setHost(e.target.value)} /></div><Button className="self-end" size="sm" disabled={!admin || !host || m.isPending}>Changer le PTR</Button></form>;
}

import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Copy, RefreshCw, Save, Terminal, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader, Panel, Pill, Stat, DataTable } from '@/components/dash/kit';
import { readInfrastructure, issueAgentToken, bindDomainServer, listDomainBindings } from '@/lib/infrastructure.functions';
import { declareServer } from '@/lib/providers.functions';
import { listDomains } from '@/lib/domains.functions';
import { DeliveryNav } from '@/components/dash/delivery-workspace';

export const Route = createFileRoute('/dashboard/servers_/install')({
  head: () => ({ meta: [
    { title: 'Installation simple — Email Direct' },
    { name: 'description', content: 'Préparez et suivez l’installation de KumoMTA sur vos serveurs d’envoi.' },
    { property: 'og:title', content: 'Installation simple — Email Direct' },
    { property: 'og:description', content: 'Serveur, domaines, interfaces et état réel de l’agent sur une seule page.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: Installer,
});
const selectClass = 'h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm';
function Installer() {
  const qc = useQueryClient();
  const read = useServerFn(readInfrastructure), domainsFn = useServerFn(listDomains), bindingsFn = useServerFn(listDomainBindings);
  const declare = useServerFn(declareServer), issue = useServerFn(issueAgentToken), bind = useServerFn(bindDomainServer);
  const q = useQuery({ queryKey: ['infrastructure', 'servers'], queryFn: () => read({ data: { path: '/dashboard/servers' } }), refetchInterval: 15000 });
  const admin = q.data?.isAdmin === true;
  const domains = useQuery({ queryKey: ['domains'], queryFn: () => domainsFn(), enabled: admin });
  const bindings = useQuery({ queryKey: ['domain-bindings'], queryFn: () => bindingsFn(), enabled: admin, refetchInterval: 15000 });
  const [serverId, setServerId] = useState(''), [name, setName] = useState(''), [ip, setIp] = useState(''), [provider, setProvider] = useState('fotbo'), [domainId, setDomainId] = useState('');
  const [command, setCommand] = useState(''), [replace, setReplace] = useState(false), [notes, setNotes] = useState<string[]>([]);
  const servers = q.data?.servers ?? [], server = servers.find(s => s.id === serverId);
  const agent = q.data?.agents.find(a => a.server_id === serverId);
  const domain = domains.data?.find(d => d.id === domainId);
  const ips = (q.data?.ips ?? []).filter(i => i.server_id === serverId && i.active);
  const linked = (bindings.data ?? []).filter(b => b.server_id === serverId);
  const seen = !!agent?.last_seen && Date.now() - Date.parse(agent.last_seen) < 5 * 60000;
  const synced = seen && !!agent?.config_hash && agent.config_hash === agent.applied_hash;
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['infrastructure'] }), qc.invalidateQueries({ queryKey: ['domain-bindings'] })]); };
  const add = useMutation({ mutationFn: declare, onSuccess: async r => { setServerId(r.id); setNotes(n => [...n, 'Serveur enregistré dans l’inventaire. Installation non démarrée.']); await refresh(); }, onError: e => toast.error(e.message) });
  const link = useMutation({ mutationFn: bind, onSuccess: async () => { setNotes(n => [...n, 'Domaine associé. Installation DKIM en attente de confirmation par l’agent.']); await refresh(); }, onError: e => toast.error(e.message) });
  const token = useMutation({ mutationFn: issue, onSuccess: async r => { setCommand(`curl -fsSL https://mail-reputation-cloud.lovable.app/api/public/agent/install.sh | sudo KAG_TOKEN='${r.token}' bash`); setReplace(false); setNotes(n => [...n, 'Commande préparée. Exécutez-la une fois sur le VPS ; aucune installation à distance lancée ici.']); await refresh(); }, onError: e => toast.error(e.message) });
  const busy = add.isPending || token.isPending || link.isPending;
  function choose(id: string) { setServerId(id); setCommand(''); setReplace(false); setDomainId(''); setNotes([]); }
  return <>
    <PageHeader title="Installation simple" desc="Votre serveur d’envoi, sa configuration et son suivi sur une seule page." action={<Button asChild variant="outline"><Link to="/dashboard/providers">Comptes fournisseurs</Link></Button>} />
    <DeliveryNav/>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4"><Stat label="Serveurs enregistrés" value={String(servers.length)} /><Stat label="Interfaces sélectionnées" value={String(ips.length)} /><Stat label="Domaines associés" value={String(linked.length)} /><Stat label="Agent sélectionné" value={seen ? 'Connecté' : 'Non confirmé'} /></div>
    {q.error && <p role="alert" className="text-destructive">{q.error.message}</p>}
    {q.isLoading && <p role="status">Chargement de l’inventaire…</p>}
    <Panel title="1. Informations générales">
      <div className="mb-5"><Label htmlFor="installer-server">Serveur existant</Label><select id="installer-server" className={selectClass} value={serverId} onChange={e => choose(e.target.value)}><option value="">Déclarer un nouveau serveur</option>{servers.map(s => <option key={s.id} value={s.id}>{s.label} · {s.ipv4 ?? 'IP en attente'} · {s.provider}</option>)}</select></div>
      {!serverId ? <form className="grid gap-4 md:grid-cols-3" onSubmit={e => { e.preventDefault(); add.mutate({ data: { label: name, ipv4: ip, provider } }); }}>
        <div><Label htmlFor="installer-provider">Fournisseur</Label><select id="installer-provider" className={selectClass} value={provider} onChange={e => setProvider(e.target.value)}>{['fotbo', 'linode', 'vultr', 'hetzner', 'digitalocean', 'hostinger', 'ovh', 'autre'].map(p => <option key={p} value={p}>{p === 'fotbo' ? 'Fotbo' : p}</option>)}</select></div>
        <div><Label htmlFor="installer-name">Nom du serveur</Label><Input id="installer-name" required value={name} onChange={e => setName(e.target.value)} placeholder="srv-kumo-01" /></div>
        <div><Label htmlFor="installer-ip">IP principale publique</Label><Input id="installer-ip" required value={ip} onChange={e => setIp(e.target.value)} placeholder="IPv4 du VPS" /></div>
        <p className="text-sm text-muted-foreground md:col-span-3">Déclarez uniquement un VPS que vous possédez. Pour Fotbo, connectez votre compte puis synchronisez vos serveurs depuis Serveurs VPS.</p>
        <Button disabled={!admin || busy} type="submit"><Save className="h-4 w-4" /> Enregistrer le serveur</Button>
      </form> : <div className="grid gap-4 md:grid-cols-3"><div><Label>Fournisseur</Label><p>{server?.provider ?? '—'}</p></div><div><Label>Nom du serveur</Label><p>{server?.label ?? '—'}</p></div><div><Label>IP principale</Label><p>{server?.ipv4 ?? 'En attente du fournisseur'}</p></div></div>}
      <div className="mt-5 grid gap-4 border-t pt-4 md:grid-cols-3"><div><Label>Installation initiale</Label><p className="text-sm">Session SSH sur votre VPS · utilisateur root / sudo</p></div><div><Label>Moteur</Label><p className="text-sm">KumoMTA · dépôt officiel</p></div><div><Label>SMTP / contrôle local</Label><p className="text-sm">Port 25 · interface de contrôle 127.0.0.1:8000</p></div></div>
      <details className="mt-4 rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">Connexion SSH directe : service à raccorder</summary><p className="mt-2 text-muted-foreground">Tester ou réparer SSH depuis le site nécessite un exécuteur sécurisé sur VPS. Aucun mot de passe ni clé privée n’est demandé ici. Vous pouvez déjà installer l’agent avec la commande préparée en bas.</p><div className="mt-3 flex flex-wrap gap-2"><Button disabled variant="outline">Tester la connexion SSH</Button><Button disabled variant="outline">Réparer la connexion SSH</Button></div></details>
    </Panel>
    <Panel title="2. Configuration de l’installateur">
      <div className="grid items-end gap-4 md:grid-cols-3"><div className="md:col-span-2"><Label htmlFor="installer-domain">Domaine à associer</Label><select id="installer-domain" value={domainId} onChange={e => setDomainId(e.target.value)} className={selectClass}><option value="">Choisir un domaine enregistré</option>{(domains.data ?? []).map(d => <option key={d.id} value={d.id}>{d.domain}</option>)}</select></div><Button variant="outline" disabled={!admin || !serverId || !domainId || busy} onClick={() => link.mutate({ data: { serverId, domainId } })}>Associer le domaine</Button></div>
      {domains.error && <p role="alert" className="mt-2 text-destructive">{domains.error.message}</p>}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">{['SPF', 'DMARC', 'DKIM', 'MX'].map(key => { const matches = Object.entries(domain?.checks ?? {}).filter(([k]) => k.toUpperCase().includes(key)); const ok = matches.length > 0 && matches.every(([, v]) => v.ok); return <div key={key} className="rounded-lg border p-3"><p className="mb-2 font-medium">{key}</p><Pill tone={ok ? 'ok' : 'warn'}>{ok ? 'DNS vérifié' : 'À vérifier'}</Pill></div>; })}</div>
      <details open className="mt-4 rounded-lg border p-4"><summary className="cursor-pointer font-semibold">Configuration DKIM & sécurité</summary><div className="mt-3 grid gap-4 md:grid-cols-3"><div><Label>Sélecteurs</Label><p className="break-all text-sm">{domain ? `${domain.selector_a} / ${domain.selector_b}` : 'Sélectionnez un domaine'}</p></div><div><Label>Clés / signature</Label><p className="text-sm">Double RSA 2048 bits · SHA-256</p></div><div><Label>Installation des clés</Label><Pill tone={linked.some(b => b.domain_id === domainId && b.status === 'installed') ? 'ok' : 'warn'}>{linked.some(b => b.domain_id === domainId && b.status === 'installed') ? 'Confirmée par l’agent' : 'Non confirmée'}</Pill></div></div><p className="mt-3 text-sm text-muted-foreground">Les clés privées sont récupérées par l’agent, jamais téléchargées ici. DNS publié et signature effectivement installée sont deux contrôles distincts.</p></details>
      <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" asChild><Link to="/dashboard/domains">Publier et vérifier les DNS</Link></Button><Button variant="outline" asChild><Link to="/dashboard/shaping">Régulation & protections</Link></Button></div>
      <p className="mt-3 text-sm text-muted-foreground">Pas de proxy d’envoi ni de modification automatique du mot de passe SSH. Une réinstallation ne doit pas contourner les pauses protectrices.</p>
    </Panel>
    <Panel title="3. Interfaces réseau & VMTA" action={<Button size="sm" variant="outline" asChild><Link to="/dashboard/servers">Synchroniser les IP</Link></Button>}>
      <p className="mb-4 text-sm text-muted-foreground">Adresses réellement enregistrées pour le serveur sélectionné. Ajouter une IP dans un formulaire ne l’alloue pas chez le fournisseur.</p>
      <DataTable cols={['IP publique', 'Version', 'PTR (rDNS)', 'Pool VMTA', 'État']} rows={ips.map(i => [i.address, `IPv${i.family}`, i.rdns ?? 'Non vérifié', q.data?.pools.find(p => p.id === i.pool_id)?.name ?? 'Sans pool', <Pill key={i.id} tone={i.quarantined_at ? 'bad' : 'neutral'}>{i.quarantined_at ? 'Quarantaine' : 'Enregistrée'}</Pill>])} />
      {!ips.length && <p className="mt-3 text-sm text-muted-foreground">Sélectionnez un serveur et synchronisez son inventaire pour afficher ses interfaces.</p>}
      <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" asChild><Link to="/dashboard/ips">Gérer les interfaces</Link></Button><Button variant="outline" asChild><Link to="/dashboard/pools">Affecter les pools VMTA</Link></Button></div>
    </Panel>
    <Panel title="4. Journal & installation" action={<Button size="sm" variant="outline" onClick={() => refresh()}><RefreshCw className="h-4 w-4" /> Actualiser</Button>}>
      <div role="log" aria-label="Journal d’installation" className="min-h-36 space-y-2 rounded-lg border bg-muted/40 p-4 font-mono text-xs">
        <p>{serverId ? `Serveur : ${server?.label ?? 'chargement'}` : 'En attente de sélection du serveur.'}</p>
        {notes.map((note, i) => <p key={i}>{note}</p>)}
        <p>Dernier contact : {agent?.last_seen ? new Date(agent.last_seen).toLocaleString('fr-FR') : 'Aucun contact confirmé'}</p>
        <p>Configuration : {synced ? 'Appliquée et confirmée' : 'Non confirmée'}</p>
        {agent?.last_error && <p className="break-all text-destructive">Erreur agent : {agent.last_error}</p>}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Suivi actualisé toutes les 15 secondes. Ce journal montre les confirmations reçues, pas une console SSH simulée.</p>
      {agent && <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} />Je confirme la réinstallation : l’ancien jeton de cet agent sera invalidé.</label>}
      <div className="mt-4 flex flex-wrap gap-3"><Button className="bg-neon-green text-background hover:bg-neon-green/90" disabled={!admin || !serverId || server?.status === 'absent' || busy || (!!agent && !replace)} onClick={() => token.mutate({ data: { id: serverId, confirm: replace } })}><Terminal className="h-4 w-4" /> {busy ? 'Préparation…' : 'Préparer l’installation'}</Button><Button asChild variant="outline"><Link to="/dashboard/marketplace">Créer un VPS avec installation automatique</Link></Button></div>
      {command && <div className="mt-4 rounded-lg border p-4"><p className="mb-3 text-sm font-medium">À exécuter une seule fois dans votre session SSH. Cette commande contient un jeton privé : ne la partagez pas.</p><code className="block break-all text-xs">{command}</code><Button className="mt-3" size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(command).then(() => toast.success('Commande copiée')).catch(() => toast.error('Copie indisponible.'))}><Copy className="h-4 w-4" /> Copier la commande</Button><p className="mt-3 text-sm text-muted-foreground">Le site publié doit être à jour avant l’installation. Le serveur sera confirmé uniquement après sa première remontée.</p></div>}
      <div className="mt-4 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /><Pill tone={synced ? 'ok' : 'warn'}>{synced ? 'Agent connecté · configuration confirmée' : 'Installation non confirmée'}</Pill></div>
    </Panel>
  </>;
}

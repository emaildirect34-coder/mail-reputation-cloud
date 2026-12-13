import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Panel, Pill } from './kit';
import { PROVIDER_DIRECTORY, SMTP_LABELS } from '@/lib/provider-directory';

export function ProviderDirectory({ accounts, onConnect }: { accounts: { provider: string; status: string }[]; onConnect: (id: string) => void }) {
  return <section aria-label="Catalogue VPS, DNS et IP" className="space-y-3">
    <Panel title="Catalogue multi-fournisseurs — conditions documentées">
      <p className="text-sm">{PROVIDER_DIRECTORY.length} services documentés. Ce catalogue compare les services, pas des connexions déjà actives. « Connecteur disponible » signifie qu’au moins une opération est raccordée, pas une intégration complète ; consultez « Couverture réelle des API ». « À intégrer » signifie qu’aucune opération API n’est proposée ici.</p>
      <p className="mt-2 text-sm text-muted-foreground">Sources consultées le 13 décembre 2026. Aucun catalogue ne peut garantir toutes les offres du marché ni l’ouverture d’un VPS particulier. Le port 25 doit être testé depuis votre serveur, avec ses limites et les conditions du fournisseur.</p>
      <p className="mt-2 text-sm text-muted-foreground">Les DNS ne remplacent pas automatiquement les fonctions CDN/WAF de Cloudflare. Les IP supplémentaires d’un VPS et les préfixes loués sont deux services différents.</p>
    </Panel>
    {([{id:'vps',title:'VPS & port 25',description:'Hostinger et Contabo documentent un accès sortant avec limites. Les autres fournisseurs restent conditionnels, bloqués ou non confirmés.'},{id:'dns',title:'DNS & alternatives à Cloudflare',description:'SPF, DKIM et DMARC utilisent des enregistrements TXT. DANE exige aussi TLSA et une chaîne DNSSEC valide.'},{id:'ip',title:'IP, préfixes & routage',description:'Pour une IP sur un VPS, privilégiez une allocation du fournisseur. Un préfixe loué exige une procédure BYOIP et un routage compatibles.'}] as const).map(group => <Panel key={group.id} title={group.title}>
      <p className="mb-3 text-sm text-muted-foreground">{group.description}</p>
      <ul className="divide-y">{PROVIDER_DIRECTORY.filter(entry => entry.category === group.id).map(entry => {
        const connected = entry.adapter ? accounts.filter(account => account.provider === entry.adapter && account.status === 'ok').length : 0;
        return <li key={entry.id} className="py-3 first:pt-0">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{entry.name}</h3>
            <Pill tone={entry.adapter ? 'neutral' : 'warn'}>{entry.adapter ? connected ? `${connected} compte(s) vérifié(s)` : 'Connecteur disponible' : 'À intégrer'}</Pill>
            {entry.smtp && <Pill tone={entry.smtp === 'blocked' ? 'bad' : entry.smtp === 'unknown' || entry.smtp === 'request' || entry.smtp === 'conditional' ? 'warn' : 'neutral'}>{SMTP_LABELS[entry.smtp]}</Pill>}
          </div>
          <p className="mt-2 text-sm">{entry.capabilities}</p><p className="mt-1 text-sm text-muted-foreground">{entry.constraints}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            {entry.adapter && <Button size="sm" variant="outline" onClick={() => onConnect(entry.adapter!)}>Connecter {entry.name}</Button>}
            {entry.sources.map(source => <a key={source.url} className="text-xs text-primary underline underline-offset-2" href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>)}
          </div>
        </li>;
      })}</ul>
    </Panel>)}
    <Panel title="Vérifications avant toute utilisation">
      <p className="text-sm text-muted-foreground">Compte autorisé → inventaire synchronisé → IP allouée et routée → port 25 testé → PTR/FCrDNS et HTTPS confirmés → pool marketing. Aucune IP ni aucun plan de chauffe n’est modifié par ce catalogue.</p>
      <div className="mt-3 flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/dashboard/servers/port25">Tester le port 25</Link></Button><Button asChild variant="outline"><Link to="/dashboard/preflight">Checklist pré-vol</Link></Button><Button asChild variant="outline"><Link to="/dashboard/servers/fotbo">Comptes Fotbo</Link></Button></div>
    </Panel>
  </section>;
}

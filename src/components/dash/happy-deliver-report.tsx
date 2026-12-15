import { Activity, BadgeCheck, BookOpen, CircleHelp, FileCheck2, Globe2, Info, ListChecks, MailCheck, ScanLine, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';
import { happyReportSections, reportScoreOnTen } from '@/lib/mail-tester';
import { Pill } from './kit';

type Report = { score: number; grade: string; sections: Record<string, string> };
const guides: Record<string, { icon: LucideIcon; description: string; advice: string }> = {
  authentication: { icon: ShieldCheck, description: 'Ces contrôles vérifient l’identité de votre expéditeur et la signature du message reçu.', advice: 'SPF autorise votre serveur, DKIM protège la signature et DMARC vérifie leur alignement avec le domaine visible. Un échec demande une vérification du domaine et du message réellement envoyé.' },
  dns_results: { icon: Globe2, description: 'Les enregistrements publics de votre domaine et de votre serveur, vus par le testeur.', advice: 'Vérifiez les valeurs signalées : un enregistrement absent ou incorrect peut fragiliser l’authentification. Après correction DNS, envoyez un nouveau test.' },
  spamassassin: { icon: ScanLine, description: 'SpamAssassin recherche des caractéristiques fréquemment associées aux courriels indésirables.', advice: 'Lisez les règles déclenchées et leur poids. Le score de ce moteur est distinct du score global HappyDeliver ; il ne reproduit pas le filtre Gmail.' },
  rspamd: { icon: Activity, description: 'Rspamd croise le contenu, l’authentification et les signaux de réputation du message.', advice: 'Les symboles décrivent les contrôles effectués. Une règle isolée ne suffit pas à prédire le classement du message : examinez le résultat complet.' },
  blacklists: { icon: ShieldCheck, description: 'Résultats des listes de réputation consultées pour les adresses IP d’envoi.', advice: 'Pour Spamhaus, Barracuda ou toute autre liste, vérifiez si une réponse exploitable est présente. Un délai dépassé ou un refus de requête n’équivaut pas à une IP saine.' },
  blacklist_issues: { icon: CircleHelp, description: 'Anomalies ou alertes relevées pendant les vérifications de listes noires.', advice: 'Distinguez une inscription confirmée d’un contrôle impossible. Corrigez la cause d’une inscription avant de demander un retrait à la liste concernée.' },
  domain_reputation: { icon: Globe2, description: 'Signaux de réputation disponibles pour les domaines utilisés dans votre courriel.', advice: 'Vérifiez le domaine d’envoi et ceux des liens. L’absence de signal ne constitue pas une certification de réputation.' },
  whitelists: { icon: BadgeCheck, description: 'Présence éventuelle dans les listes de confiance interrogées par le testeur.', advice: 'Une présence est un signal complémentaire, pas une autorisation d’envoyer ni une garantie de réception en boîte principale.' },
  content_analysis: { icon: Sparkles, description: 'Analyse de la structure du message, de son texte, de ses liens et de ses images.', advice: 'Gardez une version texte lisible, des liens cohérents et des images avec un texte alternatif. Évitez les promesses trompeuses et respectez les conditions de l’offre.' },
  attachment_analysis: { icon: FileCheck2, description: 'Vérification des pièces jointes et résultats antivirus disponibles.', advice: 'N’envoyez pas de fichier signalé comme dangereux. Si le moteur n’a pas pu analyser une pièce jointe, considérez son état comme non vérifié.' },
  header_analysis: { icon: MailCheck, description: 'Inspection des informations techniques qui accompagnent le message reçu.', advice: 'Contrôlez l’expéditeur, l’adresse de réponse et les en-têtes de désabonnement. Les en-têtes du message reçu font foi, pas seulement les réglages du brouillon.' },
  summary: { icon: ListChecks, description: 'Détail des scores par catégorie fourni par HappyDeliver.', advice: 'Utilisez ces valeurs pour comprendre la note globale et comparer vos prochains tests. Les catégories non renvoyées restent non mesurées.' },
};
const labels: Record<string, string> = {
  result: 'Résultat', status: 'État', score: 'Score du moteur', required_score: 'Seuil du moteur', threshold: 'Seuil',
  description: 'Explication', message: 'Message', details: 'Détails', error: 'Erreur', errors: 'Erreurs', warnings: 'Avertissements',
  domain: 'Domaine', ip: 'Adresse IP', ip_address: 'Adresse IP', address: 'Adresse', selector: 'Sélecteur',
  valid: 'Valide', passed: 'Réussi', aligned: 'Alignement', record: 'Enregistrement', records: 'Enregistrements',
  policy: 'Politique', action: 'Action du moteur', symbols: 'Règles détectées', tests: 'Contrôles', hits: 'Correspondances',
  listed: 'Inscription détectée', blacklisted: 'En liste noire', blacklist: 'Liste interrogée', name: 'Nom',
  reason: 'Motif', recommendations: 'Recommandations', issues: 'Points à examiner', findings: 'Observations',
  authentication_score: 'Authentification', content_score: 'Contenu', reputation_score: 'Réputation',
  spf: 'SPF', dkim: 'DKIM', dmarc: 'DMARC', malware: 'Logiciel malveillant', clean: 'Sain',
};
const values: Record<string, string> = { pass: 'Réussi', fail: 'Échec', softfail: 'Échec souple', neutral: 'Neutre', none: 'Aucun', temperror: 'Erreur temporaire', permerror: 'Erreur permanente', pending: 'En attente' };

function Observation({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">Non mesuré</span>;
  if (typeof value === 'boolean') return <Pill>{value ? 'Oui' : 'Non'}</Pill>;
  if (typeof value !== 'object') {
    const text = String(value);
    return <span className="whitespace-pre-wrap wrap-anywhere">{values[text.toLowerCase()] ?? text}</span>;
  }
  if (depth > 7) return <span className="text-muted-foreground">Détail technique trop imbriqué pour cet affichage.</span>;
  const entries = Array.isArray(value) ? value.map((item, index) => [`Élément ${index + 1}`, item] as const) : Object.entries(value);
  if (!entries.length) return <span className="text-muted-foreground">Aucun élément rapporté par le testeur.</span>;
  return <dl className={depth === 0 ? 'grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'min-w-0 space-y-3'}>{entries.map(([key, item]) => <div key={key} className={depth === 0 ? 'min-w-0 rounded-2xl border border-border/70 bg-background/70 p-4 shadow-sm' : 'min-w-0 border-l-2 border-primary/10 pl-3'}>
    <dt className={depth === 0 ? 'mb-3 flex items-center gap-2 text-sm font-semibold text-foreground wrap-anywhere' : 'mb-1 text-xs font-medium text-muted-foreground wrap-anywhere'}>{depth === 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}{labels[key] ?? key.replaceAll('_', ' ')}</dt>
    <dd className="min-w-0 text-sm leading-relaxed"><Observation value={item} depth={depth + 1} /></dd>
  </div>)}</dl>;
}

export function HappyDeliverReport({ report }: { report: Report }) {
  const available = happyReportSections.filter(([key]) => report.sections[key] !== undefined).length;
  return <div className="mt-6 min-w-0 space-y-5" aria-label="Rapport HappyDeliver" aria-live="polite">
    <section className="card-lux relative overflow-hidden rounded-3xl border border-primary/20 bg-linear-to-br from-primary/10 via-card to-card p-5 sm:p-8" aria-labelledby="happy-report-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary"><Activity className="h-4 w-4" />Analyse du message reçu</p>
        <Pill>HappyDeliver · Rapport technique</Pill>
      </div>
      <div className="mt-6 grid items-center gap-6 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div className="relative mx-auto grid h-44 w-44 shrink-0 place-items-center">
          <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="7" className="text-primary/10" />
            <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" pathLength="100" strokeDasharray={`${report.score} 100`} className="text-primary" />
          </svg>
          <div className="text-center"><p className="font-display text-4xl font-extrabold tracking-tight text-primary">{reportScoreOnTen(report.score).toFixed(1)}</p><p className="mt-1 text-xs font-medium text-muted-foreground">sur 10</p></div>
        </div>
        <div className="min-w-0">
          <h2 id="happy-report-title" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Votre bilan de délivrabilité</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">Une lecture claire des contrôles effectués sur votre email : identité de l’expéditeur, réputation, contenu et sécurité.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[['Classe attribuée', report.grade], ['Note native', `${report.score} / 100`], ['Rubriques reçues', `${available} / ${happyReportSections.length}`]].map(([label, value]) => <div key={label} className="rounded-2xl border border-primary/10 bg-card/70 p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-display text-xl font-bold text-foreground">{value}</p></div>)}
          </div>
        </div>
      </div>
      <div className="mt-6 flex items-start gap-3 rounded-2xl border border-primary/10 bg-primary/5 p-4 text-sm"><Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p className="leading-relaxed text-muted-foreground">La note sur 10 est la note native divisée par 10, sans recalcul. Ce test ne mesure pas le placement Gmail ou Outlook et ne reproduit pas la note de mail-tester.com.</p></div>
    </section>

    <section className="card-lux rounded-3xl border border-border bg-card p-5 sm:p-6" aria-labelledby="happy-reading-guide">
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><BookOpen className="h-5 w-5" /></span><div><p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Comprendre avant d’agir</p><h2 id="happy-reading-guide" className="font-display text-lg font-bold">Comment lire votre rapport ?</h2></div></div>
      <ol className="mt-5 grid gap-4 sm:grid-cols-3">{[
        ['Vérifier l’identité', 'Commencez par SPF, DKIM et DMARC : ils établissent qui envoie le message.'],
        ['Examiner les observations', 'Lisez les règles des moteurs et les listes interrogées, sans confondre absence de résultat et réussite.'],
        ['Corriger, puis retester', 'Après une modification du domaine ou du contenu, envoyez un nouveau message à une nouvelle adresse de test.'],
      ].map(([title, text], index) => <li key={title} className="rounded-2xl bg-muted/40 p-4"><span className="text-xs font-bold text-primary">0{index + 1}</span><h3 className="mt-2 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{text}</p></li>)}</ol>
    </section>

    <div className="flex flex-wrap items-end justify-between gap-3 px-1 pt-3"><div><p className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-primary">Diagnostic • 12 rubriques</p><h2 className="font-display text-2xl font-bold">Les contrôles en détail</h2><p className="mt-2 text-sm text-muted-foreground">Pour chaque contrôle : les observations reçues, puis les clés pour les comprendre.</p></div><Pill>Observations du VPS</Pill></div>
    {happyReportSections.map(([key, title], index) => {
      const guide = guides[key]!;
      const Icon = guide.icon;
      const raw = report.sections[key];
      let data: unknown = null;
      let unreadable = false;
      if (raw !== undefined) { try { data = JSON.parse(raw); } catch { unreadable = true; } }
      return <section key={key} aria-labelledby={`happy-${key}`} className="card-lux relative overflow-hidden rounded-3xl border border-border bg-card">
        <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-primary/60 via-primary/20 to-transparent" />
        <div className="border-b border-border/60 bg-linear-to-r from-primary/5 to-card p-5 sm:p-6">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 sm:gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-primary/10 bg-primary/10 text-primary"><Icon className="h-6 w-6" /></span><div className="min-w-0"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Contrôle {String(index + 1).padStart(2, '0')}</p><Pill>{unreadable ? 'Données illisibles' : data === null ? 'Non mesuré' : 'Résultat reçu'}</Pill></div><h3 id={`happy-${key}`} className="mt-2 font-display text-xl font-bold wrap-anywhere">{title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{guide.description}</p></div></div>
        </div>
        <div className="p-5 sm:p-6"><p className="mb-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground"><ScanLine className="h-4 w-4 text-primary" />Ce que le testeur a observé</p>
          {data === null ? <div className="flex items-start gap-3 rounded-2xl border border-dashed border-border bg-muted/20 p-4 text-sm leading-relaxed text-muted-foreground"><CircleHelp className="mt-0.5 h-5 w-5 shrink-0" /><p>{unreadable ? 'Cette rubrique ne peut pas être affichée. Relancez la consultation du rapport.' : 'HappyDeliver n’a pas fourni de mesure pour cette rubrique. Aucun succès ni échec n’est déduit.'}</p></div> : <Observation value={data} />}
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-primary/10 bg-linear-to-r from-primary/5 to-background p-4 sm:p-5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><BookOpen className="h-4 w-4" /></span><div className="min-w-0"><p className="text-sm font-semibold text-primary">Comment interpréter ce contrôle</p><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{guide.advice}</p><p className="mt-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Conseil de lecture · Aucun réglage modifié automatiquement</p></div></div>
        </div>
      </section>;
    })}
  </div>;
}